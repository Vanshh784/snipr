import React, { useRef, useState, useCallback, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Flame, RotateCcw, Scissors, Keyboard, Camera, Bookmark, Play, Pause } from 'lucide-react'
import { HeatmapPoint, Chapter } from '../types'
import { useAriaAnnounce } from './AriaLive'
import { StudioVideoPlayer, StudioVideoPlayerHandle } from './StudioVideoPlayer'
import { AspectRatio, getAspectRatioBadgeClasses } from '../../../shared/aspectRatio'

interface ScrubberHeatmapProps {
  duration: number
  heatmap: HeatmapPoint[]
  chapters?: Chapter[]
  fps?: number
  start: number
  end: number
  initialTime?: number
  thumbnailUrl?: string
  mediaUrl?: string
  streamUrl?: string
  aspectRatio?: AspectRatio
  onChange: (start: number, end: number) => void
  onTimeUpdate?: (time: number) => void
  onStreamUrlResolved?: (url: string) => void
  onGrabFrame?: (timestampSeconds: number, canvasFallback?: string) => void
}

function formatTime(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '00:00'
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  const ms = Math.floor((seconds % 1) * 10)
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms}`
}

function formatAriaTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  const m = Math.floor(total / 60)
  const s = total % 60
  if (m === 0) return `${s} seconds`
  if (s === 0) return `${m} minute${m === 1 ? '' : 's'}`
  return `${m} minute${m === 1 ? '' : 's'} ${s} second${s === 1 ? '' : 's'}`
}

export const ScrubberHeatmap: React.FC<ScrubberHeatmapProps> = ({
  duration,
  heatmap,
  chapters = [],
  fps = 30,
  start,
  end,
  initialTime,
  thumbnailUrl,
  mediaUrl,
  streamUrl: streamUrlProp,
  aspectRatio,
  onChange,
  onTimeUpdate,
  onStreamUrlResolved,
  onGrabFrame
}) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<StudioVideoPlayerHandle>(null)
  const [streamUrl, setStreamUrl] = useState<string>(streamUrlProp || '')
  const [isPlaying, setIsPlaying] = useState<boolean>(false)
  const [playhead, setPlayhead] = useState<number>(() => {
    if (typeof initialTime === 'number' && initialTime > 0) return initialTime
    return Math.max(0, start)
  })
  const [effectiveAspect, setEffectiveAspect] = useState<AspectRatio>(aspectRatio || '16:9')
  const [videoDuration, setVideoDuration] = useState<number>(() => {
    if (typeof duration === 'number' && duration > 0) return duration
    return 180
  })

  useEffect(() => {
    if (typeof duration === 'number' && duration > 0) {
      setVideoDuration(duration)
    }
  }, [duration])

  const effectiveDuration = videoDuration > 0 ? videoDuration : 180

  const onTimeUpdateRef = useRef(onTimeUpdate)
  onTimeUpdateRef.current = onTimeUpdate

  const updatePlayhead = useCallback(
    (time: number) => {
      const clamped = Math.max(0, Math.min(effectiveDuration, time))
      setPlayhead(clamped)
      onTimeUpdateRef.current?.(clamped)
    },
    [effectiveDuration]
  )

  useEffect(() => {
    if (aspectRatio) {
      setEffectiveAspect(aspectRatio)
    }
  }, [aspectRatio])

  // Sync incoming initialTime changes (e.g. from tab switch)
  useEffect(() => {
    if (typeof initialTime === 'number' && initialTime >= 0 && Math.abs(playhead - initialTime) > 0.15) {
      setPlayhead(initialTime)
    }
  }, [initialTime])

  const [isDragging, setIsDragging] = useState<'start' | 'end' | 'middle' | 'playhead' | null>(null)
  const [dragOffset, setDragOffset] = useState<number>(0)
  const [hoveredChapter, setHoveredChapter] = useState<{ chapter: Chapter; xPercent: number } | null>(null)
  const [isHoveringTrack, setIsHoveringTrack] = useState(false)
  const [hoverTime, setHoverTime] = useState<number>(0)
  const [isGrabbing, setIsGrabbing] = useState(false)
  const { announce } = useAriaAnnounce()

  // Fetch direct video stream for lag-free video preview
  useEffect(() => {
    if (streamUrlProp) {
      setStreamUrl(streamUrlProp)
      return
    }
    if (!mediaUrl) return
    let isMounted = true
    window.api
      .getStreamUrl(mediaUrl)
      .then((url) => {
        if (isMounted && url) {
          setStreamUrl(url)
          onStreamUrlResolved?.(url)
        }
      })
      .catch(() => {})
    return () => {
      isMounted = false
    }
  }, [mediaUrl, streamUrlProp, onStreamUrlResolved])

  const hasHeatmap = heatmap && heatmap.length > 0
  const hasChapters = chapters && chapters.length > 0
  const isTrimmed = start > 0.5 || end < duration - 0.5
  const clipLength = Math.max(0, end - start)
  const frameDuration = 1 / (fps || 30)

  // Keep playhead within valid timeline bounds
  useEffect(() => {
    if (duration > 0 && playhead > duration) {
      setPlayhead(duration)
    }
  }, [duration, playhead])

  // SVG coordinates for smooth curve
  const svgWidth = 1000
  const svgHeight = 48

  const generateHeatmapSvg = () => {
    if (!hasHeatmap || duration <= 0) return null

    const sorted = [...heatmap].sort((a, b) => a.start_time - b.start_time)
    const points: { x: number; y: number }[] = []

    sorted.forEach((pt) => {
      const mid = (pt.start_time + pt.end_time) / 2
      const x = (mid / duration) * svgWidth
      const clampedVal = Math.max(0.08, Math.min(1, pt.value))
      const y = svgHeight - clampedVal * (svgHeight - 6)
      points.push({ x, y })
    })

    if (points.length === 0) return null

    let d = `M 0,${svgHeight} L ${points[0].x},${points[0].y}`
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i]
      const p1 = points[i + 1]
      const cpX = (p0.x + p1.x) / 2
      d += ` C ${cpX},${p0.y} ${cpX},${p1.y} ${p1.x},${p1.y}`
    }
    const lastPoint = points[points.length - 1]
    d += ` L ${svgWidth},${lastPoint.y} L ${svgWidth},${svgHeight} Z`

    return d
  }

  const heatmapPath = generateHeatmapSvg()

  // Snap to most replayed viral peak
  const handleJumpToMostReplayed = () => {
    if (!hasHeatmap || duration <= 0) return

    let maxPt = heatmap[0]
    for (const pt of heatmap) {
      if (pt.value > maxPt.value) {
        maxPt = pt
      }
    }

    const peakCenter = (maxPt.start_time + maxPt.end_time) / 2
    const halfSpan = 15
    let newStart = Math.max(0, peakCenter - halfSpan)
    let newEnd = Math.min(duration, peakCenter + halfSpan)

    if (newStart === 0) newEnd = Math.min(duration, 30)
    if (newEnd === duration) newStart = Math.max(0, duration - 30)

    const roundedStart = Math.round(newStart * 10) / 10
    const roundedEnd = Math.round(newEnd * 10) / 10
    onChange(roundedStart, roundedEnd)
    updatePlayhead(peakCenter)
    announce(`Snapped to most replayed segment: ${formatAriaTime(roundedStart)} to ${formatAriaTime(roundedEnd)}`)
  }

  const handleResetTrim = () => {
    onChange(0, duration)
    updatePlayhead(0)
    announce(`Reset trim to full duration: ${formatAriaTime(duration)}`)
  }

  // Snap to chapter
  const handleSnapToChapter = (ch: Chapter, idx: number) => {
    const chStart = Math.max(0, ch.start_time)
    const nextChapter = chapters[idx + 1]
    const chEnd = ch.end_time && ch.end_time > chStart
      ? ch.end_time
      : nextChapter
      ? nextChapter.start_time
      : Math.min(duration, chStart + 30)

    onChange(Math.round(chStart * 10) / 10, Math.round(chEnd * 10) / 10)
    updatePlayhead(chStart)
    announce(`Snapped to chapter ${ch.title}: ${formatAriaTime(chStart)} to ${formatAriaTime(chEnd)}`)
  }

  // Global Timeline Keyboard Shortcuts:
  // Space -> Play / Pause
  // , / . -> Step Playhead by 1 single frame
  // Shift + , / Shift + . -> Step Start / End handles
  const handleTimelineKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === ' ') {
      e.preventDefault()
      setIsPlaying((prev) => !prev)
      return
    }
    if (e.key === ',' || e.key === '<') {
      e.preventDefault()
      if (e.shiftKey) {
        // Shift + , steps Start handle backward
        const nextStart = Math.max(0, start - frameDuration)
        onChange(Math.round(nextStart * 100) / 100, end)
        announce(`Nudged start handle: ${formatTime(nextStart)}`)
      } else {
        // , steps Playhead backward 1 frame
        const nextPlayhead = Math.max(0, playhead - frameDuration)
        updatePlayhead(Math.round(nextPlayhead * 100) / 100)
        announce(`Playhead frame: ${formatTime(nextPlayhead)}`)
      }
    } else if (e.key === '.' || e.key === '>') {
      e.preventDefault()
      if (e.shiftKey) {
        // Shift + . steps End handle forward
        const nextEnd = Math.min(duration, end + frameDuration)
        onChange(start, Math.round(nextEnd * 100) / 100)
        announce(`Nudged end handle: ${formatTime(nextEnd)}`)
      } else {
        // . steps Playhead forward 1 frame
        const nextPlayhead = Math.min(duration, playhead + frameDuration)
        updatePlayhead(Math.round(nextPlayhead * 100) / 100)
        announce(`Playhead frame: ${formatTime(nextPlayhead)}`)
      }
    }
  }

  // Keyboard navigation for Start Handle
  const handleStartKeyDown = (e: React.KeyboardEvent) => {
    let handled = false
    const step = e.shiftKey ? 5 : 1
    let nextStart = start

    if (e.key === 'ArrowLeft') {
      nextStart = Math.max(0, start - step)
      handled = true
    } else if (e.key === 'ArrowRight') {
      nextStart = Math.min(end - 1, start + step)
      handled = true
    } else if (e.key === 'Home') {
      nextStart = 0
      handled = true
    } else if (e.key === 'End') {
      nextStart = Math.max(0, end - 1)
      handled = true
    }

    if (handled) {
      e.preventDefault()
      e.stopPropagation()
      onChange(Math.round(nextStart * 10) / 10, end)
      announce(`Start time: ${formatAriaTime(nextStart)}`)
    }
  }

  // Keyboard navigation for End Handle
  const handleEndKeyDown = (e: React.KeyboardEvent) => {
    let handled = false
    const step = e.shiftKey ? 5 : 1
    let nextEnd = end

    if (e.key === 'ArrowLeft') {
      nextEnd = Math.max(start + 1, end - step)
      handled = true
    } else if (e.key === 'ArrowRight') {
      nextEnd = Math.min(duration, end + step)
      handled = true
    } else if (e.key === 'Home') {
      nextEnd = Math.min(duration, start + 1)
      handled = true
    } else if (e.key === 'End') {
      nextEnd = duration
      handled = true
    }

    if (handled) {
      e.preventDefault()
      e.stopPropagation()
      onChange(start, Math.round(nextEnd * 10) / 10)
      announce(`End time: ${formatAriaTime(nextEnd)}`)
    }
  }

  // Keyboard navigation for Playhead needle
  const handlePlayheadKeyDown = (e: React.KeyboardEvent) => {
    let handled = false
    const step = e.shiftKey ? 5 : 1
    let nextPlayhead = playhead

    if (e.key === 'ArrowLeft') {
      nextPlayhead = Math.max(0, playhead - step)
      handled = true
    } else if (e.key === 'ArrowRight') {
      nextPlayhead = Math.min(duration, playhead + step)
      handled = true
    } else if (e.key === 'Home') {
      nextPlayhead = 0
      handled = true
    } else if (e.key === 'End') {
      nextPlayhead = duration
      handled = true
    }

    if (handled) {
      e.preventDefault()
      e.stopPropagation()
      updatePlayhead(Math.round(nextPlayhead * 10) / 10)
      announce(`Playhead time: ${formatAriaTime(nextPlayhead)}`)
    }
  }

  const getTimeFromMouseEvent = useCallback(
    (e: MouseEvent | React.MouseEvent) => {
      if (!containerRef.current || effectiveDuration <= 0) return 0
      const rect = containerRef.current.getBoundingClientRect()
      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left))
      const pct = (x / rect.width) * 100
      return (pct / 100) * effectiveDuration
    },
    [effectiveDuration]
  )

  // Clicking on Track background moves Playhead immediately without shifting Start/End
  const handleTrackMouseDown = (e: React.MouseEvent) => {
    e.preventDefault()
    setIsPlaying(false)
    setIsDragging('playhead')
    const t = getTimeFromMouseEvent(e)
    updatePlayhead(Math.round(t * 10) / 10)
  }

  // Mouse drag handlers
  const handleMouseDown = (e: React.MouseEvent, type: 'start' | 'end' | 'middle' | 'playhead') => {
    e.stopPropagation()
    e.preventDefault()
    setIsPlaying(false)
    setIsDragging(type)

    if (type === 'playhead') {
      const t = getTimeFromMouseEvent(e)
      updatePlayhead(Math.round(t * 10) / 10)
    } else if (type === 'middle' && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect()
      const clickX = e.clientX - rect.left
      const currentStartPx = (start / effectiveDuration) * rect.width
      setDragOffset(clickX - currentStartPx)
    }
  }

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!isDragging || !containerRef.current) return

      if (isDragging === 'playhead') {
        const t = getTimeFromMouseEvent(e)
        updatePlayhead(Math.round(t * 10) / 10)
        return
      }

      const rect = containerRef.current.getBoundingClientRect()
      const clientX = Math.max(rect.left, Math.min(rect.right, e.clientX))
      const pxFromLeft = clientX - rect.left
      const timeAtCursor = (pxFromLeft / rect.width) * effectiveDuration

      if (isDragging === 'start') {
        const nextStart = Math.max(0, Math.min(timeAtCursor, end - 1))
        onChange(Math.round(nextStart * 10) / 10, end)
      } else if (isDragging === 'end') {
        const nextEnd = Math.min(effectiveDuration, Math.max(timeAtCursor, start + 1))
        onChange(start, Math.round(nextEnd * 10) / 10)
      } else if (isDragging === 'middle') {
        const targetStartPx = pxFromLeft - dragOffset
        const newStart = Math.max(0, Math.min(effectiveDuration - clipLength, (targetStartPx / rect.width) * effectiveDuration))
        const newEnd = newStart + clipLength
        onChange(Math.round(newStart * 10) / 10, Math.round(newEnd * 10) / 10)
      }
    },
    [isDragging, effectiveDuration, getTimeFromMouseEvent, updatePlayhead, end, start, clipLength, dragOffset, onChange]
  )

  const handleMouseUp = useCallback(() => {
    setIsDragging(null)
    onTimeUpdateRef.current?.(playhead)
  }, [playhead])

  useEffect(() => {
    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove)
      window.addEventListener('mouseup', handleMouseUp)
    } else {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isDragging, handleMouseMove, handleMouseUp])

  // Track mouse hover for live thumbnail preview
  const handleTrackMouseMove = (e: React.MouseEvent) => {
    if (!containerRef.current) return
    const t = getTimeFromMouseEvent(e)
    setHoverTime(t)
  }

  // Trigger frame grab at the PLAYHEAD's exact timestamp (with offscreen canvas fallback)
  const handleTriggerGrabFrame = async () => {
    if (onGrabFrame) {
      setIsGrabbing(true)
      try {
        const canvasFallback = playerRef.current?.captureCanvasFrame() || ''
        await onGrabFrame(playhead, canvasFallback)
      } finally {
        setIsGrabbing(false)
      }
    }
  }

  const startPercent = Math.max(0, Math.min(100, (start / effectiveDuration) * 100))
  const endPercent = Math.max(0, Math.min(100, ((end || effectiveDuration) / effectiveDuration) * 100))
  const playheadPercent = Math.max(0, Math.min(100, (playhead / effectiveDuration) * 100))
  const hoverPercent = Math.max(0, Math.min(100, (hoverTime / effectiveDuration) * 100))

  return (
    <div
      tabIndex={0}
      onKeyDown={handleTimelineKeyDown}
      className="w-full mt-4 p-4 bg-[#EFECE4] dark:bg-[#0c0d16]/90 rounded-2xl border border-[#DDD7CB] dark:border-white/[0.08] backdrop-blur-xl shadow-[0_2px_8px_rgba(28,25,23,0.06)] dark:shadow-lg dark:shadow-black/20 focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-500/50 dark:focus-visible:ring-cyan-500/50 transition-colors"
    >
      {/* Header with Title, Playhead Readout & Camera Frame Grab */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-md bg-amber-500/20 text-amber-700 dark:bg-cyan-500/20 dark:text-cyan-400 flex items-center justify-center">
            <Scissors className="w-3 h-3" />
          </div>
          <span className="text-xs font-semibold text-stone-900 dark:text-slate-200">Clip Trimmer</span>
          <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-900 dark:bg-cyan-500/15 dark:text-cyan-300 font-mono font-medium border border-amber-600/30 dark:border-cyan-500/25">
            Clip: {formatTime(clipLength)}
          </span>

          {/* Active Playhead Live Badge */}
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-900 dark:text-amber-300 font-mono font-semibold border border-amber-600/30 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-600 dark:bg-amber-400 animate-pulse" />
            <span>Playhead: {formatTime(playhead)}</span>
          </span>

          {/* Aspect Ratio Badge */}
          {effectiveAspect && (
            <span
              className={`text-[9.5px] font-mono font-bold px-2 py-0.5 rounded-full border shadow-xs ${getAspectRatioBadgeClasses(
                effectiveAspect
              )}`}
            >
              {effectiveAspect}
            </span>
          )}

          {hasChapters && (
            <span className="text-[10px] px-2 py-0.5 rounded bg-[#FAF8F4] text-stone-600 border border-[#DDD7CB] dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700/60 hidden sm:flex items-center gap-1">
              <Bookmark className="w-2.5 h-2.5 text-amber-600 dark:text-cyan-400" />
              <span>{chapters.length} Chapters</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Grab Frame (PNG) at Playhead Button */}
          {onGrabFrame && (
            <motion.button
              type="button"
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.96 }}
              onClick={handleTriggerGrabFrame}
              disabled={isGrabbing}
              title={`Capture full-resolution PNG frame at playhead (${formatTime(playhead)})`}
              aria-label={`Grab frame at ${formatTime(playhead)}`}
              className="flex items-center gap-1.5 px-3 py-1 text-[11px] font-semibold text-amber-900 dark:text-amber-200 hover:text-stone-950 dark:hover:text-white bg-amber-500/20 hover:bg-amber-500/30 border border-amber-600/40 rounded-full transition-all shadow-sm focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-amber-400 focus-visible:outline-none"
            >
              <Camera className={`w-3.5 h-3.5 text-amber-700 dark:text-amber-400 ${isGrabbing ? 'animate-spin' : ''}`} />
              <span>{isGrabbing ? 'Grabbing...' : `Grab Frame (${formatTime(playhead)})`}</span>
            </motion.button>
          )}

          {hasHeatmap && (
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={handleJumpToMostReplayed}
              aria-label="Auto-snap selection to most replayed viral peak"
              className="flex items-center gap-1.5 px-3 py-1 text-[11px] font-semibold text-amber-900 dark:text-amber-300 hover:text-amber-950 dark:hover:text-amber-100 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-600/40 rounded-full transition-all shadow-sm focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-amber-400 focus-visible:outline-none"
            >
              <Flame className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 fill-amber-600 dark:fill-amber-400 animate-pulse" />
              <span>Most Replayed</span>
            </motion.button>
          )}

          {isTrimmed && (
            <button
              type="button"
              onClick={handleResetTrim}
              aria-label="Reset trim to full video duration"
              className="flex items-center gap-1 px-2.5 py-1 text-[11px] text-stone-600 hover:text-stone-900 hover:bg-stone-200/60 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-white/10 rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Hardware-Accelerated Video Preview Player with Dynamic Auto-Adjusting Aspect Ratio */}
      <div
        className={`mb-3 overflow-hidden rounded-2xl transition-all duration-300 flex items-center justify-center ${
          effectiveAspect === '9:16'
            ? 'max-h-[380px] w-auto max-w-[220px] mx-auto'
            : effectiveAspect === '4:5'
            ? 'max-h-[340px] w-auto max-w-[270px] mx-auto'
            : effectiveAspect === '1:1'
            ? 'max-h-[320px] w-auto max-w-[320px] mx-auto'
            : effectiveAspect === '4:3'
            ? 'max-h-[280px] w-auto max-w-[370px] mx-auto'
            : effectiveAspect === '21:9'
            ? 'max-h-[260px] w-full'
            : 'max-h-[280px] w-full'
        }`}
      >
        <StudioVideoPlayer
          ref={playerRef}
          src={streamUrl || ''}
          poster={thumbnailUrl}
          currentTime={playhead}
          duration={effectiveDuration}
          fps={fps}
          aspectRatio={effectiveAspect}
          isPlaying={isPlaying}
          isScrubbing={Boolean(isDragging)}
          onPlayStateChange={setIsPlaying}
          onTimeUpdate={(t) => updatePlayhead(Math.round(t * 10) / 10)}
          onDurationChange={(d) => {
            if (d > 0) setVideoDuration(d)
          }}
          onMetadataLoaded={(meta) => {
            if (meta.duration && meta.duration > 0) setVideoDuration(meta.duration)
            if (meta.aspectRatio) setEffectiveAspect(meta.aspectRatio)
          }}
          onRetry={() => {
            if (!mediaUrl) return
            setStreamUrl('')
            window.api
              .getStreamUrl(mediaUrl)
              .then((url) => {
                if (url) setStreamUrl(url)
              })
              .catch(() => {})
          }}
        />
      </div>

      {/* Scrubber Bar Container */}
      <div
        ref={containerRef}
        onMouseDown={handleTrackMouseDown}
        onMouseEnter={() => setIsHoveringTrack(true)}
        onMouseLeave={() => setIsHoveringTrack(false)}
        onMouseMove={handleTrackMouseMove}
        className="relative h-16 w-full rounded-xl bg-[#FAF8F4] dark:bg-slate-950/90 border border-[#DDD7CB] dark:border-white/10 select-none cursor-pointer shadow-inner overflow-visible"
      >
        {/* Floating Live Frame Preview Card (Above Playhead or Hover Cursor) */}
        <AnimatePresence>
          {(isDragging === 'playhead' || isHoveringTrack) && duration > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 5, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 5, scale: 0.95 }}
              transition={{ duration: 0.12 }}
              style={{
                left: `${Math.max(8, Math.min(92, isDragging === 'playhead' ? playheadPercent : hoverPercent))}%`
              }}
              className="absolute -top-[100px] -translate-x-1/2 z-50 pointer-events-none w-32 rounded-xl bg-[#FFFDF9] dark:bg-slate-950/95 border border-amber-600/50 dark:border-amber-400/60 shadow-[0_4px_20px_rgba(28,25,23,0.15)] dark:shadow-2xl p-1.5 backdrop-blur-xl flex flex-col items-center"
            >
              {thumbnailUrl ? (
                <div className="relative w-full h-16 rounded-lg overflow-hidden bg-stone-200 dark:bg-black">
                  <img src={thumbnailUrl} alt="Frame Preview" className="w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                  <span className="absolute bottom-1 right-1 text-[9px] font-mono px-1 rounded bg-black/80 text-amber-300 font-bold">
                    {formatTime(isDragging === 'playhead' ? playhead : hoverTime)}
                  </span>
                </div>
              ) : (
                <div className="w-full h-14 bg-stone-100 dark:bg-slate-900 rounded-lg flex flex-col items-center justify-center text-[10px] text-stone-600 dark:text-slate-400 font-mono">
                  <span>Seek Preview</span>
                  <span className="text-amber-700 dark:text-amber-300 font-bold mt-0.5">
                    {formatTime(isDragging === 'playhead' ? playhead : hoverTime)}
                  </span>
                </div>
              )}
              {/* Pointer triangle */}
              <div className="w-2.5 h-2.5 bg-[#FFFDF9] dark:bg-slate-950 border-r border-b border-amber-600/50 dark:border-amber-400/60 rotate-45 -mb-2 mt-1" />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Heatmap Area Curve SVG */}
        {heatmapPath ? (
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none rounded-xl overflow-hidden"
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="heatGradientVibrant" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.85" />
                <stop offset="50%" stopColor="#6366f1" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#1e1b4b" stopOpacity="0.0" />
              </linearGradient>
              <linearGradient id="heatGradientWarmLight" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#D97706" stopOpacity="0.8" />
                <stop offset="50%" stopColor="#EA580C" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#FED7AA" stopOpacity="0.0" />
              </linearGradient>
            </defs>
            <path d={heatmapPath} className="dark:hidden" fill="url(#heatGradientWarmLight)" />
            <path d={heatmapPath} className="hidden dark:block" fill="url(#heatGradientVibrant)" />
          </svg>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <span className="text-[10px] text-stone-400 dark:text-slate-600 font-mono tracking-widest uppercase">
              Full Media Timeline
            </span>
          </div>
        )}

        {/* Chapter Tick Marks */}
        {hasChapters && duration > 0 && chapters.map((ch, idx) => {
          const tickPercent = (ch.start_time / duration) * 100
          return (
            <div
              key={idx}
              style={{ left: `${tickPercent}%` }}
              onMouseEnter={() => setHoveredChapter({ chapter: ch, xPercent: tickPercent })}
              onMouseLeave={() => setHoveredChapter(null)}
              onClick={(e) => {
                e.stopPropagation()
                handleSnapToChapter(ch, idx)
              }}
              title={`${ch.title} (${formatTime(ch.start_time)}) - Click to snap`}
              className="absolute top-0 bottom-0 w-1.5 -ml-[3px] z-20 group cursor-pointer flex flex-col items-center justify-between pointer-events-auto"
            >
              <div className="w-1.5 h-2 bg-amber-600 dark:bg-cyan-400 group-hover:bg-amber-800 dark:group-hover:bg-white rounded-b transition-colors shadow-sm" />
              <div className="w-0.5 flex-1 bg-amber-600/40 dark:bg-cyan-400/40 group-hover:bg-amber-600 dark:group-hover:bg-cyan-300" />
              <div className="w-1.5 h-2 bg-amber-600 dark:bg-cyan-400 group-hover:bg-amber-800 dark:group-hover:bg-white rounded-t transition-colors shadow-sm" />
            </div>
          )
        })}

        {/* Chapter Hover Tooltip */}
        <AnimatePresence>
          {hoveredChapter && (
            <motion.div
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 5 }}
              style={{ left: `${hoveredChapter.xPercent}%` }}
              className="absolute top-1 -translate-x-1/2 z-40 pointer-events-none px-2 py-0.5 rounded-md bg-[#FFFDF9] dark:bg-slate-900/95 border border-amber-600/40 dark:border-cyan-500/50 text-[10px] text-amber-900 dark:text-cyan-200 font-medium shadow-md whitespace-nowrap"
            >
              {hoveredChapter.chapter.title} ({formatTime(hoveredChapter.chapter.start_time)})
            </motion.div>
          )}
        </AnimatePresence>

        {/* Inactive range tint (left) */}
        <div
          style={{ width: `${startPercent}%` }}
          className="absolute top-0 bottom-0 left-0 bg-stone-400/35 dark:bg-black/75 pointer-events-none transition-all duration-75 backdrop-grayscale rounded-l-xl"
        />

        {/* Inactive range tint (right) */}
        <div
          style={{ left: `${endPercent}%`, right: 0 }}
          className="absolute top-0 bottom-0 bg-stone-400/35 dark:bg-black/75 pointer-events-none transition-all duration-75 backdrop-grayscale rounded-r-xl"
        />

        {/* Selected Range Highlight Area */}
        <div
          style={{
            left: `${startPercent}%`,
            width: `${Math.max(0, endPercent - startPercent)}%`
          }}
          className="absolute top-0 bottom-0 border-y-2 border-[#C2410C] bg-amber-500/20 dark:border-cyan-400 dark:bg-cyan-500/15 backdrop-brightness-105 dark:backdrop-brightness-125 shadow-sm pointer-events-none"
        >
          {/* Dedicated middle drag handle pill to shift trim selection if desired */}
          <div className="absolute inset-0 flex items-center justify-center opacity-40 hover:opacity-100 pointer-events-none">
            <div
              onMouseDown={(e) => handleMouseDown(e, 'middle')}
              className="w-10 h-2.5 rounded-full bg-stone-700/60 dark:bg-white/60 cursor-grab active:cursor-grabbing pointer-events-auto hover:scale-110 transition-transform"
              title="Drag to shift trim range"
            />
          </div>
        </div>

        {/* Left Drag Handle (Start Trim Slider) */}
        <div
          role="slider"
          tabIndex={0}
          aria-label="Start trim handle"
          aria-valuemin={0}
          aria-valuemax={Math.max(0, Math.round(end - 1))}
          aria-valuenow={Math.round(start)}
          aria-valuetext={`Start time: ${formatAriaTime(start)}`}
          onKeyDown={handleStartKeyDown}
          onMouseDown={(e) => handleMouseDown(e, 'start')}
          style={{ left: `calc(${startPercent}% - 8px)` }}
          className="absolute top-0 bottom-0 w-4 z-30 cursor-ew-resize flex items-center justify-center group focus-visible:outline-none pointer-events-auto"
        >
          <div className="w-3.5 h-11 rounded-full bg-[#FFFDF9] dark:bg-white shadow-md shadow-stone-900/20 dark:shadow-black/80 border border-stone-300 dark:border-slate-300 flex items-center justify-center group-hover:scale-110 group-focus-visible:ring-2 group-focus-visible:ring-amber-500 dark:group-focus-visible:ring-cyan-400 group-focus-visible:ring-offset-2 transition-all">
            <div className="w-0.5 h-4 bg-[#C2410C] dark:bg-slate-600 rounded-full" />
          </div>
        </div>

        {/* Right Drag Handle (End Trim Slider) */}
        <div
          role="slider"
          tabIndex={0}
          aria-label="End trim handle"
          aria-valuemin={Math.min(duration, Math.round(start + 1))}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(end)}
          aria-valuetext={`End time: ${formatAriaTime(end)}`}
          onKeyDown={handleEndKeyDown}
          onMouseDown={(e) => handleMouseDown(e, 'end')}
          style={{ left: `calc(${endPercent}% - 8px)` }}
          className="absolute top-0 bottom-0 w-4 z-30 cursor-ew-resize flex items-center justify-center group focus-visible:outline-none pointer-events-auto"
        >
          <div className="w-3.5 h-11 rounded-full bg-[#FFFDF9] dark:bg-white shadow-md shadow-stone-900/20 dark:shadow-black/80 border border-stone-300 dark:border-slate-300 flex items-center justify-center group-hover:scale-110 group-focus-visible:ring-2 group-focus-visible:ring-amber-500 dark:group-focus-visible:ring-cyan-400 group-focus-visible:ring-offset-2 transition-all">
            <div className="w-0.5 h-4 bg-[#C2410C] dark:bg-slate-600 rounded-full" />
          </div>
        </div>

        {/* Premiere-Style Draggable Playhead Needle */}
        <div
          role="slider"
          tabIndex={0}
          aria-label="Timeline playhead needle"
          aria-valuemin={0}
          aria-valuemax={Math.round(effectiveDuration)}
          aria-valuenow={Math.round(playhead)}
          aria-valuetext={`Playhead time: ${formatAriaTime(playhead)}`}
          onKeyDown={handlePlayheadKeyDown}
          onMouseDown={(e) => handleMouseDown(e, 'playhead')}
          style={{ left: `calc(${playheadPercent}% - 6px)` }}
          className="absolute -top-1.5 bottom-0 w-3 z-50 cursor-ew-resize flex flex-col items-center pointer-events-auto group focus-visible:outline-none"
        >
          {/* Top Diamond / Pill Indicator */}
          <div className="w-3.5 h-3.5 bg-amber-500 dark:bg-cyan-400 border border-stone-800 dark:border-black rotate-45 shadow-md group-hover:scale-125 transition-transform" />
          {/* Vertical Playhead Needle */}
          <div className="w-0.5 flex-1 bg-amber-500 dark:bg-cyan-400 shadow-sm" />
        </div>
      </div>

      {/* Bottom Timestamps Readout & Accessibility / Frame Step hints */}
      <div className="flex flex-wrap items-center justify-between mt-2.5 text-[11px] font-mono text-stone-500 dark:text-slate-400 gap-2">
        <span className="text-[#C2410C] dark:text-cyan-300 font-semibold">Start: {formatTime(start)}</span>

        <div className="hidden sm:flex items-center gap-1.5 text-[10px] text-stone-500 dark:text-slate-500 font-sans">
          <Keyboard className="w-3 h-3 text-stone-400 dark:text-slate-500" />
          <span>
            <strong className="text-amber-700 dark:text-amber-300 font-mono">, / .</strong> (1-frame playhead) •{' '}
            <strong className="text-[#C2410C] dark:text-cyan-300 font-mono">Shift + , / .</strong> (frame trim) •{' '}
            <span>Click timeline to place playhead</span>
          </span>
        </div>

        <span className="text-[#C2410C] dark:text-cyan-300 font-semibold">End: {formatTime(end)}</span>
      </div>
    </div>
  )
}
