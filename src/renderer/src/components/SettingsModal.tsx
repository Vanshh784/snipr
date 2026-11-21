import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  X,
  Folder,
  Laptop,
  Moon,
  Sun,
  FolderOpen,
  Video,
  Music2,
  FileText,
  Sparkles,
  RefreshCw,
  Cookie,
  Cpu,
  Eye,
  Minimize2,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Check,
  ShieldCheck,
  Archive,
  Code,
  Share2,
  Palette,
  Layers
} from 'lucide-react'
import { AppSettings, BrowserCookieType, EngineUpdateStatus } from '../types'
import { SniprLogo } from './SniprLogo'

interface SettingsModalProps {
  isOpen: boolean
  onClose: () => void
  settings: AppSettings
  onUpdateSettings: (newSettings: Partial<AppSettings>) => void
  onOpenDownloadsFolder: () => void
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onOpenDownloadsFolder
}) => {
  const [downloadPath, setDownloadPath] = useState(settings.downloadPath)
  const [theme, setTheme] = useState(settings.theme)
  const [browserCookies, setBrowserCookies] = useState<BrowserCookieType>(settings.browserCookies || 'none')
  const [editorReady, setEditorReady] = useState(settings.editorReady || false)
  const [clipboardWatcher, setClipboardWatcher] = useState(settings.clipboardWatcher || false)
  const [minimizeToTray, setMinimizeToTray] = useState(settings.minimizeToTray || false)
  const [soundEnabled, setSoundEnabled] = useState(settings.soundEnabled ?? true)
  const [zoomFactor, setZoomFactor] = useState(settings.zoomFactor || 1.0)
  const [categorizeSubfolders, setCategorizeSubfolders] = useState(settings.categorizeSubfolders ?? true)

  // Engine updater states
  const [engineVersion, setEngineVersion] = useState<string>('Loading...')
  const [isUpdatingEngine, setIsUpdatingEngine] = useState(false)
  const [engineStatusMsg, setEngineStatusMsg] = useState('')

  useEffect(() => {
    setDownloadPath(settings.downloadPath)
    setTheme(settings.theme)
    setBrowserCookies(settings.browserCookies || 'none')
    setEditorReady(settings.editorReady || false)
    setClipboardWatcher(settings.clipboardWatcher || false)
    setMinimizeToTray(settings.minimizeToTray || false)
    setSoundEnabled(settings.soundEnabled ?? true)
    setZoomFactor(settings.zoomFactor || 1.0)
    setCategorizeSubfolders(settings.categorizeSubfolders ?? true)
  }, [settings])

  useEffect(() => {
    if (isOpen) {
      window.api.getEngineVersion().then(setEngineVersion).catch(() => setEngineVersion('2026.10.26'))
      const cleanup = window.api.onEngineUpdateStatus((status: EngineUpdateStatus) => {
        setIsUpdatingEngine(status.isUpdating)
        setEngineStatusMsg(status.statusMessage)
        if (status.currentVersion) setEngineVersion(status.currentVersion)
      })
      return cleanup
    }
  }, [isOpen])

  const handlePickFolder = async () => {
    const chosen = await window.api.chooseFolder()
    if (chosen) {
      setDownloadPath(chosen)
      onUpdateSettings({ downloadPath: chosen })
    }
  }

  const handleThemeSelect = (selectedTheme: 'system' | 'dark' | 'light') => {
    setTheme(selectedTheme)
    onUpdateSettings({ theme: selectedTheme })
  }

  const handleCookiesChange = (cookieType: BrowserCookieType) => {
    setBrowserCookies(cookieType)
    onUpdateSettings({ browserCookies: cookieType })
  }

  const handleToggleEditorReady = () => {
    const next = !editorReady
    setEditorReady(next)
    onUpdateSettings({ editorReady: next })
  }

  const handleToggleClipboardWatcher = () => {
    const next = !clipboardWatcher
    setClipboardWatcher(next)
    onUpdateSettings({ clipboardWatcher: next })
  }

  const handleToggleMinimizeToTray = () => {
    const next = !minimizeToTray
    setMinimizeToTray(next)
    onUpdateSettings({ minimizeToTray: next })
  }

  const handleToggleSound = () => {
    const next = !soundEnabled
    setSoundEnabled(next)
    onUpdateSettings({ soundEnabled: next })
  }

  const handleToggleCategorizeSubfolders = () => {
    const next = !categorizeSubfolders
    setCategorizeSubfolders(next)
    onUpdateSettings({ categorizeSubfolders: next })
  }

  const handleZoomChange = async (delta: number) => {
    const next = Math.max(0.7, Math.min(1.5, Math.round((zoomFactor + delta) * 10) / 10))
    setZoomFactor(next)
    await window.api.setZoom(next)
    onUpdateSettings({ zoomFactor: next })
  }

  const handleResetZoom = async () => {
    setZoomFactor(1.0)
    await window.api.setZoom(1.0)
    onUpdateSettings({ zoomFactor: 1.0 })
  }

  const handleUpdateEngine = async () => {
    setIsUpdatingEngine(true)
    setEngineStatusMsg('Checking for yt-dlp updates...')
    try {
      const res = await window.api.updateEngine()
      setEngineStatusMsg(res.message)
      if (res.version) setEngineVersion(res.version)
    } catch (e: any) {
      setEngineStatusMsg(e?.message || 'Update failed')
    } finally {
      setIsUpdatingEngine(false)
    }
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
          />

          {/* Modal */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            transition={{ type: 'spring', damping: 25, stiffness: 350 }}
            className="relative w-full max-w-xl max-h-[90vh] bg-[#FFFDF9] dark:bg-[#0e111a]/95 border border-[#E5DFD3] dark:border-white/10 rounded-3xl shadow-2xl backdrop-blur-3xl overflow-hidden flex flex-col p-6"
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-4 border-b border-[#E5DFD3] dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <SniprLogo size={22} />
                <h3 className="text-sm font-bold text-[#1C1917] dark:text-slate-100">Snipr Preferences</h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close preferences"
                className="p-1.5 text-[#8C857B] hover:text-[#1C1917] dark:text-slate-400 dark:hover:text-slate-100 rounded-xl hover:bg-[#EFECE4] dark:hover:bg-white/10 transition-colors focus-visible:ring-2 focus-visible:ring-[#C2410C] dark:focus-visible:ring-cyan-400 focus-visible:outline-none"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto py-4 space-y-5 pr-1">
              {/* Engine Status & One-Click Updater */}
              <div className="p-3.5 rounded-2xl bg-[#EFECE4] dark:bg-slate-950/70 border border-[#DDD7CB] dark:border-white/10 flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#C2410C] dark:text-cyan-400" />
                    <span className="text-xs font-semibold text-[#1C1917] dark:text-slate-200">Downloader Core Engine</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#C2410C]/15 text-[#C2410C] dark:bg-cyan-500/15 dark:text-cyan-300 font-mono font-medium">
                      yt-dlp {engineVersion}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleUpdateEngine}
                    disabled={isUpdatingEngine}
                    className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-white bg-gradient-to-r from-[#C2410C] to-[#EA580C] dark:from-cyan-600 dark:to-blue-600 hover:from-[#9A3412] hover:to-[#C2410C] dark:hover:from-cyan-500 dark:hover:to-blue-500 rounded-xl transition-all active:scale-95 shadow-md shadow-[#C2410C]/20 dark:shadow-cyan-500/20 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${isUpdatingEngine ? 'animate-spin' : ''}`} />
                    <span>{isUpdatingEngine ? 'Updating...' : 'Update Engine'}</span>
                  </button>
                </div>
                {engineStatusMsg && (
                  <p className="text-[11px] text-[#C2410C] dark:text-cyan-300 font-mono bg-[#C2410C]/10 dark:bg-cyan-500/10 p-2 rounded-lg border border-[#C2410C]/20 dark:border-cyan-500/20">
                    {engineStatusMsg}
                  </p>
                )}
              </div>

              {/* Universal Downloads Directory */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-[#1C1917] dark:text-slate-200">
                    Universal Downloads Directory
                  </label>
                  <button
                    type="button"
                    onClick={onOpenDownloadsFolder}
                    className="flex items-center gap-1 text-[11px] font-semibold text-[#C2410C] hover:text-[#9A3412] dark:text-cyan-400 dark:hover:text-cyan-300 transition-colors"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Open in Explorer</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 mb-3">
                  <div className="flex-1 px-3 py-2 text-xs bg-[#FAF8F4] dark:bg-slate-950/70 border border-[#DDD7CB] dark:border-white/10 rounded-xl text-[#1C1917] dark:text-slate-300 font-mono truncate shadow-inner">
                    {downloadPath}
                  </div>
                  <button
                    type="button"
                    onClick={handlePickFolder}
                    className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#EFECE4] hover:bg-[#DDD7CB] dark:bg-white/10 dark:hover:bg-white/15 text-[#1C1917] dark:text-slate-200 hover:text-[#1C1917] dark:hover:text-white rounded-xl border border-[#DDD7CB] dark:border-white/10 transition-colors"
                  >
                    <Folder className="w-3.5 h-3.5 text-[#C2410C] dark:text-cyan-400" />
                    <span>Change</span>
                  </button>
                </div>

                {/* Subfolder Visual Map & Auto-Categorization */}
                <div className="p-3 bg-[#EFECE4] dark:bg-slate-950/50 rounded-2xl border border-[#DDD7CB] dark:border-white/5 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[11px] font-semibold text-[#1C1917] dark:text-slate-200 flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-[#C2410C] dark:text-cyan-400" />
                        <span>Automatic Subfolder Categorization</span>
                      </div>
                      <p className="text-[10.5px] text-[#57534E] dark:text-slate-400 mt-0.5">
                        Routes downloads into dedicated category folders based on file format:
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={categorizeSubfolders}
                      onClick={handleToggleCategorizeSubfolders}
                      className={`w-10 h-5 flex items-center rounded-full p-0.5 transition-colors flex-shrink-0 ${
                        categorizeSubfolders ? 'bg-[#C2410C] dark:bg-cyan-500' : 'bg-[#D8D1C4] dark:bg-slate-800'
                      }`}
                    >
                      <div
                        className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                          categorizeSubfolders ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {categorizeSubfolders && (
                    <div className="grid grid-cols-4 gap-1.5 pt-1 text-[10px]">
                      <div className="flex items-center gap-1 p-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-300 font-mono">
                        <Archive className="w-3 h-3 text-amber-600 dark:text-amber-400 flex-shrink-0" />
                        <span className="truncate">/Archives</span>
                      </div>
                      <div className="flex items-center gap-1 p-1.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-800 dark:text-rose-300 font-mono">
                        <Code className="w-3 h-3 text-rose-600 dark:text-rose-400 flex-shrink-0" />
                        <span className="truncate">/Programs</span>
                      </div>
                      <div className="flex items-center gap-1 p-1.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-800 dark:text-cyan-300 font-mono">
                        <Video className="w-3 h-3 text-blue-600 dark:text-cyan-400 flex-shrink-0" />
                        <span className="truncate">/Video</span>
                      </div>
                      <div className="flex items-center gap-1 p-1.5 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-800 dark:text-purple-300 font-mono">
                        <Music2 className="w-3 h-3 text-purple-600 dark:text-purple-400 flex-shrink-0" />
                        <span className="truncate">/Audio</span>
                      </div>
                      <div className="flex items-center gap-1 p-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-800 dark:text-emerald-300 font-mono">
                        <FileText className="w-3 h-3 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                        <span className="truncate">/Documents</span>
                      </div>
                      <div className="flex items-center gap-1 p-1.5 rounded-lg bg-fuchsia-500/10 border border-fuchsia-500/20 text-fuchsia-800 dark:text-fuchsia-300 font-mono">
                        <Palette className="w-3 h-3 text-fuchsia-600 dark:text-fuchsia-400 flex-shrink-0" />
                        <span className="truncate">/Creative</span>
                      </div>
                      <div className="flex items-center gap-1 p-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-800 dark:text-indigo-300 font-mono">
                        <Share2 className="w-3 h-3 text-indigo-600 dark:text-indigo-400 flex-shrink-0" />
                        <span className="truncate">/Torrents</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Browser Cookies Authentication */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-[#1C1917] dark:text-slate-200 flex items-center gap-1.5">
                    <Cookie className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>Browser Cookie Authentication</span>
                  </label>
                  <span className="text-[10px] text-[#8C857B] dark:text-slate-400 font-mono">--cookies-from-browser</span>
                </div>
                <p className="text-[11px] text-[#57534E] dark:text-slate-400 mb-2">
                  Optional. Imports session cookies to access age-restricted or private links. Leave set to <strong>None</strong> for all regular public videos (recommended):
                </p>
                <div className="grid grid-cols-5 gap-1.5">
                  {(['none', 'chrome', 'edge', 'brave', 'firefox'] as BrowserCookieType[]).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => handleCookiesChange(type)}
                      className={`px-2 py-1.5 rounded-xl border text-xs font-medium capitalize transition-all focus-visible:ring-2 focus-visible:ring-[#C2410C] dark:focus-visible:ring-cyan-400 ${
                        browserCookies === type
                          ? 'bg-amber-500/20 border-amber-600 dark:border-amber-400 text-amber-900 dark:text-amber-200 shadow-sm font-semibold'
                          : 'bg-[#FAF8F4] dark:bg-slate-950/50 border-[#DDD7CB] dark:border-white/10 text-[#57534E] dark:text-slate-400 hover:text-[#1C1917] dark:hover:text-slate-200 hover:bg-[#EFECE4] dark:hover:bg-white/5'
                      }`}
                    >
                      {type}
                    </button>
                  ))}
                </div>
                {browserCookies !== 'none' && (
                  <p className="mt-2 text-[10px] text-amber-800 dark:text-amber-300/90 bg-amber-500/10 border border-amber-500/20 p-2 rounded-xl leading-relaxed">
                    <strong>Windows Tip:</strong> When your browser is open, Windows locks its cookie database. Snipr will automatically self-heal and fallback without cookies for public videos. For private or age-restricted videos, close your browser completely before downloading.
                  </p>
                )}
              </div>

              {/* Toggles List */}
              <div className="space-y-2.5 pt-2 border-t border-[#E5DFD3] dark:border-white/5">
                {/* Editor Ready Mode Toggle */}
                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#EFECE4] dark:bg-slate-950/40 border border-[#DDD7CB] dark:border-white/5">
                  <div className="pr-4">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1C1917] dark:text-slate-200">
                      <Cpu className="w-3.5 h-3.5 text-[#C2410C] dark:text-cyan-400" />
                      <span>Default to Editor Ready (H.264 MP4)</span>
                    </div>
                    <p className="text-[11px] text-[#57534E] dark:text-slate-400 mt-0.5">
                      Prioritizes H.264 encoding for lag-free editing in Premiere Pro, After Effects, and DaVinci Resolve.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={editorReady}
                    onClick={handleToggleEditorReady}
                    className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${
                      editorReady ? 'bg-[#C2410C] dark:bg-cyan-500' : 'bg-[#D8D1C4] dark:bg-slate-800'
                    }`}
                  >
                    <div
                      className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                        editorReady ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Auto Clipboard Watcher Toggle */}
                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#EFECE4] dark:bg-slate-950/40 border border-[#DDD7CB] dark:border-white/5">
                  <div className="pr-4">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1C1917] dark:text-slate-200">
                      <Eye className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>Auto Clipboard Watcher</span>
                    </div>
                    <p className="text-[11px] text-[#57534E] dark:text-slate-400 mt-0.5">
                      When copying a media URL while Snipr is in the background, automatically focuses Snipr and pre-loads the link.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={clipboardWatcher}
                    onClick={handleToggleClipboardWatcher}
                    className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${
                      clipboardWatcher ? 'bg-indigo-600 dark:bg-indigo-500' : 'bg-[#D8D1C4] dark:bg-slate-800'
                    }`}
                  >
                    <div
                      className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                        clipboardWatcher ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Minimize to Tray on Close */}
                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#EFECE4] dark:bg-slate-950/40 border border-[#DDD7CB] dark:border-white/5">
                  <div className="pr-4">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1C1917] dark:text-slate-200">
                      <Minimize2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Minimize to Tray on Close</span>
                    </div>
                    <p className="text-[11px] text-[#57534E] dark:text-slate-400 mt-0.5">
                      Keeps Snipr active in the Windows notification tray when clicking the close button.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={minimizeToTray}
                    onClick={handleToggleMinimizeToTray}
                    className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${
                      minimizeToTray ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-[#D8D1C4] dark:bg-slate-800'
                    }`}
                  >
                    <div
                      className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                        minimizeToTray ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Sound Chime Toggle */}
                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#EFECE4] dark:bg-slate-950/40 border border-[#DDD7CB] dark:border-white/5">
                  <div className="pr-4">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1C1917] dark:text-slate-200">
                      {soundEnabled ? (
                        <Volume2 className="w-3.5 h-3.5 text-[#C2410C] dark:text-cyan-400" />
                      ) : (
                        <VolumeX className="w-3.5 h-3.5 text-[#8C857B] dark:text-slate-500" />
                      )}
                      <span>Download Completion Audio Chime</span>
                    </div>
                    <p className="text-[11px] text-[#57534E] dark:text-slate-400 mt-0.5">
                      Plays a subtle harmonic chime when any download or batch finishes.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={soundEnabled}
                    onClick={handleToggleSound}
                    className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${
                      soundEnabled ? 'bg-[#C2410C] dark:bg-cyan-500' : 'bg-[#D8D1C4] dark:bg-slate-800'
                    }`}
                  >
                    <div
                      className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                        soundEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Accessibility & Visual Zoom Controls */}
              <div className="pt-2 border-t border-[#E5DFD3] dark:border-white/5">
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-[#1C1917] dark:text-slate-200 flex items-center gap-1.5">
                    <ZoomIn className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Visual Comfort & Zoom Scale</span>
                  </label>
                  <span className="text-[10px] text-[#8C857B] dark:text-slate-400 font-mono">
                    Shortcuts: Ctrl + = / Ctrl + -
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleZoomChange(-0.1)}
                    disabled={zoomFactor <= 0.7}
                    aria-label="Zoom out"
                    className="p-2 rounded-xl bg-[#EFECE4] hover:bg-[#DDD7CB] dark:bg-white/5 dark:hover:bg-white/10 text-[#1C1917] dark:text-slate-300 hover:text-black dark:hover:text-white border border-[#DDD7CB] dark:border-white/10 transition-colors disabled:opacity-40"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>

                  <div className="flex-1 py-1.5 bg-[#FAF8F4] dark:bg-slate-950/70 border border-[#DDD7CB] dark:border-white/10 rounded-xl text-center text-xs font-mono font-semibold text-[#C2410C] dark:text-cyan-300">
                    {Math.round(zoomFactor * 100)}%
                  </div>

                  <button
                    type="button"
                    onClick={() => handleZoomChange(0.1)}
                    disabled={zoomFactor >= 1.5}
                    aria-label="Zoom in"
                    className="p-2 rounded-xl bg-[#EFECE4] hover:bg-[#DDD7CB] dark:bg-white/5 dark:hover:bg-white/10 text-[#1C1917] dark:text-slate-300 hover:text-black dark:hover:text-white border border-[#DDD7CB] dark:border-white/10 transition-colors disabled:opacity-40"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={handleResetZoom}
                    aria-label="Reset zoom to 100%"
                    className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#EFECE4] hover:bg-[#DDD7CB] dark:bg-white/5 dark:hover:bg-white/10 text-[#1C1917] dark:text-slate-300 hover:text-black dark:hover:text-white border border-[#DDD7CB] dark:border-white/10 text-xs transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>

              {/* Theme Selector */}
              <div className="pt-2 border-t border-[#E5DFD3] dark:border-white/5">
                <label className="block text-xs font-semibold text-[#1C1917] dark:text-slate-200 mb-2">
                  Appearance Theme
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleThemeSelect('system')}
                    className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border text-xs font-medium transition-all ${
                      theme === 'system'
                        ? 'bg-[#C2410C] border-[#C2410C] text-white shadow-sm dark:bg-cyan-500/20 dark:border-cyan-400 dark:text-cyan-300'
                        : 'bg-[#FAF8F4] dark:bg-slate-950/50 border-[#DDD7CB] dark:border-white/10 text-[#57534E] dark:text-slate-400 hover:text-[#1C1917] dark:hover:text-slate-200 hover:bg-[#EFECE4] dark:hover:bg-white/5'
                    }`}
                  >
                    <Laptop className="w-3.5 h-3.5" />
                    <span>System</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleThemeSelect('dark')}
                    className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border text-xs font-medium transition-all ${
                      theme === 'dark'
                        ? 'bg-[#C2410C] border-[#C2410C] text-white shadow-sm dark:bg-cyan-500/20 dark:border-cyan-400 dark:text-cyan-300'
                        : 'bg-[#FAF8F4] dark:bg-slate-950/50 border-[#DDD7CB] dark:border-white/10 text-[#57534E] dark:text-slate-400 hover:text-[#1C1917] dark:hover:text-slate-200 hover:bg-[#EFECE4] dark:hover:bg-white/5'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    <span>Dark</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleThemeSelect('light')}
                    className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border text-xs font-medium transition-all ${
                      theme === 'light'
                        ? 'bg-[#C2410C] border-[#C2410C] text-white shadow-sm dark:bg-cyan-500/20 dark:border-cyan-400 dark:text-cyan-300'
                        : 'bg-[#FAF8F4] dark:bg-slate-950/50 border-[#DDD7CB] dark:border-white/10 text-[#57534E] dark:text-slate-400 hover:text-[#1C1917] dark:hover:text-slate-200 hover:bg-[#EFECE4] dark:hover:bg-white/5'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    <span>Light</span>
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
