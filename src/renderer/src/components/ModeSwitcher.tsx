import React from 'react'
import { motion } from 'framer-motion'
import { Video, Music2, FileText, Clapperboard } from 'lucide-react'
import { DownloadMode } from '../types'

interface ModeSwitcherProps {
  currentMode: DownloadMode
  onModeChange: (mode: DownloadMode) => void
}

const MODES: {
  id: DownloadMode
  label: string
  sublabel: string
  icon: React.ComponentType<{ className?: string }>
  darkGradient: string
  lightGradient: string
  glowClass: string
}[] = [
  {
    id: 'video',
    label: 'Video',
    sublabel: 'MP4 up to 8K',
    icon: Video,
    darkGradient: 'from-cyan-600 via-blue-600 to-indigo-600',
    lightGradient: 'from-[#C2410C] to-[#EA580C]',
    glowClass: 'shadow-orange-900/20 dark:shadow-cyan-500/30'
  },
  {
    id: 'audio',
    label: 'Audio',
    sublabel: '320k MP3',
    icon: Music2,
    darkGradient: 'from-purple-600 via-fuchsia-600 to-pink-500',
    lightGradient: 'from-[#D97706] to-[#B45309]',
    glowClass: 'shadow-amber-900/20 dark:shadow-purple-500/30'
  },
  {
    id: 'transcript',
    label: 'Transcript',
    sublabel: 'Clean Text',
    icon: FileText,
    darkGradient: 'from-emerald-600 via-teal-600 to-cyan-600',
    lightGradient: 'from-[#047857] to-[#059669]',
    glowClass: 'shadow-emerald-900/20 dark:shadow-emerald-500/30'
  },
  {
    id: 'styleframes',
    label: 'Styleframes',
    sublabel: 'Motion Ref',
    icon: Clapperboard,
    darkGradient: 'from-amber-600 via-orange-600 to-rose-600',
    lightGradient: 'from-[#B45309] to-[#92400E]',
    glowClass: 'shadow-amber-900/20 dark:shadow-orange-500/30'
  }
]

export const ModeSwitcher: React.FC<ModeSwitcherProps> = ({ currentMode, onModeChange }) => {
  return (
    <div className="flex justify-center my-3 w-full px-2" role="tablist" aria-label="Output format mode">
      <div className="relative flex items-center p-1.5 bg-[#FFFDF9] dark:bg-[#0f111a]/90 border border-[#E5DFD3] dark:border-white/[0.09] rounded-2xl backdrop-blur-2xl shadow-[0_1px_3px_rgba(28,25,23,0.06),0_6px_16px_rgba(28,25,23,0.04)] dark:shadow-xl dark:shadow-black/30 transition-colors">
        {MODES.map((mode) => {
          const isActive = currentMode === mode.id
          const Icon = mode.icon

          return (
            <button
              key={mode.id}
              role="tab"
              aria-selected={isActive}
              aria-label={`${mode.label} mode (${mode.sublabel})`}
              onClick={() => onModeChange(mode.id)}
              className={`relative z-10 flex items-center gap-2 px-4 sm:px-6 py-2 text-xs font-semibold rounded-xl transition-all duration-300 focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none ${
                isActive
                  ? 'text-white'
                  : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200 hover:bg-stone-100 dark:hover:bg-white/[0.04]'
              }`}
            >
              {isActive && (
                <motion.div
                  layoutId="active-mode-pill"
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                  className={`absolute inset-0 bg-gradient-to-r ${mode.lightGradient} dark:${mode.darkGradient} rounded-xl shadow-md ${mode.glowClass}`}
                />
              )}
              <span className="relative z-10 flex items-center gap-2">
                <Icon className={`w-3.5 h-3.5 ${isActive ? 'animate-pulse' : ''}`} />
                <span className="tracking-tight">{mode.label}</span>
                <span className="hidden sm:inline-block text-[10px] opacity-85 font-normal ml-0.5">
                  ({mode.sublabel})
                </span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
