import React, { useEffect, useState } from 'react'
import {
  Minus,
  Square,
  Copy,
  X,
  Sun,
  Moon,
  Settings,
  FolderOpen,
  History,
  Volume2,
  VolumeX,
  Layers,
  Search,
  Command,
  Files as FilesIcon,
  Puzzle,
  Zap,
  Clock
} from 'lucide-react'
import { ProjectDestination } from '../types'
import { ProjectDestinationPopover } from './ProjectDestinationPopover'
import { SniprLogo } from './SniprLogo'
import { SpeedLimitPopover } from './SpeedLimitPopover'

interface TitlebarProps {
  theme: 'dark' | 'light'
  onToggleTheme: () => void
  onOpenSettings: () => void
  onOpenDownloadsFolder: () => void
  soundEnabled: boolean
  onToggleSound: () => void
  currentView: 'downloader' | 'files' | 'history' | 'vault'
  onToggleView: (view: 'downloader' | 'files' | 'history' | 'vault') => void
  destination?: ProjectDestination
  onChangeDestination: (dest: ProjectDestination | undefined) => void
  onOpenCommandPalette: () => void
  activeFilesCount?: number
  onOpenExtensionModal: () => void
  onOpenRules?: () => void
  onOpenScheduler?: () => void
}

export const Titlebar: React.FC<TitlebarProps> = ({
  theme,
  onToggleTheme,
  onOpenSettings,
  onOpenDownloadsFolder,
  soundEnabled,
  onToggleSound,
  currentView,
  onToggleView,
  destination,
  onChangeDestination,
  onOpenCommandPalette,
  activeFilesCount = 0,
  onOpenExtensionModal,
  onOpenRules,
  onOpenScheduler
}) => {
  const [isMaximized, setIsMaximized] = useState(false)
  const [hasNativeOverlay, setHasNativeOverlay] = useState(false)
  const isMac = window.api.platform === 'darwin' || (typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac'))

  useEffect(() => {
    window.api.isMaximized().then(setIsMaximized)
    const cleanup = window.api.onMaximizeChange((max) => setIsMaximized(max))
    
    // Check if Windows Window Controls Overlay is active
    if (typeof window !== 'undefined' && (window.navigator as any)?.windowControlsOverlay) {
      const wco = (window.navigator as any).windowControlsOverlay
      setHasNativeOverlay(Boolean(wco.visible))
      const onGeometryChange = (e: any) => setHasNativeOverlay(Boolean(e.visible))
      wco.addEventListener?.('geometrychange', onGeometryChange)
      return () => {
        cleanup()
        wco.removeEventListener?.('geometrychange', onGeometryChange)
      }
    } else {
      // On Windows desktop Electron build, titleBarOverlay is active by default
      const isWin = typeof navigator !== 'undefined' && navigator.userAgent.includes('Windows')
      setHasNativeOverlay(isWin)
    }

    return cleanup
  }, [])

  const handleMinimize = () => window.api.minimize()
  const handleMaximize = async () => {
    const max = await window.api.maximize()
    setIsMaximized(max)
  }
  const handleClose = () => window.api.close()

  const isLight = theme === 'light'

  return (
    <div className="titlebar-drag h-11 w-full flex items-center justify-between px-3.5 select-none border-b border-[#E5DFD3] dark:border-white/[0.08] bg-[#FAF8F4]/95 dark:bg-[#07080c]/90 backdrop-blur-2xl z-50 transition-colors duration-200">
      {/* Brand & Mode / Destination Pills */}
      <div className={`flex items-center gap-2 ${isMac ? 'pl-20' : ''}`}>
        <SniprLogo size={22} />
        <span className="font-extrabold text-xs tracking-wider uppercase text-stone-900 dark:bg-clip-text dark:text-transparent dark:bg-gradient-to-r dark:from-cyan-300 dark:via-white dark:to-blue-200">
          Snipr
        </span>

        {/* View Switcher Pill: Downloader | Files | History | Vault */}
        <div className="titlebar-no-drag flex items-center p-0.5 rounded-full bg-[#EFECE4] dark:bg-white/[0.06] border border-[#DDD7CB] dark:border-white/10 ml-1">
          <button
            type="button"
            onClick={() => onToggleView('downloader')}
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-all ${
              currentView === 'downloader'
                ? 'bg-[#C2410C] dark:bg-cyan-500 text-white dark:text-black font-semibold shadow-sm'
                : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white'
            }`}
          >
            Downloader
          </button>

          <button
            type="button"
            onClick={() => onToggleView('files')}
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-all flex items-center gap-1 ${
              currentView === 'files'
                ? 'bg-[#C2410C] dark:bg-cyan-500 text-white dark:text-black font-semibold shadow-sm'
                : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white'
            }`}
          >
            <FilesIcon className="w-2.5 h-2.5" />
            <span>Files</span>
            {activeFilesCount > 0 && (
              <span className={`text-[9px] px-1 py-0.2 rounded-full font-bold ${
                currentView === 'files'
                  ? 'bg-black/20 text-white dark:text-black'
                  : 'bg-amber-600 text-white dark:bg-cyan-400 dark:text-black'
              }`}>
                {activeFilesCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onToggleView('history')}
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-all flex items-center gap-1 ${
              currentView === 'history'
                ? 'bg-[#C2410C] dark:bg-cyan-500 text-white dark:text-black font-semibold shadow-sm'
                : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white'
            }`}
          >
            <History className="w-2.5 h-2.5" />
            <span>History</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleView('vault')}
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-all flex items-center gap-1 ${
              currentView === 'vault'
                ? 'bg-[#C2410C] dark:bg-cyan-500 text-white dark:text-black font-semibold shadow-sm'
                : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white'
            }`}
          >
            <Layers className="w-2.5 h-2.5" />
            <span>Vault</span>
          </button>
        </div>

        {/* Project Destination Popover */}
        <div className="titlebar-no-drag hidden sm:block">
          <ProjectDestinationPopover
            destination={destination}
            onChangeDestination={onChangeDestination}
          />
        </div>
      </div>

      {/* Center pure drag region */}
      <div className="flex-1 h-full" />

      {/* Right Controls */}
      <div className="titlebar-no-drag flex items-center gap-1.5">
        {/* Companion Browser Extension Installer Button */}
        <button
          type="button"
          onClick={onOpenExtensionModal}
          aria-label="Browser Companion Extension"
          title="Browser Extension (1-Click Install in Chrome, Edge, Brave)"
          className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-stone-700 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white bg-[#EFECE4] hover:bg-[#E8E4DA] dark:bg-white/[0.05] dark:hover:bg-white/[0.1] border border-[#DDD7CB] dark:border-white/[0.08] rounded-lg transition-all active:scale-95 shadow-sm focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none"
        >
          <Puzzle className="w-3.5 h-3.5 text-amber-600 dark:text-cyan-400" />
          <span className="hidden md:inline text-[11px]">Extension</span>
        </button>

        {/* Quick Open Downloads Folder */}
        <button
          type="button"
          onClick={onOpenDownloadsFolder}
          aria-label="Open Snipr Downloads folder in File Explorer"
          title="Open Snipr Downloads Folder (Video, Audio, Transcripts)"
          className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-stone-700 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white bg-[#EFECE4] hover:bg-[#E8E4DA] dark:bg-white/[0.05] dark:hover:bg-white/[0.1] border border-[#DDD7CB] dark:border-white/[0.08] rounded-lg transition-all active:scale-95 shadow-sm focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none"
        >
          <FolderOpen className="w-3.5 h-3.5 text-amber-600 dark:text-blue-400" />
          <span className="hidden md:inline text-[11px]">Downloads</span>
        </button>

        {/* Bandwidth Limiter & Gaming Auto-Throttle Popover */}
        <SpeedLimitPopover />

        {/* Smart Rules Engine Button */}
        {onOpenRules && (
          <button
            type="button"
            onClick={onOpenRules}
            aria-label="Smart Rules Automation Engine"
            title="Smart Rules (Ctrl+K)"
            className="w-7 h-7 flex items-center justify-center rounded-lg text-stone-600 dark:text-slate-400 hover:text-amber-600 dark:hover:text-cyan-400 hover:bg-[#EFECE4] dark:hover:bg-white/[0.08] transition-colors focus-visible:outline-none"
          >
            <Zap className="w-3.5 h-3.5 fill-current" />
          </button>
        )}

        {/* Scheduler Button */}
        {onOpenScheduler && (
          <button
            type="button"
            onClick={onOpenScheduler}
            aria-label="Download Scheduler & Auto-Sleep"
            title="Download Scheduler"
            className="w-7 h-7 flex items-center justify-center rounded-lg text-stone-600 dark:text-slate-400 hover:text-amber-600 dark:hover:text-cyan-400 hover:bg-[#EFECE4] dark:hover:bg-white/[0.08] transition-colors focus-visible:outline-none"
          >
            <Clock className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Chime Sound Mute/Unmute */}
        <button
          type="button"
          onClick={onToggleSound}
          aria-label={soundEnabled ? 'Mute completion chime' : 'Enable completion chime'}
          title={soundEnabled ? 'Completion Chime: Active (Click to mute)' : 'Completion Chime: Muted (Click to enable)'}
          className="w-7 h-7 flex items-center justify-center rounded-lg text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200 hover:bg-[#EFECE4] dark:hover:bg-white/[0.08] transition-colors focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none"
        >
          {soundEnabled ? (
            <Volume2 className="w-3.5 h-3.5 text-amber-600 dark:text-cyan-400" />
          ) : (
            <VolumeX className="w-3.5 h-3.5 text-stone-400 dark:text-slate-500" />
          )}
        </button>

        {/* Theme Toggle (Sun / Moon) */}
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          title={theme === 'dark' ? 'Switch to Paper Light Mode' : 'Switch to OLED Dark Mode'}
          className="w-7 h-7 flex items-center justify-center rounded-lg text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200 hover:bg-[#EFECE4] dark:hover:bg-white/[0.08] transition-colors focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none"
        >
          {theme === 'dark' ? (
            <Sun className="w-3.5 h-3.5 text-amber-400" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-stone-700" />
          )}
        </button>

        {/* Settings Button */}
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open settings and engine preferences"
          title="Settings, Engine Updater & Cookies"
          className="w-7 h-7 flex items-center justify-center rounded-lg text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200 hover:bg-[#EFECE4] dark:hover:bg-white/[0.08] transition-colors focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>

        {isMac ? null : hasNativeOverlay ? (
          // Spacer for native Windows minimize, maximize, close buttons
          <div className="w-[138px] h-full flex-shrink-0" />
        ) : (
          <>
            <div className="h-4 w-[1px] bg-stone-300 dark:bg-white/10 mx-1" />

            {/* Custom Fallback Window Buttons for Windows if overlay disabled */}
            <button
              type="button"
              onClick={handleMinimize}
              aria-label="Minimize window"
              className="w-8 h-7 flex items-center justify-center rounded-lg text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-100 hover:bg-stone-200/60 dark:hover:bg-white/[0.1] active:bg-stone-300/60 dark:active:bg-white/[0.15] transition-colors focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none"
              title="Minimize"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={handleMaximize}
              aria-label={isMaximized ? 'Restore window size' : 'Maximize window'}
              className="w-8 h-7 flex items-center justify-center rounded-lg text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-100 hover:bg-stone-200/60 dark:hover:bg-white/[0.1] active:bg-stone-300/60 dark:active:bg-white/[0.15] transition-colors focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none"
              title={isMaximized ? 'Restore' : 'Maximize'}
            >
              {isMaximized ? (
                <Copy className="w-3 h-3 rotate-180" />
              ) : (
                <Square className="w-3 h-3" />
              )}
            </button>

            <button
              type="button"
              onClick={handleClose}
              aria-label="Close window"
              className="w-8 h-7 flex items-center justify-center rounded-lg text-stone-600 dark:text-slate-400 hover:text-white hover:bg-rose-600 active:bg-rose-700 transition-colors focus-visible:ring-2 focus-visible:ring-rose-400 focus-visible:outline-none"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </>
        )}
      </div>
    </div>
  )
}
