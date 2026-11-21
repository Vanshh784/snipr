import React from 'react'
import { Check, Sparkles, Film, Cpu } from 'lucide-react'
import { FormatOption, VideoQuality } from '../types'

interface FormatSelectorProps {
  formats: FormatOption[]
  selectedQuality: VideoQuality
  onSelectQuality: (quality: VideoQuality) => void
  editorReady: boolean
  onToggleEditorReady: (ready: boolean) => void
}

export const FormatSelector: React.FC<FormatSelectorProps> = ({
  formats,
  selectedQuality,
  onSelectQuality,
  editorReady,
  onToggleEditorReady
}) => {
  const availableFormats = formats.filter((f) => f.isAvailable)
  const displayFormats = availableFormats.length > 0 ? availableFormats : formats

  return (
    <div className="w-full mt-3">
      {/* Editor Ready Mode Toggle Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 mb-3 rounded-xl bg-[#EFECE4] dark:bg-black/40 border border-[#DDD7CB] dark:border-white/10 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <Film className="w-3.5 h-3.5 text-amber-600 dark:text-cyan-400" />
          <span className="text-xs font-semibold text-stone-900 dark:text-slate-200">Video Encoding</span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:bg-cyan-500/15 dark:text-cyan-300 font-mono">
            {editorReady ? 'H.264 MP4 (NLE Ready)' : 'Best Quality (Original)'}
          </span>
        </div>

        {/* Segmented Pill Selector for Codec */}
        <div className="flex items-center p-0.5 rounded-lg bg-[#FAF8F4] dark:bg-slate-950/80 border border-[#DDD7CB] dark:border-white/10">
          <button
            type="button"
            onClick={() => onToggleEditorReady(false)}
            aria-pressed={!editorReady}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-all focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none ${
              !editorReady
                ? 'bg-stone-900 text-stone-100 dark:bg-white/15 dark:text-white shadow-sm font-semibold'
                : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
            }`}
          >
            Best Quality
          </button>
          <button
            type="button"
            onClick={() => onToggleEditorReady(true)}
            aria-pressed={editorReady}
            className={`flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md transition-all focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none ${
              editorReady
                ? 'bg-[#C2410C] dark:bg-gradient-to-r dark:from-cyan-600 dark:to-blue-600 text-white shadow-sm font-semibold'
                : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
            }`}
            title="Encodes/prefers H.264 so videos import smoothly into Premiere Pro, After Effects, and DaVinci Resolve without lag"
          >
            <Cpu className="w-3 h-3 text-white" />
            <span>Editor Ready (H.264)</span>
          </button>
        </div>
      </div>

      <div className="text-xs font-semibold text-stone-900 dark:text-slate-200 mb-2.5 flex items-center justify-between">
        <span className="flex items-center gap-1.5">
          <span>Target Resolution</span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:bg-cyan-500/15 dark:text-cyan-400 font-normal">
            Pre-download verified
          </span>
        </span>
        <span className="text-[11px] text-stone-500 dark:text-slate-400 font-mono">Auto-merges MP4</span>
      </div>

      <div
        role="radiogroup"
        aria-label="Video quality options"
        className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5"
      >
        {displayFormats.map((f) => {
          const isSelected = selectedQuality === f.quality
          const isUltra = f.height >= 2160
          const isQHD = f.height === 1440

          return (
            <button
              key={f.quality}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={`${f.label}, estimated size ${f.estimatedSizeFormatted}`}
              onClick={() => onSelectQuality(f.quality)}
              className={`relative flex flex-col items-start p-3 rounded-xl border transition-all text-left group focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none ${
                isSelected
                  ? 'bg-amber-500/10 dark:bg-gradient-to-br dark:from-cyan-600/25 dark:via-blue-600/20 dark:to-cyan-500/10 border-[#C2410C] dark:border-cyan-400 text-[#1C1917] dark:text-white shadow-sm dark:shadow-cyan-500/20'
                  : 'bg-[#FFFDF9] hover:bg-[#F5F1E8] border-[#DDD7CB] hover:border-stone-400 dark:bg-slate-900/40 dark:hover:bg-slate-800/60 dark:border-white/[0.08] text-stone-800 dark:text-slate-300 dark:hover:border-white/20'
              }`}
            >
              <div className="w-full flex items-center justify-between">
                <span className="text-xs font-bold flex items-center gap-1 tracking-tight">
                  {f.label}
                  {isUltra && (
                    <Sparkles className="w-3.5 h-3.5 text-amber-500 animate-pulse" />
                  )}
                  {isQHD && (
                    <span className="text-[9px] px-1 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-mono">2K</span>
                  )}
                </span>
                {isSelected && (
                  <div className="w-4 h-4 rounded-full bg-[#C2410C] dark:bg-cyan-500 flex items-center justify-center shadow-sm">
                    <Check className="w-2.5 h-2.5 text-white" />
                  </div>
                )}
              </div>

              <div className="w-full flex items-center justify-between mt-1.5">
                <span
                  className={`text-[11px] font-mono ${
                    isSelected ? 'text-[#C2410C] dark:text-cyan-300 font-semibold' : 'text-stone-500 dark:text-slate-400 group-hover:text-stone-900 dark:group-hover:text-slate-200'
                  }`}
                >
                  ~{f.estimatedSizeFormatted}
                </span>
                <span className="text-[10px] text-stone-400 dark:text-slate-500 font-mono uppercase">
                  {editorReady ? 'H.264' : f.ext}
                </span>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
