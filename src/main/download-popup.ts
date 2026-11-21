import { BrowserWindow, shell, ipcMain, app } from 'electron'
import { join, extname, basename } from 'path'
import { existsSync, unlinkSync } from 'fs'
import { startDownload, cancelDownload } from './ytdlp'
import { pauseFileDownload, resumeFileDownload, cancelFileDownload } from './aria2'
import { getAppIconPath } from './binaries'
import { loadSettings, getCategoryDownloadDir } from './settings'
import { addHistoryEntry } from './history'
import { addVaultItem } from './vault'
import { probeVideoMetadata, ensureLocalThumbnail, inspectMediaStreams, transcodeToNleReady } from './ffmpeg-studio'
import { DownloadJob, DownloadProgress, FileDownloadItem, VideoQuality, AspectRatio } from '../shared/types'

interface ActivePopup {
  job: DownloadJob
  win: BrowserWindow
  reqHeaders?: { referer?: string; origin?: string; userAgent?: string; cookie?: string }
}

const activePopups = new Map<string, ActivePopup>()

/**
 * Universally indexes completed downloads from popup window into both Vault & History
 * and broadcasts library:updated to all application windows.
 */
async function recordDownloadPopupCompletion(job: DownloadJob, prog?: DownloadProgress): Promise<void> {
  try {
    let finalPath = prog?.outputPath || job.outputPath
    if (!finalPath || !existsSync(finalPath)) return

    const ext = extname(finalPath).toLowerCase()
    const isAudio = job.quality === 'audio' || ['.mp3', '.wav', '.flac', '.m4a', '.aac', '.ogg'].includes(ext)
    const isArchive = ['.zip', '.rar', '.7z', '.tar', '.gz', '.iso', '.bz2', '.xz'].includes(ext)
    const isVideo = ['.mp4', '.mkv', '.webm', '.mov', '.avi', '.m4v'].includes(ext)

    const mode = isAudio ? 'audio' : isArchive ? 'archive' : isVideo ? 'video' : 'file'
    const vaultType = isAudio ? 'audio' : isArchive ? 'archive' : isVideo ? 'video' : 'file'

    let isNleCertified = false
    if (isVideo) {
      try {
        const streamInfo = await inspectMediaStreams(finalPath)
        if (streamInfo.needsTranscode) {
          console.log(`[DownloadPopup] Video requires NLE conversion (codec: ${streamInfo.videoCodec}, audio: ${streamInfo.audioCodec}). Transcoding for Premiere...`)
          finalPath = await transcodeToNleReady(finalPath, 'h264', { lockFps: 30 })
          job.outputPath = finalPath
          isNleCertified = true
        } else if (streamInfo.isNleReady) {
          isNleCertified = true
        }
      } catch (err) {
        console.warn('[DownloadPopup] Stream inspection error:', err)
      }
    }

    let detectedAspect: AspectRatio = '16:9'
    let detectedRes = job.format || job.quality || 'Auto'
    let detectedDur = 0
    let detectedW = 0
    let detectedH = 0
    let thumbProtocol = ''
    let thumbLocal = ''

    if (isVideo) {
      const probe = await probeVideoMetadata(finalPath)
      if (probe.aspectRatio) detectedAspect = probe.aspectRatio
      if (probe.resolution) detectedRes = probe.resolution
      if (probe.duration) detectedDur = probe.duration
      detectedW = probe.width
      detectedH = probe.height

      const thumbRes = await ensureLocalThumbnail({
        id: job.jobId,
        videoPath: finalPath
      })
      if (thumbRes.protocolUrl) thumbProtocol = thumbRes.protocolUrl
      if (thumbRes.thumbnailPath) thumbLocal = thumbRes.thumbnailPath
    }

    const isFromInstagram = /instagram\.com/i.test(job.url) || /instagram/i.test(job.title) || /instagram/i.test(job.refererUrl || '')
    const platformLabel = isFromInstagram ? 'Instagram' : 'Browser Extension'

    const defaultTags: string[] = ['Extension', mode.toUpperCase()]
    if (isNleCertified) defaultTags.push('NLE Ready')
    if (isVideo && detectedAspect) {
      defaultTags.push(detectedAspect)
      if (detectedAspect === '9:16') defaultTags.push('Vertical')
      if (detectedAspect === '4:5') defaultTags.push('Vertical', 'Portrait')
      if (detectedAspect === '1:1') defaultTags.push('Square')
      if (detectedAspect === '16:9') defaultTags.push('Landscape')
    }
    if (isFromInstagram) defaultTags.push('Instagram')

    addHistoryEntry({
      id: job.jobId,
      title: job.title || basename(finalPath),
      channel: platformLabel,
      thumbnail: thumbProtocol,
      thumbnailPath: thumbLocal,
      sourceUrl: job.url,
      mode: mode as any,
      quality: detectedRes as any,
      aspectRatio: detectedAspect,
      resolution: detectedRes,
      width: detectedW,
      height: detectedH,
      duration: detectedDur,
      durationFormatted: detectedDur > 0 ? `${Math.floor(detectedDur / 60)}:${Math.floor(detectedDur % 60).toString().padStart(2, '0')}` : '',
      outputPath: finalPath,
      editorReady: isNleCertified,
      fileSize: prog?.totalSize || job.totalSize || '',
      timestamp: Date.now()
    })

    addVaultItem({
      id: job.jobId,
      title: job.title || basename(finalPath),
      channel: platformLabel,
      sourceUrl: job.url,
      platform: platformLabel,
      filePath: finalPath,
      thumbnailPath: thumbProtocol,
      duration: detectedDur,
      durationFormatted: detectedDur > 0 ? `${Math.floor(detectedDur / 60)}:${Math.floor(detectedDur % 60).toString().padStart(2, '0')}` : '',
      resolution: detectedRes,
      aspectRatio: detectedAspect,
      width: detectedW,
      height: detectedH,
      type: vaultType as any,
      tags: defaultTags,
      fileSizeFormatted: prog?.totalSize || job.totalSize || '',
      createdAt: Date.now()
    })

    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send('library:updated')
      }
    }
    console.log(`[DownloadPopup] Successfully indexed "${job.title}" into History & Vault (${vaultType}, aspect: ${detectedAspect}, res: ${detectedRes})`)
  } catch (err) {
    console.warn('[DownloadPopup] Failed to record completed download to History & Vault:', err)
  }
}

export function openDownloadPopup(req: {
  url: string
  title: string
  headers?: { referer?: string; origin?: string; userAgent?: string; cookie?: string }
  destinationFolder?: string
  quality?: VideoQuality
  mode?: 'video' | 'audio'
}): string {
  const jobId = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const cleanTitle =
    (req.title || 'Video')
      .replace(/[\r\n\t\x00-\x1f]/g, ' ')
      .replace(/[\\/:*?"<>|]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100) || 'Video'
  const destinationFolder = req.destinationFolder || getCategoryDownloadDir('video')

  // Auto-substitute blob: URLs with referer webpage URL
  let downloadUrl = req.url
  if (downloadUrl.startsWith('blob:')) {
    if (req.headers?.referer && /^https?:\/\//i.test(req.headers.referer)) {
      console.log(`[DownloadPopup] Auto-substituting in-memory blob with referer page: ${req.headers.referer}`)
      downloadUrl = req.headers.referer
    } else if (req.headers?.origin && /^https?:\/\//i.test(req.headers.origin)) {
      console.log(`[DownloadPopup] Auto-substituting in-memory blob with origin page: ${req.headers.origin}`)
      downloadUrl = req.headers.origin
    }
  }

  // Detect format / quality badge
  const isAudio = req.mode === 'audio' || req.quality === 'audio'
  let formatBadge = 'MP4'
  if (isAudio) formatBadge = 'MP3'
  else if (req.quality && req.quality !== 'best') formatBadge = `${req.quality.toUpperCase()}`
  else if (downloadUrl.includes('.m3u8')) formatBadge = 'HLS .M3U8'
  else if (downloadUrl.includes('.mpd')) formatBadge = 'DASH .MPD'
  else if (downloadUrl.includes('.webm')) formatBadge = 'WEBM'

  const job: DownloadJob = {
    jobId,
    kind: 'video',
    url: downloadUrl,
    title: cleanTitle,
    filename: isAudio ? `${cleanTitle}.mp3` : `${cleanTitle}.mp4`,
    destinationFolder,
    status: 'starting',
    progress: 0,
    speed: 'Connecting...',
    eta: '',
    downloadedSize: '',
    totalSize: '',
    format: formatBadge,
    quality: req.quality || 'best',
    refererUrl: req.headers?.referer
  }

  const initialSettings = loadSettings()
  const isLight = initialSettings.theme === 'light'
  const isMac = process.platform === 'darwin'

  // Centered, resizable standalone download dialog window
  const popupWin = new BrowserWindow({
    width: 520,
    height: 320,
    minWidth: 460,
    minHeight: 280,
    center: true,
    resizable: true,
    maximizable: true,
    minimizable: true,
    alwaysOnTop: false,
    frame: false,
    show: false,
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    ...(isMac ? { trafficLightPosition: { x: 12, y: 12 } } : {}),
    title: `Snipr Downloader - ${cleanTitle}`,
    icon: getAppIconPath(),
    backgroundColor: isLight ? '#FAF8F4' : '#07080c',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  activePopups.set(jobId, { job, win: popupWin, reqHeaders: req.headers })

  const isDev = !app.isPackaged && Boolean(process.env['ELECTRON_RENDERER_URL'])
  if (isDev) {
    popupWin.loadURL(`${process.env['ELECTRON_RENDERER_URL']}#/download-popup?jobId=${jobId}`)
  } else {
    popupWin.loadFile(join(__dirname, '../renderer/index.html'), {
      hash: `/download-popup?jobId=${jobId}`
    })
  }

  popupWin.on('ready-to-show', () => {
    popupWin.center()
    popupWin.show()
    popupWin.focus()
    if (job.status === 'error') {
      popupWin.webContents.send('download-popup:update', job)
    }
  })

  popupWin.on('closed', () => {
    activePopups.delete(jobId)
  })

  if (downloadUrl.startsWith('blob:')) {
    job.status = 'error'
    job.error = 'This video player uses an in-memory browser blob stream. Please snip using the webpage URL or choose a detected stream from the menu.'
    return jobId
  }

  // Start immediate download without any blocking metadata probe
  console.log(`[DownloadPopup] Starting direct download for ${jobId} -> ${downloadUrl}`)

  startDownload(
    {
      itemId: jobId,
      url: downloadUrl,
      title: cleanTitle,
      mode: isAudio ? 'audio' : 'video',
      outputDir: destinationFolder,
      headers: req.headers,
      quality: isAudio ? undefined : (req.quality || 'best')
    },
    (prog: DownloadProgress) => {
      job.progress = prog.percent
      if (prog.speed) job.speed = prog.speed
      if (prog.eta) job.eta = prog.eta
      if (prog.downloadedSize) job.downloadedSize = prog.downloadedSize
      if (prog.totalSize) job.totalSize = prog.totalSize
      if (prog.outputPath) job.outputPath = prog.outputPath

      if (prog.status === 'completed') {
        job.status = 'completed'
        job.progress = 100
        job.speed = 'Finished'
        recordDownloadPopupCompletion(job, prog)
      } else if (prog.status === 'error') {
        job.status = 'error'
        job.error = prog.error || 'Download failed'
      } else {
        job.status = 'downloading'
      }

      if (!popupWin.isDestroyed()) {
        popupWin.webContents.send('download-popup:update', job)
      }
    }
  )

  return jobId
}

/**
 * Spawns the standalone compact Download Progress popup window for general file downloads (.zip, .rar, .exe, etc.)
 */
export function openFileDownloadPopup(item: FileDownloadItem): string {
  const jobId = item.id
  const cleanTitle = item.filename || 'File Download'
  const destinationFolder = join(item.outputPath, '..')

  const rawExt = extname(item.filename).replace('.', '').toUpperCase()
  const formatBadge = rawExt ? rawExt.slice(0, 5) : 'FILE'

  const job: DownloadJob = {
    jobId,
    kind: 'file',
    url: item.url,
    title: cleanTitle,
    filename: item.filename,
    destinationFolder,
    outputPath: item.outputPath,
    status: item.status === 'downloading' ? 'downloading' : item.status === 'completed' ? 'completed' : 'starting',
    progress: item.progress || 0,
    speed: item.speedFormatted || 'Connecting...',
    eta: item.eta || '--',
    downloadedSize: item.downloadedFormatted || '0 B',
    totalSize: item.fileSizeFormatted || '--',
    format: formatBadge,
    refererUrl: item.referer,
    isPaused: item.status === 'paused'
  }

  const initialSettings = loadSettings()
  const isLight = initialSettings.theme === 'light'
  const isMac = process.platform === 'darwin'

  const popupWin = new BrowserWindow({
    width: 520,
    height: 320,
    minWidth: 460,
    minHeight: 280,
    center: true,
    resizable: true,
    maximizable: true,
    minimizable: true,
    alwaysOnTop: false,
    frame: false,
    show: false,
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    ...(isMac ? { trafficLightPosition: { x: 12, y: 12 } } : {}),
    title: `Snipr File Grabber - ${cleanTitle}`,
    icon: getAppIconPath(),
    backgroundColor: isLight ? '#FAF8F4' : '#07080c',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  activePopups.set(jobId, { job, win: popupWin })

  const isDev = !app.isPackaged && Boolean(process.env['ELECTRON_RENDERER_URL'])
  if (isDev) {
    popupWin.loadURL(`${process.env['ELECTRON_RENDERER_URL']}#/download-popup?jobId=${jobId}`)
  } else {
    popupWin.loadFile(join(__dirname, '../renderer/index.html'), {
      hash: `/download-popup?jobId=${jobId}`
    })
  }

  popupWin.on('ready-to-show', () => {
    popupWin.center()
    popupWin.show()
    popupWin.focus()
  })

  popupWin.on('closed', () => {
    activePopups.delete(jobId)
  })

  return jobId
}

/**
 * Live updates file download state in the standalone popup window
 */
export function updatePopupForFileItem(item: FileDownloadItem): void {
  const entry = activePopups.get(item.id)
  if (!entry) return

  entry.job.progress = item.progress
  entry.job.speed = item.speedFormatted
  entry.job.eta = item.eta
  entry.job.downloadedSize = item.downloadedFormatted
  entry.job.totalSize = item.fileSizeFormatted
  entry.job.outputPath = item.outputPath
  entry.job.status =
    item.status === 'completed'
      ? 'completed'
      : item.status === 'error'
      ? 'error'
      : item.status === 'paused'
      ? 'paused'
      : 'downloading'
  entry.job.isPaused = item.status === 'paused'

  if (item.error) {
    entry.job.error = item.error
    entry.job.isHtmlError = item.isHtmlError
  } else {
    entry.job.error = undefined
    entry.job.isHtmlError = false
  }

  if (!entry.win.isDestroyed()) {
    entry.win.webContents.send('download-popup:update', entry.job)
  }
}

export function registerDownloadPopupHandlers(): void {
  ipcMain.handle('download-popup:getJob', (_, jobId: string) => {
    return activePopups.get(jobId)?.job || null
  })

  ipcMain.handle('download-popup:getAllJobs', () => {
    return Array.from(activePopups.values()).map((p) => p.job)
  })

  ipcMain.handle('download-popup:changeDestination', (_, jobId: string, newFolder: string) => {
    const entry = activePopups.get(jobId)
    if (!entry) return false
    entry.job.destinationFolder = newFolder
    if (!entry.win.isDestroyed()) {
      entry.win.webContents.send('download-popup:update', entry.job)
    }
    return true
  })

  ipcMain.handle('download-popup:changeQuality', (_, jobId: string, quality: VideoQuality) => {
    const entry = activePopups.get(jobId)
    if (!entry || entry.job.kind === 'file') return false

    console.log(`[DownloadPopup] Changing quality for ${jobId} to: ${quality}`)
    cancelDownload(jobId)

    // Clean up .part files
    if (entry.job.outputPath) {
      try {
        const partFile = `${entry.job.outputPath}.part`
        if (existsSync(partFile)) unlinkSync(partFile)
      } catch (_) {}
    }

    entry.job.quality = quality
    const isAudio = quality === 'audio'
    entry.job.format = isAudio ? 'MP3' : (quality && quality !== 'best' ? quality.toUpperCase() : 'MP4')
    entry.job.status = 'downloading'
    entry.job.progress = 0
    entry.job.speed = 'Reconnecting...'
    entry.job.error = undefined

    if (!entry.win.isDestroyed()) {
      entry.win.webContents.send('download-popup:update', entry.job)
    }

    startDownload(
      {
        itemId: jobId,
        url: entry.job.url,
        title: entry.job.title,
        mode: quality === 'audio' ? 'audio' : 'video',
        quality: quality === 'audio' ? undefined : quality,
        outputDir: entry.job.destinationFolder,
        headers: entry.reqHeaders,
        cookiesBrowser: 'none'
      },
      (prog: DownloadProgress) => {
        entry.job.progress = prog.percent
        if (prog.speed) entry.job.speed = prog.speed
        if (prog.eta) entry.job.eta = prog.eta
        if (prog.downloadedSize) entry.job.downloadedSize = prog.downloadedSize
        if (prog.totalSize) entry.job.totalSize = prog.totalSize
        if (prog.outputPath) entry.job.outputPath = prog.outputPath

        if (prog.status === 'completed') {
          entry.job.status = 'completed'
          entry.job.progress = 100
          entry.job.speed = 'Finished'
          recordDownloadPopupCompletion(entry.job, prog)
        } else if (prog.status === 'error') {
          entry.job.status = 'error'
          entry.job.error = prog.error || 'Download failed'
        } else {
          entry.job.status = 'downloading'
        }

        if (!entry.win.isDestroyed()) {
          entry.win.webContents.send('download-popup:update', entry.job)
        }
      }
    )

    return true
  })

  ipcMain.handle('download-popup:pause', async (_, jobId: string) => {
    const entry = activePopups.get(jobId)
    if (!entry) return false
    if (entry.job.kind === 'file') {
      await pauseFileDownload(jobId)
      entry.job.status = 'paused'
      entry.job.isPaused = true
      entry.job.speed = 'Paused'
      if (!entry.win.isDestroyed()) {
        entry.win.webContents.send('download-popup:update', entry.job)
      }
      return true
    }
    return false
  })

  ipcMain.handle('download-popup:resume', async (_, jobId: string) => {
    const entry = activePopups.get(jobId)
    if (!entry) return false
    if (entry.job.kind === 'file') {
      entry.job.status = 'downloading'
      entry.job.isPaused = false
      entry.job.speed = 'Resuming...'
      entry.job.error = undefined
      if (!entry.win.isDestroyed()) {
        entry.win.webContents.send('download-popup:update', entry.job)
      }
      await resumeFileDownload(jobId)
      return true
    }

    // Video retry / resume
    entry.job.status = 'downloading'
    entry.job.progress = 0
    entry.job.speed = 'Connecting...'
    entry.job.error = undefined
    if (!entry.win.isDestroyed()) {
      entry.win.webContents.send('download-popup:update', entry.job)
    }

    startDownload(
      {
        itemId: jobId,
        url: entry.job.url,
        title: entry.job.title,
        mode: entry.job.quality === 'audio' ? 'audio' : 'video',
        quality: entry.job.quality === 'audio' ? undefined : entry.job.quality,
        outputDir: entry.job.destinationFolder,
        headers: entry.reqHeaders,
        cookiesBrowser: 'none'
      },
      (prog: DownloadProgress) => {
        entry.job.progress = prog.percent
        if (prog.speed) entry.job.speed = prog.speed
        if (prog.eta) entry.job.eta = prog.eta
        if (prog.downloadedSize) entry.job.downloadedSize = prog.downloadedSize
        if (prog.totalSize) entry.job.totalSize = prog.totalSize
        if (prog.outputPath) entry.job.outputPath = prog.outputPath

        if (prog.status === 'completed') {
          entry.job.status = 'completed'
          entry.job.progress = 100
          entry.job.speed = 'Finished'
          recordDownloadPopupCompletion(entry.job, prog)
        } else if (prog.status === 'error') {
          entry.job.status = 'error'
          entry.job.error = prog.error || 'Download failed'
        } else {
          entry.job.status = 'downloading'
        }

        if (!entry.win.isDestroyed()) {
          entry.win.webContents.send('download-popup:update', entry.job)
        }
      }
    )

    return true
  })

  ipcMain.handle('download-popup:cancel', async (_, jobId: string) => {
    const entry = activePopups.get(jobId)
    if (entry) {
      if (entry.job.kind === 'file') {
        await cancelFileDownload(jobId, true)
      } else {
        cancelDownload(jobId)
        if (entry.job.outputPath) {
          try {
            const partFile = `${entry.job.outputPath}.part`
            if (existsSync(partFile)) unlinkSync(partFile)
          } catch (_) {}
        }
      }

      if (!entry.win.isDestroyed()) {
        entry.win.close()
      }
      activePopups.delete(jobId)
    }
    return true
  })

  ipcMain.handle('download-popup:close', (_, jobId: string) => {
    const entry = activePopups.get(jobId)
    if (entry && !entry.win.isDestroyed()) {
      entry.win.close()
    }
    return true
  })

  ipcMain.handle('download-popup:minimize', (_, jobId: string) => {
    const entry = activePopups.get(jobId)
    if (entry && !entry.win.isDestroyed()) {
      entry.win.minimize()
    }
    return true
  })

  ipcMain.handle('download-popup:maximize', (_, jobId: string) => {
    const entry = activePopups.get(jobId)
    if (entry && !entry.win.isDestroyed()) {
      if (entry.win.isMaximized()) {
        entry.win.unmaximize()
      } else {
        entry.win.maximize()
      }
    }
    return true
  })

  ipcMain.handle('download-popup:openFile', (_, filePath: string) => {
    if (filePath && existsSync(filePath)) {
      shell.openPath(filePath)
      return true
    }
    return false
  })

  ipcMain.handle('download-popup:showInFolder', (_, filePath: string) => {
    if (filePath && existsSync(filePath)) {
      shell.showItemInFolder(filePath)
      return true
    }
    return false
  })
}

