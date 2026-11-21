import React, { useState } from 'react'
import { motion } from 'framer-motion'
import {
  Music2,
  FolderDown,
  User,
  Sparkles,
  Volume2,
  ShieldCheck,
  Layers,
  Check,
  Download
} from 'lucide-react'
import { MediaMetadata, ProjectDestination, StudioOptions } from '../types'
import { ScrubberHeatmap } from './ScrubberHeatmap'

interface AudioStudioLayoutProps {
  media: MediaMetadata
  destination?: ProjectDestination
  initialTime?: number
  onTimeUpdate?: (time: number) => void
  onStreamUrlResolved?: (url: string) => void
  onStartDownload: (params: {
    media: MediaMetadata
    mode: 'audio'
    studioOptions: StudioOptions
    trimStart?: number
    trimEnd?: number
  }) => void
}

type AudioFormatType = 'wav' | 'mp3' | 'flac' | 'm4a'

interface AudioCardOption {
  format: AudioFormatType
  title: string
  subtitle: string
  badge: string
  qualityDesc: string
  estSizeMultiplier: number
}

const AUDIO_FORMAT_OPTIONS: AudioCardOption[] = [
  {
    format: 'wav',
    title: 'WAV 48kHz Studio',
    subtitle: 'Uncompressed 24-bit PCM',
    badge: 'Studio Master',
    qualityDesc: 'Pristine master for DAW & Premiere',
    estSizeMultiplier: 0.28
  },
  {
    format: 'mp3',
    title: 'MP3 320kbps',
    subtitle: 'Constant Bitrate (CBR)',
    badge: 'Universal',
    qualityDesc: 'Maximum fidelity standard MP3',
    estSizeMultiplier: 0.04
  },
  {
    format: 'flac',
    title: 'FLAC Lossless',
    subtitle: 'Bit-perfect audio archive',
    badge: 'Lossless',
    qualityDesc: 'Zero quality loss with smaller size',
    estSizeMultiplier: 0.18
  },
  {
    format: 'm4a',
    title: 'M4A AAC',
    subtitle: 'Apple & Web High Efficiency',
    badge: 'Optimized',
    qualityDesc: 'Clear highs with minimal file size',
    estSizeMultiplier: 0.03
  }
]

export const AudioStudioLayout: React.FC<AudioStudioLayoutProps> = ({
  media,
  destination,
  initialTime,
  onTimeUpdate,
  onStreamUrlResolved,
  onStartDownload
}) => {
  const [selectedFormat, setSelectedFormat] = useState<AudioFormatType>('mp3')
  const [normalizeLoudness, setNormalizeLoudness] = useState<boolean>(true)
  const [removeSponsorblock, setRemoveSponsorblock] = useState<boolean>(true)

  const [trimRange, setTrimRange] = useState<{ start: number; end: number }>({
    start: 0,
    end: media.duration || 180
  })

  const isTrimmed = trimRange.start > 0.5 || trimRange.end < (media.duration || 180) - 0.5
  const activeOption = AUDIO_FORMAT_OPTIONS.find((o) => o.format === selectedFormat) || AUDIO_FORMAT_OPTIONS[1]

  // Calculate estimated file size
  const durationSec = isTrimmed ? trimRange.end - trimRange.start : (media.duration || 180)
  const estMb = Math.round(durationSec * activeOption.estSizeMultiplier * 10) / 10
  const estSizeFormatted = estMb > 1024 ? `${(estMb / 1024).toFixed(1)} GB` : `${estMb} MB`

  const handleDownload = () => {
    const studioOptions: StudioOptions = {
      containerCodec: 'auto',
      lockCfr: 'off',
      stripAudio: false,
      saveCoverThumbnail: false,
      audioFormat: selectedFormat,
      normalizeLoudness,
      removeSponsorblock
    }

    onStartDownload({
      media,
      mode: 'audio',
      studioOptions,
      trimStart: isTrimmed ? trimRange.start : undefined,
      trimEnd: isTrimmed ? trimRange.end : undefined
    })
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* LEFT COLUMN: Audio Trimmer & Timeline Scrubber */}
      <div className="lg:col-span-7 flex flex-col gap-4">
        <ScrubberHeatmap
          duration={media.duration}
          heatmap={media.heatmap}
          chapters={media.chapters}
          fps={media.fps || 30}
          start={trimRange.start}
          end={trimRange.end}
          initialTime={initialTime}
          thumbnailUrl={media.thumbnail}
          mediaUrl={media.url}
          streamUrl={media.streamUrl}
          aspectRatio={media.aspectRatio}
          onChange={(s, e) => setTrimRange({ start: s, end: e })}
          onTimeUpdate={onTimeUpdate}
          onStreamUrlResolved={onStreamUrlResolved}
        />
      </div>

      {/* RIGHT COLUMN: Audio Format Cards, Processing Options & CTA */}
      <div className="lg:col-span-5 flex flex-col gap-4">
        {/* Track Metadata Card */}
        <div className="flex gap-4 items-start p-3.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-sm">
          <div className="relative w-20 h-16 rounded-xl overflow-hidden bg-stone-200 dark:bg-slate-900 border border-[#DDD7CB] dark:border-white/10 shadow-sm flex-shrink-0 flex items-center justify-center">
            {media.thumbnail ? (
              <img src={media.thumbnail} alt={media.title} className="w-full h-full object-cover" />
            ) : (
              <Music2 className="w-6 h-6 text-amber-600 dark:text-cyan-400" />
            )}
            <div className="absolute top-1 left-1 p-1 rounded-md bg-black/70 backdrop-blur-md text-white">
              <Music2 className="w-3 h-3 text-amber-400 dark:text-cyan-400" />
            </div>
            {media.durationFormatted && (
              <div className="absolute bottom-1 right-1 px-1.5 py-0.2 rounded bg-black/85 text-[9.5px] font-mono text-white font-semibold">
                {media.durationFormatted}
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0">
            <h2 className="text-sm font-bold text-stone-900 dark:text-slate-100 line-clamp-2 leading-snug">
              {media.title}
            </h2>
            <div className="flex items-center gap-2 mt-1 text-[11px] text-stone-600 dark:text-slate-400">
              <span className="flex items-center gap-1 font-medium truncate max-w-[140px]">
                <User className="w-3 h-3 text-amber-600 dark:text-cyan-400 flex-shrink-0" />
                {media.channel}
              </span>
            </div>
            <div className="flex items-center gap-1 text-[10px] text-stone-500 dark:text-slate-400 font-mono mt-1">
              <FolderDown className="w-3 h-3" />
              <span>Saves to <strong className="text-stone-800 dark:text-slate-300">Snipr/Audio</strong></span>
            </div>
          </div>
        </div>

        {/* 1. Audio Format & Quality Cards (2x2 Grid) */}
        <div className="p-3.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-sm space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-stone-900 dark:text-slate-200">Audio Format & Fidelity</span>
            <span className="text-[10px] font-mono font-semibold text-amber-700 dark:text-cyan-400">
              {activeOption.badge}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {AUDIO_FORMAT_OPTIONS.map((opt) => {
              const isSelected = selectedFormat === opt.format
              return (
                <button
                  key={opt.format}
                  type="button"
                  onClick={() => setSelectedFormat(opt.format)}
                  className={`p-2.5 rounded-xl border text-left transition-all relative flex flex-col justify-between ${
                    isSelected
                      ? 'border-amber-600 dark:border-cyan-400 bg-amber-500/10 dark:bg-cyan-500/10 shadow-sm'
                      : 'border-[#DDD7CB] dark:border-white/10 bg-stone-50/60 dark:bg-white/[0.03] hover:border-stone-400 dark:hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="text-xs font-bold text-stone-900 dark:text-white truncate">
                      {opt.title}
                    </span>
                    {isSelected && (
                      <div className="w-3.5 h-3.5 rounded-full bg-amber-600 dark:bg-cyan-400 text-white dark:text-black flex items-center justify-center flex-shrink-0">
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </div>
                    )}
                  </div>
                  <div className="text-[10px] text-stone-500 dark:text-slate-400 leading-tight truncate">
                    {opt.subtitle}
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {/* 2. Audio Processing Options */}
        <div className="p-3.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-sm space-y-2.5">
          <span className="text-xs font-bold text-stone-900 dark:text-slate-200 block">Audio Processing</span>

          <div className="space-y-2">
            {/* Loudness Normalization */}
            <label className="flex items-center justify-between p-2 rounded-xl bg-stone-50 dark:bg-white/[0.03] border border-[#DDD7CB] dark:border-white/5 cursor-pointer hover:bg-stone-100/60 dark:hover:bg-white/[0.06] transition-colors">
              <div className="flex items-center gap-2">
                <Volume2 className="w-3.5 h-3.5 text-amber-600 dark:text-cyan-400" />
                <div>
                  <span className="text-xs font-semibold text-stone-900 dark:text-slate-200 block">
                    Normalize to -14 LUFS
                  </span>
                  <span className="text-[10px] text-stone-500 dark:text-slate-400">
                    Broadcast standard loudness (Spotify, YouTube, Podcasting)
                  </span>
                </div>
              </div>
              <input
                type="checkbox"
                checked={normalizeLoudness}
                onChange={(e) => setNormalizeLoudness(e.target.checked)}
                className="w-4 h-4 rounded accent-amber-600 dark:accent-cyan-400 cursor-pointer"
              />
            </label>

            {/* Skip SponsorBlock */}
            <label className="flex items-center justify-between p-2 rounded-xl bg-stone-50 dark:bg-white/[0.03] border border-[#DDD7CB] dark:border-white/5 cursor-pointer hover:bg-stone-100/60 dark:hover:bg-white/[0.06] transition-colors">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <span className="text-xs font-semibold text-stone-900 dark:text-slate-200 block">
                    Skip SponsorBlock
                  </span>
                  <span className="text-[10px] text-stone-500 dark:text-slate-400">
                    Auto-cuts sponsored segments, intros & outro promotions
                  </span>
                </div>
              </div>
              <input
                type="checkbox"
                checked={removeSponsorblock}
                onChange={(e) => setRemoveSponsorblock(e.target.checked)}
                className="w-4 h-4 rounded accent-emerald-600 dark:accent-emerald-400 cursor-pointer"
              />
            </label>
          </div>
        </div>

        {/* 3. Sticky Download CTA Card */}
        <div className="p-4 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-md flex flex-col gap-2.5 mt-auto">
          <div className="flex items-center justify-between text-xs text-stone-600 dark:text-slate-400">
            <span>Estimated Size:</span>
            <strong className="font-mono text-sm text-[#C2410C] dark:text-cyan-400 font-bold">
              ~{estSizeFormatted}
            </strong>
          </div>

          {isTrimmed && (
            <div className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">
              Trim Active: {Math.round(trimRange.end - trimRange.start)}s ({Math.round(trimRange.start)}s - {Math.round(trimRange.end)}s)
            </div>
          )}

          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={handleDownload}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-bold text-xs shadow-lg transition-all text-white bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700 dark:from-cyan-600 dark:via-blue-600 dark:to-indigo-600 shadow-orange-950/20 dark:shadow-cyan-500/25"
          >
            <Download className="w-4 h-4" />
            <span>Download Studio Audio ({activeOption.title})</span>
          </motion.button>
        </div>
      </div>
    </div>
  )
}
