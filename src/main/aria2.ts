import { app, BrowserWindow } from 'electron'
import { spawn, ChildProcess } from 'child_process'
import { join, extname, basename } from 'path'
import { tmpdir } from 'os'
import { existsSync, readFileSync, writeFileSync, mkdirSync, unlinkSync, statSync, openSync, readSync, closeSync } from 'fs'
import { randomBytes } from 'crypto'
import http from 'http'
import { getAria2cPath } from './binaries'
import { FileDownloadItem, FileDownloadRequest, FileCategory, TorrentFileItem } from '../shared/types'
import { detectFileCategory } from '../shared/fileFormats'
import { getCategoryDownloadDir, getCategoryTargetFolder } from './settings'
import { updatePopupForFileItem } from './download-popup'
import { addBrowserBypass } from './browser-bypass'
import { triggerSmartRules } from './smart-rules'
import { checkQueueCompletionAndTriggerAction } from './scheduler'
import { addHistoryEntry } from './history'
import { addVaultItem } from './vault'
import { probeVideoMetadata, ensureLocalThumbnail } from './ffmpeg-studio'
import { AspectRatio } from '../shared/types'

let ariaProcess: ChildProcess | null = null
let rpcPort = 6800
let rpcSecret = randomBytes(16).toString('hex')
let isShuttingDown = false
let pollTimer: NodeJS.Timeout | null = null
let items: FileDownloadItem[] = []
let mainWindowRef: BrowserWindow | null = null
const curlProcesses = new Map<string, { proc: ChildProcess; timer: NodeJS.Timeout }>()
const pausedProcessIds = new Set<string>()

function getStorePath(): string {
  return join(app.getPath('userData'), 'file-downloads.json')
}

function loadSavedItems(): FileDownloadItem[] {
  try {
    const p = getStorePath()
    if (existsSync(p)) {
      const data = JSON.parse(readFileSync(p, 'utf-8'))
      if (Array.isArray(data)) {
        let hadFix = false
        const loaded = data.map((item) => {
          const isSslError =
            item.error &&
            (item.error.includes('80090302') ||
              item.error.includes('SSL/TLS') ||
              item.error.includes('handshake failure'))

          if (isSslError) {
            hadFix = true
            return {
              ...item,
              gid: '',
              status: 'paused' as const,
              error: undefined,
              speed: 0,
              speedFormatted: '0 B/s',
              useCurlFallback: true
            }
          }

          const isRangeError =
            item.error &&
            (item.error.includes('byte ranges') ||
              item.error.includes('Cannot resume') ||
              item.error.includes('(33)'))

          if (isRangeError) {
            hadFix = true
            return {
              ...item,
              gid: '',
              status: 'paused' as const,
              error: undefined,
              rangeNotSupported: true,
              speed: 0,
              speedFormatted: '0 B/s',
              useCurlFallback: true
            }
          }

          return {
            ...item,
            gid: item.isTorrent ? item.gid : '',
            status: item.status === 'downloading' ? ('paused' as const) : item.status,
            speed: 0,
            speedFormatted: '0 B/s'
          }
        })

        if (hadFix) {
          try {
            writeFileSync(p, JSON.stringify(loaded, null, 2), 'utf-8')
          } catch (_) { }
        }
        return loaded
      }
    }
  } catch (err) {
    console.warn('[Aria2] Error loading saved file downloads:', err)
  }
  return []
}

export function broadcastFilesUpdated(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('files:updated', items)
    }
  }
}

function persistItems(): void {
  try {
    const p = getStorePath()
    writeFileSync(p, JSON.stringify(items, null, 2), 'utf-8')
    broadcastFilesUpdated()
  } catch (err) {
    console.warn('[Aria2] Error saving file downloads:', err)
  }
}

/**
 * Automatically index completed extension / grabber file downloads into History & Vault.
 */
async function indexCompletedFileToHistoryAndVault(item: FileDownloadItem): Promise<void> {
  try {
    const ext = extname(item.filename).toLowerCase()
    const isArchive = ['.zip', '.rar', '.7z', '.tar', '.gz', '.iso', '.bz2', '.xz'].includes(ext)
    const isVideo = ['.mp4', '.mkv', '.webm', '.mov', '.avi', '.m4v'].includes(ext)
    const isAudio = ['.mp3', '.wav', '.flac', '.m4a', '.aac', '.ogg'].includes(ext)

    const vaultType: 'archive' | 'video' | 'audio' | 'file' = isArchive
      ? 'archive'
      : isVideo
      ? 'video'
      : isAudio
      ? 'audio'
      : 'file'

    const historyMode = isArchive ? 'archive' : isVideo ? 'video' : isAudio ? 'audio' : 'file'

    const tagExt = ext.replace('.', '').toUpperCase() || 'FILE'
    const defaultTags = ['Extension', isArchive ? 'ZIP' : isVideo ? 'Video' : isAudio ? 'Audio' : 'File']
    if (tagExt && !defaultTags.includes(tagExt)) defaultTags.push(tagExt)

    let detectedAspect: AspectRatio = '16:9'
    let detectedRes = item.fileSizeFormatted || 'File'
    let detectedDur = 0
    let detectedW = 0
    let detectedH = 0
    let thumbProtocol = ''
    let thumbLocal = ''

    if (isVideo && item.outputPath && existsSync(item.outputPath)) {
      const probe = await probeVideoMetadata(item.outputPath)
      if (probe.aspectRatio) detectedAspect = probe.aspectRatio
      if (probe.resolution) detectedRes = probe.resolution
      if (probe.duration) detectedDur = probe.duration
      detectedW = probe.width
      detectedH = probe.height

      const thumbRes = await ensureLocalThumbnail({
        id: item.id,
        videoPath: item.outputPath
      })
      if (thumbRes.protocolUrl) thumbProtocol = thumbRes.protocolUrl
      if (thumbRes.thumbnailPath) thumbLocal = thumbRes.thumbnailPath

      defaultTags.push(detectedAspect)
      if (detectedAspect === '9:16') defaultTags.push('Vertical')
      if (detectedAspect === '4:5') defaultTags.push('Vertical', 'Portrait')
      if (detectedAspect === '1:1') defaultTags.push('Square')
      if (detectedAspect === '16:9') defaultTags.push('Landscape')
    }

    addHistoryEntry({
      id: item.id,
      title: item.filename,
      channel: 'Browser Extension',
      thumbnail: thumbProtocol,
      thumbnailPath: thumbLocal,
      sourceUrl: item.url,
      mode: historyMode as any,
      quality: detectedRes as any,
      aspectRatio: detectedAspect,
      resolution: detectedRes,
      width: detectedW,
      height: detectedH,
      duration: detectedDur,
      durationFormatted: detectedDur > 0 ? `${Math.floor(detectedDur / 60)}:${Math.floor(detectedDur % 60).toString().padStart(2, '0')}` : '',
      outputPath: item.outputPath,
      fileSize: item.fileSizeFormatted,
      timestamp: item.completedAt || Date.now()
    })

    addVaultItem({
      id: item.id,
      title: item.filename,
      channel: 'Browser Extension',
      sourceUrl: item.url,
      platform: 'Extension',
      filePath: item.outputPath,
      thumbnailPath: thumbProtocol,
      duration: detectedDur,
      durationFormatted: detectedDur > 0 ? `${Math.floor(detectedDur / 60)}:${Math.floor(detectedDur % 60).toString().padStart(2, '0')}` : '',
      resolution: detectedRes,
      aspectRatio: detectedAspect,
      width: detectedW,
      height: detectedH,
      type: vaultType as any,
      tags: defaultTags,
      fileSizeFormatted: item.fileSizeFormatted,
      createdAt: item.completedAt || Date.now()
    })

    console.log(`[Aria2] Indexed extension file "${item.filename}" into History & Vault (${vaultType}, aspect: ${detectedAspect})`)

    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send('library:updated')
      }
    }
  } catch (err) {
    console.warn('[Aria2] Error indexing completed file to History & Vault:', err)
  }
}

export function recordCompletedFile(req: {
  url: string
  filename: string
  fileSize: number
  outputPath: string
  category?: 'archives' | 'programs' | 'documents' | 'media' | 'other'
}): FileDownloadItem {
  const id = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const category = req.category || detectFileCategory(req.filename)
  const item: FileDownloadItem = {
    id,
    url: req.url,
    filename: req.filename,
    fileSize: req.fileSize,
    fileSizeFormatted: formatBytes(req.fileSize),
    downloaded: req.fileSize,
    downloadedFormatted: formatBytes(req.fileSize),
    progress: 100,
    speed: 0,
    speedFormatted: 'Finished',
    eta: '--',
    status: 'completed',
    category,
    outputPath: req.outputPath,
    chunks: new Array(16).fill(1),
    numChunks: 16,
    completedAt: Date.now(),
    createdAt: Date.now()
  }
  items.unshift(item)
  persistItems()
  indexCompletedFileToHistoryAndVault(item)
  return item
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0 || isNaN(bytes)) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`
}

// Centralized file category and subfolder detection imported from shared/fileFormats and settings

/**
 * Parses aria2 bitfield into 16 chunk progress buckets (values between 0.0 and 1.0)
 */
export function compute16Chunks(bitfieldHex: string | undefined, numPieces: number, progressPct: number): number[] {
  if (!bitfieldHex || numPieces <= 0) {
    const chunks = new Array(16).fill(0)
    const filledPieces = (progressPct / 100) * 16
    for (let i = 0; i < 16; i++) {
      if (i + 1 <= filledPieces) {
        chunks[i] = 1.0
      } else if (i < filledPieces) {
        chunks[i] = Math.round((filledPieces - i) * 100) / 100
      } else {
        chunks[i] = 0.0
      }
    }
    return chunks
  }

  const pieces: boolean[] = []
  for (let i = 0; i < bitfieldHex.length; i++) {
    const val = parseInt(bitfieldHex[i], 16)
    for (let b = 3; b >= 0; b--) {
      if (pieces.length < numPieces) {
        pieces.push(Boolean((val >> b) & 1))
      }
    }
  }

  const chunks = new Array(16).fill(0)
  const piecePerChunk = numPieces / 16
  for (let c = 0; c < 16; c++) {
    const startIdx = Math.floor(c * piecePerChunk)
    const endIdx = Math.min(pieces.length, Math.floor((c + 1) * piecePerChunk))
    if (endIdx > startIdx) {
      let count = 0
      for (let p = startIdx; p < endIdx; p++) {
        if (pieces[p]) count++
      }
      chunks[c] = Math.round((count / (endIdx - startIdx)) * 100) / 100
    } else {
      chunks[c] = pieces[startIdx] ? 1.0 : 0.0
    }
  }
  return chunks
}

/**
 * Raw Aria2 JSON-RPC call
 */
export async function callAria2Rpc<T = any>(method: string, params: any[] = []): Promise<T> {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      jsonrpc: '2.0',
      id: `snipr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      method,
      params: [`token:${rpcSecret}`, ...params]
    })

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: rpcPort,
        path: '/jsonrpc',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload)
        },
        timeout: 4000
      },
      (res) => {
        let data = ''
        res.on('data', (chunk) => (data += chunk))
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data)
            if (parsed.error) {
              reject(new Error(parsed.error.message || `Aria2 error ${parsed.error.code}`))
            } else {
              resolve(parsed.result as T)
            }
          } catch (e) {
            reject(new Error(`Failed to parse aria2 response: ${data}`))
          }
        })
      }
    )

    req.on('error', (err) => reject(err))
    req.on('timeout', () => {
      req.destroy()
      reject(new Error('Aria2 RPC timeout'))
    })
    req.write(payload)
    req.end()
  })
}

/**
 * Launches aria2c daemon with 16 connections & RPC server
 */
export async function startAria2Daemon(window?: BrowserWindow): Promise<boolean> {
  if (window) mainWindowRef = window
  if (ariaProcess && !ariaProcess.killed) return true

  const ariaExe = getAria2cPath()
  if (!existsSync(ariaExe)) {
    console.error('[Aria2] aria2c.exe not found at:', ariaExe)
    return false
  }

  items = loadSavedItems()

  const defaultDir = app.getPath('downloads')
  const args = [
    '--enable-rpc=true',
    `--rpc-listen-port=${rpcPort}`,
    '--rpc-listen-all=false',
    `--rpc-secret=${rpcSecret}`,
    '--rpc-allow-origin-all=true',
    '--continue=true',
    '--max-connection-per-server=16',
    '--split=16',
    '--min-split-size=1M',
    '--max-redirect=50',
    '--max-tries=0',
    '--retry-wait=3',
    '--auto-file-renaming=true',
    '--check-certificate=false',
    '--max-file-not-found=0',
    '--enable-dht=true',
    '--dht-listen-port=6881',
    '--enable-peer-exchange=true',
    '--bt-enable-lpd=true',
    '--bt-save-metadata=true',
    '--bt-load-saved-metadata=true',
    '--seed-time=0',
    '--bt-max-peers=55',
    '--bt-tracker-connect-timeout=15',
    '--bt-tracker-timeout=15',
    '--rpc-save-upload-metadata=true',
    `--dir=${defaultDir}`
  ]

  console.log('[Aria2] Spawning aria2c daemon on port:', rpcPort)
  try {
    ariaProcess = spawn(ariaExe, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })

    ariaProcess.stdout?.on('data', (d) => {
      // console.log('[Aria2 OUT]:', d.toString().trim())
    })

    ariaProcess.stderr?.on('data', (d) => {
      const msg = d.toString().trim()
      if (msg) console.log('[Aria2 LOG]:', msg)
    })

    ariaProcess.on('close', (code) => {
      console.log('[Aria2] Process exited with code:', code)
      ariaProcess = null
      if (!isShuttingDown) {
        // Auto-restart after 2s if exited unexpectedly
        setTimeout(() => startAria2Daemon(mainWindowRef || undefined), 2000)
      }
    })

    // Wait a brief moment for RPC to bind
    await new Promise((r) => setTimeout(r, 600))
    startPolling()
    return true
  } catch (err) {
    console.error('[Aria2] Failed to spawn aria2c:', err)
    return false
  }
}

export function stopAria2Daemon(): void {
  isShuttingDown = true
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
  if (ariaProcess && !ariaProcess.killed) {
    try {
      ariaProcess.kill()
    } catch (_) { }
    ariaProcess = null
  }
  persistItems()
}

/**
 * Periodically polls active and waiting tasks to update speed, eta, chunks, and status
 */
function startPolling(): void {
  if (pollTimer) clearInterval(pollTimer)

  pollTimer = setInterval(async () => {
    const hasActiveOrDownloading = items.some((i) => i.status === 'downloading' || i.status === 'queued')
    if (!hasActiveOrDownloading && !ariaProcess) return

    try {
      // Query tellActive
      const activeList: any[] = await callAria2Rpc('aria2.tellActive').catch(() => [])
      const waitingList: any[] = await callAria2Rpc('aria2.tellWaiting', [0, 50]).catch(() => [])
      const stoppedList: any[] = await callAria2Rpc('aria2.tellStopped', [0, 50]).catch(() => [])

      const allAria = [...activeList, ...waitingList, ...stoppedList]

      let hasChanges = false

      for (const item of items) {
        if (!item.gid) continue

        const ariaStatus = allAria.find((a) => a.gid === item.gid)
        if (!ariaStatus) continue

        const total = parseInt(ariaStatus.totalLength || '0', 10)
        const completed = parseInt(ariaStatus.completedLength || '0', 10)
        const speed = parseInt(ariaStatus.downloadSpeed || '0', 10)
        const numPieces = parseInt(ariaStatus.numPieces || '0', 10)
        const bitfield = ariaStatus.bitfield

        const progress = total > 0 ? Math.min(100, Math.round((completed / total) * 1000) / 10) : 0
        const speedFormatted = `${formatBytes(speed)}/s`
        const downloadedFormatted = formatBytes(completed)
        const fileSizeFormatted = formatBytes(total || item.fileSize)

        let eta = '--'
        if (speed > 0 && total > completed) {
          const remainingSec = Math.round((total - completed) / speed)
          if (remainingSec < 60) eta = `${remainingSec}s`
          else if (remainingSec < 3600) eta = `${Math.floor(remainingSec / 60)}m ${remainingSec % 60}s`
          else eta = `${Math.floor(remainingSec / 3600)}h ${Math.floor((remainingSec % 3600) / 60)}m`
        }

        const chunks = compute16Chunks(bitfield, numPieces, progress)

        let resolvedFile = item.outputPath
        if (ariaStatus.files && ariaStatus.files.length > 0 && ariaStatus.files[0].path) {
          resolvedFile = ariaStatus.files[0].path
        }

        const isTorrent = Boolean(ariaStatus.bittorrent)
        const numSeeders = parseInt(ariaStatus.numSeeders || '0', 10)
        const connections = parseInt(ariaStatus.connections || '0', 10)
        let torrentFiles = item.torrentFiles

        if (isTorrent && ariaStatus.files && ariaStatus.files.length > 0) {
          torrentFiles = ariaStatus.files.map((f: any, idx: number) => ({
            index: parseInt(f.index || String(idx + 1), 10),
            path: f.path || `File ${idx + 1}`,
            length: parseInt(f.length || '0', 10),
            lengthFormatted: formatBytes(parseInt(f.length || '0', 10)),
            selected: f.selected === 'true'
          }))
          if (ariaStatus.bittorrent?.info?.name) {
            item.filename = ariaStatus.bittorrent.info.name
          }
        }

        let newStatus = item.status
        if (ariaStatus.status === 'active') newStatus = 'downloading'
        else if (ariaStatus.status === 'waiting') newStatus = 'queued'
        else if (ariaStatus.status === 'paused') newStatus = 'paused'
        else if (ariaStatus.status === 'complete') newStatus = 'completed'
        else if (ariaStatus.status === 'error') newStatus = 'error'

        const changed =
          item.progress !== progress ||
          item.speed !== speed ||
          item.status !== newStatus ||
          item.downloaded !== completed ||
          item.numSeeders !== numSeeders ||
          item.connections !== connections

        if (changed) {
          hasChanges = true
          item.progress = progress
          item.downloaded = completed
          item.downloadedFormatted = downloadedFormatted
          item.fileSize = total || item.fileSize
          item.fileSizeFormatted = fileSizeFormatted
          item.speed = speed
          item.speedFormatted = speedFormatted
          item.eta = eta
          item.chunks = chunks
          item.status = newStatus
          item.isTorrent = isTorrent
          item.numSeeders = numSeeders
          item.connections = connections
          if (torrentFiles) item.torrentFiles = torrentFiles
          if (resolvedFile) item.outputPath = resolvedFile
          if (newStatus === 'completed' && !item.completedAt) {
            item.completedAt = Date.now()

            // HTML Guard: Inspect if finished archive/binary is an HTML login/error page
            if (resolvedFile && existsSync(resolvedFile)) {
              const ext = extname(resolvedFile).toLowerCase()
              const isArchive = [
                '.zip',
                '.rar',
                '.7z',
                '.tar',
                '.gz',
                '.iso',
                '.exe',
                '.msi',
                '.mp4'
              ].includes(ext)
              if (isArchive) {
                try {
                  const stat = statSync(resolvedFile)
                  if (stat.size < 50 * 1024) {
                    const fd = openSync(resolvedFile, 'r')
                    const buf = Buffer.alloc(512)
                    const bytesRead = readSync(fd, buf, 0, 512, 0)
                    closeSync(fd)
                    const snippet = buf.toString('utf-8', 0, bytesRead).toLowerCase()
                    if (
                      snippet.includes('<!doctype html') ||
                      snippet.includes('<html') ||
                      snippet.includes('<head') ||
                      snippet.includes('<body') ||
                      snippet.includes('403 forbidden') ||
                      snippet.includes('access denied')
                    ) {
                      console.warn(
                        `[HTML Guard] Corrupt download detected: ${resolvedFile} is an HTML page (${stat.size} bytes). Deleting corrupt file...`
                      )
                      try {
                        unlinkSync(resolvedFile)
                      } catch (_) { }
                      newStatus = 'error'
                      item.status = 'error'
                      item.isHtmlError = true
                      item.error = 'Server returned an HTML login or error page instead of the file.'
                    }
                  }
                } catch (_) { }
              }
            }
            if (!item.isHtmlError) {
              indexCompletedFileToHistoryAndVault(item)
              triggerSmartRules('file:completed', {
                targetFile: item.outputPath,
                url: item.url,
                filename: item.filename,
                fileExtension: extname(item.filename)
              }).catch(() => {})
              checkQueueCompletionAndTriggerAction()
            }
          }
          if (newStatus === 'error' && ariaStatus.errorMessage) {
            const errMsg = ariaStatus.errorMessage
            if (
              errMsg.includes('SSL/TLS') ||
              errMsg.includes('80090302') ||
              errMsg.includes('handshake failure') ||
              errMsg.toLowerCase().includes('redirect') ||
              errMsg.includes('count=') ||
              item.url.includes('drive.google.com') ||
              item.url.includes('googleusercontent.com')
            ) {
              console.warn(
                `[Aria2] WinTLS / redirect error on ${item.filename} (${errMsg}). Falling back to curl engine...`
              )
              callAria2Rpc('aria2.forceRemove', [item.gid]).catch(() => { })
              item.gid = ''
              item.status = 'downloading'
              item.error = undefined
              startCurlFallbackDownload(item)
              continue
            }
            item.error = ariaStatus.errorMessage
          }

          updatePopupForFileItem(item)
        }
      }

      if (hasChanges) {
        persistItems()
        if (mainWindowRef && !mainWindowRef.isDestroyed()) {
          mainWindowRef.webContents.send('files:updated', items)
        }
      }
    } catch (_) { }
  }, 600)
}

/**
 * Fallback download engine powered by Windows curl.exe
 * Seamlessly handles Cloudflare / Google Drive SSL renegotiation (WinTLS 80090302 bug)
 */
export function startCurlFallbackDownload(item: FileDownloadItem): void {
  if (curlProcesses.has(item.id)) return

  item.useCurlFallback = true
  item.status = 'downloading'
  item.error = undefined
  item.speedFormatted = 'Connecting (curl)...'

  const curlExe = existsSync('C:\\Windows\\System32\\curl.exe')
    ? 'C:\\Windows\\System32\\curl.exe'
    : 'curl.exe'

  try {
    mkdirSync(join(item.outputPath, '..'), { recursive: true })
  } catch (_) { }

  const args: string[] = [
    '-L',
    '--location-trusted',
    '--compressed',
    '-k',
    '-o',
    item.outputPath,
    '--no-progress-meter',
    '--silent',
    '--show-error',
    '--user-agent',
    item.userAgent ||
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
    '-H',
    'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
    '-H',
    'Accept-Language: en-US,en;q=0.9',
    '-H',
    'sec-ch-ua: "Chromium";v="130", "Google Chrome";v="130", "Not?A_Brand";v="99"',
    '-H',
    'sec-ch-ua-mobile: ?0',
    '-H',
    'sec-ch-ua-platform: "Windows"',
    '-H',
    'sec-fetch-dest: document',
    '-H',
    'sec-fetch-mode: navigate',
    '-H',
    'sec-fetch-site: same-origin',
    '-H',
    'sec-fetch-user: ?1',
    '-H',
    'upgrade-insecure-requests: 1'
  ]

  // Only pass continue (-C -) if this is an explicitly paused download with existing bytes > 0,
  // and the server has not rejected byte ranges!
  let existingBytes = 0
  if (existsSync(item.outputPath)) {
    try {
      existingBytes = statSync(item.outputPath).size
    } catch (_) { }
  }

  if (existingBytes > 0 && !item.rangeNotSupported) {
    args.push('-C', '-')
    item.downloaded = existingBytes
    item.downloadedFormatted = formatBytes(existingBytes)
    if (item.fileSize > 0) {
      item.progress = Math.min(99.9, Math.round((existingBytes / item.fileSize) * 1000) / 10)
    }
    console.log(`[CurlFallback] Resuming ${item.filename} from byte offset ${existingBytes} (-C -)`)
  } else if (!item.rangeNotSupported && existsSync(item.outputPath) && item.downloaded === 0 && existingBytes === 0) {
    // Fresh download starting: unlink any old 0-byte stale file
    try {
      unlinkSync(item.outputPath)
    } catch (_) { }
  }

  if (item.referer) {
    args.push('-e', item.referer)
  }

  let tempCookiePath = ''
  if (item.cookies) {
    args.push('-H', `Cookie: ${item.cookies}`)
    if (item.cookies.length > 250) {
      try {
        tempCookiePath = join(tmpdir(), `snipr_curl_cookies_${item.id}.txt`)
        let host = 'localhost'
        try {
          host = new URL(item.url).hostname
        } catch (_) { }
        const domain = host.startsWith('.') ? host : `.${host}`
        const lines = ['# Netscape HTTP Cookie File']
        item.cookies.split(';').forEach((part) => {
          const eq = part.indexOf('=')
          if (eq !== -1) {
            const k = part.slice(0, eq).trim()
            const v = part.slice(eq + 1).trim()
            if (k) {
              lines.push(`${domain}\tTRUE\t/\tFALSE\t2147483647\t${k}\t${v}`)
            }
          }
        })
        writeFileSync(tempCookiePath, lines.join('\n'), 'utf-8')
        args.push('-b', tempCookiePath)
      } catch (_) {
        args.push('-b', item.cookies)
      }
    } else {
      args.push('-b', item.cookies)
    }
  }

  args.push(item.url)

  console.log(`[CurlFallback] Starting download for ${item.filename} -> ${item.outputPath}`)

  let stderrBuffer = ''
  let lastBytes = existsSync(item.outputPath) ? statSync(item.outputPath).size : 0
  let lastTime = Date.now()

  let proc: ChildProcess
  try {
    proc = spawn(curlExe, args, { windowsHide: true })
  } catch (err: any) {
    console.error(`[CurlFallback] Failed to spawn curl:`, err)
    item.status = 'error'
    item.error = `Failed to start curl: ${err.message}`
    persistItems()
    if (mainWindowRef && !mainWindowRef.isDestroyed()) {
      mainWindowRef.webContents.send('files:updated', items)
    }
    return
  }

  proc.stderr?.on('data', (d) => {
    stderrBuffer += d.toString()
  })

  const timer = setInterval(() => {
    try {
      if (!existsSync(item.outputPath)) return
      const currentBytes = statSync(item.outputPath).size
      const now = Date.now()
      const dt = (now - lastTime) / 1000

      let speed = 0
      if (dt > 0) {
        speed = Math.max(0, Math.round((currentBytes - lastBytes) / dt))
      }
      lastBytes = currentBytes
      lastTime = now

      item.downloaded = currentBytes
      item.downloadedFormatted = formatBytes(currentBytes)
      item.speed = speed
      item.speedFormatted = `${formatBytes(speed)}/s`

      if (item.fileSize > 0) {
        item.progress = Math.min(100, Math.round((currentBytes / item.fileSize) * 1000) / 10)
        if (speed > 0 && item.fileSize > currentBytes) {
          const remainingSec = Math.round((item.fileSize - currentBytes) / speed)
          if (remainingSec < 60) item.eta = `${remainingSec}s`
          else if (remainingSec < 3600)
            item.eta = `${Math.floor(remainingSec / 60)}m ${remainingSec % 60}s`
          else item.eta = `${Math.floor(remainingSec / 3600)}h ${Math.floor((remainingSec % 3600) / 60)}m`
        }
      } else {
        item.eta = '--'
      }

      const chunkPct = (item.progress || 0) / 100
      item.chunks = Array.from({ length: 16 }, (_, idx) => {
        const start = idx / 16
        const end = (idx + 1) / 16
        if (chunkPct >= end) return 1
        if (chunkPct <= start) return 0
        return Math.round(((chunkPct - start) / (end - start)) * 10) / 10
      })

      if (mainWindowRef && !mainWindowRef.isDestroyed()) {
        mainWindowRef.webContents.send('files:updated', items)
      }
      updatePopupForFileItem(item)
    } catch (_) { }
  }, 500)

  curlProcesses.set(item.id, { proc, timer })

  proc.on('close', (code) => {
    clearInterval(timer)
    curlProcesses.delete(item.id)

    if (tempCookiePath && existsSync(tempCookiePath)) {
      try {
        unlinkSync(tempCookiePath)
      } catch (_) { }
    }

    const wasPaused = pausedProcessIds.has(item.id) || item.status === 'paused'
    pausedProcessIds.delete(item.id)

    if (wasPaused) {
      item.status = 'paused'
      item.speed = 0
      item.speedFormatted = 'Paused'
      item.error = undefined
      if (existsSync(item.outputPath)) {
        try {
          const currentBytes = statSync(item.outputPath).size
          item.downloaded = currentBytes
          item.downloadedFormatted = formatBytes(currentBytes)
        } catch (_) {}
      }
      persistItems()
      if (mainWindowRef && !mainWindowRef.isDestroyed()) {
        mainWindowRef.webContents.send('files:updated', items)
      }
      updatePopupForFileItem(item)
      return
    }

    if (code === 0) {
      try {
        if (existsSync(item.outputPath)) {
          const finalSize = statSync(item.outputPath).size
          if (finalSize === 0) {
            try {
              unlinkSync(item.outputPath)
            } catch (_) { }
            item.status = 'error'
            item.error = 'Server returned an empty 0-byte file.'
            persistItems()
            if (mainWindowRef && !mainWindowRef.isDestroyed()) {
              mainWindowRef.webContents.send('files:updated', items)
            }
            updatePopupForFileItem(item)
            return
          }

          item.downloaded = finalSize
          item.fileSize = finalSize
          item.downloadedFormatted = formatBytes(finalSize)
          item.fileSizeFormatted = formatBytes(finalSize)

          // HTML Guard: Inspect if finished archive/binary is an HTML login/error page
          const ext = extname(item.outputPath).toLowerCase()
          const isArchive = [
            '.zip',
            '.rar',
            '.7z',
            '.tar',
            '.gz',
            '.iso',
            '.exe',
            '.msi',
            '.mp4'
          ].includes(ext)
          if (isArchive && finalSize < 50 * 1024) {
            const fd = openSync(item.outputPath, 'r')
            const buf = Buffer.alloc(512)
            const bytesRead = readSync(fd, buf, 0, 512, 0)
            closeSync(fd)
            const snippet = buf.toString('utf-8', 0, bytesRead).toLowerCase()
            if (
              snippet.includes('<!doctype html') ||
              snippet.includes('<html') ||
              snippet.includes('<head') ||
              snippet.includes('<body') ||
              snippet.includes('403 forbidden') ||
              snippet.includes('access denied') ||
              snippet.includes('just a moment') ||
              snippet.includes('checking your browser') ||
              snippet.includes('ki-cf-botcl')
            ) {
              console.warn(
                `[HTML Guard] Corrupt curl download detected: ${item.outputPath} is an HTML page (${finalSize} bytes). Deleting corrupt file...`
              )
              try {
                unlinkSync(item.outputPath)
              } catch (_) { }
              item.status = 'error'
              item.isHtmlError = true
              item.error = 'Server returned an HTML login or error page instead of the file.'
              // Auto-register URL and referer to browser bypass so clicking Open in Browser or retrying in Chrome downloads natively!
              addBrowserBypass(item.url)
              if (item.referer) addBrowserBypass(item.referer)
              persistItems()
              if (mainWindowRef && !mainWindowRef.isDestroyed()) {
                mainWindowRef.webContents.send('files:updated', items)
              }
              updatePopupForFileItem(item)
              return
            }
          }
        }
      } catch (_) { }

      item.status = 'completed'
      item.progress = 100
      item.completedAt = Date.now()
      item.speed = 0
      item.speedFormatted = 'Finished'
      item.eta = '--'
      item.chunks = new Array(16).fill(1)
      item.error = undefined

      indexCompletedFileToHistoryAndVault(item)

      triggerSmartRules('file:completed', {
        targetFile: item.outputPath,
        url: item.url,
        filename: item.filename,
        fileExtension: extname(item.filename)
      }).catch(() => {})
      checkQueueCompletionAndTriggerAction()
    } else {
      // Auto-recovery for Curl Exit Code 33 (server does not support byte ranges)
      const isRangeError =
        code === 33 ||
        stderrBuffer.includes('does not seem to support byte ranges') ||
        stderrBuffer.includes('Cannot resume')

      if (isRangeError) {
        console.warn(
          `[Curl Fallback] Server rejected Range request (code 33). Deleting partial file and restarting clean download from byte 0 for ${item.filename}...`
        )
        if (existsSync(item.outputPath)) {
          try {
            unlinkSync(item.outputPath)
          } catch (_) { }
        }
        item.rangeNotSupported = true
        item.downloaded = 0
        item.progress = 0
        item.status = 'downloading'
        item.error = undefined
        persistItems()
        return startCurlFallbackDownload(item)
      }

      if (existsSync(item.outputPath)) {
        try {
          if (statSync(item.outputPath).size === 0) {
            unlinkSync(item.outputPath)
          }
        } catch (_) { }
      }
      if (item.status !== 'paused') {
        item.status = 'error'
        // Sanitize raw curl progress table from error text
        let cleanErr = stderrBuffer
          .replace(/\*\*\s*Resuming transfer[^\r\n]*/gi, '')
          .replace(/%\s*Total\s*%\s*Received[\s\S]*?Left\s*Speed\s*[\d\s]*/gi, '')
          .replace(/\r?\n/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
        if (cleanErr.includes('does not seem to support byte ranges') || cleanErr.includes('Cannot resume') || code === 33) {
          cleanErr = 'Server does not support resuming byte ranges.'
        }
        item.error = cleanErr || `Download failed (curl exit code ${code})`
        item.speed = 0
        item.speedFormatted = '0 B/s'
      }
    }

    persistItems()
    if (mainWindowRef && !mainWindowRef.isDestroyed()) {
      mainWindowRef.webContents.send('files:updated', items)
    }
    updatePopupForFileItem(item)
  })
}

export function getAllFileItems(): FileDownloadItem[] {
  return items
}

/**
 * Adds a new download to aria2
 */
export async function addFileDownload(req: FileDownloadRequest): Promise<FileDownloadItem> {
  await startAria2Daemon(mainWindowRef || undefined)

  const cleanUrl = (req.url || '').trim()
  const isMagnet = cleanUrl.startsWith('magnet:')
  const isTorrentFile = Boolean(
    req.torrentBase64 ||
    req.torrentFilePath ||
    (cleanUrl.endsWith('.torrent') && existsSync(cleanUrl))
  )

  let filename = req.filename?.trim() || ''

  if (isMagnet) {
    const dnMatch = cleanUrl.match(/[?&]dn=([^&]+)/i)
    if (dnMatch && dnMatch[1]) {
      try {
        filename = decodeURIComponent(dnMatch[1].replace(/\+/g, ' '))
      } catch (_) {
        filename = dnMatch[1]
      }
    } else {
      filename = `Torrent_${Date.now()}`
    }
  } else if (isTorrentFile) {
    const tPath = req.torrentFilePath || cleanUrl
    filename = filename || (tPath ? basename(tPath, '.torrent') : `Torrent_${Date.now()}`)
  } else if (!filename) {
    try {
      const u = new URL(cleanUrl)
      filename = basename(u.pathname)
    } catch (_) { }
  }

  if (!filename || filename === '/' || !filename.includes('.')) {
    if (!isMagnet && !isTorrentFile) filename = `download_${Date.now()}`
  }

  // Extract clean basename (stripping any accidental path or directory elements)
  filename = basename(filename)
  filename = filename.replace(/[\\/:*?"<>|]/g, '_')
  const category = isMagnet || isTorrentFile ? 'torrents' : detectFileCategory(filename)
  const targetDir = getCategoryTargetFolder(category, req.destinationFolder)

  const id = `file_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`

  const headers: string[] = []
  if (req.cookies) headers.push(`Cookie: ${req.cookies}`)
  if (req.referer) headers.push(`Referer: ${req.referer}`)
  if (req.userAgent) headers.push(`User-Agent: ${req.userAgent}`)

  const options: Record<string, any> = {
    dir: targetDir,
    'max-connection-per-server': '16',
    split: '16',
    'min-split-size': '1M',
    continue: 'true',
    'auto-file-renaming': 'true',
    'check-certificate': 'false',
    'max-redirect': '50',
    'max-tries': '5',
    'retry-wait': '2'
  }

  if (!isMagnet && !isTorrentFile) {
    options.out = filename
  }

  if (headers.length > 0) {
    options.header = headers
  }

  if (req.selectedFiles && req.selectedFiles.length > 0) {
    options['select-file'] = req.selectedFiles.join(',')
  }

  // Multi-mirror support: attach primary URL + mirrors
  const mirrorList = (req.mirrors || [])
    .map((m) => m.trim())
    .filter((m) => m && m !== cleanUrl && /^https?:\/\//i.test(m))
  const allUris = [cleanUrl, ...mirrorList].filter(Boolean)

  let gid = ''
  let initialTorrentFiles: TorrentFileItem[] | undefined = undefined
  let initialTotalSize = req.fileSize || 0
  const shouldPauseForSelection = Boolean(isTorrentFile && (!req.selectedFiles || req.selectedFiles.length === 0))

  if (isTorrentFile) {
    try {
      let b64Torrent = req.torrentBase64 || ''
      if (!b64Torrent) {
        const tPath = req.torrentFilePath || cleanUrl
        b64Torrent = readFileSync(tPath).toString('base64')
      }
      if (shouldPauseForSelection) {
        options.pause = 'true'
      }
      gid = await callAria2Rpc<string>('aria2.addTorrent', [b64Torrent, [], options])
      console.log(`[Aria2] Added .torrent (pause: ${shouldPauseForSelection}) -> GID: ${gid}`)

      // Immediately inspect torrent file entries from aria2
      try {
        const status: any = await callAria2Rpc('aria2.tellStatus', [gid, ['files', 'bittorrent']])
        if (status?.files && Array.isArray(status.files)) {
          initialTorrentFiles = status.files.map((f: any, idx: number) => ({
            index: parseInt(f.index || String(idx + 1), 10),
            path: f.path || `File ${idx + 1}`,
            length: parseInt(f.length || '0', 10),
            lengthFormatted: formatBytes(parseInt(f.length || '0', 10)),
            selected: f.selected === 'true'
          }))
          initialTotalSize = initialTorrentFiles.reduce((acc: number, curr: TorrentFileItem) => acc + curr.length, 0)
        }
        if (status?.bittorrent?.info?.name) {
          filename = status.bittorrent.info.name
        }
      } catch (_) { }
    } catch (err: any) {
      console.error('[Aria2] Failed to add BitTorrent download:', err)
    }
  } else {
    // Both magnet and direct HTTP/HTTPS files run through aria2c RPC addUri with 16 connections
    try {
      gid = await callAria2Rpc<string>('aria2.addUri', [allUris, options])
      console.log(`[Aria2] Added download via aria2c (${filename || cleanUrl}) -> GID: ${gid}`)
    } catch (err: any) {
      console.error('[Aria2] Failed to add URI to aria2c daemon:', err)
    }
  }

  const fullPath = join(targetDir, filename)

  const newItem: FileDownloadItem = {
    id,
    gid,
    url: cleanUrl,
    filename,
    fileSize: initialTotalSize,
    fileSizeFormatted: formatBytes(initialTotalSize),
    downloaded: 0,
    downloadedFormatted: '0 B',
    progress: 0,
    speed: 0,
    speedFormatted: '0 B/s',
    eta: '--',
    status: shouldPauseForSelection
      ? 'paused'
      : gid
      ? 'downloading'
      : isTorrentFile || isMagnet
      ? 'error'
      : 'downloading',
    category,
    outputPath: fullPath,
    chunks: new Array(16).fill(0),
    numChunks: 16,
    referer: req.referer,
    cookies: req.cookies,
    userAgent: req.userAgent,
    isTorrent: isMagnet || isTorrentFile,
    numSeeders: 0,
    connections: 0,
    torrentFiles: initialTorrentFiles,
    needsFileSelection: shouldPauseForSelection,
    mirrors: mirrorList,
    error: undefined,
    createdAt: Date.now()
  }

  items.unshift(newItem)
  persistItems()

  // Only fallback to curl if aria2c was unable to start (e.g. daemon unreachable)
  if (!isTorrentFile && !isMagnet && !gid) {
    console.warn(`[Aria2] aria2c did not assign GID for ${filename}. Initiating curl fallback...`)
    startCurlFallbackDownload(newItem)
  }

  if (mainWindowRef && !mainWindowRef.isDestroyed()) {
    mainWindowRef.webContents.send('files:updated', items)
  }

  return newItem
}

/**
 * Dynamically injects a mirror URL into an active download without losing progress
 */
export async function addDownloadMirror(id: string, mirrorUrl: string): Promise<boolean> {
  const item = items.find((i) => i.id === id)
  if (!item || !item.gid) return false

  const cleanMirror = mirrorUrl.trim()
  if (!cleanMirror || !/^https?:\/\//i.test(cleanMirror)) return false

  try {
    // Inject mirror into aria2 via changeUri
    await callAria2Rpc('aria2.changeUri', [item.gid, 1, [], [cleanMirror]])
    item.mirrors = [...(item.mirrors || []), cleanMirror]
    persistItems()
    console.log(`[Aria2] Injected mirror ${cleanMirror} to ${item.filename} (GID: ${item.gid})`)

    if (mainWindowRef && !mainWindowRef.isDestroyed()) {
      mainWindowRef.webContents.send('files:updated', items)
    }
    return true
  } catch (err) {
    console.warn(`[Aria2] Failed to inject mirror to GID ${item.gid}:`, err)
    return false
  }
}

/**
 * Fetches the list of files in a multi-file torrent
 */
export async function getTorrentFiles(id: string): Promise<TorrentFileItem[]> {
  const item = items.find((i) => i.id === id)
  if (!item || !item.gid) return []

  try {
    const status: any = await callAria2Rpc('aria2.tellStatus', [item.gid, ['files', 'bittorrent']])
    if (status?.files && Array.isArray(status.files)) {
      return status.files.map((f: any, idx: number) => ({
        index: parseInt(f.index || String(idx + 1), 10),
        path: f.path || `File ${idx + 1}`,
        length: parseInt(f.length || '0', 10),
        lengthFormatted: formatBytes(parseInt(f.length || '0', 10)),
        selected: f.selected === 'true'
      }))
    }
  } catch (err) {
    console.warn(`[Aria2] Error getting torrent files for ${id}:`, err)
  }
  return item.torrentFiles || []
}

/**
 * Selects specific file indices to download in a multi-file torrent
 */
export async function selectTorrentFiles(id: string, selectedIndices: number[]): Promise<boolean> {
  const item = items.find((i) => i.id === id)
  if (!item || !item.gid) return false

  try {
    const indicesStr = selectedIndices.join(',')
    await callAria2Rpc('aria2.changeOption', [item.gid, { 'select-file': indicesStr }])
    await callAria2Rpc('aria2.unpause', [item.gid]).catch(() => { })
    item.status = 'downloading'
    item.needsFileSelection = false

    if (item.torrentFiles) {
      item.torrentFiles = item.torrentFiles.map((f) => ({
        ...f,
        selected: selectedIndices.includes(f.index)
      }))
    }

    persistItems()
    if (mainWindowRef && !mainWindowRef.isDestroyed()) {
      mainWindowRef.webContents.send('files:updated', items)
    }
    return true
  } catch (err) {
    console.warn(`[Aria2] Failed to select torrent files:`, err)
    return false
  }
}

export async function pauseFileDownload(id: string): Promise<boolean> {
  const item = items.find((i) => i.id === id)
  if (!item) return false

  pausedProcessIds.add(id)
  item.status = 'paused'
  item.speed = 0
  item.speedFormatted = 'Paused'
  if (existsSync(item.outputPath)) {
    try {
      const currentBytes = statSync(item.outputPath).size
      item.downloaded = currentBytes
      item.downloadedFormatted = formatBytes(currentBytes)
    } catch (_) {}
  }

  const curlEntry = curlProcesses.get(id)
  if (curlEntry) {
    clearInterval(curlEntry.timer)
    curlProcesses.delete(id)
    try {
      curlEntry.proc.kill()
    } catch (_) { }
    persistItems()
    if (mainWindowRef && !mainWindowRef.isDestroyed()) {
      mainWindowRef.webContents.send('files:updated', items)
    }
    updatePopupForFileItem(item)
    return true
  }

  if (!item.gid) {
    persistItems()
    updatePopupForFileItem(item)
    return false
  }

  try {
    await callAria2Rpc('aria2.pause', [item.gid])
    item.status = 'paused'
    item.speed = 0
    item.speedFormatted = 'Paused'
    persistItems()
    if (mainWindowRef && !mainWindowRef.isDestroyed()) {
      mainWindowRef.webContents.send('files:updated', items)
    }
    updatePopupForFileItem(item)
    return true
  } catch (err) {
    console.warn(`[Aria2] Pause failed for GID ${item.gid}:`, err)
    item.status = 'paused'
    persistItems()
    updatePopupForFileItem(item)
    return false
  }
}

export async function resumeFileDownload(id: string): Promise<boolean> {
  const item = items.find((i) => i.id === id)
  if (!item) return false

  pausedProcessIds.delete(id)

  // All HTTP/HTTPS files resume directly with curl
  if (!item.isTorrent) {
    if (item.rangeNotSupported && existsSync(item.outputPath)) {
      try {
        unlinkSync(item.outputPath)
      } catch (_) { }
      item.downloaded = 0
      item.progress = 0
    }
    item.status = 'downloading'
    item.error = undefined
    item.speedFormatted = 'Resuming...'
    persistItems()
    updatePopupForFileItem(item)
    startCurlFallbackDownload(item)
    return true
  }

  try {
    if (item.gid) {
      await callAria2Rpc('aria2.unpause', [item.gid])
      item.status = 'downloading'
    } else {
      // Re-add to aria2 using existing file info
      const headers: string[] = []
      if (item.cookies) headers.push(`Cookie: ${item.cookies}`)
      if (item.referer) headers.push(`Referer: ${item.referer}`)
      if (item.userAgent) headers.push(`User-Agent: ${item.userAgent}`)

      const options: Record<string, any> = {
        dir: join(item.outputPath, '..'),
        out: item.filename,
        'max-connection-per-server': '16',
        split: '16',
        'min-split-size': '1M',
        continue: 'true',
        'check-certificate': 'false'
      }
      if (headers.length > 0) options.header = headers

      const newGid = await callAria2Rpc<string>('aria2.addUri', [[item.url], options])
      item.gid = newGid
      item.status = 'downloading'
    }

    persistItems()
    if (mainWindowRef && !mainWindowRef.isDestroyed()) {
      mainWindowRef.webContents.send('files:updated', items)
    }
    return true
  } catch (err) {
    console.warn(`[Aria2] Resume failed for ${id}:`, err)
    return false
  }
}

export async function cancelFileDownload(id: string, deleteFile = false): Promise<boolean> {
  const index = items.findIndex((i) => i.id === id)
  if (index === -1) return false

  const item = items[index]

  const curlEntry = curlProcesses.get(id)
  if (curlEntry) {
    clearInterval(curlEntry.timer)
    try {
      curlEntry.proc.kill()
    } catch (_) { }
    curlProcesses.delete(id)
  }

  if (item.gid) {
    try {
      await callAria2Rpc('aria2.forceRemove', [item.gid]).catch(() => { })
    } catch (_) { }
  }

  if (deleteFile && item.outputPath) {
    try {
      if (existsSync(item.outputPath)) unlinkSync(item.outputPath)
      const ariaControl = `${item.outputPath}.aria2`
      if (existsSync(ariaControl)) unlinkSync(ariaControl)
    } catch (_) { }
  }

  items.splice(index, 1)
  persistItems()

  if (mainWindowRef && !mainWindowRef.isDestroyed()) {
    mainWindowRef.webContents.send('files:updated', items)
  }
  return true
}

/**
 * Swaps in a refreshed/renewed download URL for an expired CDN link without losing progress
 */
export async function refreshFileDownloadUrl(id: string, newUrl: string): Promise<boolean> {
  const item = items.find((i) => i.id === id)
  if (!item) return false

  const cleanUrl = newUrl.trim()
  if (!cleanUrl) return false

  try {
    // For direct HTTP/HTTPS files: Resume directly with curl (avoids Schannel 80090302)
    if (!item.isTorrent) {
      if (item.gid) {
        await callAria2Rpc('aria2.forceRemove', [item.gid]).catch(() => { })
        item.gid = ''
      }
      item.url = cleanUrl
      item.status = 'downloading'
      item.error = undefined
      item.isHtmlError = false
      persistItems()
      startCurlFallbackDownload(item)
      return true
    }

    if (item.gid) {
      // Try aria2.changeUri
      try {
        await callAria2Rpc('aria2.changeUri', [item.gid, 1, [item.url], [cleanUrl]])
        item.url = cleanUrl
        persistItems()
        return true
      } catch (_) { }
      // If changeUri failed, remove and re-add with continue=true
      await callAria2Rpc('aria2.remove', [item.gid]).catch(() => { })
    }

    const headers: string[] = []
    if (item.cookies) headers.push(`Cookie: ${item.cookies}`)
    if (item.referer) headers.push(`Referer: ${item.referer}`)
    if (item.userAgent) headers.push(`User-Agent: ${item.userAgent}`)

    const options: Record<string, any> = {
      dir: join(item.outputPath, '..'),
      out: item.filename,
      'max-connection-per-server': '16',
      split: '16',
      'min-split-size': '1M',
      continue: 'true'
    }
    if (headers.length > 0) options.header = headers

    const newGid = await callAria2Rpc<string>('aria2.addUri', [[cleanUrl], options])
    item.gid = newGid
    item.url = cleanUrl
    item.status = 'downloading'
    persistItems()

    if (mainWindowRef && !mainWindowRef.isDestroyed()) {
      mainWindowRef.webContents.send('files:updated', items)
    }
    return true
  } catch (err) {
    console.error(`[Aria2] Refresh URL failed for ${id}:`, err)
    return false
  }
}

export function getFileDownloads(): FileDownloadItem[] {
  return [...items]
}

export function clearCompletedFileDownloads(): FileDownloadItem[] {
  items = items.filter((i) => i.status !== 'completed')
  persistItems()
  if (mainWindowRef && !mainWindowRef.isDestroyed()) {
    mainWindowRef.webContents.send('files:updated', items)
  }
  return items
}

let currentSpeedLimitMBps = 0

/**
 * Dynamically updates download speed limit in aria2c (0 = unlimited)
 */
export async function setGlobalDownloadSpeedLimit(mbps: number): Promise<boolean> {
  currentSpeedLimitMBps = mbps
  const limitBytes = mbps <= 0 ? '0' : `${Math.round(mbps * 1024 * 1024)}`
  try {
    await callAria2Rpc('aria2.changeGlobalOption', [{ 'max-overall-download-limit': limitBytes }])
    console.log(`[Aria2] Global speed limit updated to: ${mbps <= 0 ? 'Unlimited' : `${mbps} MB/s`} (${limitBytes} B/s)`)
    return true
  } catch (err) {
    console.warn('[Aria2] Failed to set global speed limit (daemon may not be running yet):', err)
    return false
  }
}

export function getGlobalDownloadSpeedLimit(): number {
  return currentSpeedLimitMBps
}

export async function pauseAllFileDownloads(): Promise<void> {
  for (const item of items) {
    if (item.status === 'downloading' || item.status === 'queued') {
      await pauseFileDownload(item.id)
    }
  }
}

export async function resumeAllFileDownloads(): Promise<void> {
  for (const item of items) {
    if (item.status === 'paused') {
      await resumeFileDownload(item.id)
    }
  }
}

export function areAllFileDownloadsFinished(): boolean {
  if (items.length === 0) return true
  return items.every((i) => i.status === 'completed' || i.status === 'error')
}


