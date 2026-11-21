import React, { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Sparkles, Film, Clapperboard, Mic2, ChevronDown, Check } from 'lucide-react'
import { StudioPreset } from '../types'

interface PresetSelectorProps {
  currentPreset: StudioPreset
  onSelectPreset: (preset: StudioPreset) => void
}

interface PresetOption {
  id: StudioPreset
  label: string
  desc: string
  icon: React.ComponentType<{ className?: string }>
  badge: string
}

const PRESETS: PresetOption[] = [
  {
    id: 'standard',
    label: 'Standard',
    desc: 'Original best quality container & codecs',
    icon: Sparkles,
    badge: 'Default'
  },
  {
    id: 'nle-ready',
    label: 'NLE Ready (Premiere / AE)',
    desc: 'H.264 MP4, 30fps CFR lock, 48kHz audio for stutter-free editing',
    icon: Film,
    badge: 'Editing'
  },
  {
    id: 'clean-audio',
    label: 'Clean Audio / VO',
    desc: '48kHz WAV + -14 LUFS loudness normalized + SponsorBlock skipped',
    icon: Mic2,
    badge: 'Audio'
  }
]

export const PresetSelector: React.FC<PresetSelectorProps> = ({ currentPreset, onSelectPreset }) => {
  const [isOpen, setIsOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  const activeOption = PRESETS.find((p) => p.id === currentPreset) || PRESETS[0]
  const IconComponent = activeOption.icon

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [isOpen])

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-label={`Workflow Preset: ${activeOption.label}`}
        aria-expanded={isOpen}
        className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#EFECE4] hover:bg-[#E8E4DA] dark:bg-slate-900/80 dark:hover:bg-slate-800/90 border border-[#DDD7CB] dark:border-slate-700/60 hover:border-stone-400 dark:hover:border-slate-600 text-xs text-stone-900 dark:text-slate-200 transition-all shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400"
      >
        <IconComponent className="w-3.5 h-3.5 text-amber-600 dark:text-cyan-400" />
        <span className="font-medium text-stone-800 dark:text-slate-200 truncate max-w-[140px]">{activeOption.label}</span>
        <ChevronDown className={`w-3 h-3 text-stone-500 dark:text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.96 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 top-full mt-1.5 w-72 sm:w-80 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] backdrop-blur-2xl border border-[#DDD7CB] dark:border-white/10 shadow-[0_4px_24px_rgba(28,25,23,0.12)] dark:shadow-2xl p-1.5 z-50 flex flex-col gap-1 origin-top-right max-w-[calc(100vw-2.5rem)]"
          >
            <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-stone-500 dark:text-slate-400">
              Workflow Presets
            </div>
            {PRESETS.map((p) => {
              const ItemIcon = p.icon
              const isSelected = p.id === currentPreset
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onSelectPreset(p.id)
                    setIsOpen(false)
                  }}
                  className={`w-full flex items-start gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors ${
                    isSelected
                      ? 'bg-amber-500/15 border border-amber-600/30 dark:bg-cyan-500/15 dark:border-cyan-500/30'
                      : 'hover:bg-[#EFECE4] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <div
                    className={`mt-0.5 p-1 rounded-lg flex-shrink-0 ${
                      isSelected
                        ? 'bg-amber-500/20 text-amber-700 dark:bg-cyan-500/20 dark:text-cyan-300'
                        : 'bg-stone-200/70 text-stone-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <ItemIcon className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className={`text-xs font-medium whitespace-normal ${isSelected ? 'text-stone-900 dark:text-white font-semibold' : 'text-stone-800 dark:text-slate-200'}`}>
                        {p.label}
                      </span>
                      {isSelected ? (
                        <Check className="w-3.5 h-3.5 text-amber-600 dark:text-cyan-400 flex-shrink-0" />
                      ) : (
                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-stone-200 text-stone-700 border border-stone-300 dark:bg-white/10 dark:text-slate-300 dark:border-white/10 flex-shrink-0">
                          {p.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-stone-500 dark:text-slate-400 mt-0.5 leading-snug whitespace-normal break-words">{p.desc}</p>
                  </div>
                </button>
              )
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
