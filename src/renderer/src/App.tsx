import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { X, AlertCircle, Sparkles } from 'lucide-react'
import { Titlebar } from './components/Titlebar'
import { ModeSwitcher } from './components/ModeSwitcher'
import { InputBar } from './components/InputBar'
import { MediaCard } from './components/MediaCard'
import { StyleframesWorkspace } from './components/StyleframesWorkspace'
import { SmartRulesModal } from './components/SmartRulesModal'
import { SchedulerModal } from './components/SchedulerModal'
import { ZipXrayModal } from './components/ZipXrayModal'
import { BatchQueue } from './components/BatchQueue'
import { TranscriptModal } from './components/TranscriptModal'
import { SettingsModal } from './components/SettingsModal'
import { HistoryDrawer } from './components/HistoryDrawer'
import { HistoryView } from './components/HistoryView'
import { VaultView } from './components/VaultView'
import { FilesView } from './components/FilesView'
import { ExtensionModal } from './components/ExtensionModal'
import { PageAssetsModal } from './components/PageAssetsModal'
import { TorrentSelectorModal } from './components/TorrentSelectorModal'
import { CommandPalette } from './components/CommandPalette'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Toast, ToastData } from './components/Toast'
import { SniprLogo } from './components/SniprLogo'
import { AriaLiveProvider, useAriaAnnounce } from './components/AriaLive'
import { playCompletionChime } from './utils/audioChime'
import {
  DownloadMode,
  MediaMetadata,
  ActiveQueueItem,
  AppSettings,
  TranscriptResult,
  VideoQuality,
  ProjectDestination,
  StudioPreset,
  StudioOptions,
  WhisperModelSize,
  FileDownloadItem,
  PageScrapePayload
} from './types'

const MainApp: React.FC = () => {
  const { announce } = useAriaAnnounce()

  // Primary navigation views: 'downloader' | 'files' | 'history' | 'vault'
  const [currentView, setCurrentView] = useState<'downloader' | 'files' | 'history' | 'vault'>('downloader')

  // 16x Multi-Segment File Downloads State
  const [fileDownloads, setFileDownloads] = useState<FileDownloadItem[]>([])

  // Browser Extension Modal State
  const [isExtensionModalOpen, setIsExtensionModalOpen] = useState<boolean>(false)

  // Page Assets Scraper Modal State
  const [pageAssetsPayload, setPageAssetsPayload] = useState<PageScrapePayload | null>(null)
  const [isPageAssetsModalOpen, setIsPageAssetsModalOpen] = useState<boolean>(false)

  // Torrent File Selector Modal State
  const [torrentModalItem, setTorrentModalItem] = useState<FileDownloadItem | null>(null)

  // Bottom-right frame grab toast notification state
  const [toast, setToast] = useState<ToastData | null>(null)

  const [currentMode, setCurrentMode] = useState<DownloadMode>('video')
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [activeMedia, setActiveMedia] = useState<MediaMetadata | null>(null)
  const [queue, setQueue] = useState<ActiveQueueItem[]>([])
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [externalUrl, setExternalUrl] = useState<string>('')

  // Playhead memory across tabs, modes & views
  const activeMediaTimeRef = useRef<number>(0)
  const mediaPlayheadsRef = useRef<Record<string, number>>({})

  const handleTimeUpdate = useCallback(
    (time: number) => {
      activeMediaTimeRef.current = time
      if (activeMedia?.url) {
        mediaPlayheadsRef.current[activeMedia.url] = time
      }
    },
    [activeMedia?.url]
  )

  const handleStreamUrlResolved = useCallback((url: string) => {
    setActiveMedia((prev) => (prev ? { ...prev, streamUrl: url } : null))
  }, [])

  // Active client / project destination (folder + optional prefix)
  const [destination, setDestination] = useState<ProjectDestination | undefined>(undefined)

  // Modals & Drawers visibility
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false)
  const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false)
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false)
  const [isSmartRulesOpen, setIsSmartRulesOpen] = useState<boolean>(false)
  const [isSchedulerOpen, setIsSchedulerOpen] = useState<boolean>(false)
  const [isZipXrayOpen, setIsZipXrayOpen] = useState<boolean>(false)
  const [recentHistory, setRecentHistory] = useState<any[]>([])

  // Settings
  const [settings, setSettings] = useState<AppSettings>({
    downloadPath: '',
    theme: 'system',
    globalShortcut: 'CommandOrControl+Alt+D',
    autoPasteOnShortcut: true,
    editorReady: false,
    browserCookies: 'none',
    clipboardWatcher: false,
    minimizeToTray: false,
    soundEnabled: true,
    zoomFactor: 1.0
  })

  // Editor Ready toggle (local state synced with settings)
  const [editorReady, setEditorReady] = useState<boolean>(false)

  // Transcript Modal state
  const [transcriptState, setTranscriptState] = useState<{
    isOpen: boolean
    data: TranscriptResult | null
    isLoading: boolean
  }>({
    isOpen: false,
    data: null,
    isLoading: false
  })

  // Theme calculation
  const getEffectiveTheme = useCallback((): 'dark' | 'light' => {
    if (settings.theme === 'system') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    }
    return settings.theme
  }, [settings.theme])

  const [activeTheme, setActiveTheme] = useState<'dark' | 'light'>('dark')

  useEffect(() => {
    const currentTheme = getEffectiveTheme()
    setActiveTheme(currentTheme)
    const root = document.documentElement
    if (currentTheme === 'dark') {
      root.classList.add('dark')
      root.classList.remove('light')
      window.api.setTitleBarOverlay?.({ color: '#07080c', symbolColor: '#F1F5F9', height: 44 })
    } else {
      root.classList.add('light')
      root.classList.remove('dark')
      window.api.setTitleBarOverlay?.({ color: '#FAF8F4', symbolColor: '#1C1917', height: 44 })
    }
    try {
      localStorage.setItem('snipr_theme', currentTheme)
    } catch {}
  }, [settings.theme, getEffectiveTheme])

  // Track previous queue item statuses to detect completion transitions
  const prevQueueRef = useRef<Map<string, string>>(new Map())

  // Load initial settings and zoom factor
  useEffect(() => {
    window.api.getSettings().then((s) => {
      setSettings(s)
      setEditorReady(Boolean(s.editorReady))
      if (s.activeProjectDestination) {
        setDestination(s.activeProjectDestination)
      }
      if (s.zoomFactor && typeof s.zoomFactor === 'number') {
        window.api.setZoom(s.zoomFactor)
      }
    })
  }, [])

  // Listen to download progress with completion sound & screen reader announcements
  useEffect(() => {
    const unsubProgress = window.api.onDownloadProgress((prog) => {
      setQueue((prev) =>
        prev.map((item) => {
          if (item.id === prog.itemId) {
            const updated = {
              ...item,
              progress: prog.percent,
              speed: prog.speed,
              eta: prog.eta,
              totalSize: prog.totalSize || item.totalSize,
              status: prog.status,
              outputPath: prog.outputPath || item.outputPath,
              styleframesDir: prog.styleframesDir || item.styleframesDir,
              error: prog.error
            }

            // Check if status transitioned to 'completed'
            const prevStatus = prevQueueRef.current.get(prog.itemId)
            if (prog.status === 'completed' && prevStatus !== 'completed') {
              playCompletionChime(settings.soundEnabled ?? true)
              announce(`Download completed: ${item.title}`)
            } else if (prog.status === 'error' && prevStatus !== 'error') {
              announce(`Download failed for: ${item.title}`)
            }

            prevQueueRef.current.set(prog.itemId, prog.status)
            return updated
          }
          return item
        })
      )
    })

    // Listen to global quick grab
    const unsubQuickGrab = window.api.onQuickGrab((url) => {
      if (url) {
        setExternalUrl(url)
        setCurrentView('downloader')
        handleFetch(url)
      }
    })

    // Listen to Local Companion Bridge (/snip and /download-file)
    const unsubBridgeSnip = window.api.onBridgeSnip?.((payload) => {
      if (payload && payload.url) {
        setExternalUrl(payload.url)
        setCurrentView('downloader')
        handleFetch(payload.url)
        announce(`Received media snip: ${payload.title || payload.url}`)
      }
    })

    const unsubBridgeDownload = window.api.onBridgeDownloadFile?.((payload) => {
      if (payload) {
        setToast({
          id: `bridge-file-${Date.now()}`,
          title: 'Added to Files (16x Multi-Segment)',
          filename: payload.filename || payload.url,
          filePath: '',
          icon: 'download'
        })
        playCompletionChime(settings.soundEnabled ?? true)
        announce(`Download added to Files: ${payload.filename || payload.url}`)
      }
    })

    // Initialize & listen to 16-Segment Aria2 Files
    window.api.getFiles?.().then((items) => {
      if (Array.isArray(items)) setFileDownloads(items)
    })
    const unsubFiles = window.api.onFilesUpdated?.((items) => {
      if (Array.isArray(items)) setFileDownloads(items)
    })
    const unsubLibrary = window.api.onLibraryUpdated?.(() => {
      window.api.getFiles?.().then((items) => {
        if (Array.isArray(items)) setFileDownloads(items)
      })
      window.api.getHistory?.().then((h) => {
        if (Array.isArray(h)) setRecentHistory(h.slice(0, 4))
      })
    })

    // Listen for incoming magnet links from protocol / browser
    const unsubMagnet = window.api.onAddMagnet?.((magnetUrl) => {
      if (magnetUrl) {
        setCurrentView('files')
        window.api.addFileDownload({
          url: magnetUrl,
          destinationFolder: destination?.folder
        })
        announce(`Received magnet link`)
      }
    })

    // Listen for scraped page assets from Companion Extension
    const unsubBridgePageAssets = window.api.onBridgePageAssets?.((payload) => {
      if (payload && payload.assets) {
        setPageAssetsPayload(payload)
        setIsPageAssetsModalOpen(true)
        playCompletionChime(settings.soundEnabled ?? true)
        announce(`Received ${payload.assets.length} page assets from browser`)
      }
    })

    // Load recent history for Idle State Recent Snips
    window.api.getHistory?.().then((h) => {
      if (Array.isArray(h)) setRecentHistory(h.slice(0, 4))
    })
    const unsubHistory = window.api.onHistoryUpdated?.((h) => {
      if (Array.isArray(h)) setRecentHistory(h.slice(0, 4))
    })

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault()
        setIsSmartRulesOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', handleGlobalKeyDown)

    return () => {
      unsubProgress()
      unsubQuickGrab()
      unsubBridgeSnip?.()
      unsubBridgeDownload?.()
      unsubBridgePageAssets?.()
      unsubMagnet?.()
      unsubFiles?.()
      unsubLibrary?.()
    }
  }, [settings.soundEnabled, announce])

  // Global Keyboard Shortcuts (Ctrl+K for Command Palette, Ctrl+=/0 for Zoom)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) {
        if (e.key === 'k' || e.key === 'K') {
          e.preventDefault()
          setIsCommandPaletteOpen((prev) => !prev)
        } else if (e.key === '=' || e.key === '+') {
          e.preventDefault()
          handleZoomChange(0.1)
        } else if (e.key === '-') {
          e.preventDefault()
          handleZoomChange(-0.1)
        } else if (e.key === '0') {
          e.preventDefault()
          handleZoomReset()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [settings.zoomFactor])

  const handleZoomChange = async (delta: number) => {
    const current = settings.zoomFactor || 1.0
    const next = Math.max(0.7, Math.min(1.5, Math.round((current + delta) * 10) / 10))
    await window.api.setZoom(next)
    setSettings((prev) => ({ ...prev, zoomFactor: next }))
    announce(`Zoom level set to ${Math.round(next * 100)} percent`)
  }

  const handleZoomReset = async () => {
    await window.api.setZoom(1.0)
    setSettings((prev) => ({ ...prev, zoomFactor: 1.0 }))
    announce(`Zoom level reset to 100 percent`)
  }

  // Open universal categorized downloads folder
  const handleOpenDownloadsFolder = () => {
    window.api.openDownloadsFolder(currentMode)
    announce(`Opened ${currentMode} downloads directory`)
  }

  // Update active client destination
  const handleUpdateDestination = (dest: ProjectDestination | undefined) => {
    setDestination(dest)
    window.api.setSettings({ activeProjectDestination: dest })
    if (dest?.folder) {
      announce(`Active destination set to ${dest.folder}`)
    } else {
      announce('Reset destination to universal downloads folder')
    }
  }

  // Primary URL fetch handler (single, multi, or playlist)
  const handleFetch = async (input: string) => {
    const urls = input
      .split(/[\r\n]+/)
      .map((l) => l.trim())
      .filter((l) => /^https?:\/\//i.test(l))

    if (urls.length === 0) {
      const msg = 'Please enter a valid media URL (http:// or https://)'
      setErrorMessage(msg)
      announce(msg)
      setTimeout(() => setErrorMessage(null), 3500)
      return
    }

    setIsLoading(true)
    setErrorMessage(null)
    announce('Fetching media details...')

    try {
      if (urls.length === 1) {
        // Single link or playlist
        const meta = await window.api.fetchMetadata(urls[0], settings.browserCookies)

        if (meta.isPlaylist) {
          setActiveMedia(meta)
          if (meta.url && mediaPlayheadsRef.current[meta.url] !== undefined) {
            activeMediaTimeRef.current = mediaPlayheadsRef.current[meta.url]
          } else {
            activeMediaTimeRef.current = 0
          }
          announce(`Loaded playlist "${meta.title}" with ${meta.playlistEntries?.length || 0} items`)
        } else {
          setActiveMedia(meta)
          if (meta.url && mediaPlayheadsRef.current[meta.url] !== undefined) {
            activeMediaTimeRef.current = mediaPlayheadsRef.current[meta.url]
          } else {
            activeMediaTimeRef.current = 0
          }
          window.api
            .getStreamUrl(meta.url)
            .then((resolvedUrl) => {
              if (resolvedUrl) {
                setActiveMedia((prev) => (prev && prev.url === meta.url ? { ...prev, streamUrl: resolvedUrl } : prev))
              }
            })
            .catch(() => {})
          announce(`Loaded ${meta.title}. Duration: ${meta.durationFormatted || 'unknown'}`)
        }
      } else {
        // Multi-link batch parsing
        announce(`Processing ${urls.length} links in batch...`)
        for (let i = 0; i < urls.length; i++) {
          const url = urls[i]
          try {
            const meta = await window.api.fetchMetadata(url, settings.browserCookies)
            const newItem: ActiveQueueItem = {
              id: `batch-${Date.now()}-${i}`,
              url: meta.url,
              title: meta.title,
              channel: meta.channel,
              thumbnail: meta.thumbnail,
              mode: currentMode,
              quality: '1080p',
              status: 'pending',
              progress: 0,
              speed: '',
              eta: '',
              downloadedSize: '',
              totalSize: currentMode === 'audio' ? meta.audioEstimatedSizeFormatted : (meta.formats[0]?.estimatedSizeFormatted || ''),
              destination
            }

            setQueue((prev) => [newItem, ...prev])

            // Start downloading batch item
            window.api.startDownload({
              itemId: newItem.id,
              url: newItem.url,
              title: newItem.title,
              mode: newItem.mode,
              quality: '1080p',
              editorReady: newItem.mode === 'video' ? editorReady : false,
              cookiesBrowser: settings.browserCookies,
              destination
            })
          } catch (itemErr: any) {
            console.error(`Error processing batch URL ${url}:`, itemErr)
          }
        }
      }
    } catch (err: any) {
      console.error('Fetch error:', err)
      let errText = err.message || 'Failed to fetch media metadata'
      // Clean up raw Electron IPC boilerplate and repetitive ERROR prefixes
      errText = errText
        .replace(/^Error invoking remote method '[^']+':\s*/i, '')
        .replace(/^Error:\s*/i, '')
        .replace(/^yt-dlp exited with code \d+:\s*/i, '')
        .replace(/ERROR:\s*/gi, '')
        .replace(/See https?:\/\/\S+/gi, '')
        .trim()

      if (/could not copy.*cookie|cookie database/i.test(errText)) {
        try {
          const fallbackMeta = await window.api.fetchMetadata(urls[0], 'none')
          if (fallbackMeta) {
            setActiveMedia(fallbackMeta)
            if (fallbackMeta.url && mediaPlayheadsRef.current[fallbackMeta.url] !== undefined) {
              activeMediaTimeRef.current = mediaPlayheadsRef.current[fallbackMeta.url]
            } else {
              activeMediaTimeRef.current = 0
            }
            window.api
              .getStreamUrl(fallbackMeta.url)
              .then((resolvedUrl) => {
                if (resolvedUrl) {
                  setActiveMedia((prev) => (prev && prev.url === fallbackMeta.url ? { ...prev, streamUrl: resolvedUrl } : prev))
                }
              })
              .catch(() => {})
            return
          }
        } catch (_) {}
        errText = 'Could not access browser cookies because your browser is currently open and locking its database. Please close your browser completely or set Browser Cookies to "None" in Settings.'
      }

      setErrorMessage(errText)
      announce(`Error: ${errText}`)
      setTimeout(() => setErrorMessage(null), 8000)
    } finally {
      setIsLoading(false)
    }
  }

  // Start single download with Presets & Studio Options
  const handleStartDownload = ({
    media,
    mode,
    quality,
    trimStart,
    trimEnd,
    editorReady: isEditorReady,
    preset,
    studioOptions
  }: {
    media: MediaMetadata
    mode: DownloadMode
    quality?: VideoQuality
    trimStart?: number
    trimEnd?: number
    editorReady?: boolean
    preset?: StudioPreset
    studioOptions?: StudioOptions
  }) => {
    const itemId = `dl-${Date.now()}`
    const chosenFormat = media.formats.find((f) => f.quality === quality) || media.formats[0]

    const newItem: ActiveQueueItem = {
      id: itemId,
      url: media.url,
      title: media.title,
      channel: media.channel,
      thumbnail: media.thumbnail,
      mode,
      quality: quality || '1080p',
      trimRange: typeof trimStart === 'number' && typeof trimEnd === 'number' ? { start: trimStart, end: trimEnd } : undefined,
      status: 'pending',
      progress: 0,
      speed: '',
      eta: '',
      downloadedSize: '',
      totalSize: mode === 'audio' ? media.audioEstimatedSizeFormatted : (chosenFormat?.estimatedSizeFormatted || ''),
      destination
    }

    setQueue((prev) => [newItem, ...prev])
    announce(`Starting download for ${media.title} in ${mode} mode`)

    window.api.startDownload({
      itemId,
      url: media.url,
      title: media.title,
      mode,
      quality,
      trimStart,
      trimEnd,
      editorReady: mode === 'video' ? (isEditorReady ?? editorReady) : false,
      cookiesBrowser: settings.browserCookies,
      preset,
      studioOptions,
      destination,
      thumbnailUrl: media.thumbnail,
      channel: media.channel,
      duration: media.duration,
      aspectRatio: media.aspectRatio
    })
  }

  // Cancel download
  const handleCancelDownload = async (itemId: string) => {
    await window.api.cancelDownload(itemId)
    setQueue((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, status: 'cancelled' } : item))
    )
    announce('Download cancelled')
  }

  // Open transcript modal & fetch platform captions
  const handleOpenTranscript = async (media: MediaMetadata) => {
    setTranscriptState({
      isOpen: true,
      data: null,
      isLoading: true
    })
    announce(`Extracting transcript for ${media.title}...`)

    try {
      const res = await window.api.fetchTranscript(media.url, media.title, settings.browserCookies)
      setTranscriptState({
        isOpen: true,
        data: res,
        isLoading: false
      })
      announce('Transcript extracted successfully')
    } catch (err: any) {
      setTranscriptState({
        isOpen: true,
        data: {
          title: media.title,
          language: 'en',
          text: `Could not extract transcript: ${err?.message || 'No subtitles found for this media.'}`,
          segments: []
        },
        isLoading: false
      })
      announce('Failed to extract transcript')
    }
  }

  // Run on-demand local Whisper AI
  const handleTranscribeWhisper = async (modelSize: WhisperModelSize) => {
    if (!activeMedia) return
    announce(`Running local Whisper AI transcription with ${modelSize} model...`)
    try {
      const res = await window.api.transcribeWhisper(activeMedia.url, activeMedia.title, modelSize)
      setTranscriptState({
        isOpen: true,
        data: res,
        isLoading: false
      })
      announce('Whisper AI transcription completed')
    } catch (err: any) {
      console.error('Whisper AI transcription failed:', err)
      announce(`Whisper AI failed: ${err.message}`)
    }
  }

  // Re-grab URL from History or Vault
  const handleRegrabUrl = (url: string) => {
    setIsHistoryOpen(false)
    setCurrentView('downloader')
    setExternalUrl(url)
    handleFetch(url)
    announce(`Re-loaded URL into downloader`)
  }

  // Frame grab toast notification
  const handleFrameGrabbed = (res: { filePath: string; filename: string }) => {
    setToast({
      id: `grab-${Date.now()}`,
      title: 'Frame Grab Saved',
      filename: res.filename,
      filePath: res.filePath,
      icon: 'camera'
    })
    if (settings.soundEnabled ?? true) {
      playCompletionChime(true)
    }
    announce(`Captured frame ${res.filename}`)
  }

  // Theme toggle
  const handleToggleTheme = () => {
    const nextTheme = activeTheme === 'dark' ? 'light' : 'dark'
    setSettings((prev) => ({ ...prev, theme: nextTheme }))
    setActiveTheme(nextTheme)
    const root = document.documentElement
    if (nextTheme === 'light') {
      root.classList.remove('dark')
      root.classList.add('light')
      window.api.setTitleBarOverlay?.({ color: '#FAF8F4', symbolColor: '#1C1917', height: 44 })
    } else {
      root.classList.add('dark')
      root.classList.remove('light')
      window.api.setTitleBarOverlay?.({ color: '#07080c', symbolColor: '#F1F5F9', height: 44 })
    }
    try {
      localStorage.setItem('snipr_theme', nextTheme)
    } catch {}
    window.api.setSettings({ theme: nextTheme })
    announce(`Switched to ${nextTheme} theme`)
  }

  // Sound toggle
  const handleToggleSound = () => {
    const nextSound = !(settings.soundEnabled ?? true)
    setSettings((prev) => ({ ...prev, soundEnabled: nextSound }))
    window.api.setSettings({ soundEnabled: nextSound })
    if (nextSound) {
      playCompletionChime(true)
    }
    announce(`Completion audio chime ${nextSound ? 'enabled' : 'muted'}`)
  }

  // Editor Ready toggle
  const handleToggleEditorReady = (ready: boolean) => {
    setEditorReady(ready)
    setSettings((prev) => ({ ...prev, editorReady: ready }))
    window.api.setSettings({ editorReady: ready })
    announce(`Editor compatibility mode ${ready ? 'activated (H.264 MP4)' : 'deactivated (Best Quality)'}`)
  }

  const handleUpdateSettings = (newSettings: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...newSettings }))
    if (typeof newSettings.editorReady === 'boolean') {
      setEditorReady(newSettings.editorReady)
    }
    window.api.setSettings(newSettings)
  }

  // Active files count for badge
  const activeFilesCount = useMemo(
    () => fileDownloads.filter((i) => i.status === 'downloading' || i.status === 'queued').length,
    [fileDownloads]
  )

  // Files tab actions
  const handleAddFileDownload = async (req: { url: string; filename?: string; mirrors?: string[] }) => {
    try {
      await window.api.addFileDownload({
        url: req.url,
        filename: req.filename,
        mirrors: req.mirrors,
        destinationFolder: destination?.folder
      })
      announce(`Download added: ${req.filename || req.url}`)
    } catch (err: any) {
      setErrorMessage(`Failed to add download: ${err.message}`)
    }
  }

  const handleAddMirror = async (id: string, mirrorUrl: string) => {
    try {
      await window.api.addDownloadMirror(id, mirrorUrl)
      announce('Mirror URL added to download')
    } catch (err: any) {
      setErrorMessage(`Failed to add mirror: ${err.message}`)
    }
  }

  const handleAddTorrentFile = async (file: File) => {
    try {
      const nativePath = (file as any).path
      let item: FileDownloadItem | null = null
      if (nativePath && typeof nativePath === 'string') {
        item = await window.api.addTorrentFile(nativePath, file.name)
      } else {
        const buffer = await file.arrayBuffer()
        const bytes = new Uint8Array(buffer)
        let binary = ''
        for (let i = 0; i < bytes.byteLength; i++) {
          binary += String.fromCharCode(bytes[i])
        }
        const b64 = window.btoa(binary)
        item = await window.api.addTorrentFile(b64, file.name)
      }
      announce(`Queued torrent file: ${file.name}`)
      if (item) {
        setTorrentModalItem(item)
      }
    } catch (err: any) {
      setErrorMessage(`Failed to load torrent: ${err.message}`)
    }
  }

  const handleBatchDownloadAssets = (urls: string[]) => {
    urls.forEach((url) => {
      handleAddFileDownload({ url })
    })
    setCurrentView('files')
    announce(`Queued ${urls.length} assets to download`)
  }

  const handlePauseFileDownload = async (id: string) => {
    await window.api.pauseFileDownload(id)
  }

  const handleResumeFileDownload = async (id: string) => {
    await window.api.resumeFileDownload(id)
  }

  const handleCancelFileDownload = async (id: string, deleteFile = false) => {
    await window.api.cancelFileDownload(id, deleteFile)
  }

  const handleRefreshFileUrl = async (id: string, newUrl: string) => {
    await window.api.refreshFileDownloadUrl(id, newUrl)
    announce('Download link refreshed')
  }

  const handleClearCompletedFiles = async () => {
    const updated = await window.api.clearCompletedFiles()
    setFileDownloads(updated)
  }

  // Dynamic atmospheric gradient colors based on mode
  const auroraGlowClass =
    currentMode === 'video'
      ? 'from-blue-600/15 via-indigo-600/10 to-transparent'
      : currentMode === 'audio'
      ? 'from-purple-600/20 via-pink-600/10 to-transparent'
      : currentMode === 'transcript'
      ? 'from-emerald-600/20 via-teal-600/10 to-transparent'
      : 'from-amber-600/20 via-orange-600/10 to-transparent'

  return (
    <div className="relative h-screen w-screen flex flex-col bg-[#FAF8F4] dark:bg-[#07080c] text-[#1C1917] dark:text-slate-100 select-none overflow-hidden font-sans transition-colors duration-200">
      {/* Procedural Paper Grain Overlay for Light Mode */}
      <svg
        className="pointer-events-none fixed inset-0 w-full h-full opacity-[0.035] mix-blend-multiply z-0 dark:hidden"
        aria-hidden="true"
      >
        <filter id="snipr-paper-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="3" stitchTiles="stitch" />
          <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.5 0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#snipr-paper-grain)" />
      </svg>

      {/* Mode-Reactive Atmospheric Mesh Aura (Background glow) */}
      <div
        className={`pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[750px] h-[450px] rounded-full blur-[140px] bg-gradient-to-b ${
          activeTheme === 'light'
            ? currentMode === 'video'
              ? 'from-amber-200/40 via-orange-100/20 to-transparent'
              : currentMode === 'audio'
              ? 'from-rose-200/30 via-orange-100/20 to-transparent'
              : currentMode === 'transcript'
              ? 'from-emerald-200/30 via-teal-100/20 to-transparent'
              : 'from-orange-200/40 via-amber-100/20 to-transparent'
            : auroraGlowClass
        } transition-all duration-700 opacity-80`}
      />
      <div
        className={`pointer-events-none absolute bottom-0 right-0 w-[450px] h-[300px] rounded-full blur-[120px] ${
          activeTheme === 'light' ? 'bg-amber-100/35' : 'bg-indigo-900/15'
        } transition-all duration-700`}
      />

      {/* Top Titlebar Chrome with Vault & Destination Switchers */}
      <Titlebar
        theme={activeTheme}
        onToggleTheme={handleToggleTheme}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenDownloadsFolder={handleOpenDownloadsFolder}
        soundEnabled={settings.soundEnabled ?? true}
        onToggleSound={handleToggleSound}
        currentView={currentView}
        onToggleView={setCurrentView}
        destination={destination}
        onChangeDestination={handleUpdateDestination}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        activeFilesCount={activeFilesCount}
        onOpenExtensionModal={() => setIsExtensionModalOpen(true)}
        onOpenRules={() => setIsSmartRulesOpen(true)}
        onOpenScheduler={() => setIsSchedulerOpen(true)}
      />

      {/* Main Responsive Viewport Container */}
      <main
        className={`relative flex-1 w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col items-center overflow-y-auto z-10 transition-all ${
          currentView !== 'downloader'
            ? 'w-full max-w-[1920px] px-6 lg:px-10 py-6 justify-start'
            : activeMedia
            ? 'max-w-7xl'
            : 'max-w-4xl min-h-[70vh] justify-center my-auto'
        }`}
      >
        {currentView === 'vault' ? (
          // Visual Asset Vault (Reference Swipe File)
          <ErrorBoundary fallbackTitle="Visual Asset Vault" onReset={() => setCurrentView('downloader')}>
            <VaultView onRegrabUrl={handleRegrabUrl} onClose={() => setCurrentView('downloader')} />
          </ErrorBoundary>
        ) : currentView === 'history' ? (
          // Chronological Download History Panel
          <ErrorBoundary fallbackTitle="Download History" onReset={() => setCurrentView('downloader')}>
            <HistoryView
              onRegrabUrl={handleRegrabUrl}
              onOpenDownloader={() => setCurrentView('downloader')}
              onOpenVault={() => setCurrentView('vault')}
            />
          </ErrorBoundary>
        ) : currentView === 'files' ? (
          // 16x Multi-Segment Files Downloader
          <ErrorBoundary fallbackTitle="Files Downloader" onReset={() => setCurrentView('downloader')}>
            <FilesView
              items={fileDownloads}
              onAddDownload={handleAddFileDownload}
              onPause={handlePauseFileDownload}
              onResume={handleResumeFileDownload}
              onCancel={handleCancelFileDownload}
              onRefreshUrl={handleRefreshFileUrl}
              onClearCompleted={handleClearCompletedFiles}
              onAddMirror={handleAddMirror}
              onOpenTorrentSelector={(item) => setTorrentModalItem(item)}
              onAddTorrentFile={handleAddTorrentFile}
              theme={activeTheme}
              destination={destination}
            />
          </ErrorBoundary>
        ) : (
          // Pure ID4-Inspired Minimalist Downloader View
          <>
            {/* Minimalist Hero Branding */}
            <div className="text-center mb-1 flex flex-col items-center">
              <div className="inline-flex items-center justify-center gap-2.5 mb-1">
                <SniprLogo size={32} />
                <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-stone-900 via-stone-800 to-stone-600 dark:from-white dark:via-slate-100 dark:to-slate-400">
                  Snipr
                </h1>
                <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded border border-amber-600/30 bg-amber-500/10 text-amber-800 dark:border-cyan-500/30 dark:bg-cyan-500/10 dark:text-cyan-400">
                  Studio
                </span>
              </div>
              <p className="text-xs text-stone-600 dark:text-slate-400 mt-0.5 font-medium tracking-wide">
                Precision media capture, clip trimmer & motion reference vault
              </p>
            </div>

            {/* 4 Output Modes Segmented Switcher */}
            <ModeSwitcher currentMode={currentMode} onModeChange={setCurrentMode} />

            {/* Centered Large Input Bar */}
            <InputBar onFetch={handleFetch} isLoading={isLoading} externalUrl={externalUrl} />

            {/* Idle State: Recent Snips Quick-Access Strip (when no active media) */}
            {!activeMedia && recentHistory.length > 0 && (
              <div className="w-full mt-6 flex flex-col items-center gap-2">
                <div className="text-[10.5px] font-semibold text-stone-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3 text-amber-600 dark:text-cyan-400" />
                  <span>Recent Snips</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full max-w-2xl">
                  {recentHistory.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (item.sourceUrl) {
                          setExternalUrl(item.sourceUrl)
                          handleFetch(item.sourceUrl)
                        }
                      }}
                      className="p-2 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 hover:border-amber-500/50 dark:hover:border-cyan-500/50 transition-all text-left group shadow-sm flex flex-col gap-1.5 overflow-hidden min-w-0 w-full"
                    >
                      <div className="w-full aspect-video rounded-xl overflow-hidden bg-stone-200 dark:bg-black/60 relative flex-shrink-0">
                        {item.thumbnail ? (
                          <img
                            src={item.thumbnail}
                            alt={item.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-stone-400">
                            <Sparkles className="w-4 h-4" />
                          </div>
                        )}
                        {item.durationFormatted && (
                          <div className="absolute bottom-1 right-1 px-1 py-0.2 rounded bg-black/80 text-[9px] font-mono text-white font-semibold">
                            {item.durationFormatted}
                          </div>
                        )}
                      </div>
                      <span
                        title={item.title}
                        className="text-[10.5px] font-bold text-stone-800 dark:text-slate-200 truncate block w-full leading-snug"
                      >
                        {item.title}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Error Notification Banner */}
            <AnimatePresence>
              {errorMessage && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  role="alert"
                  className="mt-3 px-4 py-2.5 rounded-xl bg-red-500/10 dark:bg-red-500/20 border border-red-500/30 text-red-900 dark:text-red-200 text-xs font-medium shadow-md backdrop-blur-md flex items-center justify-between gap-3 max-w-xl text-left"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
                    <span>{errorMessage}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setErrorMessage(null)}
                    aria-label="Dismiss error"
                    className="p-1 rounded-lg hover:bg-red-500/20 text-red-700 dark:text-red-300 transition-colors flex-shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Active Media State: Styleframes Workspace OR 2-Column MediaCard */}
            {activeMedia && (() => {
              const currentMediaPlayhead = activeMedia.url
                ? mediaPlayheadsRef.current[activeMedia.url] ?? activeMediaTimeRef.current
                : activeMediaTimeRef.current

              return (
                <div className="w-full">
                  <div className={currentMode === 'styleframes' ? 'block w-full' : 'hidden'}>
                    <StyleframesWorkspace
                      key={`sf-${activeMedia.id}`}
                      media={activeMedia}
                      destination={destination}
                      initialTime={currentMediaPlayhead}
                      onTimeUpdate={handleTimeUpdate}
                      onStreamUrlResolved={handleStreamUrlResolved}
                      onSaveToVault={(count, targetFolder) => {
                        setToast({
                          id: `sf-saved-${Date.now()}`,
                          title: 'Saved to Vault',
                          filename: activeMedia.title ? `${activeMedia.title} (${count} frames)` : 'Styleframes Deck',
                          filePath: targetFolder || '',
                          icon: 'camera'
                        })
                      }}
                    />
                  </div>
                  <div className={currentMode !== 'styleframes' ? 'block w-full' : 'hidden'}>
                    <MediaCard
                      key={`mc-${activeMedia.id}`}
                      media={activeMedia}
                      currentMode={currentMode}
                      editorReady={editorReady}
                      destination={destination}
                      initialTime={currentMediaPlayhead}
                      onTimeUpdate={handleTimeUpdate}
                      onStreamUrlResolved={handleStreamUrlResolved}
                      onToggleEditorReady={handleToggleEditorReady}
                      onStartDownload={handleStartDownload}
                      onOpenTranscript={handleOpenTranscript}
                      onFrameGrabbed={handleFrameGrabbed}
                    />
                  </div>
                </div>
              )
            })()}

            {/* Batch Queue & Progress */}
            <BatchQueue
              items={queue}
              onCancel={handleCancelDownload}
              onClearCompleted={() =>
                setQueue((prev) => prev.filter((i) => i.status !== 'completed' && i.status !== 'cancelled'))
              }
              onOpenFile={(path) => window.api.openFile(path)}
              onShowInFolder={(path) => window.api.showInFolder(path)}
              onOpenDownloadsFolder={handleOpenDownloadsFolder}
            />
          </>
        )}
      </main>

      {/* Smart Rules Automation Modal */}
      <SmartRulesModal isOpen={isSmartRulesOpen} onClose={() => setIsSmartRulesOpen(false)} />

      {/* Scheduler Modal */}
      <SchedulerModal isOpen={isSchedulerOpen} onClose={() => setIsSchedulerOpen(false)} />

      {/* Remote ZIP X-Ray Modal */}
      <ZipXrayModal isOpen={isZipXrayOpen} onClose={() => setIsZipXrayOpen(false)} />

      {/* Browser Extension 1-Click Installer Modal */}
      <ExtensionModal
        isOpen={isExtensionModalOpen}
        onClose={() => setIsExtensionModalOpen(false)}
        theme={activeTheme}
      />

      {/* Transcript / Lyrics Modal with Local Whisper AI */}
      <TranscriptModal
        isOpen={transcriptState.isOpen}
        onClose={() => setTranscriptState((prev) => ({ ...prev, isOpen: false }))}
        mediaUrl={activeMedia?.url}
        mediaTitle={activeMedia?.title}
        transcript={transcriptState.data}
        isLoading={transcriptState.isLoading}
        onTranscribeWhisper={handleTranscribeWhisper}
      />

      {/* Preferences / Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        onOpenDownloadsFolder={handleOpenDownloadsFolder}
      />

      {/* Searchable History Drawer */}
      <HistoryDrawer
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        onRegrabUrl={handleRegrabUrl}
      />

      {/* Command Palette (Ctrl + K) */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onSelectMode={(mode) => setCurrentMode(mode)}
        onSelectPreset={(preset) => {
          if (activeMedia) {
            // Preset selection handled in media card
          }
        }}
        onOpenVault={() => setCurrentView('vault')}
        onOpenDownloader={() => setCurrentView('downloader')}
        onOpenDownloadsFolder={handleOpenDownloadsFolder}
        onOpenHistory={() => setCurrentView('history')}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onClearQueue={() =>
          setQueue((prev) => prev.filter((i) => i.status !== 'completed' && i.status !== 'cancelled'))
        }
        onToggleSound={handleToggleSound}
      />

      {/* One-Click Page Assets Scraper Modal */}
      <PageAssetsModal
        isOpen={isPageAssetsModalOpen}
        onClose={() => setIsPageAssetsModalOpen(false)}
        payload={pageAssetsPayload}
        onDownloadAssets={handleBatchDownloadAssets}
        theme={activeTheme}
      />

      {/* Multi-File Torrent Checklist Modal */}
      <TorrentSelectorModal
        isOpen={Boolean(torrentModalItem)}
        onClose={() => setTorrentModalItem(null)}
        item={torrentModalItem}
        theme={activeTheme}
      />

      {/* Frame Grab Toast Notification */}
      <Toast
        toast={toast}
        onClose={() => setToast(null)}
        onShowInFolder={(filePath) => window.api.showInFolder(filePath)}
      />
    </div>
  )
}

export const App: React.FC = () => {
  return (
    <AriaLiveProvider>
      <MainApp />
    </AriaLiveProvider>
  )
}

export default App
