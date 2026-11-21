import React, { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Sliders,
  ChevronDown,
  Film,
  Scissors,
  Volume2,
  Check,
  Camera,
  Layers,
  ShieldCheck,
  Gauge
} from 'lucide-react'
import { StudioOptions } from '../types'

interface StudioOptionsDrawerProps {
  options: StudioOptions
  onChangeOptions: (opts: Partial<StudioOptions>) => void
  onGrabFrame?: () => void
}

export const StudioOptionsDrawer: React.FC<StudioOptionsDrawerProps> = ({
  options,
  onChangeOptions,
  onGrabFrame
}) => {
  const [isOpen, setIsOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<'codec' | 'scene' | 'audio'>('codec')

  return (
    <div className="w-full mt-3 flex flex-col items-center">
      {/* Subtle Collapsed Toggle Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-label="Studio Options"
        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium text-stone-600 hover:text-stone-900 dark:text-slate-400 dark:hover:text-slate-200 bg-[#EFECE4] hover:bg-[#E8E4DA] dark:bg-slate-900/40 dark:hover:bg-slate-800/60 border border-[#DDD7CB] dark:border-slate-800 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400"
      >
        <Sliders className="w-3 h-3 text-amber-600 dark:text-cyan-400/80" />
        <span>Studio Options</span>
        <ChevronDown className={`w-3 h-3 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {/* Expanded Animated Drawer */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0, scale: 0.98 }}
            animate={{ opacity: 1, height: 'auto', scale: 1 }}
            exit={{ opacity: 0, height: 0, scale: 0.98 }}
            transition={{ duration: 0.22, ease: 'easeInOut' }}
            className="w-full mt-3 overflow-hidden rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 backdrop-blur-md shadow-[0_4px_24px_rgba(28,25,23,0.08)] dark:shadow-xl transition-colors"
          >
            {/* Tabs Header */}
            <div className="flex border-b border-[#E5DFD3] dark:border-white/[0.08] bg-[#FAF8F4] dark:bg-[#0c0d16] px-3 pt-2 gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('codec')}
                className={`flex items-center gap-1.5 pb-2 px-2.5 text-xs font-medium border-b-2 transition-colors ${
                  activeTab === 'codec'
                    ? 'border-[#C2410C] text-[#C2410C] dark:border-cyan-400 dark:text-cyan-300 font-semibold'
                    : 'border-transparent text-stone-500 hover:text-stone-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Film className="w-3.5 h-3.5" />
                <span>Codec & Frame</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('scene')}
                className={`flex items-center gap-1.5 pb-2 px-2.5 text-xs font-medium border-b-2 transition-colors ${
                  activeTab === 'scene'
                    ? 'border-[#C2410C] text-[#C2410C] dark:border-cyan-400 dark:text-cyan-300 font-semibold'
                    : 'border-transparent text-stone-500 hover:text-stone-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Thumbnail & Artwork</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('audio')}
                className={`flex items-center gap-1.5 pb-2 px-2.5 text-xs font-medium border-b-2 transition-colors ${
                  activeTab === 'audio'
                    ? 'border-[#C2410C] text-[#C2410C] dark:border-cyan-400 dark:text-cyan-300 font-semibold'
                    : 'border-transparent text-stone-500 hover:text-stone-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>Audio & Cleanup</span>
              </button>
            </div>

            {/* Tab Contents */}
            <div className="p-4 text-xs">
              {activeTab === 'codec' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {/* Container / Codec */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-medium text-stone-500 dark:text-slate-400">Container / Codec</label>
                    <div className="flex flex-col gap-1">
                      {[
                        { id: 'auto', label: 'Auto (Original Stream)' },
                        { id: 'h264', label: 'H.264 MP4 (Universal)' },
                        { id: 'prores', label: 'Apple ProRes 422 (.mov)' }
                      ].map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onChangeOptions({ containerCodec: item.id as any })}
                          className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                            options.containerCodec === item.id
                              ? 'bg-amber-500/15 text-amber-950 dark:bg-cyan-500/15 dark:text-cyan-200 border border-amber-600/30 dark:border-cyan-500/30 font-semibold'
                              : 'bg-[#EFECE4] text-stone-800 hover:bg-[#E8E4DA] dark:bg-slate-800/40 dark:text-slate-300 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <span className="text-[11px]">{item.label}</span>
                          {options.containerCodec === item.id && <Check className="w-3 h-3 text-[#C2410C] dark:text-cyan-400" />}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Lock Constant Frame Rate (CFR) */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-medium text-stone-500 dark:text-slate-400">Constant Frame Rate (CFR)</label>
                    <div className="flex flex-col gap-1">
                      {[
                        { id: 'off', label: 'Off (Variable VFR)' },
                        { id: '30', label: 'Lock 30 fps (Broadcast)' },
                        { id: '60', label: 'Lock 60 fps (Smooth)' }
                      ].map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onChangeOptions({ lockCfr: item.id as any })}
                          className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                            options.lockCfr === item.id
                              ? 'bg-amber-500/15 text-amber-950 dark:bg-cyan-500/15 dark:text-cyan-200 border border-amber-600/30 dark:border-cyan-500/30 font-semibold'
                              : 'bg-[#EFECE4] text-stone-800 hover:bg-[#E8E4DA] dark:bg-slate-800/40 dark:text-slate-300 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <span className="text-[11px]">{item.label}</span>
                          {options.lockCfr === item.id && <Check className="w-3 h-3 text-[#C2410C] dark:text-cyan-400" />}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Strip Audio */}
                  <div className="flex flex-col gap-2">
                    <label className="text-[11px] font-medium text-stone-500 dark:text-slate-400">B-Roll Optimization</label>
                    <label className="flex items-start gap-2.5 p-2 rounded-xl bg-[#EFECE4] hover:bg-[#E8E4DA] dark:bg-slate-800/40 dark:hover:bg-slate-800/70 cursor-pointer border border-[#DDD7CB] dark:border-slate-700/40">
                      <input
                        type="checkbox"
                        checked={options.stripAudio}
                        onChange={(e) => onChangeOptions({ stripAudio: e.target.checked })}
                        className="mt-0.5 accent-[#C2410C] dark:accent-cyan-400 rounded"
                      />
                      <div>
                        <div className="text-[11px] font-medium text-stone-900 dark:text-slate-200">Strip Audio (-an)</div>
                        <div className="text-[10px] text-stone-500 dark:text-slate-400 mt-0.5 leading-snug">
                          Save disk space when grabbing pure visual reference or background B-roll.
                        </div>
                      </div>
                    </label>
                  </div>
                </div>
              )}

              {activeTab === 'scene' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Save Cover Thumbnail */}
                  <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#EFECE4] hover:bg-[#E8E4DA] dark:bg-slate-800/40 dark:hover:bg-slate-800/70 cursor-pointer border border-[#DDD7CB] dark:border-slate-700/40">
                    <input
                      type="checkbox"
                      checked={options.saveCoverThumbnail}
                      onChange={(e) => onChangeOptions({ saveCoverThumbnail: e.target.checked })}
                      className="mt-0.5 accent-[#C2410C] dark:accent-cyan-400 rounded"
                    />
                    <div>
                      <div className="text-[11px] font-medium text-stone-900 dark:text-slate-200 flex items-center gap-1.5">
                        <Camera className="w-3.5 h-3.5 text-amber-600 dark:text-cyan-400" />
                        <span>Save Cover Thumbnail (PNG)</span>
                      </div>
                      <div className="text-[10px] text-stone-500 dark:text-slate-400 mt-1 leading-snug">
                        Saves an uncompressed PNG thumbnail alongside the video file for reference boards and moodboards.
                      </div>
                    </div>
                  </label>
                </div>
              )}

              {activeTab === 'audio' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {/* Audio Format */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-medium text-stone-500 dark:text-slate-400">Audio Container</label>
                    <div className="flex flex-col gap-1">
                      {[
                        { id: 'mp3', label: 'MP3 (320 kbps High Quality)' },
                        { id: 'wav', label: 'WAV (48 kHz Uncompressed PCM)' }
                      ].map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onChangeOptions({ audioFormat: item.id as any })}
                          className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                            options.audioFormat === item.id
                              ? 'bg-amber-500/15 text-amber-950 dark:bg-cyan-500/15 dark:text-cyan-200 border border-amber-600/30 dark:border-cyan-500/30 font-semibold'
                              : 'bg-[#EFECE4] text-stone-800 hover:bg-[#E8E4DA] dark:bg-slate-800/40 dark:text-slate-300 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <span className="text-[11px]">{item.label}</span>
                          {options.audioFormat === item.id && <Check className="w-3 h-3 text-[#C2410C] dark:text-cyan-400" />}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Normalize Loudness (-14 LUFS) */}
                  <div className="flex flex-col gap-2">
                    <label className="text-[11px] font-medium text-stone-500 dark:text-slate-400">Loudness Mastering</label>
                    <label className="flex items-start gap-2.5 p-2 rounded-xl bg-[#EFECE4] hover:bg-[#E8E4DA] dark:bg-slate-800/40 dark:hover:bg-slate-800/70 cursor-pointer border border-[#DDD7CB] dark:border-slate-700/40">
                      <input
                        type="checkbox"
                        checked={options.normalizeLoudness}
                        onChange={(e) => onChangeOptions({ normalizeLoudness: e.target.checked })}
                        className="mt-0.5 accent-[#C2410C] dark:accent-cyan-400 rounded"
                      />
                      <div>
                        <div className="text-[11px] font-medium text-stone-900 dark:text-slate-200 flex items-center gap-1">
                          <Gauge className="w-3 h-3 text-amber-600 dark:text-cyan-400" />
                          <span>Normalize to -14 LUFS</span>
                        </div>
                        <div className="text-[10px] text-stone-500 dark:text-slate-400 mt-0.5 leading-snug">
                          Standard broadcast loudness normalization.
                        </div>
                      </div>
                    </label>
                  </div>

                  {/* Auto-Skip SponsorBlock */}
                  <div className="flex flex-col gap-2">
                    <label className="text-[11px] font-medium text-stone-500 dark:text-slate-400">Content Cleanup</label>
                    <label className="flex items-start gap-2.5 p-2 rounded-xl bg-[#EFECE4] hover:bg-[#E8E4DA] dark:bg-slate-800/40 dark:hover:bg-slate-800/70 cursor-pointer border border-[#DDD7CB] dark:border-slate-700/40">
                      <input
                        type="checkbox"
                        checked={options.removeSponsorblock}
                        onChange={(e) => onChangeOptions({ removeSponsorblock: e.target.checked })}
                        className="mt-0.5 accent-[#C2410C] dark:accent-cyan-400 rounded"
                      />
                      <div>
                        <div className="text-[11px] font-medium text-stone-900 dark:text-slate-200 flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3 text-amber-600 dark:text-cyan-400" />
                          <span>Auto-Skip SponsorBlock</span>
                        </div>
                        <div className="text-[10px] text-stone-500 dark:text-slate-400 mt-0.5 leading-snug">
                          Strips sponsors, self-promos, and intros.
                        </div>
                      </div>
                    </label>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
