import React, { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Search,
  Sparkles,
  Film,
  Clapperboard,
  Mic2,
  Video,
  FileText,
  FolderOpen,
  History,
  Settings,
  Scissors,
  Check,
  Volume2,
  Layers
} from 'lucide-react'
import { DownloadMode, StudioPreset } from '../types'
import { SniprLogo } from './SniprLogo'

export interface CommandItem {
  id: string
  title: string
  category: 'Presets' | 'Modes' | 'Navigation' | 'Actions'
  icon: React.ComponentType<{ className?: string }>
  shortcut?: string
  action: () => void
}

interface CommandPaletteProps {
  isOpen: boolean
  onClose: () => void
  onSelectMode: (mode: DownloadMode) => void
  onSelectPreset: (preset: StudioPreset) => void
  onOpenVault: () => void
  onOpenDownloader: () => void
  onOpenDownloadsFolder: () => void
  onOpenHistory: () => void
  onOpenSettings: () => void
  onClearQueue: () => void
  onToggleSound: () => void
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  onSelectMode,
  onSelectPreset,
  onOpenVault,
  onOpenDownloader,
  onOpenDownloadsFolder,
  onOpenHistory,
  onOpenSettings,
  onClearQueue,
  onToggleSound
}) => {
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const commands: CommandItem[] = [
    // Presets
    {
      id: 'preset-standard',
      title: 'Preset: Standard (Original Best Quality)',
      category: 'Presets',
      icon: Sparkles,
      action: () => onSelectPreset('standard')
    },
    {
      id: 'preset-nle',
      title: 'Preset: NLE Ready (H.264 MP4, 30fps CFR, 48kHz audio)',
      category: 'Presets',
      icon: Film,
      action: () => onSelectPreset('nle-ready')
    },
    {
      id: 'mode-styleframes',
      title: 'Switch Mode: Styleframes (SaaS & Motion Reference Extractor)',
      category: 'Modes',
      icon: Clapperboard,
      action: () => {
        onOpenDownloader()
        onSelectMode('styleframes')
      }
    },
    {
      id: 'preset-audio',
      title: 'Preset: Clean Audio / VO (48kHz WAV, -14 LUFS Normalized)',
      category: 'Presets',
      icon: Mic2,
      action: () => onSelectPreset('clean-audio')
    },

    // Modes
    {
      id: 'mode-video',
      title: 'Switch Mode: Video (Up to 8K MP4)',
      category: 'Modes',
      icon: Video,
      action: () => {
        onOpenDownloader()
        onSelectMode('video')
      }
    },
    {
      id: 'mode-audio',
      title: 'Switch Mode: Audio (320kbps MP3 / 48kHz WAV)',
      category: 'Modes',
      icon: Mic2,
      action: () => {
        onOpenDownloader()
        onSelectMode('audio')
      }
    },
    {
      id: 'mode-transcript',
      title: 'Switch Mode: Transcript (Platform & Local Whisper AI)',
      category: 'Modes',
      icon: FileText,
      action: () => {
        onOpenDownloader()
        onSelectMode('transcript')
      }
    },

    // Navigation
    {
      id: 'nav-vault',
      title: 'Open Visual Asset Vault (Swipe File & Reference Grid)',
      category: 'Navigation',
      icon: Layers,
      action: onOpenVault
    },
    {
      id: 'nav-downloader',
      title: 'Open Downloader & Trimmer View',
      category: 'Navigation',
      icon: Scissors,
      action: onOpenDownloader
    },
    {
      id: 'nav-downloads',
      title: 'Open Snipr Downloads Folder in File Explorer',
      category: 'Navigation',
      icon: FolderOpen,
      action: onOpenDownloadsFolder
    },
    {
      id: 'nav-history',
      title: 'Open Searchable Download History',
      category: 'Navigation',
      icon: History,
      action: onOpenHistory
    },
    {
      id: 'nav-settings',
      title: 'Open Preferences & Settings',
      category: 'Navigation',
      icon: Settings,
      action: onOpenSettings
    },

    // Actions
    {
      id: 'action-clear-queue',
      title: 'Clear Completed Queue Items',
      category: 'Actions',
      icon: Check,
      action: onClearQueue
    },
    {
      id: 'action-toggle-sound',
      title: 'Toggle Audio Completion Chime',
      category: 'Actions',
      icon: Volume2,
      action: onToggleSound
    }
  ]

  const filtered = commands.filter((c) =>
    c.title.toLowerCase().includes(query.toLowerCase()) ||
    c.category.toLowerCase().includes(query.toLowerCase())
  )

  useEffect(() => {
    setSelectedIndex(0)
  }, [query])

  useEffect(() => {
    if (isOpen) {
      setQuery('')
      setSelectedIndex(0)
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }, [isOpen])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filtered.length))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex((prev) => (prev - 1 + filtered.length) % Math.max(1, filtered.length))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (filtered[selectedIndex]) {
        filtered[selectedIndex].action()
        onClose()
      }
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-black/50 dark:bg-black/75 backdrop-blur-md">
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -10 }}
            transition={{ duration: 0.15 }}
            className="w-full max-w-xl rounded-2xl bg-[#FFFDF9] dark:bg-[#0d0f17]/95 border border-[#E5DFD3] dark:border-slate-700/80 shadow-2xl overflow-hidden flex flex-col"
          >
            {/* Search Input */}
            <div className="flex items-center px-4 py-3.5 border-b border-[#E5DFD3] dark:border-slate-800 gap-3">
              <Search className="w-4 h-4 text-[#8C857B] dark:text-slate-400" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Type a command or search..."
                className="flex-1 bg-transparent text-sm text-[#1C1917] dark:text-slate-100 placeholder-[#8C857B] dark:placeholder-slate-500 focus:outline-none"
              />
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#EFECE4] dark:bg-slate-800 text-[#57534E] dark:text-slate-400 border border-[#DDD7CB] dark:border-slate-700/60">
                ESC
              </span>
            </div>

            {/* Command Results List */}
            <div className="max-h-80 overflow-y-auto p-2 flex flex-col gap-1">
              {filtered.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#8C857B] dark:text-slate-500">
                  No commands match &ldquo;{query}&rdquo;
                </div>
              ) : (
                filtered.map((item, index) => {
                  const Icon = item.icon
                  const isSelected = index === selectedIndex
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        item.action()
                        onClose()
                      }}
                      onMouseEnter={() => setSelectedIndex(index)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left transition-colors border ${
                        isSelected
                          ? 'bg-[#C2410C]/10 text-[#1C1917] border-[#C2410C]/30 dark:bg-cyan-500/15 dark:text-white dark:border-cyan-500/30'
                          : 'text-[#57534E] dark:text-slate-300 hover:bg-[#EFECE4] dark:hover:bg-slate-800/40 border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`p-1.5 rounded-lg ${
                            isSelected
                              ? 'bg-[#C2410C]/15 text-[#C2410C] dark:bg-cyan-500/20 dark:text-cyan-300'
                              : 'bg-[#EFECE4] text-[#8C857B] dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-xs font-medium">{item.title}</span>
                      </div>
                      <span className="text-[10px] text-[#8C857B] dark:text-slate-500 uppercase font-mono tracking-wider">
                        {item.category}
                      </span>
                    </button>
                  )
                })
              )}
            </div>

            {/* Footer */}
            <div className="px-4 py-2 border-t border-[#E5DFD3] dark:border-slate-800/80 bg-[#FAF8F4] dark:bg-slate-950/40 flex items-center justify-between text-[11px] text-[#8C857B] dark:text-slate-500">
              <div className="flex items-center gap-3">
                <span>↑↓ Navigate</span>
                <span>↵ Select</span>
                <span>ESC Close</span>
              </div>
              <div className="flex items-center gap-1.5 font-mono text-[10px] text-[#C2410C] dark:text-cyan-400/80">
                <SniprLogo size={14} withGlow={false} />
                <span>Snipr Studio</span>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
