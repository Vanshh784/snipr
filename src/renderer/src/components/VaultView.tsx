import React, { useState, useEffect, useMemo, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Search,
  Filter,
  Play,
  FolderOpen,
  RotateCcw,
  Trash2,
  Tag,
  Plus,
  X,
  Layers,
  Video,
  Music,
  Image as ImageIcon,
  FileText,
  Archive,
  File,
  Clock,
  Sparkles,
  ExternalLink,
  GripHorizontal,
  Clapperboard
} from 'lucide-react'
import { VaultItem } from '../types'
import { getAspectRatioBadgeClasses, AspectRatio } from '../../../shared/aspectRatio'

interface VaultViewProps {
  onRegrabUrl: (url: string) => void
  onClose: () => void
}

const PRESET_TAGS = ['Hook', '3D Motion', 'Typography', 'SFX', 'Color Grade', 'B-Roll', 'Styleframe']

export const VaultView: React.FC<VaultViewProps> = ({ onRegrabUrl, onClose }) => {
  const [items, setItems] = useState<VaultItem[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedType, setSelectedType] = useState<'all' | 'video' | 'audio' | 'transcript' | 'styleframes' | 'archive' | 'file'>('all')
  const [selectedAspect, setSelectedAspect] = useState<'all' | '9:16' | '16:9' | '1:1' | '4:5' | '4:3' | '21:9'>('all')
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [editingTagItemId, setEditingTagItemId] = useState<string | null>(null)
  const [newTagInput, setNewTagInput] = useState('')
  const [hoveredVideoId, setHoveredVideoId] = useState<string | null>(null)
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({})

  // Load vault items
  const loadVaultItems = async () => {
    try {
      const data = await window.api.getVault()
      setItems(data || [])
    } catch (e) {
      console.error('Failed to load vault items:', e)
    }
  }

  useEffect(() => {
    loadVaultItems()
    const unsub = window.api.onVaultUpdated((updated) => {
      if (Array.isArray(updated)) setItems(updated)
    })
    const unsubLib = window.api.onLibraryUpdated?.(() => {
      loadVaultItems()
    })
    return () => {
      unsub?.()
      unsubLib?.()
    }
  }, [])

  // Collect all unique tags across items
  const allTags = useMemo(() => {
    const set = new Set<string>()
    items.forEach((item) => {
      item.tags?.forEach((t) => set.add(t))
    })
    return Array.from(set)
  }, [items])

  // Filter items based on query, type, aspect ratio, and selected tag
  const filteredItems = useMemo(() => {
    const q = searchQuery.toLowerCase().trim()

    return items.filter((item) => {
      // Type filter
      if (selectedType !== 'all') {
        if (selectedType === 'styleframes' && item.type !== 'styleframes') return false
        if (selectedType === 'video' && item.type !== 'video') return false
        if (selectedType === 'audio' && item.type !== 'audio') return false
        if (selectedType === 'transcript' && item.type !== 'transcript') return false
        if (selectedType === 'archive' && item.type !== 'archive') return false
        if (selectedType === 'file' && item.type !== 'file') return false
      }

      // Aspect filter
      if (selectedAspect !== 'all' && item.aspectRatio !== selectedAspect) {
        return false
      }

      // Tag filter
      if (selectedTag && !item.tags.includes(selectedTag)) {
        return false
      }

      // Query filter: title, tags, or spoken transcript text
      if (q) {
        const titleMatch = item.title?.toLowerCase().includes(q)
        const tagMatch = item.tags?.some((t) => t.toLowerCase().includes(q))
        const transcriptMatch = item.transcriptText?.toLowerCase().includes(q)
        const platformMatch = item.platform?.toLowerCase().includes(q)
        return titleMatch || tagMatch || transcriptMatch || platformMatch
      }

      return true
    })
  }, [items, searchQuery, selectedType, selectedAspect, selectedTag])

  // Native drag start
  const handleDragStart = (e: any, filePath: string, thumbnail?: string) => {
    if (filePath) {
      if (typeof e?.preventDefault === 'function') e.preventDefault()
      window.api.startDrag(filePath, thumbnail)
    }
  }

  // Tag management
  const handleAddTag = async (itemId: string, tagToAdd: string) => {
    const trimmed = tagToAdd.trim()
    if (!trimmed) return
    const updated = await window.api.addVaultTag(itemId, trimmed)
    if (updated) {
      setItems((prev) => prev.map((item) => (item.id === itemId ? updated : item)))
    }
    setNewTagInput('')
    setEditingTagItemId(null)
  }

  const handleRemoveTag = async (itemId: string, tagToRemove: string) => {
    const updated = await window.api.removeVaultTag(itemId, tagToRemove)
    if (updated) {
      setItems((prev) => prev.map((item) => (item.id === itemId ? updated : item)))
    }
  }

  const [convertingId, setConvertingId] = useState<string | null>(null)

  const handleMakeNleReady = async (item: VaultItem) => {
    if (!item.filePath) return
    setConvertingId(item.id)
    try {
      const res = await window.api.makeNleReady(item.filePath)
      if (res.success && res.filePath) {
        setItems((prev) =>
          prev.map((i) =>
            i.id === item.id
              ? {
                  ...i,
                  filePath: res.filePath!,
                  tags: i.tags.includes('NLE Ready') ? i.tags : [...i.tags, 'NLE Ready']
                }
              : i
          )
        )
      }
    } catch (_) {} finally {
      setConvertingId(null)
    }
  }

  const handleDeleteItem = async (itemId: string) => {
    await window.api.removeVaultItem(itemId)
    setItems((prev) => prev.filter((i) => i.id !== itemId))
  }

  return (
    <div className="w-full flex-1 flex flex-col items-center">
      {/* Search & Filter Header Bar */}
      <div className="w-full max-w-[1920px] mb-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#8C857B] dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search reference vault by title, #tag, or spoken transcript..."
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#EFECE4] dark:bg-slate-900/80 border border-[#DDD7CB] dark:border-slate-700/60 text-xs text-[#1C1917] dark:text-slate-100 placeholder-[#8C857B] dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-[#C2410C]/50 dark:focus:ring-cyan-400 transition-all shadow-inner"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C857B] hover:text-[#1C1917] dark:text-slate-400 dark:hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-xl bg-[#FFFDF9] hover:bg-[#EFECE4] dark:bg-slate-800 dark:hover:bg-slate-700 border border-[#E5DFD3] dark:border-slate-700 text-xs font-medium text-[#1C1917] dark:text-slate-200 transition-colors shadow-sm"
            >
              Back to Downloader
            </button>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {/* Type filters */}
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#FFFDF9] dark:bg-slate-900/60 border border-[#E5DFD3] dark:border-slate-800 shadow-sm overflow-x-auto">
            {[
              { id: 'all', label: 'All' },
              { id: 'video', label: 'Video' },
              { id: 'audio', label: 'Audio' },
              { id: 'transcript', label: 'Transcripts' },
              { id: 'styleframes', label: 'Styleframes' },
              { id: 'archive', label: 'ZIP / Archives' },
              { id: 'file', label: 'Other Files' }
            ].map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => setSelectedType(id as any)}
                className={`px-2.5 py-1 rounded-lg font-medium transition-colors whitespace-nowrap ${
                  selectedType === id
                    ? 'bg-[#C2410C] text-white shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300 dark:border dark:border-cyan-500/30'
                    : 'text-[#57534E] hover:text-[#1C1917] dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Aspect ratio filters */}
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#FFFDF9] dark:bg-slate-900/60 border border-[#E5DFD3] dark:border-slate-800 shadow-sm overflow-x-auto">
            {(['all', '9:16', '16:9', '1:1', '4:5', '4:3', '21:9'] as const).map((aspect) => (
              <button
                key={aspect}
                type="button"
                onClick={() => setSelectedAspect(aspect)}
                className={`px-2.5 py-1 rounded-lg font-medium transition-colors text-xs whitespace-nowrap ${
                  selectedAspect === aspect
                    ? 'bg-[#C2410C] text-white shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300 dark:border dark:border-cyan-500/30'
                    : 'text-[#57534E] hover:text-[#1C1917] dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {aspect}
              </button>
            ))}
          </div>

          {/* Tag filters */}
          {allTags.length > 0 && (
            <div className="flex items-center gap-1 overflow-x-auto max-w-sm py-1">
              <span className="text-[10px] text-[#8C857B] dark:text-slate-500 font-medium uppercase mr-1">Tags:</span>
              {selectedTag && (
                <button
                  type="button"
                  onClick={() => setSelectedTag(null)}
                  className="px-2 py-0.5 rounded-full bg-[#C2410C] text-white dark:bg-cyan-500 dark:text-black text-[10px] font-bold flex items-center gap-1"
                >
                  <span>{selectedTag}</span>
                  <X className="w-2.5 h-2.5" />
                </button>
              )}
              {allTags.map((tag) => {
                if (tag === selectedTag) return null
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSelectedTag(tag)}
                    className="px-2 py-0.5 rounded-full bg-[#FFFDF9] hover:bg-[#EFECE4] dark:bg-slate-800/80 dark:hover:bg-slate-700 border border-[#E5DFD3] dark:border-slate-700/60 text-[10px] text-[#57534E] dark:text-slate-300 whitespace-nowrap transition-colors"
                  >
                    #{tag}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* Grid of Visual Reference Cards */}
      <div className="w-full max-w-[1920px] flex-1 overflow-y-auto">
        {filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#EFECE4] dark:bg-slate-800/60 border border-[#DDD7CB] dark:border-slate-700/60 flex items-center justify-center text-[#8C857B] dark:text-slate-500 mb-3 shadow-inner">
              <Layers className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-semibold text-[#1C1917] dark:text-slate-300">No Reference Assets Found</h3>
            <p className="text-xs text-[#57534E] dark:text-slate-500 max-w-md mt-1">
              Downloaded videos, extracted styleframe decks, and local transcripts are automatically saved into your Reference Swipe File for instant drag-and-drop into editing suites.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(265px,1fr))] gap-4 lg:gap-5 pb-12 w-full">
            {filteredItems.map((item) => {
              const isHovered = hoveredVideoId === item.id
              const hasVideoFile = item.filePath && /\.(mp4|mov|webm)$/i.test(item.filePath)
              const mediaUrl = item.filePath
                ? item.filePath.startsWith('snipr-media://')
                  ? item.filePath
                  : `snipr-media://file/${item.filePath.replace(/\\/g, '/')}`
                : ''

              const thumbUrl = item.thumbnailPath
                ? item.thumbnailPath.startsWith('http') || item.thumbnailPath.startsWith('snipr-media://')
                  ? item.thumbnailPath
                  : `snipr-media://file/${item.thumbnailPath.replace(/\\/g, '/')}`
                : item.id
                ? `snipr-media://thumbnails/${item.id.replace(/[\\/:*?"<>|]/g, '_')}.jpg`
                : ''

              return (
                <motion.div
                  key={item.id}
                  layout
                  draggable={Boolean(item.filePath)}
                  onDragStart={(e: any) => handleDragStart(e, item.filePath, item.thumbnailPath || thumbUrl || item.id)}
                  onMouseEnter={() => setHoveredVideoId(item.id)}
                  onMouseLeave={() => setHoveredVideoId(null)}
                  className="group relative rounded-2xl bg-[#FFFDF9] dark:bg-slate-900/60 border border-[#E5DFD3] dark:border-slate-800/80 hover:border-[#C2410C]/40 dark:hover:border-cyan-500/40 backdrop-blur-md overflow-hidden flex flex-col shadow-sm hover:shadow-md dark:shadow-lg dark:hover:shadow-cyan-500/10 transition-all"
                >
                  {/* Media Visual Area / Hover Preview */}
                  <div className="relative aspect-video w-full bg-[#EFECE4] dark:bg-slate-950 overflow-hidden cursor-grab active:cursor-grabbing">
                    {/* Native Drag Handle Badge */}
                    <div className="absolute top-2 left-2 z-20 opacity-0 group-hover:opacity-100 transition-opacity">
                      <span className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/80 backdrop-blur-md text-[10px] text-cyan-300 border border-cyan-500/30">
                        <GripHorizontal className="w-3 h-3" />
                        <span>Drag to NLE</span>
                      </span>
                    </div>

                    {/* Aspect & Resolution Badges */}
                    <div className="absolute top-2 right-2 z-20 flex items-center gap-1">
                      {item.tags.includes('NLE Ready') && (
                        <span className="px-1.5 py-0.5 rounded backdrop-blur-md text-[9px] font-mono font-bold shadow-sm border bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-500/40">
                          NLE READY
                        </span>
                      )}
                      {item.aspectRatio && item.type !== 'transcript' && (
                        <span
                          className={`px-1.5 py-0.5 rounded backdrop-blur-md text-[10px] font-mono font-bold shadow-sm border ${getAspectRatioBadgeClasses(
                            item.aspectRatio
                          )}`}
                        >
                          {item.aspectRatio}
                        </span>
                      )}
                      {(() => {
                        const fmt =
                          item.resolution ||
                          (item.filePath ? item.filePath.split('.').pop()?.toUpperCase() : '') ||
                          ''
                        if (!fmt) return null
                        const isSrt = fmt === 'SRT'
                        const isMd = fmt === 'MD'
                        const isTxt = fmt === 'TXT'
                        return (
                          <span
                            className={`px-1.5 py-0.5 rounded backdrop-blur-md text-[10px] font-mono font-bold shadow-sm border uppercase ${
                              item.type === 'transcript'
                                ? isSrt
                                  ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40'
                                  : isMd
                                  ? 'bg-sky-950/80 text-sky-300 border-sky-500/40'
                                  : 'bg-amber-950/80 text-amber-300 border-amber-500/40'
                                : 'bg-stone-900/80 dark:bg-cyan-950/80 text-amber-200 dark:text-cyan-300 border-stone-700/60 dark:border-cyan-500/30'
                            }`}
                          >
                            {fmt}
                          </span>
                        )
                      })()}
                    </div>

                    {/* Preview (Hover Video or Static Thumbnail) */}
                    {hasVideoFile && isHovered ? (
                      <video
                        src={mediaUrl}
                        autoPlay
                        loop
                        muted
                        playsInline
                        className="w-full h-full object-cover"
                      />
                    ) : (thumbUrl && !failedThumbs[item.id]) ? (
                      <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
                        {(item.aspectRatio === '9:16' || item.aspectRatio === '4:5' || item.aspectRatio === '1:1') && (
                          <div
                            className="absolute inset-0 bg-cover bg-center filter blur-md opacity-35 scale-110 pointer-events-none"
                            style={{ backgroundImage: `url(${thumbUrl})` }}
                          />
                        )}
                        <img
                          src={thumbUrl}
                          alt={item.title}
                          className={`relative z-10 w-full h-full ${
                            item.aspectRatio === '9:16' || item.aspectRatio === '4:5' || item.aspectRatio === '1:1'
                              ? 'object-contain'
                              : 'object-cover'
                          } transition-transform duration-300 group-hover:scale-105`}
                          onError={() => {
                            setFailedThumbs((prev) => ({ ...prev, [item.id]: true }))
                          }}
                        />
                      </div>
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-[#EFECE4] dark:bg-slate-900 text-[#8C857B] dark:text-slate-600">
                        {item.type === 'archive' ? (
                          <Archive className="w-8 h-8 text-amber-500 dark:text-amber-400" />
                        ) : item.type === 'file' ? (
                          <File className="w-8 h-8 text-sky-500 dark:text-sky-400" />
                        ) : item.type === 'audio' ? (
                          <Music className="w-8 h-8 text-purple-500 dark:text-purple-400" />
                        ) : item.type === 'styleframes' ? (
                          <ImageIcon className="w-8 h-8 text-indigo-500 dark:text-indigo-400" />
                        ) : item.type === 'transcript' ? (
                          <div className="w-full h-full p-3 flex flex-col justify-between bg-emerald-500/5 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300">
                            <div className="flex items-center justify-between text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                              <span className="flex items-center gap-1">
                                <FileText className="w-3.5 h-3.5" />
                                <span>TRANSCRIPT</span>
                              </span>
                              <span>{item.resolution || 'TXT'}</span>
                            </div>
                            <p className="text-[10px] line-clamp-3 text-stone-600 dark:text-slate-300 font-sans italic opacity-85 leading-snug">
                              &ldquo;{item.transcriptText ? item.transcriptText.slice(0, 130) : 'Extracted spoken transcript and notes.'}&rdquo;
                            </p>
                          </div>
                        ) : (
                          <Video className="w-8 h-8" />
                        )}
                      </div>
                    )}

                    {/* Styleframes Count Pill */}
                    {item.styleframeImages && item.styleframeImages.length > 0 && (
                      <div className="absolute bottom-2 left-2 z-20">
                        <span className="px-2 py-0.5 rounded-full bg-stone-900/80 dark:bg-indigo-950/80 backdrop-blur-md text-[10px] font-mono text-amber-200 dark:text-indigo-300 border border-stone-700/60 dark:border-indigo-500/30">
                          {item.styleframeImages.length} Styleframes
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Card Content & Metadata */}
                  <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
                    <div>
                      <div className="flex items-center justify-between text-[10px] text-[#8C857B] dark:text-slate-500 mb-1">
                        <span className="font-medium text-[#57534E] dark:text-slate-400">{item.platform}</span>
                        {item.fileSizeFormatted && <span>{item.fileSizeFormatted}</span>}
                      </div>

                      <h4
                        className="text-xs font-semibold text-[#1C1917] dark:text-slate-200 line-clamp-2 title-tooltip cursor-pointer hover:text-[#C2410C] dark:hover:text-cyan-300 transition-colors"
                        onClick={() => item.filePath && window.api.openFile(item.filePath)}
                        title={item.title}
                      >
                        {item.title}
                      </h4>

                      {/* Matching Transcript Highlight if queried */}
                      {searchQuery && item.transcriptText && item.transcriptText.toLowerCase().includes(searchQuery.toLowerCase()) && (
                        <div className="mt-1.5 p-1.5 rounded-lg bg-amber-500/10 dark:bg-cyan-950/30 border border-amber-500/20 dark:border-cyan-800/40 text-[10px] text-stone-800 dark:text-cyan-200/90 leading-tight">
                          <span className="font-semibold text-[#C2410C] dark:text-cyan-400 mr-1">Spoken match:</span>
                          &ldquo;{item.transcriptText.slice(0, 90)}...&rdquo;
                        </div>
                      )}
                    </div>

                    {/* Tags Section */}
                    <div>
                      <div className="flex flex-wrap items-center gap-1">
                        {item.tags.map((tag) => {
                          const tagUpper = tag.toUpperCase()
                          const isSrt = tagUpper === 'SRT'
                          const isMd = tagUpper === 'MD'
                          const isTxt = tagUpper === 'TXT'
                          return (
                            <span
                              key={tag}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-medium transition-colors ${
                                isSrt
                                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-800 dark:text-emerald-300 font-bold'
                                  : isMd
                                  ? 'bg-sky-500/15 border-sky-500/30 text-sky-800 dark:text-sky-300 font-bold'
                                  : isTxt
                                  ? 'bg-amber-500/15 border-amber-500/30 text-amber-800 dark:text-amber-300 font-bold'
                                  : 'bg-[#EFECE4] dark:bg-slate-800/90 border-[#DDD7CB] dark:border-slate-700/60 text-[#57534E] dark:text-slate-300'
                              }`}
                            >
                              <span>#{tag}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveTag(item.id, tag)}
                                className="text-[#8C857B] hover:text-red-500 dark:text-slate-500 dark:hover:text-red-400"
                              >
                                <X className="w-2.5 h-2.5" />
                              </button>
                            </span>
                          )
                        })}

                        {editingTagItemId === item.id ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="text"
                              value={newTagInput}
                              onChange={(e) => setNewTagInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleAddTag(item.id, newTagInput)
                                if (e.key === 'Escape') setEditingTagItemId(null)
                              }}
                              placeholder="New tag..."
                              autoFocus
                              className="w-20 px-1.5 py-0.5 rounded bg-[#FFFDF9] dark:bg-slate-950 border border-[#C2410C] dark:border-cyan-500 text-[10px] text-[#1C1917] dark:text-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleAddTag(item.id, newTagInput)}
                              className="text-[#C2410C] dark:text-cyan-400 text-[10px] font-bold"
                            >
                              Add
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setEditingTagItemId(item.id)}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-dashed border-[#DDD7CB] dark:border-slate-700 text-[10px] text-[#8C857B] dark:text-slate-500 hover:text-[#1C1917] dark:hover:text-slate-300 hover:border-[#8C857B] dark:hover:border-slate-500 transition-colors"
                          >
                            <Plus className="w-2.5 h-2.5" />
                            <span>Tag</span>
                          </button>
                        )}
                      </div>

                      {/* Quick Preset Tags Suggestions when editing */}
                      {editingTagItemId === item.id && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {PRESET_TAGS.map((pt) => {
                            if (item.tags.includes(pt)) return null
                            return (
                              <button
                                key={pt}
                                type="button"
                                onClick={() => handleAddTag(item.id, pt)}
                                className="px-1.5 py-0.2 rounded bg-[#EFECE4] dark:bg-slate-800 text-[9px] text-[#C2410C] dark:text-cyan-300 hover:bg-[#DDD7CB] dark:hover:bg-slate-700 font-medium"
                              >
                                + {pt}
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>

                    {/* Bottom Action Toolbar */}
                    <div className="flex items-center justify-between pt-2 border-t border-[#E5DFD3] dark:border-slate-800/80 text-[#57534E] dark:text-slate-400">
                      <div className="flex items-center gap-1">
                        {item.filePath && (
                          <button
                            type="button"
                            onClick={() => window.api.openFile(item.filePath)}
                            title="Play / Open"
                            className="p-1.5 rounded-lg hover:bg-[#EFECE4] dark:hover:bg-slate-800 hover:text-[#C2410C] dark:hover:text-cyan-300 transition-colors"
                          >
                            <Play className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {item.filePath && (
                          <button
                            type="button"
                            onClick={() => window.api.showInFolder(item.filePath)}
                            title="Show in File Explorer"
                            className="p-1.5 rounded-lg hover:bg-[#EFECE4] dark:hover:bg-slate-800 hover:text-[#C2410C] dark:hover:text-cyan-300 transition-colors"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {item.sourceUrl && (
                          <button
                            type="button"
                            onClick={() => onRegrabUrl(item.sourceUrl)}
                            title="Re-grab original link into Downloader"
                            className="p-1.5 rounded-lg hover:bg-[#EFECE4] dark:hover:bg-slate-800 hover:text-[#C2410C] dark:hover:text-cyan-300 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {hasVideoFile && !item.tags.includes('NLE Ready') && (
                          <button
                            type="button"
                            onClick={() => handleMakeNleReady(item)}
                            disabled={convertingId === item.id}
                            title="Convert to NLE Ready (Premiere / AE H.264 CFR)"
                            className="p-1.5 rounded-lg hover:bg-amber-500/15 dark:hover:bg-cyan-500/15 text-amber-700 dark:text-cyan-400 transition-colors"
                          >
                            <Clapperboard className={`w-3.5 h-3.5 ${convertingId === item.id ? 'animate-spin' : ''}`} />
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item.id)}
                        title="Delete from Vault & disk"
                        className="p-1.5 rounded-lg hover:bg-red-500/10 dark:hover:bg-red-500/20 text-[#8C857B] hover:text-red-600 dark:hover:text-red-400 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </motion.div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
