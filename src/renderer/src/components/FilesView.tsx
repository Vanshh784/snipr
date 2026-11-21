import React, { useState, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Download,
  Pause,
  Play,
  RotateCw,
  FolderOpen,
  Trash2,
  FileArchive,
  FileCode,
  FileText,
  Film,
  File,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Plus,
  RefreshCw,
  Zap,
  Globe,
  X,
  ListFilter,
  Layers,
  ChevronDown,
  ChevronUp,
  Share2,
  HardDrive,
  FileUp,
  Music,
  Palette,
  Clock,
  Archive
} from 'lucide-react'
import { FileDownloadItem, FileCategory, ProjectDestination } from '../types'
import { analyzeWildcardUrl } from '../utils/wildcard'
import { getFormatBadgeInfo } from '../../../shared/fileFormats'
import { ZipXrayModal } from './ZipXrayModal'
import { SchedulerModal } from './SchedulerModal'

interface FilesViewProps {
  items: FileDownloadItem[]
  onAddDownload: (req: { url: string; filename?: string; mirrors?: string[] }) => void
  onPause: (id: string) => void
  onResume: (id: string) => void
  onCancel: (id: string, deleteFile?: boolean) => void
  onRefreshUrl: (id: string, newUrl: string) => void
  onClearCompleted: () => void
  onAddMirror?: (id: string, mirrorUrl: string) => void
  onOpenTorrentSelector?: (item: FileDownloadItem) => void
  onAddTorrentFile?: (file: File) => void
  theme: 'dark' | 'light'
  destination?: ProjectDestination
}

export const FilesView: React.FC<FilesViewProps> = ({
  items,
  onAddDownload,
  onPause,
  onResume,
  onCancel,
  onRefreshUrl,
  onClearCompleted,
  onAddMirror,
  onOpenTorrentSelector,
  onAddTorrentFile,
  theme,
  destination
}) => {
  const [activeCategory, setActiveCategory] = useState<FileCategory>('all')
  const [inputUrl, setInputUrl] = useState('')
  const [customFilename, setCustomFilename] = useState('')
  const [mirrorUrls, setMirrorUrls] = useState<string[]>([])
  const [showMirrorInputs, setShowMirrorInputs] = useState(false)
  const [showWildcardPreview, setShowWildcardPreview] = useState(false)
  const [isDraggingTorrent, setIsDraggingTorrent] = useState(false)

  // Mid-flight mirror addition modal state
  const [activeMirrorModalItem, setActiveMirrorModalItem] = useState<FileDownloadItem | null>(null)
  const [newMirrorInput, setNewMirrorInput] = useState('')

  // Refresh expired URL modal state
  const [refreshModalItem, setRefreshModalItem] = useState<FileDownloadItem | null>(null)
  const [refreshNewUrl, setRefreshNewUrl] = useState('')
  const [isZipXrayOpen, setIsZipXrayOpen] = useState(false)
  const [isSchedulerOpen, setIsSchedulerOpen] = useState(false)

  // Wildcard URL analysis
  const wildcardAnalysis = useMemo(() => {
    return analyzeWildcardUrl(inputUrl)
  }, [inputUrl])

  // Filter items by active category
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (activeCategory === 'all') return true
      if (activeCategory === 'active') return item.status === 'downloading' || item.status === 'queued'
      if (activeCategory === 'completed') return item.status === 'completed'
      if (activeCategory === 'video') return item.category === 'video' || item.category === 'media'
      if (activeCategory === 'audio') return item.category === 'audio'
      if (activeCategory === 'torrents') return Boolean(item.isTorrent || item.category === 'torrents')
      return item.category === activeCategory
    })
  }, [items, activeCategory])

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!inputUrl.trim()) return

    const validMirrors = mirrorUrls.map((m) => m.trim()).filter((m) => /^https?:\/\//i.test(m))

    if (wildcardAnalysis.isWildcard && wildcardAnalysis.urls.length > 0) {
      wildcardAnalysis.urls.forEach((url) => {
        onAddDownload({
          url,
          filename: customFilename.trim() || undefined,
          mirrors: validMirrors.length > 0 ? validMirrors : undefined
        })
      })
    } else {
      onAddDownload({
        url: inputUrl.trim(),
        filename: customFilename.trim() || undefined,
        mirrors: validMirrors.length > 0 ? validMirrors : undefined
      })
    }

    setInputUrl('')
    setCustomFilename('')
    setMirrorUrls([])
    setShowMirrorInputs(false)
    setShowWildcardPreview(false)
  }

  const handleQueueAllWildcards = () => {
    if (!wildcardAnalysis.isWildcard) return
    const validMirrors = mirrorUrls.map((m) => m.trim()).filter((m) => /^https?:\/\//i.test(m))
    wildcardAnalysis.urls.forEach((url) => {
      onAddDownload({
        url,
        mirrors: validMirrors.length > 0 ? validMirrors : undefined
      })
    })
    setInputUrl('')
    setCustomFilename('')
    setShowWildcardPreview(false)
  }

  const handleAddMirrorField = () => {
    setMirrorUrls((prev) => [...prev, ''])
  }

  const handleUpdateMirrorField = (index: number, val: string) => {
    setMirrorUrls((prev) => {
      const next = [...prev]
      next[index] = val
      return next
    })
  }

  const handleRemoveMirrorField = (index: number) => {
    setMirrorUrls((prev) => prev.filter((_, i) => i !== index))
  }

  const handleInjectMirrorSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeMirrorModalItem || !newMirrorInput.trim()) return
    onAddMirror?.(activeMirrorModalItem.id, newMirrorInput.trim())
    setActiveMirrorModalItem(null)
    setNewMirrorInput('')
  }

  const handleRefreshSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!refreshModalItem || !refreshNewUrl.trim()) return
    onRefreshUrl(refreshModalItem.id, refreshNewUrl.trim())
    setRefreshModalItem(null)
    setRefreshNewUrl('')
  }

  const handleUploadTorrent = async () => {
    try {
      const item = await window.api.pickTorrentFile?.()
      if (item && onOpenTorrentSelector) {
        onOpenTorrentSelector(item)
      }
    } catch (err) {
      console.error('Failed to pick torrent file:', err)
    }
  }

  // Drag and drop .torrent files onto the Files tab
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!isDraggingTorrent) setIsDraggingTorrent(true)
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingTorrent(false)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingTorrent(false)

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      for (let i = 0; i < e.dataTransfer.files.length; i++) {
        const file = e.dataTransfer.files[i]
        if (file.name.endsWith('.torrent')) {
          onAddTorrentFile?.(file)
        }
      }
    }
  }

  // Category Icon helper
  const renderCategoryIcon = (category: string) => {
    switch (category) {
      case 'archives':
        return <FileArchive className="w-4 h-4 text-amber-600 dark:text-amber-400" />
      case 'programs':
        return <FileCode className="w-4 h-4 text-rose-600 dark:text-rose-400" />
      case 'video':
      case 'media':
        return <Film className="w-4 h-4 text-blue-600 dark:text-cyan-400" />
      case 'audio':
        return <Music className="w-4 h-4 text-purple-600 dark:text-purple-400" />
      case 'documents':
        return <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
      case 'creative':
        return <Palette className="w-4 h-4 text-fuchsia-600 dark:text-fuchsia-400" />
      case 'torrents':
        return <Share2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
      default:
        return <File className="w-4 h-4 text-stone-500 dark:text-slate-400" />
    }
  }

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`w-full flex flex-col gap-4 relative transition-colors ${
        isDraggingTorrent ? 'ring-2 ring-amber-500 dark:ring-cyan-400 rounded-3xl bg-amber-500/5 dark:bg-cyan-500/5' : ''
      }`}
    >
      {/* Torrent Drag & Drop Overlay Indicator */}
      <AnimatePresence>
        {isDraggingTorrent && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-50 rounded-3xl bg-amber-500/10 dark:bg-cyan-500/10 border-2 border-dashed border-amber-600 dark:border-cyan-400 backdrop-blur-sm flex flex-col items-center justify-center pointer-events-none"
          >
            <Share2 className="w-12 h-12 text-amber-600 dark:text-cyan-400 animate-bounce mb-2" />
            <p className="text-base font-bold text-stone-900 dark:text-white">Drop .torrent file to download</p>
            <p className="text-xs text-stone-600 dark:text-slate-300">aria2 BitTorrent engine will parse & accelerate</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Banner / URL Input Area */}
      <div className="paper-card p-4 sm:p-5 rounded-2xl">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-amber-600/15 dark:bg-cyan-500/15 text-amber-600 dark:text-cyan-400 flex items-center justify-center font-bold">
              <Zap className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-stone-900 dark:text-slate-100 flex items-center gap-2">
                <span>16x Multi-Segment & BitTorrent Downloader</span>
                <span className="text-[10px] px-2 py-0.5 rounded font-mono font-bold bg-amber-500/20 text-amber-700 dark:bg-cyan-500/20 dark:text-cyan-300 border border-amber-500/30 dark:border-cyan-500/30">
                  aria2c
                </span>
              </h2>
              <p className="text-[11px] text-stone-600 dark:text-slate-400">
                16 parallel connections per file, BitTorrent magnets, wildcard batch expansion & dynamic mirror acceleration
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsZipXrayOpen(true)}
              className="text-xs text-stone-700 dark:text-slate-300 hover:text-amber-600 dark:hover:text-cyan-400 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-200/60 hover:bg-stone-200 dark:bg-white/[0.05] dark:hover:bg-white/10 transition-colors font-semibold"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>X-Ray ZIP</span>
            </button>

            <button
              type="button"
              onClick={() => setIsSchedulerOpen(true)}
              className="text-xs text-stone-700 dark:text-slate-300 hover:text-amber-600 dark:hover:text-cyan-400 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-200/60 hover:bg-stone-200 dark:bg-white/[0.05] dark:hover:bg-white/10 transition-colors font-semibold"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Schedule</span>
            </button>

            {items.some((i) => i.status === 'completed') && (
              <button
                type="button"
                onClick={onClearCompleted}
                className="text-xs text-stone-600 hover:text-stone-900 dark:text-slate-400 dark:hover:text-slate-200 flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-stone-200/60 dark:hover:bg-slate-800 transition-colors"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear Completed</span>
              </button>
            )}
          </div>
        </div>

        {/* Input Form with Wildcard detection & Mirrors */}
        <form onSubmit={handleAddSubmit} className="flex flex-col gap-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="flex-1 relative">
              <input
                type="text"
                value={inputUrl}
                onChange={(e) => setInputUrl(e.target.value)}
                placeholder="Paste direct download URL, magnet:?xt=, or wildcard [01-20]..."
                className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#EFECE4] dark:bg-slate-900 border border-[#DDD7CB] dark:border-slate-800 text-stone-900 dark:text-slate-100 placeholder-stone-500 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/50 dark:focus:ring-cyan-500/50 font-mono"
              />

              {/* Wildcard expansion indicator badge */}
              {wildcardAnalysis.isWildcard && (
                <button
                  type="button"
                  onClick={() => setShowWildcardPreview(!showWildcardPreview)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-800 dark:bg-cyan-500/20 dark:text-cyan-300 border border-amber-500/30 dark:border-cyan-500/30 hover:opacity-80 transition-opacity flex items-center gap-1"
                >
                  <Layers className="w-2.5 h-2.5" />
                  <span>Expands to {wildcardAnalysis.count} URLs</span>
                  {showWildcardPreview ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />}
                </button>
              )}
            </div>

            <input
              type="text"
              value={customFilename}
              onChange={(e) => setCustomFilename(e.target.value)}
              placeholder="Filename (optional)"
              className="sm:w-48 px-3.5 py-2 text-xs rounded-xl bg-[#EFECE4] dark:bg-slate-900 border border-[#DDD7CB] dark:border-slate-800 text-stone-900 dark:text-slate-100 placeholder-stone-500 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/50 dark:focus:ring-cyan-500/50"
            />

            <button
              type="submit"
              disabled={!inputUrl.trim()}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-black font-semibold text-xs shadow-sm transition-all disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{wildcardAnalysis.isWildcard ? `Download ${wildcardAnalysis.count} Files` : 'Download'}</span>
            </button>

            <button
              type="button"
              onClick={handleUploadTorrent}
              title="Upload .torrent file from PC"
              className="px-3.5 py-2 rounded-xl bg-stone-200/80 hover:bg-stone-300/80 dark:bg-white/10 dark:hover:bg-white/15 text-stone-800 dark:text-slate-200 font-semibold text-xs border border-stone-300 dark:border-white/10 shadow-sm transition-all flex items-center justify-center gap-1.5 flex-shrink-0 cursor-pointer active:scale-95"
            >
              <FileUp className="w-3.5 h-3.5 text-amber-600 dark:text-cyan-400" />
              <span>Upload .torrent</span>
            </button>
          </div>

          {/* Wildcard Collapsible Preview Accordion */}
          <AnimatePresence>
            {wildcardAnalysis.isWildcard && showWildcardPreview && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden rounded-xl border border-amber-500/30 dark:border-cyan-500/30 bg-amber-500/5 dark:bg-cyan-500/5 p-3 text-xs"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-stone-800 dark:text-slate-200">
                    Wildcard Range Preview ({wildcardAnalysis.pattern}):
                  </span>
                  <button
                    type="button"
                    onClick={handleQueueAllWildcards}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 text-white dark:bg-cyan-500 dark:text-black font-bold text-[11px] shadow-sm hover:opacity-90"
                  >
                    Queue All {wildcardAnalysis.count} URLs
                  </button>
                </div>
                <div className="max-h-32 overflow-y-auto space-y-1 font-mono text-[11px] text-stone-600 dark:text-slate-400 bg-[#FAF8F4] dark:bg-slate-950 p-2 rounded-lg border border-[#DDD7CB] dark:border-slate-800">
                  {wildcardAnalysis.urls.slice(0, 50).map((u, idx) => (
                    <div key={idx} className="truncate">
                      {idx + 1}. {u}
                    </div>
                  ))}
                  {wildcardAnalysis.urls.length > 50 && (
                    <div className="text-stone-500 italic">...and {wildcardAnalysis.urls.length - 50} more</div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Optional Multi-Mirror URLs Section */}
          <div className="flex flex-col gap-2 pt-1">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setShowMirrorInputs(!showMirrorInputs)
                  if (!showMirrorInputs && mirrorUrls.length === 0) setMirrorUrls([''])
                }}
                className="text-[11px] text-stone-600 hover:text-stone-900 dark:text-slate-400 dark:hover:text-slate-200 flex items-center gap-1 transition-colors"
              >
                <Plus className="w-3 h-3 text-amber-600 dark:text-cyan-400" />
                <span>{showMirrorInputs ? 'Hide Backup Mirror URLs' : '+ Add Backup Mirror URLs (Multi-Server Parallel)'}</span>
              </button>
            </div>

            {showMirrorInputs && (
              <div className="space-y-1.5 pl-3 border-l-2 border-amber-500/30 dark:border-cyan-500/30">
                {mirrorUrls.map((mirror, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={mirror}
                      onChange={(e) => handleUpdateMirrorField(idx, e.target.value)}
                      placeholder={`Mirror URL #${idx + 1} (e.g. secondary CDN or alternate host)`}
                      className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-[#EFECE4] dark:bg-slate-900 border border-[#DDD7CB] dark:border-slate-800 text-stone-900 dark:text-slate-100 placeholder-stone-500 dark:placeholder-slate-500 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveMirrorField(idx)}
                      className="p-1.5 text-stone-400 hover:text-red-500 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={handleAddMirrorField}
                  className="text-[10px] text-amber-600 dark:text-cyan-400 hover:underline flex items-center gap-1 font-semibold"
                >
                  <Plus className="w-2.5 h-2.5" />
                  <span>Add another mirror</span>
                </button>
              </div>
            )}
          </div>
        </form>
      </div>

      {/* Category Pills & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5DFD3] dark:border-slate-800/80 pb-2">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: 'all', label: 'All Files' },
              { id: 'active', label: 'Active' },
              { id: 'completed', label: 'Completed' },
              { id: 'archives', label: 'Archives' },
              { id: 'programs', label: 'Programs' },
              { id: 'video', label: 'Video' },
              { id: 'audio', label: 'Audio' },
              { id: 'documents', label: 'Documents' },
              { id: 'creative', label: 'Creative' },
              { id: 'torrents', label: 'Torrents' }
            ] as const
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id as FileCategory)}
              className={`px-3 py-1 text-xs rounded-lg font-medium transition-colors ${
                activeCategory === cat.id
                  ? 'bg-amber-600 text-white dark:bg-cyan-500 dark:text-black font-semibold shadow-sm'
                  : 'text-stone-600 hover:text-stone-900 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-[#EFECE4] dark:hover:bg-slate-800/50'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <span className="text-xs text-stone-500 dark:text-slate-400 font-mono">
          {filteredItems.length} {filteredItems.length === 1 ? 'file' : 'files'}
        </span>
      </div>

      {/* Download Items List */}
      <div className="flex flex-col gap-2.5">
        <AnimatePresence>
          {filteredItems.length === 0 ? (
            <div className="paper-card p-10 text-center rounded-2xl">
              <Download className="w-8 h-8 mx-auto text-stone-400 dark:text-slate-600 mb-2" />
              <p className="text-sm font-semibold text-stone-800 dark:text-slate-300">No file downloads in this category</p>
              <p className="text-xs text-stone-500 dark:text-slate-400 mt-1">
                Paste a URL, magnet link, drop a .torrent file, or use the Snipr Browser Extension to download with 16 parallel threads.
              </p>
            </div>
          ) : (
            filteredItems.map((item) => {
              const isFinished = item.status === 'completed'
              const isError = item.status === 'error'
              const isPaused = item.status === 'paused'
              const isDownloading = item.status === 'downloading'

              return (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  className="paper-card p-3.5 sm:p-4 rounded-xl flex flex-col gap-2 transition-all hover:border-stone-400 dark:hover:border-slate-700"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="mt-0.5 p-2 rounded-lg bg-[#EFECE4] dark:bg-slate-900 border border-[#DDD7CB] dark:border-slate-800 flex-shrink-0">
                        {renderCategoryIcon(item.category)}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-xs sm:text-sm font-bold text-stone-900 dark:text-slate-100 truncate">
                            {item.filename || item.url}
                          </h3>
                          {(() => {
                            const badge = getFormatBadgeInfo(item.filename, item.category)
                            return (
                              <span
                                className={`text-[9px] font-bold font-mono px-1.5 py-0.5 rounded border uppercase flex-shrink-0 ${badge.bg} ${badge.text} ${badge.border}`}
                              >
                                {badge.label}
                              </span>
                            )
                          })()}
                          {item.connections > 1 && (
                            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:bg-cyan-500/15 dark:text-cyan-300 border border-amber-500/30 dark:border-cyan-500/30 font-semibold flex-shrink-0">
                              {item.connections}x THREADS
                            </span>
                          )}
                        </div>

                        {/* BitTorrent Peers & Seeds info */}
                        {item.isTorrent && (
                          <div className="flex items-center gap-3 text-[10px] text-stone-500 dark:text-slate-400 mt-0.5 font-mono">
                            <span>Seeds: <strong className="text-stone-800 dark:text-slate-200">{item.numSeeders ?? 0}</strong></span>
                            <span>•</span>
                            <span>Peers / Connections: <strong className="text-stone-800 dark:text-slate-200">{item.connections ?? 0}</strong></span>
                            {item.needsFileSelection && (
                              <button
                                type="button"
                                onClick={() => onOpenTorrentSelector?.(item)}
                                className="text-amber-600 dark:text-cyan-400 underline font-semibold ml-1 hover:opacity-80"
                              >
                                Select Files...
                              </button>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-stone-600 dark:text-slate-400">
                          {item.fileSizeFormatted && (
                            <span>{item.downloadedFormatted || '0 B'} / {item.fileSizeFormatted}</span>
                          )}
                          {(item.speedFormatted || item.speed) && (
                            <>
                              <span>•</span>
                              <span className="font-mono text-amber-600 dark:text-cyan-400 font-semibold">
                                {item.speedFormatted || `${item.speed} B/s`}
                              </span>
                            </>
                          )}
                          {item.eta && (
                            <>
                              <span>•</span>
                              <span>ETA: {item.eta}</span>
                            </>
                          )}
                          {item.mirrors && item.mirrors.length > 0 && (
                            <>
                              <span>•</span>
                              <span className="text-[10px] text-stone-500 dark:text-slate-400">
                                {item.mirrors.length + 1} mirrors
                              </span>
                            </>
                          )}
                        </div>

                        {isError && item.error && (
                          <div className="mt-1 text-xs text-red-600 dark:text-red-400 flex items-center gap-1">
                            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                            <span className="truncate">{item.error}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Actions on Card */}
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {/* Mid-flight mirror addition button */}
                      {(isDownloading || isPaused) && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveMirrorModalItem(item)
                            setNewMirrorInput('')
                          }}
                          title="Add mirror URL to accelerate mid-flight"
                          className="px-2 py-1 text-[10px] rounded-lg border border-[#DDD7CB] dark:border-slate-800 hover:bg-[#EFECE4] dark:hover:bg-slate-800 text-stone-700 dark:text-slate-300 transition-colors flex items-center gap-1"
                        >
                          <Plus className="w-3 h-3 text-amber-600 dark:text-cyan-400" />
                          <span className="hidden sm:inline">Mirror</span>
                        </button>
                      )}

                      {/* Select Files button for multi-file torrents */}
                      {item.isTorrent && (
                        <button
                          type="button"
                          onClick={() => onOpenTorrentSelector?.(item)}
                          title="Choose specific files from torrent"
                          className="px-2 py-1 text-[10px] rounded-lg border border-[#DDD7CB] dark:border-slate-800 hover:bg-[#EFECE4] dark:hover:bg-slate-800 text-stone-700 dark:text-slate-300 transition-colors flex items-center gap-1"
                        >
                          <ListFilter className="w-3 h-3 text-purple-600 dark:text-purple-400" />
                          <span className="hidden sm:inline">Files</span>
                        </button>
                      )}

                      {isDownloading && (
                        <button
                          type="button"
                          onClick={() => onPause(item.id)}
                          title="Pause"
                          className="p-1.5 rounded-lg hover:bg-stone-200/60 dark:hover:bg-slate-800 text-stone-600 dark:text-slate-300 transition-colors"
                        >
                          <Pause className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {isPaused && (
                        <button
                          type="button"
                          onClick={() => onResume(item.id)}
                          title="Resume"
                          className="p-1.5 rounded-lg hover:bg-stone-200/60 dark:hover:bg-slate-800 text-amber-600 dark:text-cyan-400 transition-colors"
                        >
                          <Play className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {isError && (item.isHtmlError || item.error?.includes('HTML')) && (
                        <button
                          type="button"
                          onClick={() => {
                            if (item.referer || item.url) {
                              window.api.openExternal?.(item.referer || item.url)
                            }
                          }}
                          title="Open original page in browser to complete login / verification"
                          className="px-2 py-1 text-[10px] font-semibold rounded-lg bg-[#C2410C]/15 hover:bg-[#C2410C]/25 text-[#C2410C] dark:bg-cyan-500/15 dark:hover:bg-cyan-500/25 dark:text-cyan-300 border border-[#C2410C]/30 dark:border-cyan-500/30 transition-colors flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Retry in Browser</span>
                        </button>
                      )}

                      {isError && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onResume(item.id)}
                            title="Retry Download Now"
                            className="p-1.5 rounded-lg hover:bg-stone-200/60 dark:hover:bg-slate-800 text-amber-600 dark:text-cyan-400 transition-colors"
                          >
                            <RotateCw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRefreshModalItem(item)
                              setRefreshNewUrl(item.url)
                            }}
                            title="Paste New URL If Token Expired"
                            className="px-1.5 py-0.5 text-[9px] font-mono rounded border border-[#DDD7CB] dark:border-slate-800 hover:bg-[#EFECE4] dark:hover:bg-slate-800 text-stone-600 dark:text-slate-400 transition-colors"
                          >
                            New Link
                          </button>
                        </div>
                      )}

                      {isFinished && item.outputPath && (
                        <button
                          type="button"
                          onClick={() => window.api.showInFolder(item.outputPath!)}
                          title="Show in Folder"
                          className="p-1.5 rounded-lg hover:bg-stone-200/60 dark:hover:bg-slate-800 text-stone-600 dark:text-slate-300 transition-colors"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onCancel(item.id, false)}
                        title="Remove"
                        className="p-1.5 rounded-lg hover:bg-red-500/20 text-stone-400 hover:text-red-500 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Progress Bar & Status */}
                  <div className="w-full">
                    <div className="w-full h-1.5 rounded-full bg-[#EFECE4] dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 rounded-full ${
                          isFinished
                            ? 'bg-emerald-500'
                            : isError
                            ? 'bg-red-500'
                            : isPaused
                            ? 'bg-amber-500'
                            : 'bg-amber-600 dark:bg-cyan-400'
                        }`}
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                  </div>
                </motion.div>
              )
            })
          )}
        </AnimatePresence>
      </div>

      {/* Mid-Flight Mirror Injection Modal */}
      <AnimatePresence>
        {activeMirrorModalItem && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="paper-card w-full max-w-md p-5 rounded-2xl shadow-2xl relative"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Share2 className="w-4 h-4 text-amber-600 dark:text-cyan-400" />
                  <h3 className="text-sm font-bold text-stone-900 dark:text-slate-100">Add Live Mirror URL</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveMirrorModalItem(null)}
                  className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-stone-600 dark:text-slate-400 mb-3">
                Inject a secondary mirror or CDN host to accelerate <strong className="text-stone-800 dark:text-slate-200">{activeMirrorModalItem.filename || 'this file'}</strong> mid-flight without losing progress.
              </p>

              <form onSubmit={handleInjectMirrorSubmit} className="space-y-3">
                <input
                  type="text"
                  value={newMirrorInput}
                  onChange={(e) => setNewMirrorInput(e.target.value)}
                  placeholder="https://secondary-cdn.example.com/file.zip"
                  className="w-full px-3 py-2 text-xs rounded-xl bg-[#EFECE4] dark:bg-slate-900 border border-[#DDD7CB] dark:border-slate-800 text-stone-900 dark:text-slate-100 placeholder-stone-500 dark:placeholder-slate-500 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/50 dark:focus:ring-cyan-500/50"
                  autoFocus
                />

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveMirrorModalItem(null)}
                    className="px-3 py-1.5 text-xs text-stone-600 hover:text-stone-900 dark:text-slate-400 dark:hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!newMirrorInput.trim()}
                    className="px-4 py-1.5 text-xs font-semibold rounded-xl bg-amber-600 text-white dark:bg-cyan-500 dark:text-black shadow-sm disabled:opacity-40"
                  >
                    Inject Mirror
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Refresh Expired URL Modal */}
      <AnimatePresence>
        {refreshModalItem && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="paper-card w-full max-w-md p-5 rounded-2xl shadow-2xl relative"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 text-amber-600 dark:text-cyan-400" />
                  <h3 className="text-sm font-bold text-stone-900 dark:text-slate-100">Refresh Expired Link</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setRefreshModalItem(null)}
                  className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-stone-600 dark:text-slate-400 mb-3">
                If a temporary token expired or server reset, paste the new download URL for{' '}
                <strong className="text-stone-800 dark:text-slate-200">{refreshModalItem.filename}</strong> to resume without starting over:
              </p>

              <form onSubmit={handleRefreshSubmit} className="space-y-3">
                <input
                  type="text"
                  value={refreshNewUrl}
                  onChange={(e) => setRefreshNewUrl(e.target.value)}
                  placeholder="https://... (new download link)"
                  className="w-full px-3 py-2 text-xs rounded-xl bg-[#EFECE4] dark:bg-slate-900 border border-[#DDD7CB] dark:border-slate-800 text-stone-900 dark:text-slate-100 placeholder-stone-500 dark:placeholder-slate-500 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/50 dark:focus:ring-cyan-500/50"
                  autoFocus
                />

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setRefreshModalItem(null)}
                    className="px-3 py-1.5 text-xs text-stone-600 hover:text-stone-900 dark:text-slate-400 dark:hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!refreshNewUrl.trim()}
                    className="px-4 py-1.5 text-xs font-semibold rounded-xl bg-amber-600 text-white dark:bg-cyan-500 dark:text-black shadow-sm disabled:opacity-40"
                  >
                    Resume Download
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Zip X-Ray Modal */}
      <ZipXrayModal isOpen={isZipXrayOpen} onClose={() => setIsZipXrayOpen(false)} />

      {/* Scheduler Modal */}
      <SchedulerModal isOpen={isSchedulerOpen} onClose={() => setIsSchedulerOpen(false)} />
    </div>
  )
}
