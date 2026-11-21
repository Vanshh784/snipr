import React, { useState, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ListMusic,
  Video,
  Music,
  FileText,
  Check,
  CheckSquare,
  Square,
  Search,
  Download,
  Folder,
  FolderCheck,
  Sparkles,
  Sliders,
  Volume2,
  Cpu,
  Layers,
  Camera,
  Film
} from 'lucide-react'
import {
  MediaMetadata,
  DownloadMode,
  VideoQuality,
  StudioPreset,
  StudioOptions,
  ProjectDestination
} from '../types'

function detectPlatformName(url?: string): string {
  if (!url) return 'Media'
  const lower = url.toLowerCase()
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'YouTube'
  if (lower.includes('spotify.com')) return 'Spotify'
  if (lower.includes('soundcloud.com')) return 'SoundCloud'
  if (lower.includes('bilibili.com')) return 'Bilibili'
  if (lower.includes('vimeo.com')) return 'Vimeo'
  if (lower.includes('tiktok.com')) return 'TikTok'
  if (lower.includes('instagram.com')) return 'Instagram'
  return 'Web'
}

export interface PlaylistStudioLayoutProps {
  media: MediaMetadata
  currentMode: DownloadMode
  destination?: ProjectDestination
  editorReady: boolean
  onToggleEditorReady?: (val: boolean) => void
  onStartPlaylistDownload: (items: {
    entry: MediaMetadata
    quality: VideoQuality
    preset: StudioPreset
    editorReady: boolean
    studioOptions: StudioOptions
    subfolder?: string
  }[]) => void
}

const VIDEO_RESOLUTIONS: { id: VideoQuality; label: string; badge: string; sub: string }[] = [
  { id: '4k', label: '4K', badge: 'Ultra HD', sub: '2160p' },
  { id: '1440p', label: '1440p', badge: '2K QHD', sub: '1440p' },
  { id: '1080p', label: '1080p', badge: 'Full HD', sub: '1080p' },
  { id: '720p', label: '720p', badge: 'HD', sub: '720p' },
  { id: '480p', label: '480p', badge: 'SD', sub: '480p' },
  { id: '360p', label: '360p', badge: 'Compact', sub: '360p' }
]

const AUDIO_FORMATS: { id: 'wav' | 'mp3' | 'flac' | 'm4a'; label: string; badge: string; desc: string }[] = [
  { id: 'wav', label: 'WAV 48kHz', badge: 'Master', desc: 'Uncompressed Studio Master' },
  { id: 'mp3', label: 'MP3 320k', badge: 'Universal', desc: 'High-Bitrate Universal Audio' },
  { id: 'flac', label: 'FLAC', badge: 'Lossless', desc: 'Bit-Perfect Archive Audio' },
  { id: 'm4a', label: 'M4A AAC', badge: 'Compact', desc: 'High Efficiency Mobile Audio' }
]

export const PlaylistStudioLayout: React.FC<PlaylistStudioLayoutProps> = ({
  media,
  currentMode,
  destination,
  editorReady: editorReadyProp,
  onToggleEditorReady,
  onStartPlaylistDownload
}) => {
  const entries: MediaMetadata[] = useMemo(() => {
    return media.playlistEntries && media.playlistEntries.length > 0 ? media.playlistEntries : []
  }, [media.playlistEntries])

  // Track selection (all selected by default)
  const [selectedUrls, setSelectedUrls] = useState<Set<string>>(() => {
    return new Set(entries.map((e) => e.url))
  })

  // Search filter
  const [searchQuery, setSearchQuery] = useState('')

  // Subfolder routing toggle (default: true)
  const [saveToSubfolder, setSaveToSubfolder] = useState(true)

  // Video Mode State
  const [preset, setPreset] = useState<StudioPreset>(editorReadyProp ? 'nle-ready' : 'standard')
  const [selectedQuality, setSelectedQuality] = useState<VideoQuality>('1080p')
  const [editorReady, setEditorReady] = useState(editorReadyProp)
  const [studioOptions, setStudioOptions] = useState<StudioOptions>({
    containerCodec: 'auto',
    lockCfr: 'off',
    stripAudio: false,
    saveCoverThumbnail: false,
    audioFormat: 'mp3',
    normalizeLoudness: false,
    removeSponsorblock: false
  })

  // Audio Mode State
  const [audioFormat, setAudioFormat] = useState<'wav' | 'mp3' | 'flac' | 'm4a'>('mp3')
  const [normalizeLoudness, setNormalizeLoudness] = useState(false)
  const [removeSponsorblock, setRemoveSponsorblock] = useState(false)

  // Filtered entries
  const filteredEntries = useMemo(() => {
    if (!searchQuery.trim()) return entries
    const q = searchQuery.toLowerCase().trim()
    return entries.filter(
      (e) => (e.title && e.title.toLowerCase().includes(q)) || (e.channel && e.channel.toLowerCase().includes(q))
    )
  }, [entries, searchQuery])

  // Selection handlers
  const handleToggleEntry = (url: string) => {
    setSelectedUrls((prev) => {
      const next = new Set(prev)
      if (next.has(url)) {
        next.delete(url)
      } else {
        next.add(url)
      }
      return next
    })
  }

  const handleSelectAll = () => {
    setSelectedUrls(new Set(entries.map((e) => e.url)))
  }

  const handleDeselectAll = () => {
    setSelectedUrls(new Set())
  }

  // Handle Preset change
  const handlePresetChange = (newPreset: StudioPreset) => {
    setPreset(newPreset)
    if (newPreset === 'nle-ready') {
      setEditorReady(true)
      onToggleEditorReady?.(true)
      setStudioOptions((prev) => ({
        ...prev,
        containerCodec: 'h264',
        lockCfr: '30'
      }))
    } else {
      setEditorReady(false)
      onToggleEditorReady?.(false)
      setStudioOptions((prev) => ({
        ...prev,
        containerCodec: 'auto',
        lockCfr: 'off'
      }))
    }
  }

  // Dispatch download for all selected entries
  const handleDownloadSelected = () => {
    const selectedEntries = entries.filter((e) => selectedUrls.has(e.url))
    if (selectedEntries.length === 0) return

    const sanitizedTitle = (media.title || 'Playlist').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 80)
    const categoryFolder =
      currentMode === 'video' ? 'Snipr/Video' : currentMode === 'audio' ? 'Snipr/Audio' : 'Snipr/Transcripts'
    const targetSubfolder = saveToSubfolder ? `${categoryFolder}/${sanitizedTitle}` : categoryFolder

    const payload = selectedEntries.map((entry) => ({
      entry,
      quality: selectedQuality,
      preset,
      editorReady,
      studioOptions: {
        ...studioOptions,
        audioFormat,
        normalizeLoudness,
        removeSponsorblock
      },
      subfolder: targetSubfolder
    }))

    onStartPlaylistDownload(payload)
  }

  const selectedCount = selectedUrls.size
  const totalCount = entries.length
  const platform = detectPlatformName(media.url)

  return (
    <div className="w-full flex flex-col gap-5 text-stone-900 dark:text-slate-100">
      {/* 1. Universal Playlist Header Card */}
      <div className="p-4 sm:p-5 rounded-3xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="relative w-14 h-14 rounded-2xl overflow-hidden bg-stone-200 dark:bg-slate-900 border border-[#DDD7CB] dark:border-white/10 shadow-sm flex-shrink-0 flex items-center justify-center">
            {media.thumbnail ? (
              <img src={media.thumbnail} alt={media.title} className="w-full h-full object-cover" />
            ) : (
              <ListMusic className="w-7 h-7 text-amber-600 dark:text-cyan-400" />
            )}
            <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
              <ListMusic className="w-6 h-6 text-white drop-shadow" />
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-0.5">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-amber-500/15 text-amber-900 dark:bg-cyan-500/15 dark:text-cyan-300 border border-amber-500/30 dark:border-cyan-500/30">
                {platform} Playlist
              </span>
              <span className="text-[11px] font-mono text-stone-500 dark:text-slate-400">
                {totalCount} item{totalCount === 1 ? '' : 's'}
              </span>
            </div>
            <h2 className="text-sm sm:text-base font-bold text-stone-900 dark:text-slate-100 truncate max-w-md" title={media.title}>
              {media.title}
            </h2>
            {media.channel && (
              <p className="text-xs text-stone-500 dark:text-slate-400 truncate">
                by <span className="font-semibold text-stone-700 dark:text-slate-300">{media.channel}</span>
              </p>
            )}
          </div>
        </div>

        {/* Subfolder Routing Pill */}
        <label className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-[#EFECE4] hover:bg-[#E8E4DA] dark:bg-white/[0.05] dark:hover:bg-white/[0.08] border border-[#DDD7CB] dark:border-white/10 cursor-pointer text-xs transition-colors select-none">
          <input
            type="checkbox"
            checked={saveToSubfolder}
            onChange={(e) => setSaveToSubfolder(e.target.checked)}
            className="accent-amber-600 dark:accent-cyan-400 rounded cursor-pointer"
          />
          <div className="flex items-center gap-1.5 text-stone-700 dark:text-slate-300">
            {saveToSubfolder ? <FolderCheck className="w-3.5 h-3.5 text-amber-600 dark:text-cyan-400" /> : <Folder className="w-3.5 h-3.5" />}
            <span className="text-[11px] font-medium">Save into dedicated playlist folder</span>
          </div>
        </label>
      </div>

      {/* 2. Responsive 2-Column Studio Grid (5 cols Config / 7 cols Tracklist) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (5 cols): Full Configuration Controls for Playlist */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          {/* VIDEO MODE CONTROLS */}
          {currentMode === 'video' && (
            <>
              {/* Preset Selector */}
              <div className="p-3.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-sm space-y-2">
                <span className="text-xs font-bold text-stone-900 dark:text-slate-200 block">Workflow Preset</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handlePresetChange('standard')}
                    className={`p-2.5 rounded-xl border text-left transition-all ${
                      preset === 'standard'
                        ? 'border-amber-600 dark:border-cyan-400 bg-amber-500/10 dark:bg-cyan-500/10 shadow-sm'
                        : 'border-[#DDD7CB] dark:border-white/10 bg-stone-50/60 dark:bg-white/[0.03] hover:border-stone-400 dark:hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-1 font-bold text-xs text-stone-900 dark:text-white">
                      <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-cyan-400" />
                      <span>Standard</span>
                    </div>
                    <span className="text-[10px] text-stone-500 dark:text-slate-400">
                      Original container & stream quality
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePresetChange('nle-ready')}
                    className={`p-2.5 rounded-xl border text-left transition-all ${
                      preset === 'nle-ready'
                        ? 'border-amber-600 dark:border-cyan-400 bg-amber-500/10 dark:bg-cyan-500/10 shadow-sm'
                        : 'border-[#DDD7CB] dark:border-white/10 bg-stone-50/60 dark:bg-white/[0.03] hover:border-stone-400 dark:hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-1 font-bold text-xs text-stone-900 dark:text-white">
                      <Film className="w-3.5 h-3.5 text-amber-600 dark:text-cyan-400" />
                      <span>NLE Ready</span>
                    </div>
                    <span className="text-[10px] text-stone-500 dark:text-slate-400">
                      H.264 CFR 30fps for Premiere / FCP
                    </span>
                  </button>
                </div>
              </div>

              {/* Resolution Grid */}
              <div className="p-3.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-sm space-y-2">
                <span className="text-xs font-bold text-stone-900 dark:text-slate-200 block">Target Resolution</span>
                <div className="grid grid-cols-3 gap-2">
                  {VIDEO_RESOLUTIONS.map((res) => {
                    const isSelected = selectedQuality === res.id
                    return (
                      <button
                        key={res.id}
                        type="button"
                        onClick={() => setSelectedQuality(res.id)}
                        className={`p-2 rounded-xl border text-center transition-all cursor-pointer ${
                          isSelected
                            ? 'border-amber-600 dark:border-cyan-400 bg-amber-500/10 dark:bg-cyan-500/10 shadow-sm'
                            : 'border-[#DDD7CB] dark:border-white/10 bg-stone-50/60 dark:bg-white/[0.03] hover:border-stone-400 dark:hover:border-white/20'
                        }`}
                      >
                        <div className="text-xs font-bold text-stone-900 dark:text-white leading-tight">
                          {res.label}
                        </div>
                        <div className="text-[10px] font-mono text-amber-700 dark:text-cyan-400 font-semibold">
                          {res.badge}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Studio Options Toggles */}
              <div className="p-3.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-sm space-y-2.5">
                <span className="text-xs font-bold text-stone-900 dark:text-slate-200 block">Studio Options</span>
                <div className="flex flex-col gap-2 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={studioOptions.saveCoverThumbnail}
                      onChange={(e) => setStudioOptions((prev) => ({ ...prev, saveCoverThumbnail: e.target.checked }))}
                      className="accent-amber-600 dark:accent-cyan-400 rounded cursor-pointer"
                    />
                    <div className="flex items-center gap-1.5 text-stone-800 dark:text-slate-200 text-xs">
                      <Camera className="w-3.5 h-3.5 text-amber-600 dark:text-cyan-400" />
                      <span>Save Cover Thumbnail (PNG) for every video</span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={studioOptions.removeSponsorblock}
                      onChange={(e) => setStudioOptions((prev) => ({ ...prev, removeSponsorblock: e.target.checked }))}
                      className="accent-amber-600 dark:accent-cyan-400 rounded cursor-pointer"
                    />
                    <div className="flex items-center gap-1.5 text-stone-800 dark:text-slate-200 text-xs">
                      <Sliders className="w-3.5 h-3.5 text-amber-600 dark:text-cyan-400" />
                      <span>Skip SponsorBlock segments</span>
                    </div>
                  </label>
                </div>
              </div>
            </>
          )}

          {/* AUDIO MODE CONTROLS */}
          {currentMode === 'audio' && (
            <>
              {/* Audio Formats */}
              <div className="p-3.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-sm space-y-2">
                <span className="text-xs font-bold text-stone-900 dark:text-slate-200 block">Audio Master Format</span>
                <div className="grid grid-cols-2 gap-2">
                  {AUDIO_FORMATS.map((fmt) => {
                    const isSelected = audioFormat === fmt.id
                    return (
                      <button
                        key={fmt.id}
                        type="button"
                        onClick={() => setAudioFormat(fmt.id)}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'border-indigo-600 dark:border-indigo-400 bg-indigo-500/10 dark:bg-indigo-500/10 shadow-sm'
                            : 'border-[#DDD7CB] dark:border-white/10 bg-stone-50/60 dark:bg-white/[0.03] hover:border-stone-400 dark:hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-center justify-between font-bold text-xs text-stone-900 dark:text-white mb-0.5">
                          <span>{fmt.label}</span>
                          <span className="text-[9.5px] font-mono text-indigo-700 dark:text-indigo-400 font-semibold">{fmt.badge}</span>
                        </div>
                        <span className="text-[10px] text-stone-500 dark:text-slate-400 block leading-tight">
                          {fmt.desc}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Audio Processing Options */}
              <div className="p-3.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-sm space-y-2.5">
                <span className="text-xs font-bold text-stone-900 dark:text-slate-200 block">Audio Processing</span>
                <div className="flex flex-col gap-2 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={normalizeLoudness}
                      onChange={(e) => setNormalizeLoudness(e.target.checked)}
                      className="accent-indigo-600 dark:accent-indigo-400 rounded cursor-pointer"
                    />
                    <div className="flex items-center gap-1.5 text-stone-800 dark:text-slate-200 text-xs">
                      <Volume2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>-14 LUFS Loudness Normalization (Podcast & Broadcast Standard)</span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={removeSponsorblock}
                      onChange={(e) => setRemoveSponsorblock(e.target.checked)}
                      className="accent-indigo-600 dark:accent-indigo-400 rounded cursor-pointer"
                    />
                    <div className="flex items-center gap-1.5 text-stone-800 dark:text-slate-200 text-xs">
                      <Sliders className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>Skip SponsorBlock music intro/outro segments</span>
                    </div>
                  </label>
                </div>
              </div>
            </>
          )}

          {/* TRANSCRIPT MODE CONTROLS */}
          {currentMode === 'transcript' && (
            <div className="p-3.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-sm space-y-3">
              <span className="text-xs font-bold text-stone-900 dark:text-slate-200 block">Batch Transcript Options</span>
              <p className="text-xs text-stone-500 dark:text-slate-400 leading-relaxed">
                Extracts verbatim subtitles and transcripts (.txt, .srt, .md) for all selected videos in this playlist using official captions or local Whisper AI.
              </p>
            </div>
          )}

          {/* Primary CTA Button */}
          <button
            type="button"
            disabled={selectedCount === 0}
            onClick={handleDownloadSelected}
            className={`w-full py-3.5 px-5 rounded-2xl font-bold text-xs sm:text-sm text-white shadow-lg transition-all flex items-center justify-center gap-2.5 active:scale-98 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              currentMode === 'audio'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 shadow-indigo-950/20'
                : currentMode === 'transcript'
                ? 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 shadow-emerald-950/20'
                : 'bg-gradient-to-r from-[#D97706] to-[#C2410C] hover:from-amber-600 hover:to-orange-700 shadow-amber-950/20'
            }`}
          >
            <Download className="w-4 h-4" />
            <span>
              {selectedCount === 0
                ? 'Select items to download'
                : `Download Selected (${selectedCount} of ${totalCount} items)`}
            </span>
          </button>
        </div>

        {/* RIGHT COLUMN (7 cols): Interactive Playlist Tracklist Picker */}
        <div className="lg:col-span-7 flex flex-col gap-3">
          <div className="p-4 rounded-3xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-lg flex flex-col h-[560px]">
            {/* Top Filter & Bulk Selection Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E5DFD3] dark:border-white/[0.08]">
              {/* Search Box */}
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                <input
                  type="text"
                  placeholder="Filter playlist items..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-stone-100 dark:bg-white/[0.06] border border-[#DDD7CB] dark:border-white/10 text-xs text-stone-900 dark:text-slate-100 placeholder-stone-400 outline-none focus:border-amber-500 dark:focus:border-cyan-400"
                />
              </div>

              {/* Selection Counter & Toggles */}
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-stone-500 dark:text-slate-400 px-2 py-0.5 rounded-md bg-stone-100 dark:bg-white/[0.05]">
                  <strong>{selectedCount}</strong> of {totalCount} selected
                </span>

                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="px-2.5 py-1 rounded-lg bg-stone-200/70 dark:bg-white/10 text-stone-700 dark:text-slate-200 hover:bg-stone-300 dark:hover:bg-white/15 transition-colors text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <CheckSquare className="w-3 h-3 text-amber-600 dark:text-cyan-400" />
                  <span>All</span>
                </button>

                <button
                  type="button"
                  onClick={handleDeselectAll}
                  className="px-2.5 py-1 rounded-lg bg-stone-200/70 dark:bg-white/10 text-stone-700 dark:text-slate-200 hover:bg-stone-300 dark:hover:bg-white/15 transition-colors text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Square className="w-3 h-3" />
                  <span>None</span>
                </button>
              </div>
            </div>

            {/* Scrollable Tracklist List */}
            <div className="flex-1 overflow-y-auto pt-2 space-y-1.5 pr-1 select-none">
              {filteredEntries.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center gap-2 text-stone-400 text-center p-6">
                  <ListMusic className="w-8 h-8 opacity-40" />
                  <span className="text-xs font-semibold">No playlist items match your filter</span>
                </div>
              ) : (
                filteredEntries.map((entry, idx) => {
                  const isSelected = selectedUrls.has(entry.url)
                  return (
                    <div
                      key={entry.url || idx}
                      onClick={() => handleToggleEntry(entry.url)}
                      className={`flex items-center gap-3 p-2.5 rounded-2xl border transition-all cursor-pointer group ${
                        isSelected
                          ? 'bg-amber-500/10 dark:bg-cyan-500/10 border-amber-500/30 dark:border-cyan-500/30 shadow-xs'
                          : 'bg-stone-50/50 hover:bg-stone-100/70 dark:bg-white/[0.02] dark:hover:bg-white/[0.05] border-[#DDD7CB]/70 dark:border-white/5 opacity-75 hover:opacity-100'
                      }`}
                    >
                      {/* Custom Checkbox */}
                      <div
                        className={`w-5 h-5 rounded-md flex items-center justify-center transition-colors flex-shrink-0 ${
                          isSelected
                            ? 'bg-amber-600 dark:bg-cyan-400 text-white dark:text-black shadow-xs'
                            : 'bg-black/10 dark:bg-white/10 text-transparent border border-stone-300 dark:border-white/20'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </div>

                      {/* Track Index */}
                      <span className="text-[11px] font-mono text-stone-400 dark:text-slate-500 w-6 text-right flex-shrink-0">
                        #{String(idx + 1).padStart(2, '0')}
                      </span>

                      {/* Thumbnail with duration badge */}
                      <div className="relative w-16 h-10 rounded-lg overflow-hidden bg-black/20 flex-shrink-0 border border-black/10">
                        {entry.thumbnail ? (
                          <img src={entry.thumbnail} alt={entry.title} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-stone-400">
                            <Video className="w-4 h-4" />
                          </div>
                        )}
                        {entry.durationFormatted && (
                          <span className="absolute bottom-0.5 right-0.5 px-1 py-0.2 rounded bg-black/80 text-[8.5px] font-mono text-white font-semibold">
                            {entry.durationFormatted}
                          </span>
                        )}
                      </div>

                      {/* Title & Channel */}
                      <div className="flex-1 min-w-0">
                        <h4
                          className={`text-xs font-bold truncate leading-snug ${
                            isSelected ? 'text-stone-900 dark:text-white' : 'text-stone-700 dark:text-slate-300'
                          }`}
                          title={entry.title}
                        >
                          {entry.title}
                        </h4>
                        {entry.channel && (
                          <p className="text-[10.5px] text-stone-500 dark:text-slate-400 truncate mt-0.5">
                            {entry.channel}
                          </p>
                        )}
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
