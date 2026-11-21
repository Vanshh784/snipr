import React, { useState, useEffect, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  History,
  Search,
  Trash2,
  FolderOpen,
  Play,
  RotateCcw,
  Layers,
  FileVideo,
  FileAudio,
  FileText,
  FileArchive,
  File,
  Clock,
  Check,
  Sparkles,
  ArrowRight,
  Clapperboard
} from 'lucide-react'
import { DownloadHistoryItem, VaultItem } from '../types'
import { getAspectRatioBadgeClasses, getAspectRatioPillClasses } from '../../../shared/aspectRatio'

interface HistoryViewProps {
  onRegrabUrl: (url: string) => void
  onOpenDownloader: () => void
  onOpenVault: () => void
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

export const HistoryView: React.FC<HistoryViewProps> = ({
  onRegrabUrl,
  onOpenDownloader,
  onOpenVault
}) => {
  const [historyItems, setHistoryItems] = useState<DownloadHistoryItem[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<
    'all' | 'video' | 'audio' | 'styleframes' | 'transcript' | 'archive' | 'file'
  >('all')
  const [savedVaultIds, setSavedVaultIds] = useState<Set<string>>(new Set())
  const [savingId, setSavingId] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  // Load history & vault items to cross-reference what is already saved in Vault
  useEffect(() => {
    loadData()
    const unsub = window.api.onHistoryUpdated((updated) => {
      if (Array.isArray(updated)) setHistoryItems(updated)
    })
    const unsubLib = window.api.onLibraryUpdated?.(() => {
      loadData()
    })
    return () => {
      unsub?.()
      unsubLib?.()
    }
  }, [])

  const loadData = async () => {
    setIsLoading(true)
    try {
      const [history, vault] = await Promise.all([
        window.api.getHistory(),
        window.api.getVault()
      ])
      setHistoryItems(history || [])

      // Cross-check vault items by sourceUrl or matching path
      const vaultUrlSet = new Set<string>()
      vault?.forEach((v) => {
        if (v.sourceUrl) vaultUrlSet.add(v.sourceUrl)
        if (v.filePath) vaultUrlSet.add(v.filePath)
      })
      setSavedVaultIds(vaultUrlSet)
    } catch (e) {
      console.error('Failed to load history or vault:', e)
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
    if (
      window.confirm(
        'Clear entire download history? (Your downloaded files on disk will not be deleted)'
      )
    ) {
      try {
        await window.api.clearHistory()
        setHistoryItems([])
      } catch (e) {
        console.error('Failed to clear history:', e)
      }
    }
  }

  const handleSaveToVault = async (item: DownloadHistoryItem, e: React.MouseEvent) => {
    e.stopPropagation()
    setSavingId(item.id)
    try {
      const vaultItem: VaultItem = {
        id: `vault-hist-${item.id || Date.now()}`,
        title: item.title,
        channel: item.channel,
        sourceUrl: item.sourceUrl,
        platform: 'History Import',
        filePath: item.outputPath || '',
        thumbnailPath: item.thumbnail || item.thumbnailPath || '',
        duration: item.duration || 0,
        durationFormatted: item.duration
          ? `${Math.floor(item.duration / 60)}:${Math.floor(item.duration % 60)
              .toString()
              .padStart(2, '0')}`
          : '',
        resolution: item.resolution || item.quality || 'Auto',
        aspectRatio: item.aspectRatio || '16:9',
        type:
          item.mode === 'audio'
            ? 'audio'
            : item.mode === 'transcript'
            ? 'transcript'
            : item.mode === 'archive'
            ? 'archive'
            : item.mode === 'file'
            ? 'file'
            : 'video',
        tags: [
          'History',
          item.mode.toUpperCase(),
          ...(item.aspectRatio && item.aspectRatio !== '16:9' ? [item.aspectRatio] : []),
          ...(item.channel ? [item.channel] : [])
        ],
        createdAt: item.timestamp || Date.now()
      }

      await window.api.addVaultItem(vaultItem)
      setSavedVaultIds((prev) => {
        const next = new Set(prev)
        if (item.sourceUrl) next.add(item.sourceUrl)
        if (item.outputPath) next.add(item.outputPath)
        return next
      })
    } catch (err) {
      console.error('Failed to save to vault:', err)
    } finally {
      setSavingId(null)
    }
  }

  const [convertingId, setConvertingId] = useState<string | null>(null)

  const handleMakeNleReady = async (item: DownloadHistoryItem, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!item.outputPath) return
    setConvertingId(item.id)
    try {
      const res = await window.api.makeNleReady(item.outputPath)
      if (res.success && res.filePath) {
        setHistoryItems((prev) =>
          prev.map((i) =>
            i.id === item.id
              ? {
                  ...i,
                  outputPath: res.filePath!,
                  editorReady: true
                }
              : i
          )
        )
      }
    } catch (err) {
      console.error('Failed to convert to NLE Ready:', err)
    } finally {
      setConvertingId(null)
    }
  }

  const filteredItems = useMemo(() => {
    const q = searchQuery.toLowerCase().trim()
    return historyItems.filter((item) => {
      if (selectedCategory !== 'all') {
        if (selectedCategory === 'archive' && item.mode !== 'archive') return false
        if (selectedCategory === 'file' && item.mode !== 'file') return false
        if (selectedCategory === 'styleframes' && item.mode !== 'styleframes') return false
        if (selectedCategory === 'video' && item.mode !== 'video') return false
        if (selectedCategory === 'audio' && item.mode !== 'audio') return false
        if (selectedCategory === 'transcript' && item.mode !== 'transcript') return false
      }
      if (q) {
        const titleMatch = item.title?.toLowerCase().includes(q)
        const channelMatch = item.channel?.toLowerCase().includes(q)
        const qualityMatch = item.quality?.toLowerCase().includes(q)
        return titleMatch || channelMatch || qualityMatch
      }
      return true
    })
  }, [historyItems, searchQuery, selectedCategory])

  const handleDragStart = (e: any, filePath: string, thumbnail?: string) => {
    if (filePath) {
      if (typeof e?.preventDefault === 'function') e.preventDefault()
      window.api.startDrag(filePath, thumbnail)
    }
  }

  return (
    <div className="w-full h-full flex flex-col max-w-[1920px] mx-auto py-2">
      {/* Top Header & Search Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-[#E5DFD3] dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-700 dark:bg-cyan-500/20 dark:text-cyan-400 flex items-center justify-center border border-amber-600/30 dark:border-cyan-500/30">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-stone-900 dark:text-white tracking-tight flex items-center gap-2">
                Download History
                <span className="text-xs px-2 py-0.5 rounded-full bg-stone-200 text-stone-700 dark:bg-white/10 dark:text-slate-300 font-mono font-normal">
                  {historyItems.length}
                </span>
              </h2>
              <p className="text-xs text-stone-600 dark:text-slate-400">
                Chronological log of all captured media, styleframes and transcripts
              </p>
            </div>
          </div>
        </div>

        {/* Global actions: Clear history */}
        {historyItems.length > 0 && (
          <button
            type="button"
            onClick={handleClearAll}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-700 dark:text-red-300 text-xs font-medium transition-all"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear History</span>
          </button>
        )}
      </div>

      {/* Filter and Search Bar Row */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 my-4">
        {/* Category Filter Pills */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#EFECE4] dark:bg-slate-900/80 border border-[#DDD7CB] dark:border-white/10 text-xs w-full sm:w-auto overflow-x-auto">
          {[
            { id: 'all', label: 'All Formats' },
            { id: 'video', label: 'Video' },
            { id: 'audio', label: 'Audio' },
            { id: 'styleframes', label: 'Styleframes' },
            { id: 'transcript', label: 'Transcripts' },
            { id: 'archive', label: 'ZIP / Archives' },
            { id: 'file', label: 'Other Files' }
          ].map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSelectedCategory(id as any)}
              className={`flex-1 sm:flex-none px-3 py-1 rounded-lg font-medium transition-all whitespace-nowrap ${
                selectedCategory === id
                  ? 'bg-[#C2410C] text-white dark:bg-cyan-500 dark:text-black font-semibold shadow-sm'
                  : 'text-stone-600 hover:text-stone-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Search input */}
        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 dark:text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search downloads by title or channel..."
            className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-[#EFECE4] dark:bg-slate-900/80 border border-[#DDD7CB] dark:border-white/10 text-xs text-stone-900 dark:text-slate-100 placeholder:text-stone-400 dark:placeholder-slate-500 focus:outline-none focus:border-[#C2410C]/60 dark:focus:border-cyan-400/80 transition-colors"
          />
        </div>
      </div>

      {/* History Items List */}
      <div className="flex-1 overflow-y-auto space-y-3 pr-1">
        {filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-14 h-14 rounded-2xl bg-stone-200/50 dark:bg-white/[0.04] border border-[#DDD7CB] dark:border-white/10 flex items-center justify-center mb-3">
              <History className="w-7 h-7 text-stone-400 dark:text-slate-500" />
            </div>
            <h3 className="text-sm font-semibold text-stone-800 dark:text-slate-300">
              {searchQuery ? 'No matching downloads found' : 'No download history yet'}
            </h3>
            <p className="text-xs text-stone-500 dark:text-slate-500 mt-1 max-w-sm">
              {searchQuery
                ? 'Try searching with different keywords or switch format filters.'
                : 'Items you capture will appear here with one-click re-grabs and vault indexing.'}
            </p>
            {!searchQuery && (
              <button
                type="button"
                onClick={onOpenDownloader}
                className="mt-4 flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#D97706] to-[#C2410C] dark:from-cyan-500 dark:to-cyan-400 text-white dark:text-black font-semibold text-xs shadow-md shadow-orange-950/15 dark:shadow-cyan-500/20 transition-all"
              >
                <span>Go to Downloader</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ) : (
          filteredItems.map((item) => {
            const isSavedToVault =
              (item.sourceUrl && savedVaultIds.has(item.sourceUrl)) ||
              (item.outputPath && savedVaultIds.has(item.outputPath))
            const isSavingThis = savingId === item.id

            const thumbnailUrl =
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
                exit={{ opacity: 0, scale: 0.98 }}
                draggable={Boolean(item.outputPath)}
                onDragStart={(e: any) => item.outputPath && handleDragStart(e, item.outputPath, item.thumbnailPath || item.thumbnail || item.id)}
                className={`group relative flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-3.5 rounded-2xl bg-[#FFFDF9] hover:bg-[#F5F1E8] dark:bg-slate-900/50 dark:hover:bg-slate-900/80 border border-[#DDD7CB] hover:border-amber-600/30 dark:border-white/[0.06] dark:hover:border-white/[0.12] transition-all backdrop-blur-md shadow-sm ${
                  item.outputPath ? 'cursor-grab active:cursor-grabbing' : ''
                }`}
              >
                {/* Left: Thumbnail & Details */}
                <div className="flex items-center gap-3.5 flex-1 min-w-0">
                  {/* Thumbnail */}
                  <div className="relative w-20 h-14 sm:w-24 sm:h-16 rounded-xl overflow-hidden bg-stone-200 dark:bg-slate-950 flex-shrink-0 border border-[#DDD7CB] dark:border-white/10 shadow-sm">
                    {thumbnailUrl ? (
                      <img
                        src={thumbnailUrl}
                        alt={item.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        onError={(e) => {
                          (e.currentTarget as HTMLElement).style.display = 'none'
                        }}
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-stone-500 dark:text-slate-600">
                        {item.mode === 'video' ? (
                          <FileVideo className="w-5 h-5" />
                        ) : item.mode === 'audio' ? (
                          <FileAudio className="w-5 h-5" />
                        ) : item.mode === 'archive' ? (
                          <FileArchive className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                        ) : item.mode === 'file' ? (
                          <File className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                        ) : (
                          <FileText className="w-5 h-5" />
                        )}
                      </div>
                    )}

                    {/* Mode Badge */}
                    <div className="absolute top-1 left-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase bg-stone-900/80 dark:bg-black/80 backdrop-blur-sm text-white dark:text-cyan-300">
                      {item.mode}
                    </div>

                    {/* Aspect Ratio Badge */}
                    {item.aspectRatio && (
                      <div
                        className={`absolute top-1 right-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase shadow-sm border ${getAspectRatioBadgeClasses(
                          item.aspectRatio
                        )}`}
                      >
                        {item.aspectRatio}
                      </div>
                    )}

                    {/* Quality / Resolution / Format Badge */}
                    {(() => {
                      const fmt =
                        item.resolution ||
                        item.quality ||
                        (item.outputPath ? item.outputPath.split('.').pop()?.toUpperCase() : '') ||
                        ''
                      if (!fmt) return null
                      return (
                        <div className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-stone-900/80 dark:bg-black/80 text-white uppercase border border-white/10">
                          {fmt}
                        </div>
                      )
                    })()}
                  </div>

                  {/* Title & Metadata */}
                  <div className="flex-1 min-w-0">
                    <h4
                      title={item.title}
                      className="text-xs sm:text-sm font-semibold text-stone-900 dark:text-slate-100 truncate group-hover:text-[#C2410C] dark:group-hover:text-cyan-300 transition-colors"
                    >
                      {item.title}
                    </h4>

                    <div className="flex flex-wrap items-center gap-2.5 mt-1 text-[11px] text-stone-500 dark:text-slate-400">
                      {item.channel && (
                        <span className="font-medium text-stone-700 dark:text-slate-300 truncate max-w-[160px]">
                          {item.channel}
                        </span>
                      )}
                      <span className="flex items-center gap-1 font-mono text-stone-400 dark:text-slate-500">
                        <Clock className="w-3 h-3" />
                        <span>{formatTimestamp(item.timestamp)}</span>
                      </span>
                      {item.aspectRatio && (
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.2 rounded font-bold border ${getAspectRatioPillClasses(
                            item.aspectRatio
                          )}`}
                        >
                          {item.aspectRatio}
                        </span>
                      )}
                      {/* Format Tag Pill */}
                      {(() => {
                        const fmt =
                          item.resolution ||
                          item.quality ||
                          (item.outputPath ? item.outputPath.split('.').pop()?.toUpperCase() : '') ||
                          ''
                        if (!fmt) return null
                        const isSrt = fmt === 'SRT'
                        const isMd = fmt === 'MD'
                        const isTxt = fmt === 'TXT'
                        return (
                          <span
                            className={`text-[10px] font-mono px-1.5 py-0.2 rounded font-bold uppercase border ${
                              isSrt
                                ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30'
                                : isMd
                                ? 'bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/30'
                                : isTxt
                                ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30'
                                : 'bg-stone-200/80 dark:bg-slate-800 text-stone-700 dark:text-slate-300 border-stone-300 dark:border-slate-700'
                            }`}
                          >
                            {fmt}
                          </span>
                        )
                      })()}
                      {item.fileSize && (
                        <span className="font-mono text-stone-500 dark:text-slate-400">{item.fileSize}</span>
                      )}
                      {item.editorReady && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                          NLE CFR
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right: Action Buttons */}
                <div className="flex items-center gap-1.5 self-end sm:self-center flex-shrink-0">
                  {/* Save to Vault Action */}
                  <button
                    type="button"
                    onClick={(e) => handleSaveToVault(item, e)}
                    disabled={isSavedToVault || isSavingThis}
                    title={
                      isSavedToVault
                        ? 'Indexed in Vault'
                        : 'Save to Vault Reference Swipe File'
                    }
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-all ${
                      isSavedToVault
                        ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 cursor-default'
                        : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-900 border border-amber-600/30 dark:bg-indigo-500/20 dark:hover:bg-indigo-500/30 dark:text-indigo-200 dark:border-indigo-500/40 shadow-sm active:scale-95'
                    }`}
                  >
                    {isSavedToVault ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        <span>In Vault</span>
                      </>
                    ) : (
                      <>
                        <Layers className="w-3 h-3 text-amber-700 dark:text-indigo-400" />
                        <span>{isSavingThis ? 'Saving...' : 'Save to Vault'}</span>
                      </>
                    )}
                  </button>

                  {/* Play / Open File */}
                  {item.outputPath && (
                    <button
                      type="button"
                      onClick={() => window.api.openFile(item.outputPath)}
                      title="Play / Open file"
                      className="p-1.5 rounded-xl bg-[#EFECE4] hover:bg-[#E8E4DA] text-stone-700 hover:text-stone-900 border border-[#DDD7CB] dark:bg-white/[0.05] dark:hover:bg-white/[0.1] dark:text-slate-300 dark:hover:text-white dark:border-white/[0.08] transition-colors"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                    </button>
                  )}

                  {/* Show in Folder */}
                  {item.outputPath && (
                    <button
                      type="button"
                      onClick={() => window.api.showInFolder(item.outputPath)}
                      title="Show in File Explorer"
                      className="p-1.5 rounded-xl bg-[#EFECE4] hover:bg-[#E8E4DA] text-stone-700 hover:text-stone-900 border border-[#DDD7CB] dark:bg-white/[0.05] dark:hover:bg-white/[0.1] dark:text-slate-300 dark:hover:text-white dark:border-white/[0.08] transition-colors"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {/* Re-Grab URL */}
                  {item.sourceUrl && (
                    <button
                      type="button"
                      onClick={() => onRegrabUrl(item.sourceUrl)}
                      title="Re-grab link in Downloader"
                      className="flex items-center gap-1 px-2 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-900 border border-amber-600/30 dark:bg-cyan-500/10 dark:hover:bg-cyan-500/20 dark:text-cyan-300 dark:border-cyan-500/30 text-xs transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span className="hidden md:inline">Re-Grab</span>
                    </button>
                  )}

                  {/* 1-Click Convert to NLE Ready */}
                  {item.mode === 'video' && item.outputPath && !item.editorReady && (
                    <button
                      type="button"
                      onClick={(e) => handleMakeNleReady(item, e)}
                      disabled={convertingId === item.id}
                      title="Convert to NLE Ready (Premiere / AE H.264 CFR)"
                      className="flex items-center gap-1 px-2 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-900 border border-amber-600/30 dark:bg-cyan-500/10 dark:hover:bg-cyan-500/20 dark:text-cyan-300 dark:border-cyan-500/30 text-xs transition-colors"
                    >
                      <Clapperboard className={`w-3 h-3 ${convertingId === item.id ? 'animate-spin' : ''}`} />
                      <span className="hidden md:inline">{convertingId === item.id ? 'Converting...' : 'Make NLE'}</span>
                    </button>
                  )}

                  {/* Remove from history */}
                  <button
                    type="button"
                    onClick={(e) => handleRemoveItem(item.id, e)}
                    title="Remove from history log"
                    className="p-1.5 rounded-xl text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-500 dark:hover:text-red-400 dark:hover:bg-red-500/10 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            )
          })
        )}
      </div>
    </div>
  )
}
