import React, { useState, useRef, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Clapperboard,
  Plus,
  Trash2,
  Download,
  Sparkles,
  Check,
  X,
  Keyboard,
  CheckCircle2,
  AlertCircle
} from 'lucide-react'
import { MediaMetadata, ProjectDestination } from '../types'
import { StudioVideoPlayer, StudioVideoPlayerHandle } from './StudioVideoPlayer'
import {
  detectAspectRatio,
  AspectRatio,
  getAspectRatioBadgeClasses
} from '../../../shared/aspectRatio'

interface StyleframesWorkspaceProps {
  media: MediaMetadata
  destination?: ProjectDestination
  initialTime?: number
  onTimeUpdate?: (time: number) => void
  onStreamUrlResolved?: (url: string) => void
  onSaveToVault?: (count: number, targetDir?: string) => void
}

interface ManualMarker {
  id: string
  timestamp: number
  timestampFormatted: string
  thumbnailUrl: string
}

function formatTime(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '00:00.0'
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  const ms = Math.floor((seconds % 1) * 10)
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms}`
}

export const StyleframesWorkspace: React.FC<StyleframesWorkspaceProps> = ({
  media,
  destination,
  initialTime,
  onTimeUpdate,
  onStreamUrlResolved,
  onSaveToVault
}) => {
  const [streamUrl, setStreamUrl] = useState<string>(media.streamUrl || '')
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(() => {
    if (typeof initialTime === 'number' && initialTime > 0) return initialTime
    return media.currentTime || 0
  })
  const [videoDuration, setVideoDuration] = useState(media.duration || 180)

  const onTimeUpdateRef = useRef(onTimeUpdate)
  onTimeUpdateRef.current = onTimeUpdate

  const updateCurrentTime = useCallback(
    (time: number) => {
      const clamped = Math.max(0, Math.min(videoDuration || 180, time))
      setCurrentTime(clamped)
      onTimeUpdateRef.current?.(clamped)
    },
    [videoDuration]
  )

  useEffect(() => {
    if (typeof initialTime === 'number' && initialTime >= 0 && Math.abs(currentTime - initialTime) > 0.15) {
      setCurrentTime(initialTime)
    }
  }, [initialTime])

  const [currentAspect, setCurrentAspect] = useState<AspectRatio>(() => {
    if (media.aspectRatio && media.aspectRatio !== 'other') return media.aspectRatio
    if (media.width && media.height) return detectAspectRatio(media.width, media.height)
    return '16:9'
  })
  const [videoResolution, setVideoResolution] = useState<string>(
    media.width && media.height ? `${media.width}x${media.height}` : ''
  )

  useEffect(() => {
    if (media.aspectRatio && media.aspectRatio !== 'other') {
      setCurrentAspect(media.aspectRatio)
    } else if (media.width && media.height) {
      setCurrentAspect(detectAspectRatio(media.width, media.height))
    }
    if (media.width && media.height) {
      setVideoResolution(`${media.width}x${media.height}`)
    }
  }, [media.aspectRatio, media.width, media.height])

  // Player ref for instant offscreen canvas frame capture
  const playerRef = useRef<StudioVideoPlayerHandle>(null)

  // In-app non-blocking toast notifications
  const [toast, setToast] = useState<{ id: string; title: string; message: string; type: 'success' | 'error' | 'info' } | null>(null)
  const showToast = useCallback((title: string, message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ id: `toast-${Date.now()}`, title, message, type })
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 4500)
    return () => clearTimeout(timer)
  }, [toast])

  // Timeline scrubber state
  const timelineTrackRef = useRef<HTMLDivElement>(null)
  const [isDraggingPlayhead, setIsDraggingPlayhead] = useState(false)
  const [isHoveringTrack, setIsHoveringTrack] = useState(false)
  const [hoverPercent, setHoverPercent] = useState(0)

  // Manual markers state
  const [markers, setMarkers] = useState<ManualMarker[]>([])
  const [isExtractingManual, setIsExtractingManual] = useState(false)

  // Fetch direct playable stream URL
  const fetchStreamUrl = useCallback(() => {
    if (media.streamUrl) {
      setStreamUrl(media.streamUrl)
      return
    }
    window.api
      .getStreamUrl(media.url)
      .then((url) => {
        if (url) {
          setStreamUrl(url)
          onStreamUrlResolved?.(url)
        }
      })
      .catch((err) => console.warn('[Styleframes] Stream URL resolution error:', err))
  }, [media.url, media.streamUrl, onStreamUrlResolved])

  useEffect(() => {
    fetchStreamUrl()
  }, [fetchStreamUrl])

  // Frame stepping (, and .)
  const stepFrame = useCallback(
    (framesCount: number) => {
      setIsPlaying(false)
      const fps = media.fps || 30
      const delta = framesCount * (1 / fps)
      const next = Math.max(0, Math.min(videoDuration, currentTime + delta))
      updateCurrentTime(next)
    },
    [videoDuration, currentTime, media.fps, updateCurrentTime]
  )

  // Drop Marker (M key or button) with offscreen canvas capture fallback
  const handleDropMarker = useCallback(async () => {
    const time = currentTime
    const mins = Math.floor(time / 60)
    const secs = (time % 60).toFixed(1)
    const formatted = `${String(mins).padStart(2, '0')}:${secs.padStart(4, '0')}`
    const id = `mark-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`

    // Instant offscreen canvas capture from active <video>
    const canvasFallback = playerRef.current?.captureCanvasFrame() || ''
    const initialThumb = canvasFallback || media.thumbnail || ''

    const newMarker: ManualMarker = {
      id,
      timestamp: time,
      timestampFormatted: formatted,
      thumbnailUrl: initialThumb
    }

    setMarkers((prev) => [...prev, newMarker].sort((a, b) => a.timestamp - b.timestamp))

    // Asynchronously grab exact high-precision frame with canvas fallback
    try {
      const grabbed = await window.api.grabFrame(
        media.url,
        time,
        `${media.title || 'styleframe'}_${formatted.replace(':', '_')}`,
        destination,
        canvasFallback
      )
      if (grabbed?.dataUrl || grabbed?.previewUrl) {
        const realThumb = grabbed.dataUrl || grabbed.previewUrl
        setMarkers((prev) =>
          prev.map((m) => (m.id === id ? { ...m, thumbnailUrl: realThumb } : m))
        )
      }
    } catch (err) {
      console.warn('[Styleframes] Background frame grab error:', err)
    }
  }, [currentTime, media.url, media.title, media.thumbnail, destination])

  // Global Keyboard listener for M, Space, and , / .
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['input', 'textarea'].includes((e.target as HTMLElement).tagName.toLowerCase())) return

      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault()
        handleDropMarker()
      } else if (e.key === ' ') {
        e.preventDefault()
        setIsPlaying((prev) => !prev)
      } else if (e.key === ',') {
        e.preventDefault()
        stepFrame(-1)
      } else if (e.key === '.') {
        e.preventDefault()
        stepFrame(1)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleDropMarker, stepFrame])

  const handleDeleteMarker = (id: string) => {
    setMarkers((prev) => prev.filter((m) => m.id !== id))
  }

  // Timeline mouse scrubbing math
  const playheadPercent = videoDuration > 0 ? Math.max(0, Math.min(100, (currentTime / videoDuration) * 100)) : 0
  const hoverTime = (hoverPercent / 100) * videoDuration

  const getTimeFromMouseEvent = useCallback(
    (e: MouseEvent | React.MouseEvent) => {
      if (!timelineTrackRef.current || videoDuration <= 0) return 0
      const rect = timelineTrackRef.current.getBoundingClientRect()
      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left))
      const pct = (x / rect.width) * 100
      return (pct / 100) * videoDuration
    },
    [videoDuration]
  )

  const handleTrackMouseDown = (e: React.MouseEvent) => {
    e.preventDefault()
    setIsPlaying(false)
    setIsDraggingPlayhead(true)
    const t = getTimeFromMouseEvent(e)
    updateCurrentTime(t)
  }

  const handleTrackMouseMove = (e: React.MouseEvent) => {
    if (!timelineTrackRef.current) return
    const rect = timelineTrackRef.current.getBoundingClientRect()
    const pct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100))
    setHoverPercent(pct)
  }

  useEffect(() => {
    if (!isDraggingPlayhead) return
    const handleMouseMove = (e: MouseEvent) => {
      const t = getTimeFromMouseEvent(e)
      updateCurrentTime(t)
    }
    const handleMouseUp = () => {
      setIsDraggingPlayhead(false)
      onTimeUpdateRef.current?.(currentTime)
    }
    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isDraggingPlayhead, getTimeFromMouseEvent, updateCurrentTime, currentTime])

  // Extract Marked PNGs
  const handleExtractMarkedPNGs = async () => {
    if (markers.length === 0) return
    setIsExtractingManual(true)
    try {
      const paths = await window.api.getCategoryPaths()
      const folder = destination?.folder || paths.styleframes || paths.base
      const framesToSave = await Promise.all(
        markers.map(async (m) => {
          const fallback = m.thumbnailUrl.startsWith('data:') ? m.thumbnailUrl : undefined
          const grabbed = await window.api.grabFrame(
            media.url,
            m.timestamp,
            `${media.title}_${m.timestampFormatted}`,
            destination,
            fallback
          )
          return {
            path: grabbed?.filePath || '',
            timestamp: m.timestamp
          }
        })
      )
      const validFrames = framesToSave.filter((f) => Boolean(f.path))
      const savedPaths = await window.api.saveSelectedStyleframes(validFrames, folder, media.title, true)
      const targetFolder = savedPaths.length > 0 ? savedPaths[0].replace(/[/\\][^/\\]+$/, '') : folder
      onSaveToVault?.(validFrames.length, targetFolder)
      showToast('Styleframes Extracted', `Successfully indexed ${validFrames.length} styleframe(s) into Vault!`, 'success')
    } catch (err: any) {
      console.error('[Styleframes] Failed to extract markers:', err)
      showToast('Extraction Error', `Error extracting styleframes: ${err.message}`, 'error')
    } finally {
      setIsExtractingManual(false)
    }
  }

  return (
    <div className="w-full mt-4 flex flex-col gap-4 text-stone-900 dark:text-slate-100">
      {/* Top Header & Fast Action */}
      <div className="flex items-center justify-between pb-2 border-b border-[#E5DFD3] dark:border-white/[0.08] gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Clapperboard className="w-4 h-4 text-amber-600 dark:text-cyan-400 shrink-0" />
          <h2 className="text-sm font-bold tracking-tight shrink-0">Styleframes</h2>
          {media.title && (
            <span
              className="text-xs text-stone-500 dark:text-slate-400 truncate max-w-[160px] sm:max-w-[300px]"
              title={media.title}
            >
              {media.title}
            </span>
          )}
          {/* Detected Aspect Ratio Badge */}
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase shadow-sm border ${getAspectRatioBadgeClasses(
              currentAspect
            )}`}
          >
            {currentAspect}
          </span>
          {videoResolution && (
            <span className="hidden sm:inline-block px-1.5 py-0.5 rounded text-[10px] font-mono text-stone-500 dark:text-slate-400 bg-[#EFECE4] dark:bg-white/[0.05] border border-[#DDD7CB] dark:border-white/10">
              {videoResolution}
            </span>
          )}
        </div>

        {markers.length > 0 && (
          <button
            type="button"
            disabled={isExtractingManual}
            onClick={handleExtractMarkedPNGs}
            className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#D97706] to-[#C2410C] hover:from-amber-600 hover:to-orange-700 text-white font-bold text-xs shadow-sm transition-all flex items-center gap-1.5 active:scale-95 disabled:opacity-50 cursor-pointer font-sans"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isExtractingManual ? 'Extracting...' : `Extract Marked PNGs (${markers.length})`}</span>
          </button>
        )}
      </div>

      {/* Main Workspace Layout */}
      <div className="flex flex-col gap-3">
          {/* Hardware-Accelerated Video Player */}
          <div
            className={`overflow-hidden rounded-2xl transition-all duration-300 flex items-center justify-center ${
              currentAspect === '9:16'
                ? 'max-h-[380px] w-auto max-w-[220px] mx-auto'
                : currentAspect === '4:5'
                ? 'max-h-[340px] w-auto max-w-[270px] mx-auto'
                : currentAspect === '1:1'
                ? 'max-h-[320px] w-auto max-w-[320px] mx-auto'
                : currentAspect === '4:3'
                ? 'max-h-[280px] w-auto max-w-[370px] mx-auto'
                : 'w-full max-h-[380px]'
            }`}
          >
            <StudioVideoPlayer
              ref={playerRef}
              src={streamUrl || ''}
              poster={media.thumbnail}
              currentTime={currentTime}
              duration={videoDuration}
              fps={media.fps || 30}
              aspectRatio={currentAspect}
              isPlaying={isPlaying}
              isScrubbing={isDraggingPlayhead}
              onPlayStateChange={setIsPlaying}
              onTimeUpdate={updateCurrentTime}
              onDurationChange={setVideoDuration}
              onMetadataLoaded={(meta) => {
                if (meta.aspectRatio) setCurrentAspect(meta.aspectRatio)
                if (meta.width && meta.height) setVideoResolution(`${meta.width}x${meta.height}`)
              }}
              onRetry={fetchStreamUrl}
              className="max-h-[380px]"
            />
          </div>

          {/* Interactive Premiere-Style Timeline Scrubber Bar */}
          <div className="w-full p-3.5 bg-[#FAF8F4] dark:bg-[#0c0d16]/90 rounded-2xl border border-[#DDD7CB] dark:border-white/[0.08] shadow-sm flex flex-col gap-2 overflow-visible">
            {/* Timeline Readout & Actions Header */}
            <div className="flex items-center justify-between text-xs font-mono">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-900 dark:text-amber-300 font-semibold border border-amber-600/30 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-600 dark:bg-amber-400 animate-pulse" />
                  <span>Playhead: {formatTime(currentTime)}</span>
                </span>
                <span className="text-[11px] text-stone-500 dark:text-slate-400">
                  / {formatTime(videoDuration)}
                </span>
                {markers.length > 0 && (
                  <span className="text-[11px] px-2 py-0.5 rounded-md bg-stone-200/60 dark:bg-white/10 text-stone-600 dark:text-slate-300 font-sans">
                    {markers.length} Pinned {markers.length === 1 ? 'Pin' : 'Pins'}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDropMarker}
                  className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 dark:bg-cyan-500 dark:hover:bg-cyan-400 text-white dark:text-black font-bold text-xs shadow-sm transition-all flex items-center gap-1.5 active:scale-95 font-sans cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Drop Marker (M)</span>
                </button>
                {markers.length > 0 && (
                  <button
                    type="button"
                    disabled={isExtractingManual}
                    onClick={handleExtractMarkedPNGs}
                    className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#D97706] to-[#C2410C] hover:from-amber-600 hover:to-orange-700 text-white font-bold text-xs shadow-sm transition-all flex items-center gap-1.5 active:scale-95 disabled:opacity-50 font-sans cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isExtractingManual ? 'Extracting...' : `Extract Marked PNGs (${markers.length})`}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Scrubber Track Container */}
            <div
              ref={timelineTrackRef}
              onMouseDown={handleTrackMouseDown}
              onMouseMove={handleTrackMouseMove}
              onMouseEnter={() => setIsHoveringTrack(true)}
              onMouseLeave={() => setIsHoveringTrack(false)}
              className="relative h-12 w-full rounded-xl bg-[#EFECE4] dark:bg-slate-950 border border-[#DDD7CB] dark:border-white/10 select-none cursor-pointer shadow-inner overflow-visible"
            >
              {/* Floating Frame & Timecode Preview Card */}
              <AnimatePresence>
                {(isDraggingPlayhead || isHoveringTrack) && videoDuration > 0 && (() => {
                  const targetTime = isDraggingPlayhead ? currentTime : hoverTime
                  const targetPercent = isDraggingPlayhead ? playheadPercent : hoverPercent
                  const nearbyMarker = markers.find((m) => Math.abs(m.timestamp - targetTime) <= 3)
                  const frameImage =
                    nearbyMarker?.thumbnailUrl ||
                    playerRef.current?.captureCanvasFrame() ||
                    media.thumbnail

                  return (
                    <motion.div
                      initial={{ opacity: 0, y: 5, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 5, scale: 0.95 }}
                      transition={{ duration: 0.12 }}
                      style={{
                        left: `${Math.max(8, Math.min(92, targetPercent))}%`
                      }}
                      className="absolute -top-[104px] -translate-x-1/2 z-50 pointer-events-none w-36 rounded-xl bg-[#FFFDF9] dark:bg-slate-950/95 border border-amber-600/50 dark:border-cyan-500/50 shadow-[0_4px_24px_rgba(28,25,23,0.18)] dark:shadow-2xl p-1.5 backdrop-blur-xl flex flex-col items-center"
                    >
                      {frameImage ? (
                        <div className="relative w-full h-[68px] rounded-lg overflow-hidden bg-stone-200 dark:bg-black">
                          <img src={frameImage} alt="Frame Preview" className="w-full h-full object-cover" />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
                          <div className="absolute top-1 left-1 flex items-center gap-1">
                            {nearbyMarker ? (
                              <span className="text-[8px] font-sans font-bold px-1 py-0.5 rounded bg-amber-500 text-black">
                                Pinned Pin
                              </span>
                            ) : null}
                          </div>
                          <span className="absolute bottom-1 right-1 text-[9px] font-mono px-1 rounded bg-black/80 text-amber-300 dark:text-cyan-300 font-bold">
                            {formatTime(targetTime)}
                          </span>
                        </div>
                      ) : (
                        <div className="w-full h-14 bg-stone-100 dark:bg-slate-900 rounded-lg flex flex-col items-center justify-center text-[10px] text-stone-600 dark:text-slate-400 font-mono">
                          <span>Frame Preview</span>
                          <span className="text-amber-700 dark:text-cyan-300 font-bold mt-0.5">
                            {formatTime(targetTime)}
                          </span>
                        </div>
                      )}
                      {/* Pointer needle triangle */}
                      <div className="w-2.5 h-2.5 bg-[#FFFDF9] dark:bg-slate-950 border-r border-b border-amber-600/50 dark:border-cyan-500/50 rotate-45 -mb-2 mt-1" />
                    </motion.div>
                  )
                })()}
              </AnimatePresence>

              {/* Background Track Line / Progress Bar */}
              <div
                style={{ width: `${playheadPercent}%` }}
                className="absolute top-0 bottom-0 left-0 bg-amber-500/20 dark:bg-cyan-500/20 pointer-events-none rounded-l-xl"
              />

              {/* Center subtle timeline rule */}
              <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-0.5 bg-stone-300 dark:bg-white/10 pointer-events-none" />

              {/* Orange Diamond / Pin Markers on the Track */}
              {videoDuration > 0 &&
                markers.map((m) => {
                  const markerPercent = (m.timestamp / videoDuration) * 100
                  return (
                    <div
                      key={m.id}
                      style={{ left: `${markerPercent}%` }}
                      onClick={(e) => {
                        e.stopPropagation()
                        setCurrentTime(m.timestamp)
                      }}
                      title={`Jump to Marker ${m.timestampFormatted}`}
                      className="absolute top-0 bottom-0 -ml-2 w-4 z-30 cursor-pointer flex flex-col items-center justify-center group pointer-events-auto"
                    >
                      {/* Visual Orange Diamond */}
                      <div className="w-3.5 h-3.5 bg-gradient-to-tr from-amber-600 to-amber-500 dark:from-amber-500 dark:to-amber-400 rotate-45 border border-white dark:border-black shadow-md group-hover:scale-125 transition-transform" />
                      <div className="w-0.5 h-full bg-amber-500/70 pointer-events-none" />
                      {/* Hover timestamp tooltip */}
                      <div className="absolute -bottom-6 opacity-0 group-hover:opacity-100 transition-opacity bg-black/90 text-white font-mono text-[9px] px-1 py-0.5 rounded pointer-events-none whitespace-nowrap z-40">
                        {m.timestampFormatted}
                      </div>
                    </div>
                  )
                })}

              {/* Premiere-Style Draggable Playhead Needle */}
              <div
                style={{ left: `calc(${playheadPercent}% - 6px)` }}
                className="absolute -top-1 bottom-0 w-3 z-40 cursor-ew-resize flex flex-col items-center pointer-events-auto group focus-visible:outline-none"
              >
                <div className="w-3.5 h-3.5 bg-amber-500 dark:bg-cyan-400 border border-stone-800 dark:border-black rotate-45 shadow-md group-hover:scale-125 transition-transform" />
                <div className="w-0.5 flex-1 bg-amber-500 dark:bg-cyan-400 shadow-sm" />
              </div>
            </div>

            {/* Keyboard hints footer */}
            <div className="flex items-center justify-between text-[11px] font-mono text-stone-500 dark:text-slate-400">
              <span>00:00.0</span>
              <div className="flex items-center gap-1.5 font-sans text-[10px] text-stone-400 dark:text-slate-500">
                <Keyboard className="w-3 h-3 text-stone-400" />
                <span>
                  <strong className="text-amber-700 dark:text-amber-300 font-mono">, / .</strong> (1-frame) •{' '}
                  <strong className="text-amber-700 dark:text-amber-300 font-mono">Space</strong> (play/pause) •{' '}
                  <strong className="text-amber-700 dark:text-amber-300 font-mono">M</strong> (drop marker)
                </span>
              </div>
              <span>{formatTime(videoDuration)}</span>
            </div>
          </div>

          {/* Pinned Marked Frames Strip */}
          <div className="p-3.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-sm">
            <div className="text-xs font-semibold text-stone-600 dark:text-slate-400 mb-2 flex items-center justify-between">
              <span className="font-bold text-stone-900 dark:text-slate-200">
                Pinned Styleframe Markers ({markers.length})
              </span>
              {markers.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMarkers([])}
                  className="text-[11px] text-stone-400 hover:text-red-500 transition-colors cursor-pointer"
                >
                  Clear All
                </button>
              )}
            </div>

            {markers.length === 0 ? (
              <div className="py-6 text-center text-xs text-stone-400 dark:text-slate-500 flex flex-col items-center gap-1">
                <Clapperboard className="w-6 h-6 opacity-40" />
                <span>No frame markers dropped yet. Play or scrub the video and press <strong>M</strong> to pin references.</span>
              </div>
            ) : (
              <div className="flex items-center gap-3 overflow-x-auto pb-2">
                {markers.map((m) => (
                  <div
                    key={m.id}
                    className={`relative flex-shrink-0 ${
                      currentAspect === '9:16'
                        ? 'w-24 aspect-[9/16]'
                        : currentAspect === '4:5'
                        ? 'w-28 aspect-[4/5]'
                        : currentAspect === '1:1'
                        ? 'w-28 aspect-square'
                        : currentAspect === '4:3'
                        ? 'w-32 aspect-[4/3]'
                        : currentAspect === '21:9'
                        ? 'w-44 aspect-[21/9]'
                        : 'w-36 aspect-video'
                    } rounded-xl overflow-hidden border border-[#DDD7CB] dark:border-white/10 shadow group bg-black`}
                  >
                    <img
                      src={m.thumbnailUrl}
                      alt={m.timestampFormatted}
                      onClick={() => setCurrentTime(m.timestamp)}
                      className="w-full h-full object-cover cursor-pointer hover:scale-105 transition-transform"
                    />
                    {/* Detected Aspect Ratio Badge */}
                    <div className="absolute top-1 left-1 px-1 py-0.2 rounded text-[8.5px] font-mono font-bold uppercase shadow-sm bg-black/75 text-white backdrop-blur-xs">
                      {currentAspect}
                    </div>
                    <div className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono text-white font-bold pointer-events-none">
                      {m.timestampFormatted}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteMarker(m.id)}
                      title="Delete marker"
                      className="absolute top-1 right-1 p-1 rounded-md bg-black/70 hover:bg-red-600 text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

      {/* Non-Blocking In-App Toast Notification Banner */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.95 }}
            transition={{ duration: 0.18 }}
            className={`fixed top-14 right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-2xl shadow-2xl backdrop-blur-xl border select-none max-w-sm ${
              toast.type === 'error'
                ? 'bg-rose-950/90 border-rose-500/50 text-rose-100'
                : toast.type === 'success'
                ? 'bg-[#FFFDF9] dark:bg-[#0c0d16]/95 border-amber-600/40 dark:border-cyan-400/40 text-stone-900 dark:text-slate-100'
                : 'bg-[#FFFDF9] dark:bg-[#0c0d16]/95 border-[#DDD7CB] dark:border-white/20 text-stone-900 dark:text-slate-100'
            }`}
          >
            <div className="flex-shrink-0">
              {toast.type === 'error' ? (
                <AlertCircle className="w-5 h-5 text-rose-400" />
              ) : toast.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Sparkles className="w-5 h-5 text-amber-600 dark:text-cyan-400" />
              )}
            </div>
            <div className="flex-1 min-w-0 pr-1">
              <h4 className="text-xs font-bold leading-tight truncate">{toast.title}</h4>
              <p className="text-[11px] opacity-80 leading-snug mt-0.5 line-clamp-2">{toast.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 transition-colors flex-shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}