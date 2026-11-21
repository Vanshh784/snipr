import React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  FolderOpen,
  FileCheck,
  Play,
  X,
  Loader2,
  Trash2,
  CheckCircle2,
  ArrowDownToLine,
  FolderDown,
  GripHorizontal,
  Layers
} from 'lucide-react'
import { ActiveQueueItem } from '../types'

interface BatchQueueProps {
  items: ActiveQueueItem[]
  onCancel: (id: string) => void
  onClearCompleted: () => void
  onOpenFile: (path: string) => void
  onShowInFolder: (path: string) => void
  onOpenDownloadsFolder: () => void
}

export const BatchQueue: React.FC<BatchQueueProps> = ({
  items,
  onCancel,
  onClearCompleted,
  onOpenFile,
  onShowInFolder,
  onOpenDownloadsFolder
}) => {
  if (items.length === 0) return null

  const activeCount = items.filter((i) => i.status === 'downloading' || i.status === 'processing').length
  const completedCount = items.filter((i) => i.status === 'completed').length

  const handleDragStart = (e: any, filePath: string, thumbnail?: string) => {
    if (filePath) {
      if (typeof e?.preventDefault === 'function') e.preventDefault()
      window.api.startDrag(filePath, thumbnail)
    }
  }

  return (
    <div className="w-full mt-7 mb-10">
      {/* Queue Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5 px-1">
        <div className="flex items-center gap-2.5">
          <div className="w-6 h-6 rounded-lg bg-amber-500/20 text-amber-700 dark:bg-cyan-500/20 dark:text-cyan-400 flex items-center justify-center">
            <ArrowDownToLine className="w-3.5 h-3.5" />
          </div>
          <h3 className="text-sm font-bold text-stone-900 dark:text-slate-100 tracking-tight">Downloads Queue</h3>
          <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-900 dark:bg-cyan-500/15 dark:text-cyan-400 font-mono font-semibold border border-amber-600/30 dark:border-cyan-500/25">
            {items.length} {items.length === 1 ? 'task' : 'tasks'}
          </span>
          {activeCount > 0 && (
            <span className="text-[11px] text-amber-700 dark:text-amber-400 flex items-center gap-1 font-medium">
              <Loader2 className="w-3 h-3 animate-spin" /> {activeCount} active
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenDownloadsFolder}
            aria-label="Open Snipr Downloads folder in File Explorer"
            className="flex items-center gap-1 px-3 py-1 text-xs font-semibold text-stone-700 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white bg-[#EFECE4] hover:bg-[#E8E4DA] dark:bg-white/[0.06] dark:hover:bg-white/[0.12] rounded-xl border border-[#DDD7CB] dark:border-white/[0.08] transition-all focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none"
            title="Open default Snipr Downloads folder"
          >
            <FolderDown className="w-3.5 h-3.5 text-amber-600 dark:text-cyan-400" />
            <span>Open Folder</span>
          </button>

          {completedCount > 0 && (
            <button
              type="button"
              onClick={onClearCompleted}
              aria-label="Clear completed download items from queue"
              className="flex items-center gap-1.5 px-3 py-1 text-xs text-stone-500 hover:text-stone-900 dark:text-slate-400 dark:hover:text-slate-200 transition-colors focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear Done</span>
            </button>
          )}
        </div>
      </div>

      {/* Queue Items List */}
      <div className="space-y-3">
        <AnimatePresence>
          {items.map((item) => {
            const isCompleted = item.status === 'completed'
            const isDownloading = item.status === 'downloading'
            const isProcessing = item.status === 'processing'
            const isError = item.status === 'error'

            const targetCategory = item.mode === 'video' ? 'Video' : item.mode === 'audio' ? 'Audio' : 'Transcripts'

            return (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                draggable={isCompleted && Boolean(item.outputPath)}
                onDragStart={(e: any) => isCompleted && item.outputPath && handleDragStart(e, item.outputPath, item.thumbnail || item.id)}
                className={`p-4 rounded-2xl paper-card transition-all ${
                  isCompleted ? 'hover:border-amber-600/40 dark:hover:border-cyan-500/40 cursor-grab active:cursor-grabbing' : ''
                }`}
              >
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5 flex-1 min-w-0">
                    {/* Thumbnail with overlay status badge */}
                    <div className="relative w-16 h-12 rounded-xl bg-stone-200 dark:bg-slate-900 border border-[#DDD7CB] dark:border-white/10 overflow-hidden flex-shrink-0 flex items-center justify-center">
                      {item.thumbnail ? (
                        <img
                          src={item.thumbnail}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="text-stone-400 dark:text-slate-600 font-mono text-[10px]">Snipr</div>
                      )}

                      {isCompleted && (
                        <div className="absolute inset-0 bg-emerald-900/30 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-5 h-5 fill-emerald-500/20" />
                        </div>
                      )}
                    </div>

                    {/* Title & Progress info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-semibold text-stone-900 dark:text-slate-100 truncate tracking-tight">
                          {item.title}
                        </h4>
                        <div className="flex items-center gap-1 flex-shrink-0">
                          {isCompleted && item.outputPath && (
                            <span className="hidden md:inline-flex items-center gap-1 text-[10px] text-amber-900 dark:text-cyan-400 font-medium px-1.5 py-0.2 rounded bg-amber-100 dark:bg-cyan-950/80 border border-amber-300 dark:border-cyan-800/40">
                              <GripHorizontal className="w-2.5 h-2.5" />
                              <span>Drag to NLE</span>
                            </span>
                          )}
                          <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-md bg-[#EFECE4] text-stone-600 border border-[#DDD7CB] dark:bg-white/[0.06] dark:text-slate-400 dark:border-white/5">
                            {item.mode} {item.quality ? `• ${item.quality}` : ''}
                          </span>
                        </div>
                      </div>

                      {/* Animated Progress Bar */}
                      <div
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(item.progress)}
                        aria-label={`Download progress for ${item.title}: ${Math.round(item.progress)}%`}
                        className="w-full h-2 rounded-full bg-[#EFECE4] dark:bg-slate-950/80 border border-[#DDD7CB] dark:border-white/5 overflow-hidden mt-2 relative"
                      >
                        <motion.div
                          initial={false}
                          animate={{ width: `${Math.max(0, Math.min(100, item.progress))}%` }}
                          transition={{ duration: 0.2, ease: 'easeOut' }}
                          className={`h-full rounded-full ${
                            isCompleted
                              ? 'bg-emerald-500 shadow-sm shadow-emerald-500/50'
                              : isError
                              ? 'bg-rose-500'
                              : 'bg-gradient-to-r from-[#D97706] to-[#C2410C] dark:from-cyan-500 dark:via-blue-500 dark:to-indigo-500 shadow-sm'
                          }`}
                        />
                      </div>

                      <div className="flex items-center justify-between mt-2 text-[11px] font-mono text-stone-500 dark:text-slate-400">
                        <span>
                          {isDownloading && (
                            <span className="text-stone-900 dark:text-slate-200 font-medium">
                              {Math.round(item.progress)}% {item.totalSize ? `of ${item.totalSize}` : ''}
                            </span>
                          )}
                          {isProcessing && (
                            <span className="flex items-center gap-1.5 text-amber-700 dark:text-cyan-400 font-medium">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Processing & extracting assets...
                            </span>
                          )}
                          {isCompleted && (
                            <span className="text-emerald-700 dark:text-emerald-400 font-bold flex items-center gap-1">
                              <span>Saved to Snipr Downloads/{targetCategory}</span>
                              {item.styleframesDir && (
                                <span className="text-amber-800 dark:text-indigo-400 font-normal ml-2 flex items-center gap-1">
                                  <Layers className="w-3 h-3" /> Styleframes extracted
                                </span>
                              )}
                            </span>
                          )}
                          {isError && (
                            <span className="text-rose-600 dark:text-red-400 font-medium">{item.error || 'Download failed'}</span>
                          )}
                          {item.status === 'pending' && <span className="text-stone-400 dark:text-slate-400">Queued for download...</span>}
                        </span>

                        <span className="flex items-center gap-3">
                          {item.speed && <span className="text-[#C2410C] dark:text-cyan-300 font-semibold">{item.speed}</span>}
                          {item.eta && <span className="text-stone-500 dark:text-slate-400 font-normal">ETA {item.eta}</span>}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Quick Action buttons */}
                  <div className="flex items-center gap-1.5 pt-1 sm:pt-0 pl-1">
                    {isCompleted && item.outputPath && (
                      <>
                        <button
                          type="button"
                          onClick={() => onOpenFile(item.outputPath!)}
                          aria-label={`Play or open ${item.title}`}
                          title="Open Media File"
                          className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-stone-900 dark:text-slate-200 bg-[#EFECE4] hover:bg-[#E8E4DA] dark:bg-white/10 dark:hover:bg-white/20 rounded-xl transition-all shadow-sm active:scale-95 focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none"
                        >
                          <Play className="w-3 h-3 fill-current text-amber-600 dark:text-cyan-400" />
                          <span>Play</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onShowInFolder(item.outputPath!)}
                          aria-label={`Show ${item.title} in File Explorer`}
                          title="Show in Folder"
                          className="p-2 text-stone-600 hover:text-stone-900 hover:bg-stone-200/60 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10 rounded-xl transition-colors focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none"
                        >
                          <FolderOpen className="w-4 h-4 text-stone-500 hover:text-stone-900 dark:text-slate-400 dark:hover:text-cyan-400" />
                        </button>
                      </>
                    )}

                    {(isDownloading || item.status === 'pending') && (
                      <button
                        type="button"
                        onClick={() => onCancel(item.id)}
                        aria-label={`Cancel download for ${item.title}`}
                        title="Cancel download"
                        className="p-2 text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-400 dark:hover:text-red-400 dark:hover:bg-white/10 rounded-xl transition-colors focus-visible:ring-2 focus-visible:ring-rose-400 focus-visible:outline-none"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
    </div>
  )
}
