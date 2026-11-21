import React, { useState, useEffect } from 'react'
import {
  X,
  Minus,
  Maximize2,
  Minimize2,
  FolderOpen,
  Play,
  Pause,
  AlertCircle,
  FileVideo,
  Scissors,
  ExternalLink,
  RotateCw,
  Sun,
  Moon,
  Archive,
  Box,
  FileText,
  Layers,
  Music,
  GripVertical,
  ChevronDown,
  ChevronUp,
  Globe
} from 'lucide-react'
import { DownloadJob, VideoQuality } from '../types'

export const DownloadPopupWindow: React.FC = () => {
  // Extract jobId from hash or query string
  const [jobId, setJobId] = useState<string>(() => {
    try {
      const hash = window.location.hash || ''
      const queryIdx = hash.indexOf('?')
      if (queryIdx !== -1) {
        const params = new URLSearchParams(hash.slice(queryIdx))
        return params.get('jobId') || ''
      }
      const searchParams = new URLSearchParams(window.location.search)
      return searchParams.get('jobId') || ''
    } catch (_) {
      return ''
    }
  })

  const [job, setJob] = useState<DownloadJob | null>(null)
  const [allJobs, setAllJobs] = useState<DownloadJob[]>([])
  const [isQueueOpen, setIsQueueOpen] = useState(false)
  const [autoClose, setAutoClose] = useState<boolean>(() => {
    return localStorage.getItem('snipr_auto_close_popup') === 'true'
  })
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('snipr-theme')
    return (saved as 'dark' | 'light') || 'dark'
  })
  const isMac = window.api.platform === 'darwin' || (typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac'))

  // Sync theme to document element
  useEffect(() => {
    document.documentElement.classList.remove('dark', 'light')
    document.documentElement.classList.add(theme)
  }, [theme])

  // Fetch initial job state & subscribe to live progress updates
  useEffect(() => {
    if (!jobId) return

    window.api.getDownloadJob(jobId).then((initial) => {
      if (initial) setJob(initial)
    })

    window.api.getAllDownloadJobs?.().then((jobs) => {
      if (jobs) setAllJobs(jobs)
    })

    const unsub = window.api.onDownloadJobUpdate((updated) => {
      if (updated) {
        if (updated.jobId === jobId) {
          setJob({ ...updated })

          // Auto-close if user checked "Close dialog when download completes"
          if (updated.status === 'completed' && autoClose) {
            setTimeout(() => {
              window.api.closeDownloadJob(jobId)
            }, 1200)
          }
        }

        // Update allJobs list
        setAllJobs((prev) => {
          const idx = prev.findIndex((j) => j.jobId === updated.jobId)
          if (idx !== -1) {
            const next = [...prev]
            next[idx] = updated
            return next
          }
          return [...prev, updated]
        })
      }
    })

    return () => {
      unsub?.()
    }
  }, [jobId, autoClose])

  const handleToggleAutoClose = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.checked
    setAutoClose(val)
    localStorage.setItem('snipr_auto_close_popup', String(val))
  }

  const handleCancel = () => {
    if (jobId) {
      window.api.cancelDownloadJob(jobId)
    }
  }

  const handleClose = () => {
    if (jobId) {
      window.api.closeDownloadJob(jobId)
    }
  }

  const [isMaximized, setIsMaximized] = useState<boolean>(false)

  const handleMinimize = () => {
    if (jobId) {
      window.api.minimizeDownloadJob(jobId)
    }
  }

  const handleMaximize = () => {
    if (jobId) {
      window.api.maximizeDownloadJob(jobId)
      setIsMaximized((prev) => !prev)
    }
  }

  const handleOpenFile = () => {
    if (job?.outputPath) {
      window.api.openFile(job.outputPath)
    }
  }

  const handleShowInFolder = () => {
    if (job?.outputPath) {
      window.api.showInFolder(job.outputPath)
    } else if (job?.destinationFolder) {
      window.api.showInFolder(job.destinationFolder)
    }
  }

  const handleChangeFolder = async () => {
    try {
      const picked = await window.api.chooseFolder(job?.destinationFolder)
      if (picked && jobId) {
        await window.api.changeDownloadDestination(jobId, picked)
        setJob((prev) => (prev ? { ...prev, destinationFolder: picked } : null))
      }
    } catch (_) {}
  }

  const handleQualityChange = (q: VideoQuality) => {
    if (jobId && job?.kind !== 'file') {
      window.api.changePopupQuality(jobId, q)
    }
  }

  const handlePause = () => {
    if (jobId) {
      window.api.pauseDownloadJob(jobId)
    }
  }

  const handleResume = () => {
    if (jobId) {
      window.api.resumeDownloadJob(jobId)
    }
  }

  const isCompleted = job?.status === 'completed'
  const isError = job?.status === 'error'
  const isDownloading = job?.status === 'downloading' || job?.status === 'starting' || job?.status === 'paused'

  // Extract source domain
  let sourceDomain = ''
  try {
    const target = job?.url || job?.refererUrl || ''
    if (target) {
      sourceDomain = new URL(target).hostname.replace(/^www\./, '')
    }
  } catch (_) {}

  // File extension detection for format card
  const ext = (job?.filename?.split('.').pop() || 'FILE').toUpperCase()
  const isArchive = ['ZIP', 'RAR', '7Z', 'TAR', 'GZ', 'BZ2', 'XZ', 'ISO'].includes(ext)
  const isExecutable = ['EXE', 'MSI', 'DMG', 'APK', 'BAT'].includes(ext)
  const isDocument = ['PDF', 'DOC', 'DOCX', 'XLS', 'XLSX', 'PPT', 'TXT'].includes(ext)
  const isCreative = ['PSD', 'AEP', 'PRPROJ', 'BLEND', 'AI', 'FIG'].includes(ext)
  const isAudio = ['MP3', 'WAV', 'FLAC', 'AAC', 'M4A', 'OGG'].includes(ext)

  return (
    <div className="w-screen h-screen flex flex-col bg-[#FAF8F4] dark:bg-[#07080c] text-[#1C1917] dark:text-slate-100 font-sans select-none overflow-hidden border border-[#E5DFD3] dark:border-white/10 shadow-2xl">
      {/* Draggable Titlebar Header */}
      <div
        style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
        className="h-9 px-3 flex items-center justify-between border-b border-[#E5DFD3] dark:border-white/[0.08] bg-[#FFFDF9]/95 dark:bg-[#12151e]/95 backdrop-blur-md flex-shrink-0"
      >
        <div className={`flex items-center gap-2 min-w-0 ${isMac ? 'pl-16' : ''}`}>
          <div className="w-5 h-5 rounded-md bg-[#C2410C] flex items-center justify-center text-white flex-shrink-0 shadow-sm">
            <Scissors className="w-3 h-3" />
          </div>
          <span className="text-xs font-bold tracking-tight text-stone-900 dark:text-white truncate">
            {job?.kind === 'file' ? 'Snipr File Grabber' : 'Snipr Downloader'}
          </span>
          {job?.format && (
            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded font-mono uppercase bg-amber-500/15 text-amber-800 dark:bg-cyan-500/15 dark:text-cyan-300 border border-amber-500/30 dark:border-cyan-500/30">
              {job.format}
            </span>
          )}

          {job?.kind !== 'file' && (
            <select
              style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
              value={job?.quality || 'best'}
              onChange={(e) => handleQualityChange(e.target.value as any)}
              className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-stone-200/80 dark:bg-slate-900 text-stone-800 dark:text-slate-200 border border-stone-300 dark:border-white/15 outline-none cursor-pointer hover:border-[#C2410C] dark:hover:border-cyan-400"
              title="Change Download Quality"
            >
              <option className="bg-[#FFFDF9] dark:bg-[#12151e] text-stone-900 dark:text-slate-100" value="best">Auto / Best Quality</option>
              <option className="bg-[#FFFDF9] dark:bg-[#12151e] text-stone-900 dark:text-slate-100" value="4k">4K Ultra HD (2160p)</option>
              <option className="bg-[#FFFDF9] dark:bg-[#12151e] text-stone-900 dark:text-slate-100" value="1440p">1440p Quad HD (2K)</option>
              <option className="bg-[#FFFDF9] dark:bg-[#12151e] text-stone-900 dark:text-slate-100" value="1080p">1080p Full HD</option>
              <option className="bg-[#FFFDF9] dark:bg-[#12151e] text-stone-900 dark:text-slate-100" value="720p">720p HD</option>
              <option className="bg-[#FFFDF9] dark:bg-[#12151e] text-stone-900 dark:text-slate-100" value="480p">480p SD</option>
              <option className="bg-[#FFFDF9] dark:bg-[#12151e] text-stone-900 dark:text-slate-100" value="360p">360p SD</option>
              <option className="bg-[#FFFDF9] dark:bg-[#12151e] text-stone-900 dark:text-slate-100" value="audio">Audio Only (MP3)</option>
            </select>
          )}

          {/* Multi-download Queue Pill Drawer toggle */}
          {allJobs.length > 1 && (
            <button
              style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
              type="button"
              onClick={() => setIsQueueOpen(!isQueueOpen)}
              className="text-[9.5px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:bg-cyan-500/15 dark:text-cyan-300 border border-amber-500/30 dark:border-cyan-500/30 font-semibold flex items-center gap-1 hover:opacity-80 transition-opacity"
            >
              <span>Queue ({allJobs.length})</span>
              {isQueueOpen ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />}
            </button>
          )}
        </div>

        {/* Window Controls + Theme Toggle */}
        <div style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties} className="flex items-center gap-1">
          {/* Titlebar Sun/Moon Theme Toggle */}
          <button
            type="button"
            onClick={() => {
              const next = theme === 'dark' ? 'light' : 'dark'
              setTheme(next)
              localStorage.setItem('snipr-theme', next)
            }}
            title={theme === 'dark' ? 'Switch to Paper Light' : 'Switch to Dark Mode'}
            className="w-6 h-6 flex items-center justify-center rounded text-stone-500 hover:text-stone-900 dark:text-slate-400 dark:hover:text-white hover:bg-stone-200/50 dark:hover:bg-white/10 transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-stone-700" />}
          </button>

          {!isMac && (
            <>
              <button
                type="button"
                onClick={handleMinimize}
                title="Minimize"
                className="w-6 h-6 flex items-center justify-center rounded text-stone-500 hover:text-stone-900 dark:text-slate-400 dark:hover:text-white hover:bg-stone-200/50 dark:hover:bg-white/10 transition-colors"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleMaximize}
                title={isMaximized ? 'Restore' : 'Maximize'}
                className="w-6 h-6 flex items-center justify-center rounded text-stone-500 hover:text-stone-900 dark:text-slate-400 dark:hover:text-white hover:bg-stone-200/50 dark:hover:bg-white/10 transition-colors"
              >
                {isMaximized ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
              </button>
              <button
                type="button"
                onClick={handleClose}
                title="Close"
                className="w-6 h-6 flex items-center justify-center rounded text-stone-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-500/10 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 p-3 flex flex-col justify-between overflow-hidden">
        {/* Top Info Bar with Visual Preview Box (72x48px) */}
        <div className="flex items-center gap-3">
          {/* 72x48px Visual Preview Box */}
          <div className="w-[72px] h-[48px] rounded-xl flex-shrink-0 overflow-hidden border border-[#DDD7CB] dark:border-white/10 shadow-sm flex flex-col items-center justify-center relative bg-stone-100 dark:bg-[#12151e]">
            {job?.kind === 'file' ? (
              <div
                className={`w-full h-full flex flex-col items-center justify-center p-1 ${
                  isArchive
                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-400'
                    : isExecutable
                    ? 'bg-purple-500/15 text-purple-800 dark:text-purple-400'
                    : isDocument
                    ? 'bg-rose-500/15 text-rose-800 dark:text-rose-400'
                    : isCreative
                    ? 'bg-blue-500/15 text-blue-800 dark:text-blue-400'
                    : isAudio
                    ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-400'
                    : 'bg-stone-200 dark:bg-slate-800 text-stone-700 dark:text-slate-300'
                }`}
              >
                {isArchive ? (
                  <Archive className="w-4 h-4 mb-0.5" />
                ) : isExecutable ? (
                  <Box className="w-4 h-4 mb-0.5" />
                ) : isDocument ? (
                  <FileText className="w-4 h-4 mb-0.5" />
                ) : isCreative ? (
                  <Layers className="w-4 h-4 mb-0.5" />
                ) : isAudio ? (
                  <Music className="w-4 h-4 mb-0.5" />
                ) : (
                  <Box className="w-4 h-4 mb-0.5" />
                )}
                <span className="text-[10px] font-mono font-bold leading-none">{ext.slice(0, 4)}</span>
              </div>
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-amber-500/20 via-orange-500/15 to-transparent text-amber-700 dark:text-cyan-400">
                <FileVideo className="w-4 h-4" />
                <span className="text-[9px] font-mono font-bold mt-0.5">{job?.format || 'MP4'}</span>
              </div>
            )}
          </div>

          {/* Filename, Destination & Source Pill */}
          <div className="flex-1 min-w-0 space-y-1">
            <div title={job?.title || 'Downloading...'} className="text-xs font-bold text-stone-900 dark:text-white truncate">
              {job?.filename || job?.title || 'Connecting to stream...'}
            </div>

            <div className="flex items-center gap-2 text-[10px] flex-wrap">
              {/* Clickable Destination Folder Pill */}
              <button
                type="button"
                onClick={handleChangeFolder}
                title="Click to change destination folder"
                className="flex items-center gap-1 text-stone-600 dark:text-slate-300 hover:text-[#C2410C] dark:hover:text-cyan-400 font-mono truncate px-1.5 py-0.5 rounded hover:bg-stone-200/60 dark:hover:bg-white/10 transition-colors"
              >
                <FolderOpen className="w-3 h-3 flex-shrink-0 text-amber-600 dark:text-cyan-400" />
                <span className="truncate max-w-[140px]">{job?.destinationFolder?.split(/[/\\]/).pop() || 'Downloads'}</span>
                <span className="text-[9px] text-stone-400 dark:text-slate-500 font-sans underline decoration-dotted">Change</span>
              </button>

              {/* Source Domain */}
              {sourceDomain && (
                <span className="flex items-center gap-0.5 text-stone-500 dark:text-slate-400 text-[9.5px]">
                  <Globe className="w-2.5 h-2.5" />
                  <span className="truncate max-w-[120px]">{sourceDomain}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Multi-Download Queue Drawer (when expanded) */}
        {isQueueOpen && allJobs.length > 1 && (
          <div className="p-2 rounded-xl bg-stone-100 dark:bg-white/[0.04] border border-[#DDD7CB] dark:border-white/10 max-h-24 overflow-y-auto space-y-1.5 my-1 text-[10px]">
            <div className="font-semibold text-stone-700 dark:text-slate-300 uppercase tracking-wider text-[9px]">
              Active Extension Downloads ({allJobs.length})
            </div>
            {allJobs.map((j) => (
              <div key={j.jobId} className="flex items-center justify-between gap-2 p-1 rounded bg-white/60 dark:bg-white/[0.05]">
                <span className="truncate flex-1 font-mono">{j.filename}</span>
                <span className="font-semibold">{Math.round(j.progress)}%</span>
                <button
                  type="button"
                  onClick={() => window.api.cancelDownloadJob(j.jobId)}
                  className="text-stone-400 hover:text-red-500"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Progress Bar & Real-Time Stats */}
        <div className="space-y-1.5 my-auto">
          {/* Progress Bar Track */}
          <div className="relative w-full h-2 rounded-full bg-[#EFECE4] dark:bg-white/10 overflow-hidden border border-[#DDD7CB] dark:border-white/5">
            <div
              className={`h-full transition-all duration-200 rounded-full ${
                isCompleted
                  ? 'bg-emerald-500'
                  : isError
                  ? 'bg-red-500'
                  : 'bg-gradient-to-r from-[#C2410C] via-amber-600 to-amber-500 dark:from-cyan-500 dark:to-blue-500 animate-pulse'
              }`}
              style={{ width: `${Math.max(2, Math.min(100, job?.progress || 0))}%` }}
            />
          </div>

          {/* 4-Metric Stats Grid */}
          <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
            <div className="text-stone-700 dark:text-slate-300 truncate">
              <span className="text-stone-500 dark:text-slate-500">Speed: </span>
              <strong className="text-amber-700 dark:text-cyan-400">
                {isCompleted ? 'Complete' : job?.speed || 'Connecting...'}
              </strong>
            </div>

            <div className="text-right text-stone-700 dark:text-slate-300 truncate">
              <span className="text-stone-500 dark:text-slate-500">Progress: </span>
              <strong>{Math.round(job?.progress || 0)}%</strong>
            </div>

            <div className="text-stone-700 dark:text-slate-300 truncate">
              <span className="text-stone-500 dark:text-slate-500">Size: </span>
              <span>
                {job?.downloadedSize || '0 B'}
                {job?.totalSize ? ` / ${job.totalSize}` : ''}
              </span>
            </div>

            <div className="text-right text-stone-700 dark:text-slate-300 truncate">
              <span className="text-stone-500 dark:text-slate-500">ETA: </span>
              <span>{isCompleted ? '00:00' : job?.eta || '--:--'}</span>
            </div>
          </div>
        </div>

        {/* Error notification banner */}
        {isError && (
          <div className="p-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-700 dark:text-red-400 text-[10.5px] flex items-start gap-1.5 max-h-14 overflow-y-auto">
            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
            <div className="flex-1 break-words leading-tight">{job?.error || 'Download failed.'}</div>
          </div>
        )}

        {/* Completed Draggable Badge */}
        {isCompleted && job?.outputPath && (
          <div
            draggable
            onDragStart={(e) => {
              e.preventDefault()
              window.api.startDrag(job.outputPath!)
            }}
            className="cursor-grab active:cursor-grabbing inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-[10.5px] font-semibold shadow-sm hover:bg-emerald-500/25 transition-all w-fit mx-auto"
          >
            <GripVertical className="w-3 h-3" />
            <span>Drag file to Premiere / Folder</span>
          </div>
        )}

        {/* Bottom Options & Actions Toolbar */}
        <div className="pt-2 border-t border-[#E5DFD3] dark:border-white/[0.08] flex items-center justify-between gap-2">
          {/* Auto-close Checkbox */}
          <label className="flex items-center gap-1.5 text-[10px] text-stone-600 dark:text-slate-400 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoClose}
              onChange={handleToggleAutoClose}
              className="w-3 h-3 rounded accent-[#C2410C] dark:accent-cyan-500"
            />
            <span>Close when done</span>
          </label>

          {/* Action Buttons */}
          <div className="flex items-center gap-1.5">
            {isDownloading && (
              <>
                {job?.kind === 'file' && (
                  <button
                    type="button"
                    onClick={job?.isPaused ? handleResume : handlePause}
                    className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-stone-200 hover:bg-stone-300 dark:bg-white/10 dark:hover:bg-white/20 text-stone-800 dark:text-white transition-all active:scale-95 flex items-center gap-1"
                  >
                    {job?.isPaused ? <Play className="w-3 h-3 fill-current" /> : <Pause className="w-3 h-3 fill-current" />}
                    <span>{job?.isPaused ? 'Resume' : 'Pause'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCancel}
                  className="px-3 py-1 text-xs font-semibold rounded-lg bg-stone-200 hover:bg-stone-300 dark:bg-white/10 dark:hover:bg-white/20 text-stone-800 dark:text-white transition-all active:scale-95"
                >
                  Cancel
                </button>
              </>
            )}

            {isCompleted && (
              <>
                <button
                  type="button"
                  onClick={handleOpenFile}
                  className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#C2410C] hover:bg-[#B43809] text-white dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-black shadow-sm transition-all active:scale-95 flex items-center gap-1"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Open</span>
                </button>

                <button
                  type="button"
                  onClick={handleShowInFolder}
                  className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-stone-200 hover:bg-stone-300 dark:bg-white/10 dark:hover:bg-white/20 text-stone-800 dark:text-white transition-all active:scale-95 flex items-center gap-1"
                >
                  <FolderOpen className="w-3 h-3" />
                  <span>Folder</span>
                </button>

                <button
                  type="button"
                  onClick={handleClose}
                  className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-stone-200 hover:bg-stone-300 dark:bg-white/10 dark:hover:bg-white/20 text-stone-800 dark:text-white transition-all active:scale-95"
                >
                  Close
                </button>
              </>
            )}

            {isError && (
              <>
                <button
                  type="button"
                  onClick={handleResume}
                  className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#C2410C] hover:bg-[#B43809] text-white dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-black shadow-sm transition-all active:scale-95 flex items-center gap-1"
                >
                  <RotateCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>

                {job?.isHtmlError && (
                  <button
                    type="button"
                    onClick={() => {
                      if (job.refererUrl || job.url) {
                        window.api.openExternal(job.refererUrl || job.url)
                      }
                    }}
                    className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-stone-200 hover:bg-stone-300 dark:bg-white/10 dark:hover:bg-white/20 text-stone-800 dark:text-white transition-all active:scale-95 flex items-center gap-1"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Open in Browser</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleClose}
                  className="px-3 py-1 text-xs font-semibold rounded-lg bg-stone-200 hover:bg-stone-300 dark:bg-white/10 dark:hover:bg-white/20 text-stone-800 dark:text-white transition-all active:scale-95"
                >
                  Close
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
