// Delete ELECTRON_RUN_AS_NODE if set in the environment
if (process.env.ELECTRON_RUN_AS_NODE) {
  delete process.env.ELECTRON_RUN_AS_NODE
}

import { app, BrowserWindow, globalShortcut, clipboard, protocol, net } from 'electron'
import { join } from 'path'
import { existsSync, createReadStream, statSync } from 'fs'
import { Readable } from 'stream'
import { pathToFileURL } from 'url'
import { registerIpcHandlers } from './ipc'
import { autoRepairHistoryAndVault } from './repair'
import {
  cleanupAllProcesses,
  fetchMetadata,
  startDownload,
  cancelDownload,
  getEngineVersion,
  updateEngine
} from './ytdlp'
import { fetchTranscript } from './transcript'
import { getBinaryPaths, getAppIconPath } from './binaries'
import { loadSettings } from './settings'
import { createSystemTray, getIsQuitting, setQuitting, setupClipboardWatcher } from './tray'
import { loadHistory, clearHistory, removeHistoryEntry } from './history'
import {
  loadVault,
  addVaultItem,
  updateVaultItem,
  removeVaultItem,
  pruneMissingVaultItems,
  initVaultFolderWatcher,
  stopVaultFolderWatcher
} from './vault'
import { startAria2Daemon, stopAria2Daemon, addFileDownload, getAllFileItems } from './aria2'
import { startBridgeServer, stopBridgeServer } from './bridge'
import { openDownloadPopup, openFileDownloadPopup } from './download-popup'
import { initScheduler } from './scheduler'
import { initSmartRules } from './smart-rules'
import { syncAutoThrottleTimer } from './auto-throttle'
import { cleanupPreviewCache } from './ffmpeg-studio'

export {
  fetchMetadata,
  startDownload,
  cancelDownload,
  fetchTranscript,
  getBinaryPaths,
  getEngineVersion,
  updateEngine,
  loadHistory,
  clearHistory,
  removeHistoryEntry,
  loadVault,
  addVaultItem,
  updateVaultItem,
  removeVaultItem
}

// Register custom protocol for streaming local videos and styleframes
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'snipr-media',
    privileges: {
      standard: true,
      secure: true,
      stream: true,
      supportFetchAPI: true,
      corsEnabled: true,
      bypassCSP: true
    }
  }
])

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  // Pre-initialize and cache binary paths
  getBinaryPaths()

  const appIcon = getAppIconPath()
  const initialSettings = loadSettings()
  const isLight = initialSettings.theme === 'light'
  const isMac = process.platform === 'darwin'

  mainWindow = new BrowserWindow({
    title: 'Snipr',
    icon: appIcon,
    width: 1100,
    height: 840,
    minWidth: 540,
    minHeight: 480,
    resizable: true,
    show: false,
    frame: false,
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    ...(isMac
      ? { trafficLightPosition: { x: 14, y: 14 } }
      : {
          titleBarOverlay: {
            color: isLight ? '#FAF8F4' : '#07080c',
            symbolColor: isLight ? '#1C1917' : '#f1f5f9',
            height: 44
          }
        }),
    hasShadow: true,
    backgroundColor: isLight ? '#FAF8F4' : '#07080c',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  let hasShown = false
  const showSafely = () => {
    if (!hasShown && mainWindow && !mainWindow.isDestroyed()) {
      hasShown = true
      mainWindow.show()
    }
  }

  mainWindow.on('ready-to-show', showSafely)

  // Safety timer: Ensure window displays even if ready-to-show is delayed by system compositor
  setTimeout(showSafely, 1200)

  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    console.error(`[Renderer Process Gone] Reason: ${details.reason}, exitCode: ${details.exitCode}`)
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.reload()
    }
  })

  mainWindow.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    console.log(`[Renderer Console L${level}] ${message} (${sourceId}:${line})`)
  })

  mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) => {
    console.error(`[Renderer did-fail-load] code: ${code}, desc: ${desc}, url: ${url}`)
  })

  // Track window maximization states for UI update
  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('app:maximizeChange', true)
  })

  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('app:maximizeChange', false)
  })

  // Synchronize Vault with disk on window focus (auto-prune items deleted from folder in Explorer)
  mainWindow.on('focus', () => {
    pruneMissingVaultItems()
  })

  // Minimize to tray on close if enabled
  mainWindow.on('close', (e) => {
    const settings = loadSettings()
    if (settings.minimizeToTray && !getIsQuitting()) {
      e.preventDefault()
      mainWindow?.hide()
    }
  })

  registerIpcHandlers(mainWindow)

  // Initialize System Tray
  createSystemTray(mainWindow)

  // Initialize Aria2 Daemon & Local Bridge (127.0.0.1:48291)
  startAria2Daemon(mainWindow)
  startBridgeServer(mainWindow)
  initScheduler(mainWindow)
  initSmartRules(mainWindow)
  syncAutoThrottleTimer()
  initVaultFolderWatcher()

  const isDev = !app.isPackaged && Boolean(process.env['ELECTRON_RENDERER_URL'])

  if (isDev) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL']!)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

async function handleDeepLinkUrl(urlArg: string): Promise<void> {
  if (!urlArg) return

  // 1. Handle magnet: links
  if (urlArg.startsWith('magnet:')) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
      mainWindow.webContents.send('files:addMagnet', urlArg)
    }
    return
  }

  // 2. Handle snipr:// links (e.g., snipr://open?payload=..., snipr://snip?url=...)
  if (!urlArg.startsWith('snipr://')) return
  try {
    let raw = urlArg.replace(/^snipr:\/\//i, '').trim()
    if (!raw || raw === 'open' || raw === 'wake') {
      if (mainWindow) {
        if (mainWindow.isMinimized()) mainWindow.restore()
        mainWindow.show()
        mainWindow.focus()
      }
      return
    }

    // Check for JSON payload: snipr://open?payload=<encoded_json>
    if (raw.startsWith('open?payload=')) {
      const jsonStr = decodeURIComponent(raw.replace('open?payload=', ''))
      const payload = JSON.parse(jsonStr)

      if (payload.type === 'download-file') {
        const targetUrl = (payload.finalUrl || payload.url || '').trim()
        const mirrors: string[] = []
        if (payload.finalUrl && payload.url && payload.finalUrl !== payload.url) {
          mirrors.push(payload.url)
        }

        const item = await addFileDownload({
          url: targetUrl,
          filename: payload.filename,
          fileSize: payload.fileSize,
          cookies: payload.cookies,
          referer: payload.referer,
          userAgent: payload.userAgent,
          mirrors
        })

        // Always spawn the standalone Snipr File Grabber popup window (~460x260px)
        // NEVER restore or bring up the main Snipr app window!
        openFileDownloadPopup(item)

        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('bridge:downloadFile', {
            id: item.id,
            filename: item.filename,
            url: item.url,
            fileSizeFormatted: item.fileSizeFormatted
          })
          mainWindow.webContents.send('files:updated', getAllFileItems())
        }
        return
      } else if (payload.type === 'snip' || payload.url) {
        // Open standalone IDM-style download popup window directly without touching mainWindow
        openDownloadPopup({
          url: payload.url,
          title: payload.title || '',
          headers: payload.headers || {}
        })
        return
      }

      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore()
        mainWindow.show()
        mainWindow.focus()
      }
    }

    if (raw.startsWith('snip?url=')) {
      raw = decodeURIComponent(raw.replace('snip?url=', ''))
      openDownloadPopup({ url: raw, title: 'Video' })
      return
    } else if (raw.startsWith('http%3A') || raw.startsWith('https%3A')) {
      raw = decodeURIComponent(raw)
      openDownloadPopup({ url: raw, title: 'Video' })
      return
    }

    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    }
  } catch (err) {
    console.warn('[DeepLink] Error handling deep link:', err)
  }
}

// Global Quick-Grab shortcut: Ctrl+Alt+D
function setupGlobalShortcut(): void {
  const settings = loadSettings()
  const shortcutKey = settings.globalShortcut || 'CommandOrControl+Alt+D'

  try {
    globalShortcut.register(shortcutKey, () => {
      if (mainWindow) {
        if (mainWindow.isMinimized()) mainWindow.restore()
        mainWindow.show()
        mainWindow.focus()

        const clipText = clipboard.readText().trim()
        if (clipText && /^(https?:\/\/)/i.test(clipText)) {
          mainWindow.webContents.send('app:quickGrab', clipText)
        }
      }
    })
    console.log(`[Shortcut] Registered global Quick-Grab shortcut: ${shortcutKey}`)
  } catch (e) {
    console.warn('[Shortcut] Failed to register global shortcut:', e)
  }
}

function getMediaMimeType(filePath: string): string {
  const lower = filePath.toLowerCase()
  if (lower.endsWith('.mp4')) return 'video/mp4'
  if (lower.endsWith('.webm')) return 'video/webm'
  if (lower.endsWith('.mkv')) return 'video/x-matroska'
  if (lower.endsWith('.mov')) return 'video/quicktime'
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.webp')) return 'image/webp'
  if (lower.endsWith('.gif')) return 'image/gif'
  if (lower.endsWith('.mp3')) return 'audio/mpeg'
  if (lower.endsWith('.wav')) return 'audio/wav'
  if (lower.endsWith('.m4a')) return 'audio/mp4'
  if (lower.endsWith('.flac')) return 'audio/flac'
  return 'application/octet-stream'
}

// Buffer for cold-launch deep links on macOS before app is ready
let bufferedDeepLink: string | null = null
let isAppInitialized = false

// Only run UI loop if app is present (when running inside Electron)
if (app) {
  // macOS protocol open-url event (handles cold launch & live clicking)
  app.on('open-url', (event, url) => {
    event.preventDefault()
    if (!isAppInitialized) {
      bufferedDeepLink = url
    } else {
      handleDeepLinkUrl(url)
    }
  })

  // Ensure single instance lock so multiple clicks on .exe just restore the existing window
  const gotTheLock = app.requestSingleInstanceLock()
  if (!gotTheLock) {
    app.quit()
  } else {
    app.on('second-instance', (_, commandLine) => {
      if (mainWindow) {
        if (mainWindow.isMinimized()) mainWindow.restore()
        mainWindow.show()
        mainWindow.focus()
      }
      const deepLink = commandLine.find((arg) => arg.startsWith('snipr://') || arg.startsWith('magnet:'))
      if (deepLink) {
        handleDeepLinkUrl(deepLink)
      }
    })

    app.whenReady().then(() => {
      if (process.platform === 'win32') {
        app.setAppUserModelId('com.snipr.desktop')
      }

      // Register default custom protocol handlers
      app.setAsDefaultProtocolClient('snipr')
      app.setAsDefaultProtocolClient('magnet')

      // Safe custom media protocol serving userData/thumbnails, userData/preview-cache, and local media files
      // Strictly implements HTTP 206 Partial Content Range streaming so Chromium's FFmpegDemuxer seeks & plays flawlessly
      protocol.handle('snipr-media', async (request) => {
        try {
          const rawUrl = request.url
          let resolvedPath = ''

          // 1. Serving via query param: snipr-media://media/?path=... or snipr-media://media?path=...
          if (rawUrl.includes('?path=')) {
            const queryIdx = rawUrl.indexOf('?path=')
            const param = rawUrl.slice(queryIdx + 6)
            resolvedPath = decodeURIComponent(param)
          } else if (rawUrl.startsWith('snipr-media://thumbnails/')) {
            // 2. Serving from userData/thumbnails/
            const filename = decodeURIComponent(rawUrl.replace('snipr-media://thumbnails/', '').split('?')[0])
            resolvedPath = join(app.getPath('userData'), 'thumbnails', filename)
          } else if (rawUrl.startsWith('snipr-media://preview-cache/')) {
            // 3. Serving from userData/preview-cache/
            const filename = decodeURIComponent(rawUrl.replace('snipr-media://preview-cache/', '').split('?')[0])
            resolvedPath = join(app.getPath('userData'), 'preview-cache', filename)
          } else {
            // 4. Serving direct encoded path: snipr-media://... or snipr-media:///C:/...
            let filePath = decodeURIComponent(rawUrl.replace(/^snipr-media:\/\//, '').split('?')[0])
            filePath = filePath.replace(/^file\//i, '').replace(/^media\//i, '')
            // Strip leading slash before drive letter on Windows (e.g. /C:/path -> C:/path)
            filePath = filePath.replace(/^\/([a-zA-Z]:)/, '$1')
            resolvedPath = filePath
          }

          if (existsSync(resolvedPath)) {
            try {
              return await net.fetch(pathToFileURL(resolvedPath).toString())
            } catch (fetchErr) {
              console.warn('[snipr-media] net.fetch failed, using fallback range stream:', fetchErr)
              const stat = statSync(resolvedPath)
              const rangeHeader = request.headers.get('range')
              const mimeType = getMediaMimeType(resolvedPath)

              if (rangeHeader) {
                const parts = rangeHeader.replace(/bytes=/, '').split('-')
                const start = parseInt(parts[0], 10) || 0
                const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1
                const chunkSize = end - start + 1

                const nodeStream = createReadStream(resolvedPath, { start, end })
                const webStream = Readable.toWeb(nodeStream) as ReadableStream

                return new Response(webStream, {
                  status: 206,
                  headers: {
                    'Content-Range': `bytes ${start}-${end}/${stat.size}`,
                    'Accept-Ranges': 'bytes',
                    'Content-Length': String(chunkSize),
                    'Content-Type': mimeType,
                    'Access-Control-Allow-Origin': '*'
                  }
                })
              } else {
                const nodeStream = createReadStream(resolvedPath)
                const webStream = Readable.toWeb(nodeStream) as ReadableStream
                return new Response(webStream, {
                  status: 200,
                  headers: {
                    'Content-Length': String(stat.size),
                    'Content-Type': mimeType,
                    'Accept-Ranges': 'bytes',
                    'Access-Control-Allow-Origin': '*'
                  }
                })
              }
            }
          }
          console.warn('[snipr-media] File not found:', resolvedPath)
          return new Response('File not found', { status: 404 })
        } catch (err) {
          console.error('[snipr-media] Protocol error:', err)
          return new Response('Error loading media', { status: 500 })
        }
      })

      cleanupPreviewCache()

      createWindow()
      setupGlobalShortcut()
      isAppInitialized = true

      // Handle deep link passed via launch arguments or buffered macOS open-url
      const launchDeepLink = process.argv.find((arg) => arg.startsWith('snipr://') || arg.startsWith('magnet:')) || bufferedDeepLink
      if (launchDeepLink) {
        setTimeout(() => {
          handleDeepLinkUrl(launchDeepLink)
          bufferedDeepLink = null
        }, 1200)
      }

      // Run non-blocking auto-repair for existing History & Vault items
      autoRepairHistoryAndVault().catch((err) => {
        console.warn('[Auto-Repair] Background scan error:', err)
      })

      // Run non-blocking yt-dlp -U update check so yt-dlp always has latest YouTube extractors
      updateEngine((st) => {
        if (st.statusMessage) console.log('[yt-dlp Auto-Update]', st.statusMessage)
      }).catch((err) => {
        console.warn('[yt-dlp Auto-Update] Update check skipped/offline:', err)
      })

      app.on('activate', function () {
        if (BrowserWindow.getAllWindows().length === 0) createWindow()
      })
    })

    app.on('before-quit', () => {
      setQuitting(true)
    })

    app.on('will-quit', () => {
      stopVaultFolderWatcher()
      globalShortcut.unregisterAll()
      stopAria2Daemon()
      stopBridgeServer()
      cleanupAllProcesses()
    })

    app.on('window-all-closed', () => {
      cleanupAllProcesses()
      if (process.platform !== 'darwin') {
        app.quit()
      }
    })
  }
}
