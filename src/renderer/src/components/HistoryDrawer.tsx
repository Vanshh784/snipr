import React, { useState, useEffect, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  History,
  Search,
  Trash2,
  FolderOpen,
  Play,
  RotateCcw,
  X,
  FileVideo,
  FileAudio,
  FileText,
  Clock,
  Sparkles
} from 'lucide-react'
import { DownloadHistoryItem } from '../types'
import { getAspectRatioBadgeClasses, getAspectRatioPillClasses } from '../../../shared/aspectRatio'

interface HistoryDrawerProps {
  isOpen: boolean
  onClose: () => void
  onRegrabUrl: (url: string) => void
}

function formatTimestamp(ts: number): string {
  const diffMs = Date.now() - ts
  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return 'Just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays < 7) return `${diffDays}d ago`
  return new Date(ts).toLocaleDateString()
}

export const HistoryDrawer: React.FC<HistoryDrawerProps> = ({ isOpen, onClose, onRegrabUrl }) => {
  const [historyItems, setHistoryItems] = useState<DownloadHistoryItem[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  // Load history when drawer opens
  useEffect(() => {
    if (isOpen) {
      loadHistoryList()
    }
  }, [isOpen])

  const loadHistoryList = async () => {
    setIsLoading(true)
    try {
      const items = await window.api.getHistory()
      setHistoryItems(items || [])
    } catch (e) {
      console.error('Failed to load history:', e)
    } finally {
      setIsLoading(false)
    }
  }

  const handleRemoveItem = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    try {
      const updated = await window.api.removeHistoryItem(id)
      setHistoryItems(updated || [])
    } catch (e) {
      console.error('Failed to remove history item:', e)
    }
  }

  const handleClearAll = async () => {
    if (window.confirm('Clear your entire download history? (This will not delete the actual files from your disk)')) {
      try {
        await window.api.clearHistory()
        setHistoryItems([])
      } catch (e) {
        console.error('Failed to clear history:', e)
      }
    }
  }

  const filteredItems = useMemo(() => {
    if (!searchQuery.trim()) return historyItems
    const q = searchQuery.toLowerCase()
    return historyItems.filter(
      (item) =>
        item.title?.toLowerCase().includes(q) ||
        item.channel?.toLowerCase().includes(q) ||
        item.mode?.toLowerCase().includes(q) ||
        item.quality?.toLowerCase().includes(q)
    )
  }, [historyItems, searchQuery])

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />

          {/* Drawer Panel */}
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            className="relative w-full max-w-md h-full flex flex-col bg-[#FFFDF9] dark:bg-[#0b0e17] border-l border-[#DDD7CB] dark:border-white/10 shadow-2xl z-10 transition-colors"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5DFD3] dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-600/20 text-amber-700 dark:bg-cyan-500/15 dark:border-cyan-500/20 dark:text-cyan-400 flex items-center justify-center">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-stone-900 dark:text-slate-100">Download History</h2>
                  <p className="text-[11px] text-stone-500 dark:text-slate-400">
                    {historyItems.length} {historyItems.length === 1 ? 'item' : 'items'} saved locally
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {historyItems.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAll}
                    aria-label="Clear all download history"
                    className="p-1.5 text-stone-500 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-400 dark:hover:text-rose-400 dark:hover:bg-rose-500/10 rounded-lg transition-colors focus-visible:ring-2 focus-visible:ring-rose-400 focus-visible:outline-none"
                    title="Clear All History"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close history drawer"
                  className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-200/60 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-white/10 rounded-lg transition-colors focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Search Input Bar */}
            <div className="p-4 border-b border-white/5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search history by title, channel..."
                  aria-label="Search download history"
                  className="w-full pl-9 pr-4 py-2 bg-slate-900/80 border border-white/10 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Items List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {isLoading ? (
                <div className="flex items-center justify-center py-20 text-xs text-slate-400">
                  Loading history...
                </div>
              ) : filteredItems.length > 0 ? (
                filteredItems.map((item) => {
                  const isAudio = item.mode === 'audio'
                  const isTranscript = item.mode === 'transcript'
                  const thumbUrl =
                    item.thumbnail && (item.thumbnail.startsWith('snipr-media://') || item.thumbnail.startsWith('http') || item.thumbnail.startsWith('data:'))
                      ? item.thumbnail
                      : item.thumbnailPath
                      ? `snipr-media://file/${item.thumbnailPath.replace(/\\/g, '/')}`
                      : item.id
                      ? `snipr-media://thumbnails/${item.id.replace(/[\\/:*?"<>|]/g, '_')}.jpg`
                      : ''

                  return (
                    <motion.div
                      key={item.id}
                      layout
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      draggable={Boolean(item.outputPath)}
                      onDragStart={(e) => {
                        if (item.outputPath) {
                          e.preventDefault()
                          window.api.startDrag(item.outputPath, item.thumbnailPath || item.thumbnail || item.id)
                        }
                      }}
                      className={`p-3 bg-slate-900/50 hover:bg-slate-900/90 border border-white/[0.08] hover:border-cyan-500/30 rounded-2xl transition-all group shadow-sm flex flex-col gap-2 ${
                        item.outputPath ? 'cursor-grab active:cursor-grabbing' : ''
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        {/* Icon or Thumbnail */}
                        <div className="relative w-12 h-10 rounded-xl bg-slate-800/80 border border-white/10 flex-shrink-0 flex items-center justify-center overflow-hidden">
                          {thumbUrl ? (
                            <img
                              src={thumbUrl}
                              alt=""
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                (e.currentTarget as HTMLElement).style.display = 'none'
                              }}
                            />
                          ) : isAudio ? (
                            <FileAudio className="w-4 h-4 text-purple-400" />
                          ) : isTranscript ? (
                            <FileText className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <FileVideo className="w-4 h-4 text-cyan-400" />
                          )}

                          {item.aspectRatio && (
                            <span
                              className={`absolute bottom-0.5 right-0.5 text-[8px] font-mono px-1 rounded font-bold border ${getAspectRatioBadgeClasses(
                                item.aspectRatio
                              )}`}
                            >
                              {item.aspectRatio}
                            </span>
                          )}
                        </div>

                        {/* Title & Info */}
                        <div className="flex-1 min-w-0">
                          <h4 className="text-xs font-semibold text-slate-200 line-clamp-1 group-hover:text-cyan-300 transition-colors">
                            {item.title || 'Untitled Media'}
                          </h4>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-slate-400">
                            <span className="capitalize font-medium text-slate-300">
                              {item.mode}
                            </span>
                            {item.aspectRatio && (
                              <span
                                className={`px-1 rounded font-mono text-[9px] font-bold border ${getAspectRatioPillClasses(
                                  item.aspectRatio
                                )}`}
                              >
                                {item.aspectRatio}
                              </span>
                            )}
                            {item.quality && <span>• {item.quality.toUpperCase()}</span>}
                            {item.editorReady && (
                              <span className="px-1 rounded bg-cyan-500/20 text-cyan-300 text-[9px] font-mono">
                                H.264
                              </span>
                            )}
                            {item.fileSize && <span>• {item.fileSize}</span>}
                          </div>
                        </div>

                        {/* Remove from history button */}
                        <button
                          type="button"
                          onClick={(e) => handleRemoveItem(item.id, e)}
                          aria-label={`Remove ${item.title} from history`}
                          className="opacity-0 group-hover:opacity-100 p-1 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-md transition-all focus-visible:opacity-100"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Action Bar */}
                      <div className="flex items-center justify-between pt-2 border-t border-white/5 text-[11px]">
                        <span className="text-[10px] text-slate-500 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatTimestamp(item.timestamp)}
                        </span>

                        <div className="flex items-center gap-1">
                          {/* Re-grab URL button */}
                          <button
                            type="button"
                            onClick={() => {
                              onRegrabUrl(item.sourceUrl)
                              onClose()
                            }}
                            aria-label={`Re-grab and fetch ${item.title}`}
                            className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium text-cyan-300 hover:text-cyan-100 bg-cyan-500/15 hover:bg-cyan-500/25 rounded-md transition-all focus-visible:ring-2 focus-visible:ring-cyan-400"
                            title="Load URL back into main input bar to re-trim or download"
                          >
                            <RotateCcw className="w-2.5 h-2.5" />
                            <span>Re-grab</span>
                          </button>

                          {/* Open File button */}
                          {item.outputPath && (
                            <button
                              type="button"
                              onClick={() => window.api.openFile(item.outputPath)}
                              aria-label={`Play or open ${item.title}`}
                              className="p-1 text-slate-400 hover:text-slate-100 hover:bg-white/10 rounded-md transition-colors"
                              title="Play / Open File"
                            >
                              <Play className="w-3 h-3" />
                            </button>
                          )}

                          {/* Show in folder button */}
                          {item.outputPath && (
                            <button
                              type="button"
                              onClick={() => window.api.showInFolder(item.outputPath)}
                              aria-label={`Show ${item.title} in File Explorer`}
                              className="p-1 text-slate-400 hover:text-slate-100 hover:bg-white/10 rounded-md transition-colors"
                              title="Show in Folder"
                            >
                              <FolderOpen className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  )
                })
              ) : (
                <div className="flex flex-col items-center justify-center py-20 text-center gap-2 text-slate-500">
                  <History className="w-8 h-8 opacity-40 text-slate-400" />
                  <p className="text-xs font-medium text-slate-400">
                    {searchQuery ? 'No matching downloads found' : 'No downloads yet'}
                  </p>
                  <p className="text-[11px] text-slate-600 max-w-xs">
                    {searchQuery
                      ? 'Try another search query'
                      : 'Completed downloads will automatically appear here with 1-click re-grab & file playback.'}
                  </p>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
