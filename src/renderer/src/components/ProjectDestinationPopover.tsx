import React, { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Folder, FolderOpen, Tag, ChevronDown, Check, X, RotateCcw } from 'lucide-react'
import { ProjectDestination } from '../types'

interface ProjectDestinationPopoverProps {
  destination?: ProjectDestination
  onChangeDestination: (dest: ProjectDestination | undefined) => void
}

const COMMON_PREFIXES = ['Ref_', 'Broll_', 'SFX_', 'Motion_', 'Asset_']

export const ProjectDestinationPopover: React.FC<ProjectDestinationPopoverProps> = ({
  destination,
  onChangeDestination
}) => {
  const [isOpen, setIsOpen] = useState(false)
  const [customPrefix, setCustomPrefix] = useState(destination?.prefix || '')
  const popoverRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [isOpen])

  const handlePickFolder = async () => {
    const picked = await window.api.chooseFolder(destination?.folder)
    if (picked) {
      onChangeDestination({
        folder: picked,
        prefix: customPrefix
      })
    }
  }

  const handleSelectPrefix = (pref: string) => {
    const next = destination?.prefix === pref ? '' : pref
    setCustomPrefix(next)
    if (destination?.folder) {
      onChangeDestination({
        folder: destination.folder,
        prefix: next
      })
    } else {
      onChangeDestination({
        folder: '',
        prefix: next
      })
    }
  }

  const handleResetToDefault = () => {
    onChangeDestination(undefined)
    setCustomPrefix('')
    setIsOpen(false)
  }

  const displayFolderName = destination?.folder
    ? destination.folder.split(/[/\\]/).filter(Boolean).pop() || 'Project'
    : 'Downloads'

  const hasCustomDestination = Boolean(destination?.folder || destination?.prefix)

  return (
    <div className="relative" ref={popoverRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-label={`Destination folder: ${displayFolderName}`}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs transition-all shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 ${
          hasCustomDestination
            ? 'bg-amber-500/15 border border-amber-600/40 text-amber-900 dark:bg-cyan-500/15 dark:border-cyan-500/40 dark:text-cyan-200'
            : 'bg-[#EFECE4] hover:bg-[#E8E4DA] border border-[#DDD7CB] text-stone-700 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:border-slate-700/80 dark:text-slate-300'
        }`}
      >
        <Folder className="w-3 h-3 text-amber-600 dark:text-cyan-400" />
        <span className="font-medium max-w-[120px] truncate">{displayFolderName}</span>
        {destination?.prefix && (
          <span className="text-[10px] font-mono px-1 rounded bg-amber-100 text-amber-900 border border-amber-300 dark:bg-cyan-950 dark:text-cyan-300 dark:border-cyan-800">
            {destination.prefix}
          </span>
        )}
        <ChevronDown className={`w-3 h-3 text-stone-400 dark:text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.96 }}
            transition={{ duration: 0.15 }}
            className="absolute left-0 top-full mt-1.5 w-80 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] backdrop-blur-xl border border-[#DDD7CB] dark:border-white/10 shadow-[0_4px_24px_rgba(28,25,23,0.12)] dark:shadow-2xl p-3 z-50 flex flex-col gap-3 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#E5DFD3] dark:border-slate-800">
              <span className="font-semibold text-stone-900 dark:text-slate-200">Active Project Destination</span>
              {hasCustomDestination && (
                <button
                  type="button"
                  onClick={handleResetToDefault}
                  className="text-[10px] text-stone-500 hover:text-[#C2410C] dark:text-slate-400 dark:hover:text-cyan-300 flex items-center gap-1"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Reset Default</span>
                </button>
              )}
            </div>

            {/* Folder Picker */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-medium text-stone-500 dark:text-slate-400 uppercase tracking-wider">
                Destination Folder
              </label>
              <div className="flex items-center gap-2">
                <div className="flex-1 px-2.5 py-1.5 rounded-xl bg-[#EFECE4] border border-[#DDD7CB] text-stone-800 dark:bg-slate-900 dark:border-slate-700/70 dark:text-slate-300 text-xs truncate">
                  {destination?.folder || 'Universal Snipr Downloads'}
                </div>
                <button
                  type="button"
                  onClick={handlePickFolder}
                  className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-600/30 text-amber-900 dark:bg-cyan-500/20 dark:hover:bg-cyan-500/30 dark:border-cyan-500/40 dark:text-cyan-300 font-medium transition-colors"
                >
                  Browse
                </button>
              </div>
            </div>

            {/* Prefix Selector */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-medium text-stone-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <Tag className="w-3 h-3 text-amber-600 dark:text-cyan-400" />
                <span>Filename Prefix (Organize B-Roll / Ref)</span>
              </label>

              <div className="flex flex-wrap gap-1.5">
                {COMMON_PREFIXES.map((p) => {
                  const isSelected = destination?.prefix === p
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handleSelectPrefix(p)}
                      className={`px-2 py-0.5 rounded-lg font-mono text-[11px] transition-colors ${
                        isSelected
                          ? 'bg-[#C2410C] text-white font-bold dark:bg-cyan-500 dark:text-black'
                          : 'bg-[#EFECE4] text-stone-700 hover:bg-[#E8E4DA] border border-[#DDD7CB] dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:border-slate-700/60'
                      }`}
                    >
                      {p}
                    </button>
                  )
                })}
              </div>

              {/* Custom prefix input */}
              <div className="mt-1 flex items-center gap-1.5">
                <input
                  type="text"
                  value={customPrefix}
                  onChange={(e) => {
                    setCustomPrefix(e.target.value)
                    onChangeDestination({
                      folder: destination?.folder || '',
                      prefix: e.target.value
                    })
                  }}
                  placeholder="Custom prefix (e.g. Ep01_)..."
                  className="flex-1 px-2.5 py-1 rounded-xl bg-[#EFECE4] border border-[#DDD7CB] text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-[#C2410C] dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200 dark:placeholder-slate-500 dark:focus:border-cyan-400"
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
