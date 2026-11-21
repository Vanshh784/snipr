import React, { useState, useMemo, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  X,
  Sparkles,
  Download,
  Search,
  CheckSquare,
  Square,
  FileArchive,
  FileCode,
  FileText,
  Image as ImageIcon,
  Film,
  Globe,
  ExternalLink
} from 'lucide-react'
import { PageAssetItem, PageScrapePayload } from '../types'

interface PageAssetsModalProps {
  isOpen: boolean
  onClose: () => void
  payload?: PageScrapePayload | null
  pageTitle?: string
  pageUrl?: string
  assets?: PageAssetItem[]
  onDownloadAssets?: (urls: string[]) => void
  onDownloadSelected?: (selectedAssets: PageAssetItem[]) => void
  theme: 'dark' | 'light'
}

type FilterCategory = 'all' | 'archive' | 'document' | 'image' | 'media'

export const PageAssetsModal: React.FC<PageAssetsModalProps> = ({
  isOpen,
  onClose,
  payload,
  pageTitle: propTitle,
  pageUrl: propUrl,
  assets: propAssets,
  onDownloadAssets,
  onDownloadSelected,
  theme
}) => {
  const activeTitle = payload?.pageTitle || propTitle || 'Page Assets Scraper'
  const activeUrl = payload?.pageUrl || propUrl || ''

  // Normalize assets list
  const normalizedAssets: PageAssetItem[] = useMemo(() => {
    const raw = payload?.assets || propAssets || []
    return raw.map((a, idx) => {
      const url = a.url || ''
      const ext = a.extension || url.split('.').pop()?.split('?')[0]?.toLowerCase() || ''
      let type: 'archive' | 'document' | 'image' | 'media' | 'other' = a.type || 'other'
      if ((a as any).type === 'archives' || ['zip', 'rar', '7z', 'tar', 'gz', 'iso', 'dmg', 'exe'].includes(ext)) {
        type = 'archive'
      } else if ((a as any).type === 'documents' || ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'txt'].includes(ext)) {
        type = 'document'
      } else if ((a as any).type === 'images' || ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg'].includes(ext)) {
        type = 'image'
      } else if ((a as any).type === 'media' || ['mp4', 'mkv', 'webm', 'mov', 'mp3', 'flac', 'wav'].includes(ext)) {
        type = 'media'
      }

      const filename = a.filename || (a as any).name || url.split('/').pop()?.split('?')[0] || `asset_${idx + 1}`
      const id = a.id || `asset_${idx}_${url}`

      return {
        id,
        url,
        filename,
        type,
        extension: ext,
        previewUrl: type === 'image' ? url : undefined
      }
    })
  }, [payload, propAssets])

  const [activeCategory, setActiveCategory] = useState<FilterCategory>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  // Reset or update selections when assets change
  useEffect(() => {
    if (isOpen) {
      setSelectedIds(normalizedAssets.map((a) => a.id))
    }
  }, [isOpen, normalizedAssets])

  const filteredAssets = useMemo(() => {
    return normalizedAssets.filter((asset) => {
      if (activeCategory !== 'all' && asset.type !== activeCategory) return false
      if (!searchQuery.trim()) return true
      const q = searchQuery.toLowerCase()
      return asset.filename.toLowerCase().includes(q) || asset.url.toLowerCase().includes(q)
    })
  }, [normalizedAssets, activeCategory, searchQuery])

  const toggleAsset = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    )
  }

  const selectAllFiltered = () => {
    const idsToAdd = filteredAssets.map((a) => a.id)
    setSelectedIds((prev) => Array.from(new Set([...prev, ...idsToAdd])))
  }

  const deselectAllFiltered = () => {
    const idsToRemove = new Set(filteredAssets.map((a) => a.id))
    setSelectedIds((prev) => prev.filter((id) => !idsToRemove.has(id)))
  }

  const handleDownload = () => {
    const selected = normalizedAssets.filter((a) => selectedIds.includes(a.id))
    if (selected.length > 0) {
      if (onDownloadAssets) {
        onDownloadAssets(selected.map((s) => s.url))
      } else if (onDownloadSelected) {
        onDownloadSelected(selected)
      }
      onClose()
    }
  }

  const getAssetIcon = (type: string) => {
    switch (type) {
      case 'archive':
        return <FileArchive className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
      case 'document':
        return <FileText className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
      case 'image':
        return <ImageIcon className="w-3.5 h-3.5 text-blue-600 dark:text-cyan-400" />
      case 'media':
        return <Film className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
      default:
        return <FileText className="w-3.5 h-3.5 text-stone-500 dark:text-slate-400" />
    }
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="w-full max-w-3xl rounded-2xl bg-[#FFFDF9] dark:bg-[#0c0e14] border border-[#DDD7CB] dark:border-white/10 shadow-2xl flex flex-col max-h-[88vh] overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E5DFD3] dark:border-white/[0.08] bg-[#FAF8F4] dark:bg-[#12151e] flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-600/10 dark:bg-cyan-500/15 text-amber-700 dark:text-cyan-400 flex items-center justify-center font-bold flex-shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-stone-900 dark:text-white truncate">
                {activeTitle}
              </h3>
              <div className="text-[11px] text-stone-500 dark:text-slate-400 flex items-center gap-1 truncate">
                <Globe className="w-3 h-3 flex-shrink-0" />
                <span className="truncate">{activeUrl || 'Scraped from Webpage'}</span>
              </div>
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

        {/* Categories Bar & Search */}
        <div className="px-6 py-3 border-b border-[#E5DFD3] dark:border-white/[0.06] bg-[#F6F3EC] dark:bg-white/[0.02] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          {/* Category Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto max-w-full">
            {[
              { id: 'all', label: 'All', count: normalizedAssets.length },
              { id: 'archive', label: 'Archives', count: normalizedAssets.filter((a) => a.type === 'archive').length },
              { id: 'document', label: 'Documents', count: normalizedAssets.filter((a) => a.type === 'document').length },
              { id: 'image', label: 'Images / SVGs', count: normalizedAssets.filter((a) => a.type === 'image').length },
              { id: 'media', label: 'Media', count: normalizedAssets.filter((a) => a.type === 'media').length }
            ].map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id as FilterCategory)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 whitespace-nowrap ${
                  activeCategory === cat.id
                    ? 'bg-[#C2410C] dark:bg-cyan-500 text-white dark:text-black font-semibold shadow-sm'
                    : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                <span>{cat.label}</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-black/10 dark:bg-white/10">
                  {cat.count}
                </span>
              </button>
            ))}
          </div>

          {/* Quick Select & Search */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={selectAllFiltered}
              className="px-2 py-1 text-[11px] font-medium rounded bg-stone-200 hover:bg-stone-300 dark:bg-white/10 text-stone-800 dark:text-white"
            >
              Select All
            </button>
            <button
              type="button"
              onClick={deselectAllFiltered}
              className="px-2 py-1 text-[11px] font-medium rounded bg-stone-200 hover:bg-stone-300 dark:bg-white/10 text-stone-800 dark:text-white"
            >
              Deselect All
            </button>

            <div className="relative flex-1 sm:w-44">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-stone-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search..."
                className="w-full pl-8 pr-2.5 py-1 text-xs rounded-lg bg-white dark:bg-slate-900 border border-[#DDD7CB] dark:border-white/10 text-stone-900 dark:text-white placeholder-stone-400 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Asset Grid / List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {filteredAssets.length === 0 ? (
            <div className="py-12 text-center text-xs text-stone-500 dark:text-slate-400">
              No page assets matched the filter.
            </div>
          ) : (
            filteredAssets.map((asset) => {
              const isSelected = selectedIds.includes(asset.id)
              return (
                <div
                  key={asset.id}
                  onClick={() => toggleAsset(asset.id)}
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-3 cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-amber-500/10 dark:bg-cyan-500/10 border-amber-600/30 dark:border-cyan-500/30'
                      : 'bg-[#FAF8F4] dark:bg-white/[0.02] border-[#DDD7CB] dark:border-white/[0.06] opacity-75 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="text-amber-600 dark:text-cyan-400 flex-shrink-0">
                      {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                    </div>

                    {asset.previewUrl ? (
                      <div className="w-9 h-9 rounded-lg bg-black/10 dark:bg-black/40 overflow-hidden flex items-center justify-center flex-shrink-0 border border-black/10">
                        <img
                          src={asset.previewUrl}
                          alt=""
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            ;(e.target as any).style.display = 'none'
                          }}
                        />
                      </div>
                    ) : (
                      <div className="w-9 h-9 rounded-lg bg-stone-200 dark:bg-white/10 flex items-center justify-center flex-shrink-0">
                        {getAssetIcon(asset.type)}
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-stone-900 dark:text-white truncate">
                        {asset.filename}
                      </div>
                      <div className="text-[10px] text-stone-500 dark:text-slate-400 truncate max-w-md font-mono select-all">
                        {asset.url}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    {asset.extension && (
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-stone-200 dark:bg-white/10 text-stone-700 dark:text-slate-300">
                        {asset.extension}
                      </span>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[#E5DFD3] dark:border-white/[0.08] bg-[#FAF8F4] dark:bg-[#12151e] flex items-center justify-between text-xs">
          <div className="text-stone-600 dark:text-slate-400">
            Selected: <strong className="text-stone-900 dark:text-white">{selectedIds.length}</strong> of{' '}
            {normalizedAssets.length} items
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
              disabled={selectedIds.length === 0}
              onClick={handleDownload}
              className="px-4 py-1.5 rounded-lg bg-[#C2410C] hover:bg-amber-700 disabled:opacity-50 text-white dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-black font-semibold shadow-sm transition-all flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Selected ({selectedIds.length})</span>
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  )
}
