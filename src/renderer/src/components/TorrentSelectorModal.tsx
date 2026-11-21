import React, { useState, useMemo, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  X,
  Radio,
  FolderOpen,
  FileText,
  Film,
  Music,
  CheckSquare,
  Square,
  Search,
  Download,
  Check,
  Loader2
} from 'lucide-react'
import { TorrentFileItem, FileDownloadItem } from '../types'

interface TorrentSelectorModalProps {
  isOpen: boolean
  onClose: () => void
  item?: FileDownloadItem | null
  torrentName?: string
  files?: TorrentFileItem[]
  onConfirm?: (selectedIndices: number[]) => void
  theme: 'dark' | 'light'
}

export const TorrentSelectorModal: React.FC<TorrentSelectorModalProps> = ({
  isOpen,
  onClose,
  item,
  torrentName: propTorrentName,
  files: propFiles,
  onConfirm,
  theme
}) => {
  const [internalFiles, setInternalFiles] = useState<TorrentFileItem[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [selectedIndices, setSelectedIndices] = useState<number[]>([])
  const [searchQuery, setSearchQuery] = useState('')

  const activeTorrentName = propTorrentName || item?.filename || 'Select Files to Download'

  // Fetch or resolve files when item or propFiles change
  useEffect(() => {
    if (!isOpen) return

    if (propFiles && propFiles.length > 0) {
      setInternalFiles(propFiles)
      setSelectedIndices(propFiles.filter((f) => f.selected).map((f) => f.index))
      return
    }

    if (item?.torrentFiles && item.torrentFiles.length > 0) {
      setInternalFiles(item.torrentFiles)
      setSelectedIndices(item.torrentFiles.filter((f) => f.selected).map((f) => f.index))
      return
    }

    if (item?.id) {
      setIsLoading(true)
      window.api.getTorrentFiles?.(item.id).then((fetched) => {
        setIsLoading(false)
        if (Array.isArray(fetched) && fetched.length > 0) {
          setInternalFiles(fetched)
          setSelectedIndices(fetched.filter((f) => f.selected).map((f) => f.index))
        }
      }).catch(() => {
        setIsLoading(false)
      })
    }
  }, [isOpen, item, propFiles])

  const effectiveFiles = propFiles || internalFiles

  const filteredFiles = useMemo(() => {
    if (!searchQuery.trim()) return effectiveFiles
    const q = searchQuery.toLowerCase()
    return effectiveFiles.filter((f) => f.path.toLowerCase().includes(q))
  }, [effectiveFiles, searchQuery])

  const totalSelectedBytes = useMemo(() => {
    return effectiveFiles
      .filter((f) => selectedIndices.includes(f.index))
      .reduce((acc, curr) => acc + curr.length, 0)
  }, [effectiveFiles, selectedIndices])

  const formatSize = (bytes: number) => {
    if (bytes <= 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`
  }

  const toggleFile = (index: number) => {
    setSelectedIndices((prev) =>
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index]
    )
  }

  const selectAll = () => {
    setSelectedIndices(effectiveFiles.map((f) => f.index))
  }

  const deselectAll = () => {
    setSelectedIndices([])
  }

  const selectMediaOnly = () => {
    const mediaExts = ['.mp4', '.mkv', '.avi', '.mov', '.webm', '.mp3', '.flac', '.wav', '.m4a']
    const mediaIndices = effectiveFiles
      .filter((f) => mediaExts.some((ext) => f.path.toLowerCase().endsWith(ext)))
      .map((f) => f.index)
    setSelectedIndices(mediaIndices.length > 0 ? mediaIndices : effectiveFiles.map((f) => f.index))
  }

  const handleStartDownload = async () => {
    if (onConfirm) {
      onConfirm(selectedIndices)
    } else if (item?.id) {
      await window.api.selectTorrentFiles?.(item.id, selectedIndices)
    }
    onClose()
  }

  const getFileIcon = (path: string) => {
    const p = path.toLowerCase()
    if (p.endsWith('.mp4') || p.endsWith('.mkv') || p.endsWith('.avi') || p.endsWith('.mov')) {
      return <Film className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
    }
    if (p.endsWith('.mp3') || p.endsWith('.wav') || p.endsWith('.flac')) {
      return <Music className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
    }
    return <FileText className="w-3.5 h-3.5 text-stone-500 dark:text-slate-400" />
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="w-full max-w-2xl rounded-2xl bg-[#FFFDF9] dark:bg-[#0c0e14] border border-[#DDD7CB] dark:border-white/10 shadow-2xl flex flex-col max-h-[85vh] overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E5DFD3] dark:border-white/[0.08] bg-[#FAF8F4] dark:bg-[#12151e] flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-600/10 dark:bg-cyan-500/15 text-amber-700 dark:text-cyan-400 flex items-center justify-center font-bold flex-shrink-0">
              <Radio className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-stone-900 dark:text-white truncate">
                {activeTorrentName}
              </h3>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                Choose which files to download from this torrent
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-stone-500 hover:text-stone-900 dark:text-slate-400 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Toolbar & Filters */}
        <div className="px-6 py-3 border-b border-[#E5DFD3] dark:border-white/[0.06] bg-[#F6F3EC] dark:bg-white/[0.02] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={selectAll}
              className="px-2.5 py-1 rounded-md bg-stone-200 hover:bg-stone-300 dark:bg-white/10 dark:hover:bg-white/15 text-stone-800 dark:text-white font-medium transition-colors"
            >
              Select All
            </button>
            <button
              type="button"
              onClick={deselectAll}
              className="px-2.5 py-1 rounded-md bg-stone-200 hover:bg-stone-300 dark:bg-white/10 dark:hover:bg-white/15 text-stone-800 dark:text-white font-medium transition-colors"
            >
              Deselect All
            </button>
            <button
              type="button"
              onClick={selectMediaOnly}
              className="px-2.5 py-1 rounded-md bg-stone-200 hover:bg-stone-300 dark:bg-white/10 dark:hover:bg-white/15 text-stone-800 dark:text-white font-medium transition-colors"
            >
              Media Only
            </button>
          </div>

          {/* Search bar */}
          <div className="relative w-full sm:w-48">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-stone-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter files..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-[#DDD7CB] dark:border-white/10 text-stone-900 dark:text-white placeholder-stone-400 focus:outline-none"
            />
          </div>
        </div>

        {/* Files checklist */}
        <div className="flex-1 overflow-y-auto p-4 space-y-1.5">
          {isLoading ? (
            <div className="py-12 flex flex-col items-center justify-center text-stone-500 dark:text-slate-400 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-amber-600 dark:text-cyan-400" />
              <span className="text-xs">Fetching file metadata from peers...</span>
            </div>
          ) : effectiveFiles.length === 0 ? (
            <div className="py-12 text-center text-xs text-stone-500 dark:text-slate-400">
              No files metadata available yet. Wait for peer metadata or start download.
            </div>
          ) : (
            filteredFiles.map((f) => {
              const isSelected = selectedIndices.includes(f.index)
              return (
                <div
                  key={f.index}
                  onClick={() => toggleFile(f.index)}
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-3 cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-amber-500/10 dark:bg-cyan-500/10 border-amber-600/30 dark:border-cyan-500/30'
                      : 'bg-[#FAF8F4] dark:bg-white/[0.02] border-[#DDD7CB] dark:border-white/[0.06] opacity-70 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="text-amber-600 dark:text-cyan-400 flex-shrink-0">
                      {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                    </div>
                    {getFileIcon(f.path)}
                    <span className="text-xs font-mono text-stone-800 dark:text-slate-200 truncate select-all">
                      {f.path}
                    </span>
                  </div>

                  <div className="text-xs font-mono text-stone-500 dark:text-slate-400 whitespace-nowrap">
                    {f.lengthFormatted}
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[#E5DFD3] dark:border-white/[0.08] bg-[#FAF8F4] dark:bg-[#12151e] flex items-center justify-between text-xs">
          <div className="text-stone-600 dark:text-slate-400">
            Selected: <strong className="text-stone-900 dark:text-white">{selectedIndices.length}</strong> of{' '}
            {effectiveFiles.length} files ({formatSize(totalSelectedBytes)})
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg bg-stone-200 hover:bg-stone-300 dark:bg-white/10 dark:hover:bg-white/15 text-stone-800 dark:text-white font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selectedIndices.length === 0}
              onClick={handleStartDownload}
              className="px-4 py-1.5 rounded-lg bg-[#C2410C] hover:bg-amber-700 disabled:opacity-50 text-white dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-black font-semibold shadow-sm transition-all"
            >
              Start Download
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  )
}
