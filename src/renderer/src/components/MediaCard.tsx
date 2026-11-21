import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { Download, Music2, FileText, User, FolderDown, Sparkles } from 'lucide-react'
import { MediaMetadata, DownloadMode, VideoQuality, StudioPreset, StudioOptions, ProjectDestination } from '../types'
import { ScrubberHeatmap } from './ScrubberHeatmap'
import { FormatSelector } from './FormatSelector'
import { PresetSelector } from './PresetSelector'
import { StudioOptionsDrawer } from './StudioOptionsDrawer'
import { AudioStudioLayout } from './AudioStudioLayout'
import { TranscriptStudioLayout } from './TranscriptStudioLayout'
import { PlaylistStudioLayout } from './PlaylistStudioLayout'

interface MediaCardProps {
  media: MediaMetadata
  currentMode: DownloadMode
  editorReady: boolean
  destination?: ProjectDestination
  initialTime?: number
  onTimeUpdate?: (time: number) => void
  onStreamUrlResolved?: (url: string) => void
  onToggleEditorReady: (ready: boolean) => void
  onStartDownload: (params: {
    media: MediaMetadata
    mode: DownloadMode
    quality?: VideoQuality
    trimStart?: number
    trimEnd?: number
    editorReady?: boolean
    preset?: StudioPreset
    studioOptions?: StudioOptions
  }) => void
  onOpenTranscript: (media: MediaMetadata) => void
  onFrameGrabbed?: (res: { filePath: string; filename: string }) => void
}

export const MediaCard: React.FC<MediaCardProps> = ({
  media,
  currentMode,
  editorReady,
  destination,
  initialTime,
  onTimeUpdate,
  onStreamUrlResolved,
  onToggleEditorReady,
  onStartDownload,
  onOpenTranscript,
  onFrameGrabbed
}) => {
  const [selectedQuality, setSelectedQuality] = useState<VideoQuality>('1080p')
  const [preset, setPreset] = useState<StudioPreset>('standard')
  const [studioOptions, setStudioOptions] = useState<StudioOptions>({
    containerCodec: 'auto',
    lockCfr: 'off',
    stripAudio: false,
    saveCoverThumbnail: false,
    audioFormat: 'mp3',
    normalizeLoudness: false,
    removeSponsorblock: false
  })

  const [trimRange, setTrimRange] = useState<{ start: number; end: number }>({
    start: 0,
    end: media.duration || 180
  })

  const isTrimmed = trimRange.start > 0.5 || trimRange.end < (media.duration || 180) - 0.5
  const selectedFormat = media.formats.find((f) => f.quality === selectedQuality) || media.formats[0]

  const handleSelectPreset = (p: StudioPreset) => {
    setPreset(p)
    if (p === 'nle-ready') {
      setStudioOptions((prev) => ({
        ...prev,
        containerCodec: 'h264',
        lockCfr: '30',
        audioFormat: 'mp3'
      }))
      onToggleEditorReady(true)
    } else if (p === 'clean-audio') {
      setStudioOptions((prev) => ({
        ...prev,
        audioFormat: 'wav',
        normalizeLoudness: true,
        removeSponsorblock: true
      }))
    } else {
      setStudioOptions((prev) => ({
        ...prev,
        containerCodec: 'auto',
        lockCfr: 'off',
        stripAudio: false
      }))
      onToggleEditorReady(false)
    }
  }

  const handlePrimaryAction = () => {
    if (currentMode === 'transcript') {
      onOpenTranscript(media)
    } else {
      onStartDownload({
        media,
        mode: currentMode,
        quality: selectedQuality,
        trimStart: isTrimmed ? trimRange.start : undefined,
        trimEnd: isTrimmed ? trimRange.end : undefined,
        editorReady: preset === 'nle-ready' || editorReady,
        preset,
        studioOptions
      })
    }
  }

  const handleGrabFrame = async (sec: number, canvasFallback?: string) => {
    try {
      const res = await window.api.grabFrame(media.url, sec, media.title, destination, canvasFallback)
      if (res && onFrameGrabbed) {
        onFrameGrabbed(res)
      }
    } catch (err) {
      console.error('Frame grab error:', err)
    }
  }

  let sizeLabel = ''
  if (currentMode === 'video') {
    sizeLabel = selectedFormat?.estimatedSizeFormatted ? `~${selectedFormat.estimatedSizeFormatted}` : ''
  } else if (currentMode === 'audio') {
    sizeLabel = `~${media.audioEstimatedSizeFormatted}`
  }

  const categorySubfolder = currentMode === 'video' ? 'Snipr/Video' : currentMode === 'audio' ? 'Snipr/Audio' : 'Snipr/Transcripts'

  if (media.isPlaylist) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 15, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, scale: 0.98 }}
        transition={{ type: 'spring', damping: 26, stiffness: 360 }}
        className="w-full mt-5 p-5 sm:p-6 rounded-3xl paper-card transition-all"
      >
        <PlaylistStudioLayout
          media={media}
          currentMode={currentMode}
          destination={destination}
          editorReady={editorReady}
          onToggleEditorReady={onToggleEditorReady}
          onStartPlaylistDownload={(items) => {
            for (const item of items) {
              onStartDownload({
                media: item.entry,
                mode: currentMode,
                quality: item.quality,
                preset: item.preset,
                editorReady: item.editorReady,
                studioOptions: item.studioOptions
              })
            }
          }}
        />
      </motion.div>
    )
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 15, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ type: 'spring', damping: 26, stiffness: 360 }}
      className="w-full mt-5 p-5 sm:p-6 rounded-3xl paper-card transition-all"
    >
      {/* Audio Studio Workspace */}
      <div className={currentMode === 'audio' ? 'block' : 'hidden'}>
        <AudioStudioLayout
          media={media}
          destination={destination}
          initialTime={initialTime}
          onTimeUpdate={onTimeUpdate}
          onStreamUrlResolved={onStreamUrlResolved}
          onStartDownload={({ media, mode, studioOptions, trimStart, trimEnd }) => {
            onStartDownload({
              media,
              mode,
              studioOptions,
              trimStart,
              trimEnd,
              preset: studioOptions.audioFormat === 'wav' ? 'clean-audio' : 'standard'
            })
          }}
        />
      </div>

      {/* Transcript Studio Workspace - Keep mounted so background transcription continues */}
      <div className={currentMode === 'transcript' ? 'block' : 'hidden'}>
        <TranscriptStudioLayout media={media} destination={destination} />
      </div>

      {/* Video Studio Workspace */}
      <div className={currentMode === 'video' ? 'block' : 'hidden'}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN (58% / 7 cols): Live Video Preview Player & Clip Trimmer */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            {!media.isPlaylist ? (
              <ScrubberHeatmap
                duration={media.duration}
                heatmap={media.heatmap}
                chapters={media.chapters}
                fps={media.fps}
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
                onGrabFrame={handleGrabFrame}
              />
            ) : (
              <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-black border border-[#DDD7CB] dark:border-white/10 shadow-md">
                <img src={media.thumbnail} alt={media.title} className="w-full h-full object-cover" />
              </div>
            )}
          </div>

          {/* RIGHT COLUMN (42% / 5 cols): Metadata, Preset, Formats, Studio Options & CTA */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            {/* Metadata Card */}
            <div className="flex gap-4 items-start p-3.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-sm">
              <div className="relative w-24 h-16 rounded-xl overflow-hidden bg-stone-200 dark:bg-slate-900 border border-[#DDD7CB] dark:border-white/10 shadow-sm flex-shrink-0">
                {media.thumbnail ? (
                  <img src={media.thumbnail} alt={media.title} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-stone-400">
                    <Sparkles className="w-5 h-5" />
                  </div>
                )}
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
                  <span className="flex items-center gap-1 font-medium truncate max-w-[120px]">
                    <User className="w-3 h-3 text-amber-600 dark:text-cyan-400 flex-shrink-0" />
                    {media.channel}
                  </span>
                  {media.hasSubtitles && (
                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 font-semibold">
                      CC
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1 text-[10px] text-stone-500 dark:text-slate-400 font-mono mt-1">
                  <FolderDown className="w-3 h-3" />
                  <span>Saves to <strong className="text-stone-800 dark:text-slate-300">{categorySubfolder}</strong></span>
                </div>
              </div>
            </div>

            {/* Workflow Preset Bar */}
            <div className="p-3 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-sm flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-stone-700 dark:text-slate-300">Preset:</span>
              <PresetSelector currentPreset={preset} onSelectPreset={handleSelectPreset} />
            </div>

            {/* Target Resolution Formats Grid */}
            {media.formats.length > 0 && (
              <div className="p-3 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-sm">
                <FormatSelector
                  formats={media.formats}
                  selectedQuality={selectedQuality}
                  onSelectQuality={setSelectedQuality}
                  editorReady={editorReady}
                  onToggleEditorReady={onToggleEditorReady}
                />
              </div>
            )}

            {/* Studio Options Collapsible Drawer */}
            <StudioOptionsDrawer
              options={studioOptions}
              onChangeOptions={(opts) => setStudioOptions((prev) => ({ ...prev, ...opts }))}
              onGrabFrame={() => handleGrabFrame(trimRange.start)}
            />

            {/* Sticky Download CTA Card */}
            <div className="p-4 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-md flex flex-col gap-2.5 mt-auto">
              <div className="flex items-center justify-between text-xs text-stone-600 dark:text-slate-400">
                <span>Estimated Size:</span>
                <strong className="font-mono text-sm text-[#C2410C] dark:text-cyan-400 font-bold">{sizeLabel || 'Auto'}</strong>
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
                onClick={handlePrimaryAction}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-bold text-xs shadow-lg transition-all focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none bg-gradient-to-r from-[#D97706] to-[#C2410C] hover:from-amber-600 hover:to-orange-700 dark:from-cyan-600 dark:via-blue-600 dark:to-indigo-600 text-white shadow-orange-950/20 dark:shadow-cyan-500/25"
              >
                <Download className="w-4 h-4" />
                <span>Download Video {sizeLabel ? `(${sizeLabel})` : ''}</span>
              </motion.button>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  )
}
