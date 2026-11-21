import { ipcMain, dialog, shell, clipboard, BrowserWindow, nativeImage, NativeImage } from 'electron'
import { spawn } from 'child_process'
import { writeFileSync, existsSync, readFileSync, statSync, mkdirSync, renameSync } from 'fs'
import { join, basename, extname, dirname, isAbsolute, resolve } from 'path'
import {
  fetchMetadata,
  startDownload,
  cancelDownload,
  getEngineVersion,
  updateEngine
} from './ytdlp'
import { fetchTranscript } from './transcript'
import {
  loadSettings,
  saveSettings,
  getCategoryDownloadDir,
  ensureAllCategoryDirs
} from './settings'
import { loadHistory, saveHistory, removeHistoryEntry, clearHistory } from './history'
import {
  loadVault,
  saveVault,
  addVaultItem,
  updateVaultItem,
  removeVaultItem,
  addTagToVaultItem,
  removeTagFromVaultItem
} from './vault'
import {
  getWhisperStatus,
  downloadWhisper,
  deleteWhisperFiles,
  transcribeWithWhisper
} from './whisper'
import { grabFrameAtTime, getThumbnailsDir, resolveVideoStreamUrl, saveSelectedStyleframes, inspectImageFile, transcodeToNleReady, inspectMediaStreams, probeVideoMetadata } from './ffmpeg-studio'
import { addHistoryEntry } from './history'
import { setupClipboardWatcher } from './tray'
import { getAppIconPath, getExtensionPath } from './binaries'
import {
  addFileDownload,
  pauseFileDownload,
  resumeFileDownload,
  cancelFileDownload,
  refreshFileDownloadUrl,
  getFileDownloads,
  clearCompletedFileDownloads,
  addDownloadMirror,
  getTorrentFiles,
  selectTorrentFiles,
  setGlobalDownloadSpeedLimit,
  getGlobalDownloadSpeedLimit
} from './aria2'
import { syncAutoThrottleTimer } from './auto-throttle'
import { loadScheduleSettings, saveScheduleSettings, abortShutdown } from './scheduler'
import { loadSmartRules, saveSmartRules, loadSmartRuleLogs } from './smart-rules'
import { inspectRemoteZip, extractSingleFileFromRemoteZip } from './zip-xray'
import { searchVaultByVisualQuery } from './ai-models'
import { ScheduleSettings, SmartRule } from '../shared/types'
import {
  detectInstalledBrowsers,
  launchBrowserExtensionInstaller,
  getExportedExtensionPath
} from './browser-detector'
import { addBrowserBypass } from './browser-bypass'
import { registerDownloadPopupHandlers } from './download-popup'
import {
  DownloadRequest,
  DownloadMode,
  BrowserCookieType,
  VaultItem,
  WhisperModelSize,
  FileDownloadRequest
} from '../shared/types'

export function registerIpcHandlers(mainWindow: BrowserWindow): void {
  // Window controls
  ipcMain.handle('window:minimize', () => {
    mainWindow.minimize()
  })

  ipcMain.handle('window:maximize', () => {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize()
    } else {
      mainWindow.maximize()
    }
  })

  ipcMain.handle('window:close', () => {
    mainWindow.close()
  })

  ipcMain.handle('window:isMaximized', () => {
    return mainWindow.isMaximized()
  })

  ipcMain.handle(
    'window:setTitleBarOverlay',
    (_event, overlay: { color?: string; symbolColor?: string; height?: number }) => {
      try {
        if (mainWindow && typeof (mainWindow as any).setTitleBarOverlay === 'function') {
          ;(mainWindow as any).setTitleBarOverlay(overlay)
        }
        if (mainWindow && overlay.color) {
          mainWindow.setBackgroundColor(overlay.color)
        }
        return true
      } catch (err) {
        console.warn('[IPC] Failed to setTitleBarOverlay:', err)
        return false
      }
    }
  )

  // Open Universal Categorized Downloads Directory
  ipcMain.handle('settings:openDownloadsFolder', async (_, category: DownloadMode = 'video') => {
    const paths = ensureAllCategoryDirs()
    let target = paths.base
    if (category === 'video') target = paths.video
    if (category === 'audio') target = paths.audio
    if (category === 'transcript') target = paths.transcripts

    await shell.openPath(target)
  })

  // Get categorized folder paths
  ipcMain.handle('settings:getCategoryPaths', () => {
    return ensureAllCategoryDirs()
  })

  // Clipboard
  ipcMain.handle('clipboard:read', () => {
    return clipboard.readText().trim()
  })

  // Folder picker
  ipcMain.handle('dialog:chooseFolder', async (_, defaultPath?: string) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Destination Folder',
      defaultPath,
      properties: ['openDirectory', 'createDirectory']
    })
    if (!result.canceled && result.filePaths.length > 0) {
      return result.filePaths[0]
    }
    return null
  })

  /**
   * Cleans paths for Windows/macOS/Linux:
   * Strips forbidden trailing dots, spaces, and slashes from path components that cause Windows Explorer errors.
   */
  function cleanWindowsPath(rawPath: string): string {
    if (!rawPath) return ''
    let cleaned = rawPath.trim().replace(/[/\\]+$/, '')
    if (process.platform === 'win32') {
      cleaned = cleaned
        .split(/[/\\]/)
        .map((part) => (part.includes(':') ? part : part.replace(/[\s.]+$/, '')))
        .join('\\')
    }
    return cleaned
  }

  // Shell open / show in folder
  ipcMain.handle('shell:openFile', async (_, filePath: string) => {
    if (!filePath) return
    const target = cleanWindowsPath(filePath)

    // 1. Direct path exists
    if (existsSync(target)) {
      const err = await shell.openPath(target)
      if (!err) return
      try {
        spawn('explorer.exe', [target], { detached: true })
        return
      } catch (_) {}
    }

    // 2. Check if a directory with trailing dots exists and auto-rename it
    const extendedTargetWithDots = `\\\\?\\${target}...`
    if (existsSync(extendedTargetWithDots)) {
      try {
        renameSync(extendedTargetWithDots, target)
        await shell.openPath(target)
        return
      } catch (_) {}
    }

    // 3. If target was intended to be a folder in Styleframes or universal downloads, ensure it exists
    if (target.toLowerCase().includes('styleframes') || target.toLowerCase().includes('snipr downloads')) {
      try {
        mkdirSync(target, { recursive: true })
        await shell.openPath(target)
        return
      } catch (_) {}
    }

    // 4. Fallback to opening parent directory if specific file was moved/deleted
    const parent = dirname(target)
    if (existsSync(parent)) {
      await shell.openPath(parent)
    }
  })

  ipcMain.handle('shell:showInFolder', async (_, filePath: string) => {
    if (!filePath) return
    const target = cleanWindowsPath(filePath)

    if (existsSync(target)) {
      try {
        const s = statSync(target)
        if (s.isDirectory()) {
          const err = await shell.openPath(target)
          if (!err) return
          try {
            spawn('explorer.exe', [target], { detached: true })
            return
          } catch (_) {}
        } else {
          shell.showItemInFolder(target)
          return
        }
      } catch (_) {
        try {
          shell.showItemInFolder(target)
          return
        } catch (_) {}
      }
    }

    // Check extended prefix for directory with trailing dots
    const extendedTargetWithDots = `\\\\?\\${target}...`
    if (existsSync(extendedTargetWithDots)) {
      try {
        renameSync(extendedTargetWithDots, target)
        await shell.openPath(target)
        return
      } catch (_) {}
    }

    // Fallback to opening parent directory
    const parent = dirname(target)
    if (existsSync(parent)) {
      await shell.openPath(parent)
    }
  })

  ipcMain.handle('shell:openExternal', async (_, url: string) => {
    if (url && /^https?:\/\//i.test(url)) {
      addBrowserBypass(url)
      await shell.openExternal(url)
      return true
    }
    return false
  })

  /**
   * Resolves the video/media thumbnail to use as the native drag preview thumbnail under the mouse cursor.
   * Ensures the dragged video's actual frame/thumbnail is shown instead of the app icon.
   */
  function resolveDragIcon(filePath: string, thumbnailPathOrUrl?: string): NativeImage {
    const thumbDir = getThumbnailsDir()
    let localThumbPath = ''

    // 1. Explicit thumbnail or protocol URL from UI
    if (thumbnailPathOrUrl) {
      if (thumbnailPathOrUrl.startsWith('snipr-media://thumbnails/')) {
        const filename = thumbnailPathOrUrl.replace('snipr-media://thumbnails/', '')
        localThumbPath = join(thumbDir, filename)
      } else if (thumbnailPathOrUrl.startsWith('snipr-media://file/')) {
        localThumbPath = decodeURIComponent(thumbnailPathOrUrl.replace('snipr-media://file/', ''))
      } else if (existsSync(thumbnailPathOrUrl)) {
        localThumbPath = thumbnailPathOrUrl
      } else {
        const cleanId = thumbnailPathOrUrl.replace(/[\\/:*?"<>|]/g, '_')
        const cand = join(thumbDir, `${cleanId}.jpg`)
        if (existsSync(cand)) {
          localThumbPath = cand
        }
      }
    }

    // 2. If filePath itself is an image (e.g. grabbed styleframe or PNG)
    if (!localThumbPath && /\.(png|jpe?g|webp|bmp)$/i.test(filePath) && existsSync(filePath)) {
      localThumbPath = filePath
    }

    // 3. Match against History and Vault records by filePath / outputPath
    if (!localThumbPath && filePath) {
      try {
        const history = loadHistory()
        const histMatch = history.find((h) => h.outputPath === filePath)
        if (histMatch) {
          if (histMatch.thumbnailPath && existsSync(histMatch.thumbnailPath)) {
            localThumbPath = histMatch.thumbnailPath
          } else if (histMatch.id) {
            const cand = join(thumbDir, `${histMatch.id.replace(/[\\/:*?"<>|]/g, '_')}.jpg`)
            if (existsSync(cand)) localThumbPath = cand
          }
        }

        if (!localThumbPath) {
          const vault = loadVault()
          const vaultMatch = vault.find((v) => v.filePath === filePath)
          if (vaultMatch) {
            if (vaultMatch.thumbnailPath?.startsWith('snipr-media://thumbnails/')) {
              const cand = join(thumbDir, vaultMatch.thumbnailPath.replace('snipr-media://thumbnails/', ''))
              if (existsSync(cand)) localThumbPath = cand
            } else if (vaultMatch.thumbnailPath && existsSync(vaultMatch.thumbnailPath)) {
              localThumbPath = vaultMatch.thumbnailPath
            } else if (vaultMatch.id) {
              const cand = join(thumbDir, `${vaultMatch.id.replace(/[\\/:*?"<>|]/g, '_')}.jpg`)
              if (existsSync(cand)) localThumbPath = cand
            }
          }
        }
      } catch (_) {}
    }

    // 4. Match filename pattern e.g. "Video Title [id].mp4"
    if (!localThumbPath && filePath) {
      const fileBase = basename(filePath, extname(filePath))
      const idMatch = fileBase.match(/\[([^\]]+)\]$/)
      if (idMatch && idMatch[1]) {
        const cand = join(thumbDir, `${idMatch[1].replace(/[\\/:*?"<>|]/g, '_')}.jpg`)
        if (existsSync(cand)) localThumbPath = cand
      }
      if (!localThumbPath) {
        const cand = join(thumbDir, `${fileBase.replace(/[\\/:*?"<>|]/g, '_')}.jpg`)
        if (existsSync(cand)) localThumbPath = cand
      }
    }

    // 5. Load and resize thumbnail for crisp Windows dragging
    if (localThumbPath && existsSync(localThumbPath)) {
      try {
        const img = nativeImage.createFromPath(localThumbPath)
        if (!img.isEmpty()) {
          const size = img.getSize()
          let w = 160
          let h = 90
          if (size.width > 0 && size.height > 0) {
            if (size.width >= size.height) {
              w = 160
              h = Math.max(20, Math.round((size.height / size.width) * 160))
            } else {
              h = 160
              w = Math.max(20, Math.round((size.width / size.height) * 160))
            }
          }
          return img.resize({ width: w, height: h, quality: 'best' })
        }
      } catch (err) {
        console.warn('[Drag] Error resizing video thumbnail nativeImage:', err)
      }
    }

    // 6. Safe fallback to Snipr app icon if no video thumbnail could be found
    return nativeImage.createFromPath(getAppIconPath())
  }

  // Native Drag and Drop to Premiere, AE, Figma, PureRef
  ipcMain.on('drag:start', (event, filePath: string, thumbnail?: string) => {
    if (!filePath) return
    let target = cleanWindowsPath(filePath)
    if (!isAbsolute(target)) {
      target = resolve(target)
    }
    if (existsSync(target)) {
      const dragIcon = resolveDragIcon(target, thumbnail)
      event.sender.startDrag({
        file: target,
        icon: dragIcon
      })
    }
  })

  // 1-Click Convert to NLE Ready (Premiere / AE / DaVinci)
  ipcMain.handle('media:makeNleReady', async (_, filePath: string) => {
    if (!filePath) return { success: false, error: 'No file path provided' }
    let target = cleanWindowsPath(filePath)
    if (!isAbsolute(target)) target = resolve(target)
    if (!existsSync(target)) return { success: false, error: 'File does not exist' }

    try {
      console.log(`[IPC] Converting ${target} to Premiere NLE Ready...`)
      const convertedPath = await transcodeToNleReady(target, 'h264', { lockFps: 30 })
      const meta = await probeVideoMetadata(convertedPath)

      // Update Vault
      const vault = loadVault()
      let vaultUpdated = false
      for (const item of vault) {
        if (item.filePath === target || item.filePath === convertedPath) {
          item.filePath = convertedPath
          if (meta.resolution) item.resolution = meta.resolution
          if (meta.aspectRatio) item.aspectRatio = meta.aspectRatio
          if (!item.tags.includes('NLE Ready')) item.tags.push('NLE Ready')
          vaultUpdated = true
        }
      }
      if (vaultUpdated) saveVault(vault)

      // Update History
      const history = loadHistory()
      let historyUpdated = false
      for (const item of history) {
        if (item.outputPath === target || item.outputPath === convertedPath) {
          item.outputPath = convertedPath
          if (meta.resolution) item.resolution = meta.resolution
          if (meta.aspectRatio) item.aspectRatio = meta.aspectRatio
          item.editorReady = true
          historyUpdated = true
        }
      }
      if (historyUpdated) saveHistory(history)

      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) {
          win.webContents.send('library:updated')
        }
      }

      return { success: true, filePath: convertedPath }
    } catch (err: any) {
      console.error('[IPC] Failed to convert to NLE Ready:', err)
      return { success: false, error: err.message || 'Conversion failed' }
    }
  })

  // Settings
  ipcMain.handle('settings:get', () => {
    return loadSettings()
  })

  ipcMain.handle('settings:set', (_, partialSettings) => {
    const updated = saveSettings(partialSettings)
    if (typeof partialSettings.clipboardWatcher === 'boolean') {
      setupClipboardWatcher(mainWindow, partialSettings.clipboardWatcher)
    }
    return updated
  })

  // Zoom control
  ipcMain.handle('zoom:set', (_, factor: number) => {
    const clamped = Math.max(0.7, Math.min(1.6, factor))
    mainWindow.webContents.setZoomFactor(clamped)
    saveSettings({ zoomFactor: clamped })
    return clamped
  })

  ipcMain.handle('zoom:get', () => {
    return mainWindow.webContents.getZoomFactor()
  })

  // History
  ipcMain.handle('history:get', () => {
    return loadHistory()
  })

  ipcMain.handle('history:remove', (_, id: string) => {
    return removeHistoryEntry(id)
  })

  ipcMain.handle('history:clear', () => {
    return clearHistory()
  })

  // Visual Asset Vault (Swipe File)
  ipcMain.handle('vault:get', () => {
    return loadVault()
  })

  ipcMain.handle('vault:add', (_, item: VaultItem) => {
    return addVaultItem(item)
  })

  ipcMain.handle('vault:update', (_, id: string, updates: Partial<VaultItem>) => {
    return updateVaultItem(id, updates)
  })

  ipcMain.handle('vault:remove', (_, id: string) => {
    return removeVaultItem(id)
  })

  ipcMain.handle('vault:addTag', (_, id: string, tag: string) => {
    return addTagToVaultItem(id, tag)
  })

  ipcMain.handle('vault:removeTag', (_, id: string, tag: string) => {
    return removeTagFromVaultItem(id, tag)
  })

  // On-Demand Local Whisper AI
  ipcMain.handle('whisper:getStatus', () => {
    return getWhisperStatus()
  })

  ipcMain.handle('whisper:download', async (_, modelSize: WhisperModelSize) => {
    return await downloadWhisper(modelSize, (status) => {
      if (!mainWindow.isDestroyed()) {
        mainWindow.webContents.send('whisper:statusUpdate', status)
        mainWindow.webContents.send('whisper:installProgress', status)
      }
    })
  })

  ipcMain.handle('whisper:install', async (_, modelSize: WhisperModelSize) => {
    return await downloadWhisper(modelSize, (status) => {
      if (!mainWindow.isDestroyed()) {
        mainWindow.webContents.send('whisper:statusUpdate', status)
        mainWindow.webContents.send('whisper:installProgress', status)
      }
    })
  })

  ipcMain.handle('whisper:delete', () => {
    return deleteWhisperFiles()
  })

  ipcMain.handle('whisper:uninstall', () => {
    return deleteWhisperFiles()
  })

  ipcMain.handle('whisper:transcribe', async (_, sourceUrlOrPath: string, title?: string, modelSize: WhisperModelSize = 'base') => {
    return await transcribeWithWhisper(sourceUrlOrPath, title, modelSize)
  })

  // Grab pristine frame PNG from video
  ipcMain.handle(
    'frame:grab',
    async (
      _,
      videoPathOrUrl: string,
      timestampSeconds: number,
      title?: string,
      destination?: { folder: string; prefix: string },
      canvasFallbackDataUrl?: string
    ) => {
      const categoryDirs = ensureAllCategoryDirs()
      const sanitizedTitle = (title || 'Media')
        .replace(/[\\/:*?"<>|]/g, '_')
        .replace(/\s+/g, '_')
        .slice(0, 60)

      const minutes = Math.floor(timestampSeconds / 60)
        .toString()
        .padStart(2, '0')
      const seconds = Math.floor(timestampSeconds % 60)
        .toString()
        .padStart(2, '0')
      const timeStr = `${minutes}-${seconds}`

      const prefix = destination?.prefix || ''
      const filename = `${prefix}${sanitizedTitle}_frame_${timeStr}.png`
      const targetFolder = destination?.folder && existsSync(destination.folder)
        ? destination.folder
        : categoryDirs.video
      const destPath = join(targetFolder, filename)

      let savedPath: string | null = null
      try {
        savedPath = await grabFrameAtTime(videoPathOrUrl, timestampSeconds, destPath)
      } catch (err) {
        console.warn(`[frame:grab] FFmpeg frame grab failed, checking canvas fallback...`, err)
      }

      const isFfmpegOk = Boolean(savedPath && existsSync(savedPath) && statSync(savedPath).size > 1024)

      // Fallback: If FFmpeg failed or produced empty file, save from offscreen canvas data URL
      if (!isFfmpegOk && canvasFallbackDataUrl && canvasFallbackDataUrl.startsWith('data:image/')) {
        try {
          console.log(`[frame:grab] Saving offscreen canvas frame fallback to ${destPath}...`)
          const base64Data = canvasFallbackDataUrl.replace(/^data:image\/\w+;base64,/, '')
          writeFileSync(destPath, Buffer.from(base64Data, 'base64'))
          if (existsSync(destPath) && statSync(destPath).size > 1024) {
            savedPath = destPath
          }
        } catch (e) {
          console.error('[frame:grab] Failed to save canvas fallback:', e)
        }
      }

      if (savedPath && existsSync(savedPath) && statSync(savedPath).size > 1024) {
        const previewUrl = `snipr-media://media/?path=${encodeURIComponent(savedPath)}`
        let dataUrl = canvasFallbackDataUrl || ''
        if (!dataUrl) {
          try {
            dataUrl = `data:image/png;base64,${readFileSync(savedPath).toString('base64')}`
          } catch (_) {}
        }

        const dims = inspectImageFile(savedPath)
        const aspectRatio = dims.aspectRatio || '16:9'
        const resolution = dims.width && dims.height ? `${dims.width}x${dims.height}` : 'PNG'

        // Index frame into Vault
        try {
          addVaultItem({
            id: `frame-${Date.now()}`,
            title: `${title || 'Media'} Frame @ ${minutes}:${seconds}`,
            sourceUrl: videoPathOrUrl,
            platform: 'Styleframe',
            filePath: savedPath,
            thumbnailPath: previewUrl,
            duration: 0,
            durationFormatted: `${minutes}:${seconds}`,
            resolution,
            aspectRatio,
            width: dims.width,
            height: dims.height,
            type: 'styleframes',
            tags: ['Frame Grab', 'Styleframe', aspectRatio, ...(aspectRatio === '9:16' ? ['Vertical'] : [])],
            createdAt: Date.now()
          })

          addHistoryEntry({
            id: `frame-${Date.now()}`,
            title: `${title || 'Media'} Frame @ ${minutes}:${seconds}`,
            channel: 'Snipr Frame Grab',
            thumbnail: previewUrl,
            thumbnailPath: savedPath,
            sourceUrl: videoPathOrUrl,
            mode: 'styleframes',
            aspectRatio,
            width: dims.width,
            height: dims.height,
            resolution,
            outputPath: savedPath,
            timestamp: Date.now()
          })
        } catch (_) {}

        return { filePath: savedPath, filename, previewUrl, dataUrl, aspectRatio, width: dims.width, height: dims.height }
      }
      return null
    }
  )

  // Engine Version & Engine Update
  ipcMain.handle('engine:getVersion', async () => {
    return await getEngineVersion()
  })

  ipcMain.handle('engine:update', async () => {
    return await updateEngine((status) => {
      if (!mainWindow.isDestroyed()) {
        mainWindow.webContents.send('engine:updateStatus', status)
      }
    })
  })

  // Media Metadata
  ipcMain.handle('media:fetchMetadata', async (_, url: string, cookiesBrowser?: BrowserCookieType) => {
    return await fetchMetadata(url, cookiesBrowser)
  })

  // Media Download - Automatically routes into universal category folder
  ipcMain.handle('media:startDownload', (_, req: DownloadRequest) => {
    const targetDir = req.destination?.folder || req.outputDir || getCategoryDownloadDir(req.mode)
    console.log(`[IPC] Starting download for ${req.itemId} into target dir: ${targetDir}`)

    startDownload({ ...req, outputDir: targetDir }, (progress) => {
      if (!mainWindow.isDestroyed()) {
        mainWindow.webContents.send('media:downloadProgress', progress)
      }
    })
  })

  ipcMain.handle('media:cancelDownload', (_, itemId: string) => {
    return cancelDownload(itemId)
  })

  // Transcript (Platform captions) - Just fetch for preview, never auto-save to Vault/History
  ipcMain.handle('transcript:fetch', async (_, url: string, videoTitle?: string, cookiesBrowser?: BrowserCookieType) => {
    return await fetchTranscript(url, videoTitle, cookiesBrowser)
  })

  // Save transcript directly into Transcripts category folder or via dialog
  ipcMain.handle('transcript:save', async (_, { defaultFilename, text, title, sourceUrl }: { defaultFilename: string; text: string; title?: string; sourceUrl?: string }) => {
    const transcriptsDir = getCategoryDownloadDir('transcript')
    const sanitizedName = (defaultFilename || 'transcript.txt').replace(/[\\/:*?"<>|]/g, '_')
    const defaultFullPath = join(transcriptsDir, sanitizedName)

    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Save Transcript / Lyrics',
      defaultPath: defaultFullPath,
      filters: [
        { name: 'All Supported Formats', extensions: ['srt', 'txt', 'md'] },
        { name: 'Subtitles (.srt)', extensions: ['srt'] },
        { name: 'Text Documents (.txt)', extensions: ['txt'] },
        { name: 'Markdown (.md)', extensions: ['md'] }
      ]
    })

    if (!result.canceled && result.filePath) {
      writeFileSync(result.filePath, text, 'utf-8')
      try {
        const id = `trans-file-${Date.now()}`
        const rawExt = extname(result.filePath).replace('.', '').toUpperCase()
        const formatLabel = rawExt === 'SRT' ? 'SRT' : rawExt === 'MD' ? 'MD' : 'TXT'
        const baseNameNoExt = basename(result.filePath, extname(result.filePath))
        const itemTitle = title || baseNameNoExt || 'Transcript'
        const tags = ['Transcript', formatLabel, ...(formatLabel === 'SRT' ? ['Subtitles'] : formatLabel === 'MD' ? ['Markdown'] : ['Text File'])]

        addVaultItem({
          id,
          title: itemTitle,
          sourceUrl: sourceUrl || '',
          platform: 'Transcript',
          filePath: result.filePath,
          thumbnailPath: '',
          duration: 0,
          durationFormatted: '',
          resolution: formatLabel,
          aspectRatio: '16:9',
          type: 'transcript',
          tags,
          transcriptText: text,
          createdAt: Date.now()
        })
        addHistoryEntry({
          id,
          title: itemTitle,
          channel: 'Transcript Export',
          thumbnail: '',
          thumbnailPath: '',
          sourceUrl: sourceUrl || '',
          mode: 'transcript',
          resolution: formatLabel,
          outputPath: result.filePath,
          timestamp: Date.now()
        })
        if (!mainWindow.isDestroyed()) {
          mainWindow.webContents.send('library:updated')
        }
      } catch (_) {}
      return result.filePath
    }
    return null
  })

  // Quick 1-click save to Transcripts folder without dialog prompt
  ipcMain.handle('transcript:quickSave', (_, { filename, text, title, sourceUrl }: { filename: string; text: string; title?: string; sourceUrl?: string }) => {
    const transcriptsDir = getCategoryDownloadDir('transcript')
    const sanitizedName = (filename || 'transcript.txt').replace(/[\\/:*?"<>|]/g, '_')
    const fullPath = join(transcriptsDir, sanitizedName)
    writeFileSync(fullPath, text, 'utf-8')
    try {
      const id = `trans-file-${Date.now()}`
      const rawExt = extname(fullPath).replace('.', '').toUpperCase()
      const formatLabel = rawExt === 'SRT' ? 'SRT' : rawExt === 'MD' ? 'MD' : 'TXT'
      const baseNameNoExt = basename(fullPath, extname(fullPath))
      const itemTitle = title || baseNameNoExt || 'Transcript'
      const tags = ['Transcript', formatLabel, ...(formatLabel === 'SRT' ? ['Subtitles'] : formatLabel === 'MD' ? ['Markdown'] : ['Text File'])]

      addVaultItem({
        id,
        title: itemTitle,
        sourceUrl: sourceUrl || '',
        platform: 'Transcript',
        filePath: fullPath,
        thumbnailPath: '',
        duration: 0,
        durationFormatted: '',
        resolution: formatLabel,
        aspectRatio: '16:9',
        type: 'transcript',
        tags,
        transcriptText: text,
        createdAt: Date.now()
      })
      addHistoryEntry({
        id,
        title: itemTitle,
        channel: 'Transcript Export',
        thumbnail: '',
        thumbnailPath: '',
        sourceUrl: sourceUrl || '',
        mode: 'transcript',
        resolution: formatLabel,
        outputPath: fullPath,
        timestamp: Date.now()
      })
      if (!mainWindow.isDestroyed()) {
        mainWindow.webContents.send('library:updated')
      }
    } catch (_) {}
    return fullPath
  })

  // 16x Multi-Segment Aria2 General File Downloader
  ipcMain.handle('files:get', () => {
    return getFileDownloads()
  })

  ipcMain.handle('files:add', async (_, req: FileDownloadRequest) => {
    return await addFileDownload(req)
  })

  ipcMain.handle('files:pause', async (_, id: string) => {
    return await pauseFileDownload(id)
  })

  ipcMain.handle('files:resume', async (_, id: string) => {
    return await resumeFileDownload(id)
  })

  ipcMain.handle('files:cancel', async (_, id: string, deleteFile?: boolean) => {
    return await cancelFileDownload(id, deleteFile)
  })

  ipcMain.handle('files:refreshUrl', async (_, id: string, newUrl: string) => {
    return await refreshFileDownloadUrl(id, newUrl)
  })

  ipcMain.handle('files:clearCompleted', () => {
    return clearCompletedFileDownloads()
  })

  ipcMain.handle('files:addMirror', async (_, id: string, mirrorUrl: string) => {
    return await addDownloadMirror(id, mirrorUrl)
  })

  ipcMain.handle('files:getTorrentFiles', async (_, id: string) => {
    return await getTorrentFiles(id)
  })

  ipcMain.handle('files:selectTorrentFiles', async (_, id: string, selectedIndices: number[]) => {
    return await selectTorrentFiles(id, selectedIndices)
  })

  ipcMain.handle('files:addTorrentFile', async (_, torrentData: string, filename?: string) => {
    if (existsSync(torrentData)) {
      return await addFileDownload({ url: '', torrentFilePath: torrentData, filename })
    } else {
      return await addFileDownload({ url: '', torrentBase64: torrentData, filename })
    }
  })

  ipcMain.handle('files:pickTorrentFile', async () => {
    const activeWin = mainWindow || BrowserWindow.getFocusedWindow()
    const result = await dialog.showOpenDialog(activeWin || undefined as any, {
      title: 'Select BitTorrent (.torrent) File',
      filters: [{ name: 'BitTorrent Files', extensions: ['torrent'] }],
      properties: ['openFile']
    })
    if (result.canceled || result.filePaths.length === 0) return null
    const filePath = result.filePaths[0]
    const filename = basename(filePath)
    const base64Data = readFileSync(filePath).toString('base64')
    return await addFileDownload({
      url: '',
      torrentFilePath: filePath,
      torrentBase64: base64Data,
      filename
    })
  })

  // Browsers & Companion Extension Installer
  ipcMain.handle('browsers:detect', () => {
    return detectInstalledBrowsers()
  })

  ipcMain.handle('browsers:installExtension', (_, browserId: string) => {
    return launchBrowserExtensionInstaller(browserId)
  })

  ipcMain.handle('browsers:getExtensionPath', () => {
    return getExportedExtensionPath()
  })

  // Live Video Preview Stream URL
  ipcMain.handle('media:getStreamUrl', async (_, url: string) => {
    return resolveVideoStreamUrl(url)
  })

  // Styleframes Deck Saving
  ipcMain.handle(
    'media:saveSelectedStyleframes',
    async (_, frames: any[], destinationFolder: string, title?: string, saveToVault?: boolean) => {
      return saveSelectedStyleframes(frames, destinationFolder, title, saveToVault)
    }
  )

  // Speed Limiter & Gaming Auto-Throttle
  ipcMain.handle('speedLimit:set', async (_, mbps: number) => {
    await setGlobalDownloadSpeedLimit(mbps)
    saveSettings({ speedLimitEnabled: mbps > 0, speedLimitMBps: mbps })
    return true
  })

  ipcMain.handle('speedLimit:get', () => {
    return getGlobalDownloadSpeedLimit()
  })

  ipcMain.handle('speedLimit:toggleAutoThrottle', (_, enabled: boolean) => {
    saveSettings({ gamingAutoThrottleEnabled: enabled })
    syncAutoThrottleTimer()
    return true
  })

  // Scheduler & Auto Sleep / Shutdown
  ipcMain.handle('scheduler:get', () => {
    return loadScheduleSettings()
  })

  ipcMain.handle('scheduler:set', (_, settings: Partial<ScheduleSettings>) => {
    return saveScheduleSettings(settings)
  })

  ipcMain.handle('scheduler:abortShutdown', () => {
    abortShutdown()
    return true
  })

  // Smart Rules Automation Engine
  ipcMain.handle('smartRules:get', () => {
    return loadSmartRules()
  })

  ipcMain.handle('smartRules:set', (_, rules: SmartRule[]) => {
    return saveSmartRules(rules)
  })

  ipcMain.handle('smartRules:getLogs', () => {
    return loadSmartRuleLogs()
  })

  // Remote Archive X-Ray
  ipcMain.handle('zipXray:inspect', async (_, url: string, headers?: any) => {
    return inspectRemoteZip(url, headers)
  })

  ipcMain.handle('zipXray:extract', async (_, url: string, entry: any, outputDir: string, headers?: any) => {
    return extractSingleFileFromRemoteZip(url, entry, outputDir, headers)
  })

  // Visual AI Search in Vault
  ipcMain.handle('vault:searchVisual', (_, query: string) => {
    return searchVaultByVisualQuery(query)
  })

  // Standalone IDM-Style Download Progress Popup Handlers
  registerDownloadPopupHandlers()
}
