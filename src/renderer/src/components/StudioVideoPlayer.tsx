import React, { useRef, useState, useEffect, useCallback, forwardRef, useImperativeHandle } from 'react'
import Hls from 'hls.js'
import { Play, Pause, Loader2, AlertCircle } from 'lucide-react'
import { detectAspectRatio, AspectRatio, getAspectRatioClass } from '../../../shared/aspectRatio'

export interface StudioVideoPlayerHandle {
  captureCanvasFrame: () => string
  getVideoElement: () => HTMLVideoElement | null
}

export interface StudioVideoPlayerProps {
  src: string
  poster?: string
  currentTime?: number
  duration?: number
  fps?: number
  aspectRatio?: AspectRatio
  className?: string
  autoPlay?: boolean
  muted?: boolean
  loop?: boolean
  isPlaying?: boolean
  isScrubbing?: boolean
  onTimeUpdate?: (time: number) => void
  onDurationChange?: (duration: number) => void
  onMetadataLoaded?: (meta: { width: number; height: number; aspectRatio: AspectRatio; duration: number }) => void
  onPlayStateChange?: (isPlaying: boolean) => void
  onSeeked?: (time: number) => void
  onRetry?: () => void
}

function formatTime(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '00:00.0'
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  const ms = Math.floor((seconds % 1) * 10)
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms}`
}

export const StudioVideoPlayer = forwardRef<StudioVideoPlayerHandle, StudioVideoPlayerProps>(
  (
    {
      src,
      poster,
      currentTime = 0,
      duration = 0,
      fps = 30,
      aspectRatio,
      className = '',
      autoPlay = false,
      muted = false,
      loop = false,
      isPlaying: isPlayingProp,
      isScrubbing = false,
      onTimeUpdate,
      onDurationChange,
      onMetadataLoaded,
      onPlayStateChange,
      onSeeked,
      onRetry
    },
    ref
  ) => {
    const videoRef = useRef<HTMLVideoElement>(null)
    const [isPlaying, setIsPlaying] = useState<boolean>(false)
    const [isLoading, setIsLoading] = useState<boolean>(false)
    const [hasError, setHasError] = useState<boolean>(false)
    const [errorMessage, setErrorMessage] = useState<string>('')
    const [effectiveAspect, setEffectiveAspect] = useState<AspectRatio>(aspectRatio || '16:9')
    const lastEmittedTimeRef = useRef<number>(0)
    const lastLoadedSrcRef = useRef<string>('')
    const pendingInitialSeekRef = useRef<number | null>(currentTime > 0 ? currentTime : null)
    const scrubRafRef = useRef<number | null>(null)

    useEffect(() => {
      if (aspectRatio) {
        setEffectiveAspect(aspectRatio)
      }
    }, [aspectRatio])

    // Store callbacks in refs to prevent unnecessary effect re-runs on parent render
    const onDurationChangeRef = useRef(onDurationChange)
    onDurationChangeRef.current = onDurationChange
    const onMetadataLoadedRef = useRef(onMetadataLoaded)
    onMetadataLoadedRef.current = onMetadataLoaded
    const onPlayStateChangeRef = useRef(onPlayStateChange)
    onPlayStateChangeRef.current = onPlayStateChange
    const onTimeUpdateRef = useRef(onTimeUpdate)
    onTimeUpdateRef.current = onTimeUpdate

    // Expose offscreen canvas frame capture & video element via ref
    useImperativeHandle(ref, () => ({
      captureCanvasFrame: () => {
        const v = videoRef.current
        if (!v || v.readyState < 2) return ''
        try {
          const canvas = document.createElement('canvas')
          const vw = v.videoWidth || (v.videoHeight ? Math.round((v.videoHeight * 9) / 16) : 1920)
          const vh = v.videoHeight || (v.videoWidth ? Math.round((v.videoWidth * 16) / 9) : 1080)
          canvas.width = vw
          canvas.height = vh
          const ctx = canvas.getContext('2d')
          if (!ctx) return ''
          ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
          return canvas.toDataURL('image/png')
        } catch (err) {
          console.warn('[StudioVideoPlayer] Canvas frame grab failed:', err)
          return ''
        }
      },
      getVideoElement: () => videoRef.current
    }))

  // Compute stream proxy URL if it's a remote web stream
  const effectiveSrc = React.useMemo(() => {
    if (!src) return ''
    if (src.startsWith('snipr-media://') || src.startsWith('blob:') || src.includes('127.0.0.1:48291')) {
      return src
    }
    if (/^https?:\/\//i.test(src)) {
      // Reject raw social media / YouTube web page URLs
      if (/youtube\.com\/watch|youtu\.be|instagram\.com|tiktok\.com|twitter\.com|x\.com/i.test(src)) {
        return ''
      }
      return `http://127.0.0.1:48291/stream-proxy?url=${encodeURIComponent(src)}`
    }
    return src
  }, [src])

    // Unmount cleanup to stop playback
    useEffect(() => {
      const video = videoRef.current
      return () => {
        if (video) {
          try {
            video.pause()
          } catch (_) {}
        }
      }
    }, [])

    // Attach video source via Hls.js or native HTML5 video
    useEffect(() => {
      const video = videoRef.current
      if (!video || !effectiveSrc) return

      // Prevent redundant reload on parent re-renders!
      if (lastLoadedSrcRef.current === effectiveSrc && video.src) {
        return
      }
      lastLoadedSrcRef.current = effectiveSrc

      let hls: Hls | null = null
      setIsLoading(true)
      setHasError(false)
      setErrorMessage('')

      const isM3u8 = effectiveSrc.includes('.m3u8')

      if (isM3u8 && Hls.isSupported()) {
        hls = new Hls({
          enableWorker: true,
          lowLatencyMode: true,
          backBufferLength: 60
        })
        hls.loadSource(effectiveSrc)
        hls.attachMedia(video)
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          setIsLoading(false)
          if (currentTime > 0) {
            video.currentTime = currentTime
          }
          if (video.duration && onDurationChangeRef.current) {
            onDurationChangeRef.current(video.duration)
          }
        })
        hls.on(Hls.Events.LEVEL_LOADED, () => {
          setIsLoading(false)
        })
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) {
            console.warn('[StudioVideoPlayer] HLS fatal error:', data.type, data.details)
            setHasError(true)
            setErrorMessage(`HLS stream error (${data.details || data.type})`)
            setIsLoading(false)
          }
        })
      } else {
        video.src = effectiveSrc
        video.load()
      }

      return () => {
        if (hls) {
          hls.destroy()
        }
      }
    }, [effectiveSrc])

  // Precise Timeline Seeking & Smooth Scrubbing:
  // When isScrubbing is active, throttle seeking via requestAnimationFrame to avoid demuxer bottlenecks.
  // When scrubbing finishes or playhead changes while paused, seek immediately.
  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    // If actively playing, don't interrupt active playback with small playhead drifts
    if (isPlaying && !isScrubbing) return

    if (video.readyState < 1) {
      pendingInitialSeekRef.current = currentTime
      return
    }

    if (isScrubbing) {
      if (scrubRafRef.current) cancelAnimationFrame(scrubRafRef.current)
      scrubRafRef.current = requestAnimationFrame(() => {
        if (video && video.readyState >= 1 && Math.abs(video.currentTime - currentTime) > 0.04) {
          try {
            video.currentTime = currentTime
          } catch (_) {}
        }
      })
      return () => {
        if (scrubRafRef.current) cancelAnimationFrame(scrubRafRef.current)
      }
    } else {
      // Direct seek on scrub release or step frame
      if (Math.abs(video.currentTime - currentTime) > 0.03) {
        try {
          video.currentTime = currentTime
        } catch (_) {}
      }
    }
  }, [currentTime, isPlaying, isScrubbing])

  // External play/pause sync from parent prop
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (isPlayingProp !== undefined) {
      if (isPlayingProp && video.paused) {
        // Guarantee starting playback from exact playhead location!
        if (typeof currentTime === 'number' && Math.abs(video.currentTime - currentTime) > 0.04) {
          try {
            video.currentTime = currentTime
          } catch (_) {}
        }
        video.play().catch(() => {})
      } else if (!isPlayingProp && !video.paused) {
        video.pause()
      }
    }
  }, [isPlayingProp, currentTime])

  const handleSeeked = () => {
    const video = videoRef.current
    if (video) {
      onSeeked?.(video.currentTime)
    }
  }

  const handleRetry = () => {
    setHasError(false)
    setErrorMessage('')
    setIsLoading(true)
    if (onRetry) {
      onRetry()
    } else {
      const video = videoRef.current
      if (video) {
        video.load()
      }
    }
  }

  // 60fps smooth playback sync using requestAnimationFrame
  useEffect(() => {
    let animId: number
    const loopTimeSync = () => {
      const video = videoRef.current
      if (video && !video.paused) {
        const t = video.currentTime
        if (Math.abs(t - lastEmittedTimeRef.current) >= 0.02) {
          lastEmittedTimeRef.current = t
          onTimeUpdateRef.current?.(t)
        }
        animId = requestAnimationFrame(loopTimeSync)
      }
    }

    if (isPlaying) {
      animId = requestAnimationFrame(loopTimeSync)
    }

    return () => {
      if (animId) cancelAnimationFrame(animId)
    }
  }, [isPlaying])

  const togglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) {
      // Ensure starting playback from exact playhead position
      if (typeof currentTime === 'number' && Math.abs(video.currentTime - currentTime) > 0.04) {
        try {
          video.currentTime = currentTime
        } catch (_) {}
      }
      video
        .play()
        .then(() => {
          setIsPlaying(true)
          onPlayStateChangeRef.current?.(true)
        })
        .catch((e) => {
          console.warn('[StudioVideoPlayer] Play failed:', e)
        })
    } else {
      video.pause()
      setIsPlaying(false)
      onPlayStateChangeRef.current?.(false)
    }
  }, [currentTime])

  // 1-frame step keyboard or button action
  const stepFrame = useCallback(
    (frameDelta: number) => {
      const video = videoRef.current
      if (!video) return
      video.pause()
      setIsPlaying(false)
      onPlayStateChangeRef.current?.(false)
      const dt = frameDelta * (1 / (fps || 30))
      const totalDur = duration || video.duration || 180
      const nextTime = Math.max(0, Math.min(totalDur, video.currentTime + dt))
      video.currentTime = nextTime
      onTimeUpdateRef.current?.(nextTime)
    },
    [fps, duration]
  )

  const aspectClass = getAspectRatioClass(effectiveAspect)

  return (
    <div
      className={`relative ${aspectClass} rounded-2xl overflow-hidden bg-black border border-[#DDD7CB] dark:border-white/10 shadow-lg group flex items-center justify-center select-none transition-all duration-200 ${
        effectiveAspect === '9:16'
          ? 'max-h-[380px] w-auto max-w-[220px] mx-auto'
          : effectiveAspect === '4:5'
          ? 'max-h-[340px] w-auto max-w-[270px] mx-auto'
          : effectiveAspect === '1:1'
          ? 'max-h-[320px] w-auto max-w-[320px] mx-auto'
          : effectiveAspect === '4:3'
          ? 'max-h-[280px] w-auto max-w-[370px] mx-auto'
          : effectiveAspect === '21:9'
          ? 'w-full max-h-[260px]'
          : 'w-full max-h-[280px]'
      } ${className}`}
    >
      {effectiveSrc ? (
        <video
          ref={videoRef}
          preload="auto"
          playsInline
          autoPlay={autoPlay}
          muted={muted}
          loop={loop}
          poster={poster}
          onLoadedMetadata={() => {
            setIsLoading(false)
            const v = videoRef.current
            if (v) {
              const seekTarget = pendingInitialSeekRef.current !== null ? pendingInitialSeekRef.current : currentTime
              if (typeof seekTarget === 'number' && seekTarget > 0) {
                try {
                  v.currentTime = seekTarget
                } catch (_) {}
              }
              pendingInitialSeekRef.current = null
              if (v.duration && onDurationChangeRef.current) {
                onDurationChangeRef.current(v.duration)
              }
              if (v.videoWidth && v.videoHeight) {
                const detected = detectAspectRatio(v.videoWidth, v.videoHeight)
                setEffectiveAspect(detected)
                onMetadataLoadedRef.current?.({
                  width: v.videoWidth,
                  height: v.videoHeight,
                  aspectRatio: detected,
                  duration: v.duration
                })
              }
            }
          }}
          onLoadedData={() => setIsLoading(false)}
          onCanPlay={() => setIsLoading(false)}
          onWaiting={() => setIsLoading(true)}
          onTimeUpdate={() => {
            const v = videoRef.current
            if (v && !v.paused) {
              onTimeUpdateRef.current?.(v.currentTime)
            }
          }}
          onPlaying={() => {
            setIsLoading(false)
            setHasError(false)
            setIsPlaying(true)
            onPlayStateChangeRef.current?.(true)
          }}
          onPause={() => {
            setIsPlaying(false)
            onPlayStateChangeRef.current?.(false)
          }}
          onEnded={() => {
            setIsPlaying(false)
            onPlayStateChangeRef.current?.(false)
          }}
          onError={() => {
            setIsLoading(false)
            setHasError(true)
            const err = videoRef.current?.error
            const code = err?.code
            const msg =
              err?.message ||
              (code === 1
                ? 'Aborted'
                : code === 2
                ? 'Network error'
                : code === 3
                ? 'Decode error'
                : code === 4
                ? 'Stream blocked or format unsupported'
                : 'Playback error')
            setErrorMessage(`Playback error (code ${code ?? 'unknown'}): ${msg}`)
          }}
          onSeeked={handleSeeked}
          onClick={togglePlay}
          className="w-full h-full object-contain cursor-pointer"
        />
      ) : poster ? (
        <div className="relative w-full h-full flex items-center justify-center">
          <img src={poster} alt="Preview" className="w-full h-full object-contain opacity-70" />
          <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2 text-stone-200">
            <Loader2 className="w-7 h-7 text-amber-500 dark:text-cyan-400 animate-spin" />
            <span className="text-xs font-mono font-medium tracking-wide">Preparing Timeline Preview...</span>
          </div>
        </div>
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-stone-400">
          <Loader2 className="w-6 h-6 animate-spin text-amber-500 dark:text-cyan-400" />
          <span className="text-xs font-mono">Preparing Timeline Preview...</span>
        </div>
      )}

      {/* Loading Spinner Indicator */}
      {isLoading && !hasError && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-[2px] z-10">
          <Loader2 className="w-7 h-7 text-amber-500 dark:text-cyan-400 animate-spin" />
        </div>
      )}

      {/* Error Banner Overlay */}
      {hasError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-4 bg-black/85 backdrop-blur-md text-stone-200 z-30">
          <AlertCircle className="w-8 h-8 text-rose-500" />
          <div className="text-xs font-mono font-medium text-center text-rose-300 max-w-sm">
            {errorMessage || 'Unable to play video stream'}
          </div>
          <button
            type="button"
            onClick={handleRetry}
            className="mt-1 px-3 py-1 text-xs font-semibold rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 border border-white/10 transition-colors cursor-pointer"
          >
            Retry Stream
          </button>
        </div>
      )}

      {/* Floating Play / Pause Overlay Button (Bottom Left) */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          togglePlay()
        }}
        aria-label={isPlaying ? 'Pause' : 'Play'}
        className="pointer-events-auto absolute bottom-3 left-3 p-2 rounded-xl bg-black/70 hover:bg-black/90 text-white backdrop-blur-md transition-all active:scale-95 shadow-md flex items-center gap-1.5 z-20 group-hover:scale-105"
      >
        {isPlaying ? (
          <Pause className="w-3.5 h-3.5 fill-current" />
        ) : (
          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
        )}
      </button>

      {/* Frame Step Controls (Bottom Center on Hover) */}
      <div className="pointer-events-auto absolute bottom-3 left-16 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity z-20 bg-black/60 backdrop-blur-md rounded-xl p-1 text-[10px] font-mono text-white/90">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            stepFrame(-1)
          }}
          title="Step back 1 frame (,)"
          className="px-1.5 py-0.5 rounded hover:bg-white/20 active:scale-95"
        >
          -1F
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            stepFrame(1)
          }}
          title="Step forward 1 frame (.)"
          className="px-1.5 py-0.5 rounded hover:bg-white/20 active:scale-95"
        >
          +1F
        </button>
      </div>

      {/* Live Timecode Badge (Bottom Right) */}
      <div className="pointer-events-none absolute bottom-3 right-3 px-2 py-1 rounded-xl bg-black/70 backdrop-blur-md text-[11px] font-mono font-bold text-white shadow-md z-20 flex items-center gap-1">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 dark:bg-cyan-400 animate-pulse" />
        <span>{formatTime(videoRef.current ? videoRef.current.currentTime : currentTime)}</span>
      </div>
    </div>
  )
})

StudioVideoPlayer.displayName = 'StudioVideoPlayer'
