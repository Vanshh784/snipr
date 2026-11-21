import React, { useState, useEffect, useMemo, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  FileText,
  Sparkles,
  Cpu,
  Copy,
  Check,
  Download,
  FolderDown,
  Search,
  Globe,
  Loader2,
  User,
  HardDrive,
  ChevronDown,
  X,
  AlertCircle,
  Trash2
} from 'lucide-react'
import {
  MediaMetadata,
  ProjectDestination,
  TranscriptResult,
  WhisperModelSize,
  WhisperStatus
} from '../types'

interface TranscriptStudioLayoutProps {
  media: MediaMetadata
  destination?: ProjectDestination
}

type TranscriptEngine = 'platform' | 'whisper'
type TranscriptFormat = 'txt' | 'srt' | 'md'

interface TranscriptCacheEntry {
  engine: TranscriptEngine
  language: string
  format: TranscriptFormat
  whisperModel: WhisperModelSize
  isLoading: boolean
  transcript: TranscriptResult | null
  errorMessage: string | null
  whisperPromise?: Promise<TranscriptResult>
}

// Global in-memory cache to preserve transcript state & background Whisper AI tasks across tab switching
const transcriptStore = new Map<string, TranscriptCacheEntry>()

const LANGUAGES = [
  { code: 'auto', label: 'Auto-Detect (Original Audio)' },
  { code: 'en', label: 'English (en)' },
  { code: 'es', label: 'Spanish (es)' },
  { code: 'fr', label: 'French (fr)' },
  { code: 'de', label: 'German (de)' },
  { code: 'ja', label: 'Japanese (ja)' },
  { code: 'zh', label: 'Chinese (zh)' },
  { code: 'hi', label: 'Hindi (hi)' },
  { code: 'pt', label: 'Portuguese (pt)' },
  { code: 'ru', label: 'Russian (ru)' },
  { code: 'ko', label: 'Korean (ko)' },
  { code: 'it', label: 'Italian (it)' }
]

function formatTimecode(sec: number): string {
  if (isNaN(sec) || sec < 0) return '00:00'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function formatToSrt(segments?: { start: number; end: number; text: string }[], fallbackText?: string): string {
  if (segments && segments.length > 0) {
    function formatSrtTime(sec: number): string {
      const h = Math.floor(sec / 3600)
      const m = Math.floor((sec % 3600) / 60)
      const s = Math.floor(sec % 60)
      const ms = Math.floor((sec % 1) * 1000)
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`
    }
    return segments
      .map((seg, idx) => `${idx + 1}\n${formatSrtTime(seg.start)} --> ${formatSrtTime(seg.end)}\n${seg.text.trim()}\n`)
      .join('\n')
  }
  return fallbackText || ''
}

function formatToMarkdown(title: string, segments?: { start: number; end: number; text: string }[], fallbackText?: string): string {
  const header = `# Transcript: ${title || 'Media'}\n\n`
  if (segments && segments.length > 0) {
    return (
      header +
      segments
        .map((s) => `### [${formatTimecode(s.start)} - ${formatTimecode(s.end)}]\n${s.text.trim()}\n`)
        .join('\n')
    )
  }
  return `${header}${fallbackText || ''}`
}

function formatToCleanText(text?: string, segments?: { start: number; end: number; text: string }[]): string {
  if (text && text.trim()) return text.trim()
  if (segments && segments.length > 0) {
    return segments.map((s) => s.text.trim()).join(' ')
  }
  return ''
}

export const TranscriptStudioLayout: React.FC<TranscriptStudioLayoutProps> = ({
  media,
  destination
}) => {
  const initialCache = transcriptStore.get(media.url)

  const [engine, setEngineState] = useState<TranscriptEngine>(initialCache?.engine || 'platform')
  const [language, setLanguageState] = useState<string>(initialCache?.language || 'auto')
  const [format, setFormatState] = useState<TranscriptFormat>(initialCache?.format || 'txt')
  const [whisperModel, setWhisperModelState] = useState<WhisperModelSize>(initialCache?.whisperModel || 'base')
  const [isLoading, setIsLoading] = useState<boolean>(initialCache?.isLoading || false)
  const [transcript, setTranscriptState] = useState<TranscriptResult | null>(initialCache?.transcript || null)
  const [errorMessage, setErrorMessage] = useState<string | null>(initialCache?.errorMessage || null)

  const updateCache = (updates: Partial<TranscriptCacheEntry>) => {
    const prev = transcriptStore.get(media.url) || {
      engine,
      language,
      format,
      whisperModel,
      isLoading,
      transcript,
      errorMessage: null
    }
    const merged = { ...prev, ...updates }
    transcriptStore.set(media.url, merged)
  }

  const setEngine = (eng: TranscriptEngine) => {
    setEngineState(eng)
    updateCache({ engine: eng })
  }
  const setLanguage = (lang: string) => {
    setLanguageState(lang)
    updateCache({ language: lang })
  }
  const setFormat = (fmt: TranscriptFormat) => {
    setFormatState(fmt)
    updateCache({ format: fmt })
  }
  const setWhisperModel = (m: WhisperModelSize) => {
    setWhisperModelState(m)
    updateCache({ whisperModel: m })
  }
  const setTranscript = (t: TranscriptResult | null) => {
    setTranscriptState(t)
    updateCache({ transcript: t })
  }

  // Themed Custom Dropdown States
  const [isModelOpen, setIsModelOpen] = useState(false)
  const [isLangOpen, setIsLangOpen] = useState(false)
  const [langSearch, setLangSearch] = useState('')
  const modelRef = useRef<HTMLDivElement>(null)
  const langRef = useRef<HTMLDivElement>(null)
  const isMountedRef = useRef<boolean>(true)

  // Close dropdowns on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (modelRef.current && !modelRef.current.contains(e.target as Node)) {
        setIsModelOpen(false)
      }
      if (langRef.current && !langRef.current.contains(e.target as Node)) {
        setIsLangOpen(false)
      }
    }
    if (isModelOpen || isLangOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [isModelOpen, isLangOpen])

  // Filter languages for dropdown search
  const filteredLanguages = useMemo(() => {
    if (!langSearch.trim()) return LANGUAGES
    const q = langSearch.toLowerCase().trim()
    return LANGUAGES.filter((l) => l.label.toLowerCase().includes(q) || l.code.toLowerCase().includes(q))
  }, [langSearch])

  const [searchQuery, setSearchQuery] = useState<string>('')
  const [copied, setCopied] = useState<boolean>(false)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)

  const [whisperStatus, setWhisperStatus] = useState<WhisperStatus>({
    installed: false,
    modelsInstalled: [],
    isDownloading: false,
    downloadProgress: 0,
    downloadSpeed: '',
    statusMessage: ''
  })

  useEffect(() => {
    window.api.getWhisperStatus().then(setWhisperStatus).catch(() => {})
    const unsub = window.api.onWhisperStatusUpdate?.((s) => setWhisperStatus(s))
    return () => unsub?.()
  }, [])

  // Auto-fetch platform captions on mount ONLY IF no cached state exists
  useEffect(() => {
    isMountedRef.current = true
    const cache = transcriptStore.get(media.url)

    // 1. If a background Whisper transcription is currently running, hook into its promise
    if (cache?.isLoading && cache?.whisperPromise) {
      setIsLoading(true)
      cache.whisperPromise
        .then((res) => {
          if (isMountedRef.current) {
            setTranscriptState(res)
            setIsLoading(false)
          }
        })
        .catch((err) => {
          if (isMountedRef.current) {
            setErrorMessage(`Whisper transcription failed: ${err.message}`)
            setIsLoading(false)
          }
        })
      return () => {
        isMountedRef.current = false
      }
    }

    // 2. If a cache entry already exists (user visited before or switched tabs), keep existing state!
    if (cache) {
      return () => {
        isMountedRef.current = false
      }
    }

    // 3. Otherwise, first time loading this media: auto-fetch platform captions
    setIsLoading(true)
    const p = window.api.fetchTranscript(media.url, media.title)
    p.then((res) => {
      if (isMountedRef.current && res) {
        setTranscriptState(res)
      }
      updateCache({ transcript: res, isLoading: false })
    })
      .catch((err) => {
        console.warn('[TranscriptStudio] Platform captions unavailable:', err)
      })
      .finally(() => {
        if (isMountedRef.current) setIsLoading(false)
      })

    return () => {
      isMountedRef.current = false
    }
  }, [media.url, media.title])

  const handleExtractPlatform = async () => {
    setIsLoading(true)
    setErrorMessage(null)
    setEngine('platform')
    updateCache({ engine: 'platform', isLoading: true })
    try {
      const res = await window.api.fetchTranscript(media.url, media.title)
      setTranscript(res)
    } catch (err: any) {
      setErrorMessage(`Platform captions notice: ${err.message}`)
    } finally {
      setIsLoading(false)
      updateCache({ isLoading: false })
    }
  }

  const handleInstallWhisper = async (modelToInstall?: WhisperModelSize) => {
    const targetModel = modelToInstall || whisperModel
    setErrorMessage(null)
    setWhisperStatus((prev) => ({
      ...prev,
      isDownloading: true,
      downloadProgress: 2,
      error: undefined,
      statusMessage: `Connecting to download Whisper ${targetModel} model...`
    }))
    try {
      const ok = await window.api.downloadWhisper(targetModel)
      const st = await window.api.getWhisperStatus()
      setWhisperStatus(st)
      if (!ok && !st.installed) {
        setErrorMessage('Whisper download could not complete. Please check your internet connection and try again.')
      }
    } catch (err: any) {
      setWhisperStatus((prev) => ({
        ...prev,
        isDownloading: false,
        error: err.message,
        statusMessage: `Download failed: ${err.message}`
      }))
      setErrorMessage(`Whisper download failed: ${err.message}`)
    }
  }

  const handleUninstallWhisper = async () => {
    setErrorMessage(null)
    try {
      await window.api.deleteWhisper()
      const st = await window.api.getWhisperStatus()
      setWhisperStatus(st)
    } catch (err: any) {
      setErrorMessage(`Whisper removal failed: ${err.message}`)
    }
  }

  const handleRunWhisper = async () => {
    setIsLoading(true)
    setErrorMessage(null)
    setEngine('whisper')

    const run = async () => {
      if (!whisperStatus.installed || !whisperStatus.modelsInstalled.includes(whisperModel)) {
        await window.api.downloadWhisper(whisperModel)
      }
      return await window.api.transcribeWhisper(media.url, media.title, whisperModel)
    }

    const p = run()
    updateCache({
      engine: 'whisper',
      isLoading: true,
      errorMessage: null,
      whisperPromise: p
    })

    p.then((res) => {
      updateCache({
        transcript: res,
        isLoading: false,
        whisperPromise: undefined
      })
      if (isMountedRef.current) {
        setTranscriptState(res)
        setIsLoading(false)
      }
    }).catch((err: any) => {
      const msg = `Whisper transcription failed: ${err.message}`
      updateCache({
        errorMessage: msg,
        isLoading: false,
        whisperPromise: undefined
      })
      if (isMountedRef.current) {
        setErrorMessage(msg)
        setIsLoading(false)
      }
    })
  }

  const handleClearTranscript = () => {
    setTranscript(null)
    setErrorMessage(null)
    transcriptStore.delete(media.url)
    setSavedMessage('Transcript cleared')
    setTimeout(() => setSavedMessage(null), 2500)
  }

  // Format content based on chosen format card: standard SRT, Markdown, or clean text
  const formattedContent = useMemo(() => {
    if (!transcript) return ''
    if (format === 'srt') {
      return transcript.srt || formatToSrt(transcript.segments, transcript.text)
    }
    if (format === 'md') {
      return formatToMarkdown(media.title, transcript.segments, transcript.text)
    }
    return formatToCleanText(transcript.text, transcript.segments)
  }, [transcript, format, media.title])

  // Filtered segments based on search
  const filteredSegments = useMemo(() => {
    if (!transcript?.segments || transcript.segments.length === 0) return []
    if (!searchQuery.trim()) return transcript.segments
    const q = searchQuery.toLowerCase()
    return transcript.segments.filter((s) => s.text.toLowerCase().includes(q))
  }, [transcript, searchQuery])

  const wordCount = useMemo(() => {
    if (!formattedContent) return 0
    return formattedContent.trim().split(/\s+/).filter(Boolean).length
  }, [formattedContent])

  const handleCopy = async () => {
    if (!formattedContent) return
    try {
      await navigator.clipboard.writeText(formattedContent)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (_) {}
  }

  const handleQuickSave = async () => {
    if (!formattedContent) return
    try {
      const sanitized = (media.title || 'transcript').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80)
      const filename = `${sanitized}.${format}`
      const savedPath = await window.api.quickSaveTranscript({
        filename,
        text: formattedContent,
        title: media.title,
        sourceUrl: media.url
      })
      if (savedPath) {
        setSavedMessage(`Saved ${format.toUpperCase()} (${filename}) to Transcripts & Vault`)
        setTimeout(() => setSavedMessage(null), 3000)
      }
    } catch (err: any) {
      setErrorMessage(`Save error: ${err.message}`)
    }
  }

  return (
    <div className="flex flex-col gap-4 w-full">
      {/* Inline Non-Modal Error Banner */}
      <AnimatePresence>
        {errorMessage && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="p-3.5 rounded-2xl bg-rose-500/10 dark:bg-rose-500/15 border border-rose-500/30 flex items-start justify-between gap-3 text-xs text-rose-700 dark:text-rose-300 shadow-sm"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Transcript Notice</p>
                <p className="opacity-90 mt-0.5 leading-relaxed font-mono text-[11px] break-all">{errorMessage}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="p-1 rounded-lg hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 transition-colors"
              title="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* LEFT COLUMN (5 cols): Metadata, Engine, Language & Output Formats */}
      <div className="lg:col-span-5 flex flex-col gap-4">
        {/* Track Metadata Card */}
        <div className="flex gap-4 items-start p-3.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-sm">
          <div className="relative w-20 h-16 rounded-xl overflow-hidden bg-stone-200 dark:bg-slate-900 border border-[#DDD7CB] dark:border-white/10 shadow-sm flex-shrink-0 flex items-center justify-center">
            {media.thumbnail ? (
              <img src={media.thumbnail} alt={media.title} className="w-full h-full object-cover" />
            ) : (
              <FileText className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
            )}
            <div className="absolute top-1 left-1 p-1 rounded-md bg-black/70 backdrop-blur-md text-white">
              <FileText className="w-3 h-3 text-emerald-400" />
            </div>
            {media.durationFormatted && (
              <div className="absolute bottom-1 right-1 px-1.5 py-0.2 rounded bg-black/85 text-[9.5px] font-mono text-white font-semibold">
                {media.durationFormatted}
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0">
            <h2 className="text-sm font-bold text-stone-900 dark:text-slate-100 line-clamp-2 leading-snug">
              {media.title}
            </h2>
            <div className="flex items-center gap-2 mt-1 text-[11px] text-stone-600 dark:text-slate-400">
              <span className="flex items-center gap-1 font-medium truncate max-w-[140px]">
                <User className="w-3 h-3 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                {media.channel}
              </span>
            </div>
            <div className="flex items-center gap-1 text-[10px] text-stone-500 dark:text-slate-400 font-mono mt-1">
              <FolderDown className="w-3 h-3" />
              <span>Saves to <strong className="text-stone-800 dark:text-slate-300">Snipr/Transcripts</strong></span>
            </div>
          </div>
        </div>

        {/* 1. Engine Selector */}
        <div className="p-3.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-sm space-y-2.5 relative z-30">
          <span className="text-xs font-bold text-stone-900 dark:text-slate-200 block">Transcription Engine</span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setEngine('platform')}
              className={`p-2.5 rounded-xl border text-left transition-all flex flex-col justify-between ${
                engine === 'platform'
                  ? 'border-emerald-600 dark:border-emerald-400 bg-emerald-500/10 dark:bg-emerald-500/10 shadow-sm'
                  : 'border-[#DDD7CB] dark:border-white/10 bg-stone-50/60 dark:bg-white/[0.03] hover:border-stone-400 dark:hover:border-white/20'
              }`}
            >
              <div className="flex items-center gap-1.5 mb-1">
                <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span className="text-xs font-bold text-stone-900 dark:text-white">Instant Captions</span>
              </div>
              <span className="text-[10px] text-stone-500 dark:text-slate-400">
                Official YouTube / Platform subtitles (0.5s extract)
              </span>
            </button>

            <button
              type="button"
              onClick={() => setEngine('whisper')}
              className={`p-2.5 rounded-xl border text-left transition-all flex flex-col justify-between ${
                engine === 'whisper'
                  ? 'border-emerald-600 dark:border-emerald-400 bg-emerald-500/10 dark:bg-emerald-500/10 shadow-sm'
                  : 'border-[#DDD7CB] dark:border-white/10 bg-stone-50/60 dark:bg-white/[0.03] hover:border-stone-400 dark:hover:border-white/20'
              }`}
            >
              <div className="flex items-center gap-1.5 mb-1">
                <Cpu className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span className="text-xs font-bold text-stone-900 dark:text-white">Local Whisper AI</span>
              </div>
              <span className="text-[10px] text-stone-500 dark:text-slate-400">
                On-device speech AI for any uncaptioned video
              </span>
            </button>
          </div>

          {/* Whisper Model Sub-Selector */}
          {engine === 'whisper' && (
            <div className="relative pt-2 border-t border-[#E5DFD3] dark:border-white/[0.08] flex items-center justify-between gap-2 text-xs" ref={modelRef}>
              <span className="text-stone-600 dark:text-slate-400 flex items-center gap-1 text-[11px]">
                <HardDrive className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                <span>AI Model:</span>
              </span>
              <button
                type="button"
                onClick={() => setIsModelOpen(!isModelOpen)}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#EFECE4] hover:bg-[#E8E4DA] dark:bg-slate-900/80 dark:hover:bg-slate-800/90 border border-[#DDD7CB] dark:border-slate-700/60 hover:border-stone-400 dark:hover:border-slate-600 text-xs text-stone-900 dark:text-slate-200 transition-all shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 cursor-pointer"
              >
                <span className="font-semibold capitalize text-stone-800 dark:text-slate-200">{whisperModel}</span>
                <span className="text-[10px] text-stone-500 dark:text-slate-400 font-mono">
                  {whisperModel === 'tiny' ? '(~75MB)' : whisperModel === 'base' ? '(~145MB)' : '(~480MB)'}
                </span>
                <ChevronDown className={`w-3 h-3 text-stone-500 dark:text-slate-400 transition-transform ${isModelOpen ? 'rotate-180' : ''}`} />
              </button>

              <AnimatePresence>
                {isModelOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -4, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.96 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 top-full mt-1.5 w-64 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] backdrop-blur-2xl border border-[#DDD7CB] dark:border-white/10 shadow-[0_4px_24px_rgba(28,25,23,0.12)] dark:shadow-2xl p-1.5 z-50 flex flex-col gap-1 origin-top-right"
                  >
                    {[
                      { id: 'tiny' as WhisperModelSize, label: 'Tiny', desc: 'Fastest transcription (~75 MB)', speed: 'Ultra Fast' },
                      { id: 'base' as WhisperModelSize, label: 'Base', desc: 'Balanced accuracy & speed (~145 MB)', speed: 'Recommended' },
                      { id: 'small' as WhisperModelSize, label: 'Small', desc: 'High accuracy for complex speech (~480 MB)', speed: 'Accurate' }
                    ].map((m) => {
                      const isSelected = whisperModel === m.id
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setWhisperModel(m.id)
                            setIsModelOpen(false)
                          }}
                          className={`w-full flex items-start gap-2 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-emerald-500/15 border border-emerald-600/30 dark:bg-emerald-500/15 dark:border-emerald-500/30'
                              : 'hover:bg-[#EFECE4] dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between">
                              <span className={`text-xs font-semibold ${isSelected ? 'text-emerald-800 dark:text-emerald-300' : 'text-stone-900 dark:text-slate-200'}`}>
                                {m.label}
                              </span>
                              {isSelected ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <span className="text-[9px] px-1.5 py-0.2 rounded bg-stone-200 text-stone-700 dark:bg-white/10 dark:text-slate-300 font-mono">
                                  {m.speed}
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-stone-500 dark:text-slate-400 mt-0.5">{m.desc}</p>
                          </div>
                        </button>
                      )
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>

        {/* 2. Language Selector */}
        <div className="p-3.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-sm space-y-2 relative z-20" ref={langRef}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-stone-900 dark:text-slate-200 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Language</span>
            </span>
            <span className="text-[10.5px] text-stone-400 dark:text-slate-500 font-mono">
              {LANGUAGES.find((l) => l.code === language)?.code.toUpperCase()}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setIsLangOpen(!isLangOpen)}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#EFECE4] hover:bg-[#E8E4DA] dark:bg-slate-900/80 dark:hover:bg-slate-800/90 border border-[#DDD7CB] dark:border-slate-700/60 hover:border-stone-400 dark:hover:border-slate-600 text-xs text-stone-900 dark:text-slate-200 transition-all shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 cursor-pointer"
          >
            <span className="font-medium truncate text-stone-800 dark:text-slate-200">
              {LANGUAGES.find((l) => l.code === language)?.label || 'Auto-Detect'}
            </span>
            <ChevronDown className={`w-3.5 h-3.5 text-stone-500 dark:text-slate-400 transition-transform ${isLangOpen ? 'rotate-180' : ''}`} />
          </button>

          <AnimatePresence>
            {isLangOpen && (
              <motion.div
                initial={{ opacity: 0, y: -4, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.96 }}
                transition={{ duration: 0.15 }}
                className="absolute left-3.5 right-3.5 top-full mt-1.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] backdrop-blur-2xl border border-[#DDD7CB] dark:border-white/10 shadow-[0_4px_24px_rgba(28,25,23,0.12)] dark:shadow-2xl p-1.5 z-50 flex flex-col gap-1 max-h-60 overflow-hidden"
              >
                {/* Search filter for languages */}
                <div className="px-2 pt-1 pb-1.5 border-b border-[#E5DFD3] dark:border-white/[0.08]">
                  <div className="relative">
                    <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-stone-400" />
                    <input
                      type="text"
                      placeholder="Filter languages..."
                      value={langSearch}
                      onChange={(e) => setLangSearch(e.target.value)}
                      className="w-full pl-6 pr-2 py-1 rounded-lg bg-stone-100 dark:bg-white/[0.06] border border-[#DDD7CB] dark:border-white/10 text-[11px] text-stone-900 dark:text-slate-100 placeholder-stone-400 outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="overflow-y-auto max-h-48 flex flex-col gap-0.5 pr-1">
                  {filteredLanguages.map((l) => {
                    const isSelected = language === l.code
                    return (
                      <button
                        key={l.code}
                        type="button"
                        onClick={() => {
                          setLanguage(l.code)
                          setIsLangOpen(false)
                          setLangSearch('')
                        }}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 font-semibold border border-emerald-600/30 dark:border-emerald-500/30'
                            : 'text-stone-800 dark:text-slate-200 hover:bg-[#EFECE4] dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        <span className="truncate">{l.label}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                      </button>
                    )
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* 3. Output Format Cards */}
        <div className="p-3.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-sm space-y-2.5">
          <span className="text-xs font-bold text-stone-900 dark:text-slate-200 block">Export Format</span>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'txt' as TranscriptFormat, label: 'Clean Text', ext: '.txt', desc: 'No timestamps' },
              { id: 'srt' as TranscriptFormat, label: 'Subtitles', ext: '.srt', desc: 'Timecoded' },
              { id: 'md' as TranscriptFormat, label: 'Markdown', ext: '.md', desc: 'Notes format' }
            ].map((f) => {
              const isSelected = format === f.id
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFormat(f.id)}
                  className={`p-2 rounded-xl border text-center transition-all ${
                    isSelected
                      ? 'border-emerald-600 dark:border-emerald-400 bg-emerald-500/10 dark:bg-emerald-500/10 shadow-sm'
                      : 'border-[#DDD7CB] dark:border-white/10 bg-stone-50/60 dark:bg-white/[0.03] hover:border-stone-400 dark:hover:border-white/20'
                  }`}
                >
                  <div className="text-xs font-bold text-stone-900 dark:text-white leading-tight">
                    {f.label}
                  </div>
                  <div className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                    {f.ext}
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {/* Whisper AI On-Demand Setup Card (Active when engine is whisper) */}
        {engine === 'whisper' && (
          <div className="p-4 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-emerald-600/30 dark:border-emerald-500/30 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                  <Cpu className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-stone-900 dark:text-white">Local Whisper AI</h4>
                  <p className="text-[10px] text-stone-500 dark:text-slate-400">On-device speech recognition without cloud limits</p>
                </div>
              </div>
              {whisperStatus.installed && whisperStatus.modelsInstalled.includes(whisperModel) && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                  <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  <span>Ready</span>
                </span>
              )}
            </div>

            {/* Model Tier Selector: Base (~142MB) vs Small (~466MB) */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => setWhisperModel('base')}
                className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                  whisperModel === 'base'
                    ? 'border-emerald-600 dark:border-emerald-400 bg-emerald-500/10 dark:bg-emerald-500/10 shadow-sm'
                    : 'border-[#DDD7CB] dark:border-white/10 bg-stone-50/60 dark:bg-white/[0.03] hover:border-stone-400 dark:hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between font-bold text-stone-900 dark:text-white">
                  <span>Base Model</span>
                  <span className="text-[9.5px] font-mono text-emerald-700 dark:text-emerald-400 font-semibold">~142 MB</span>
                </div>
                <div className="text-[10px] text-stone-500 dark:text-slate-400 mt-0.5">Fast & Accurate (Recommended)</div>
              </button>

              <button
                type="button"
                onClick={() => setWhisperModel('small')}
                className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                  whisperModel === 'small'
                    ? 'border-emerald-600 dark:border-emerald-400 bg-emerald-500/10 dark:bg-emerald-500/10 shadow-sm'
                    : 'border-[#DDD7CB] dark:border-white/10 bg-stone-50/60 dark:bg-white/[0.03] hover:border-stone-400 dark:hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between font-bold text-stone-900 dark:text-white">
                  <span>Small Model</span>
                  <span className="text-[9.5px] font-mono text-emerald-700 dark:text-emerald-400 font-semibold">~466 MB</span>
                </div>
                <div className="text-[10px] text-stone-500 dark:text-slate-400 mt-0.5">Multilingual Pro (Accents & Noise)</div>
              </button>
            </div>

            {/* Download Progress Bar if in-flight */}
            {whisperStatus.isDownloading && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-stone-600 dark:text-slate-300 truncate max-w-[200px]">
                    {whisperStatus.statusMessage || 'Downloading Whisper runtime...'}
                  </span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400">
                    {whisperStatus.transferredMb && whisperStatus.totalMb
                      ? `${whisperStatus.transferredMb} / ${whisperStatus.totalMb} MB (${whisperStatus.downloadProgress}%)`
                      : `${whisperStatus.downloadProgress}%`}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-stone-200 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-200 rounded-full"
                    style={{ width: `${Math.max(5, whisperStatus.downloadProgress)}%` }}
                  />
                </div>
                {whisperStatus.downloadSpeed && (
                  <div className="text-right text-[10px] text-stone-400 font-mono">
                    Speed: {whisperStatus.downloadSpeed}
                  </div>
                )}
              </div>
            )}

            {/* Error Message if download failed */}
            {!whisperStatus.isDownloading && whisperStatus.error && (
              <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-400 text-xs flex items-start gap-2">
                <X className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold">Download Failed</div>
                  <div className="text-[11px] opacity-90 truncate">{whisperStatus.error}</div>
                </div>
              </div>
            )}

            {/* Actions: Download Button OR Ready Status with Uninstall */}
            {!whisperStatus.installed || !whisperStatus.modelsInstalled.includes(whisperModel) ? (
              <button
                type="button"
                disabled={whisperStatus.isDownloading}
                onClick={() => handleInstallWhisper(whisperModel)}
                className="w-full py-2.5 rounded-xl font-bold text-xs text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 shadow-md transition-all flex items-center justify-center gap-1.5 active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                {whisperStatus.isDownloading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Installing Whisper ({whisperStatus.downloadProgress}%)...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Download & Install Whisper ({whisperModel === 'small' ? '~466 MB' : '~142 MB'})</span>
                  </>
                )}
              </button>
            ) : (
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  <span>Installed & ready for instant speech transcription</span>
                </span>
                <button
                  type="button"
                  onClick={handleUninstallWhisper}
                  className="text-[10px] text-stone-400 hover:text-rose-500 transition-colors font-mono cursor-pointer"
                >
                  Uninstall
                </button>
              </div>
            )}
          </div>
        )}

        {/* Action Button */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          onClick={engine === 'platform' ? handleExtractPlatform : handleRunWhisper}
          disabled={isLoading}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-bold text-xs shadow-lg transition-all text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 shadow-emerald-950/20"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Transcribing...</span>
            </>
          ) : engine === 'platform' ? (
            <>
              <Sparkles className="w-4 h-4" />
              <span>Extract Platform Captions</span>
            </>
          ) : (
            <>
              <Cpu className="w-4 h-4" />
              <span>Transcribe with Whisper AI</span>
            </>
          )}
        </motion.button>
      </div>

      {/* RIGHT COLUMN (7 cols): In-App Transcript Viewer / Search / Copy Box */}
      <div className="lg:col-span-7 flex flex-col gap-3">
        <div className="p-4 rounded-3xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-lg flex flex-col h-[520px]">
          {/* Top Viewer Toolbar: Search, Word Count & Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5DFD3] dark:border-white/[0.08]">
            {/* Search Input Box */}
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                placeholder="Search transcript..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-stone-100 dark:bg-white/[0.06] border border-[#DDD7CB] dark:border-white/10 text-xs text-stone-900 dark:text-slate-100 placeholder-stone-400 outline-none focus:border-emerald-500"
              />
            </div>

            {/* Word Count Badge */}
            {wordCount > 0 && (
              <span className="text-[10.5px] font-mono text-stone-500 dark:text-slate-400 px-2 py-0.5 rounded-md bg-stone-100 dark:bg-white/[0.05]">
                {wordCount} words
              </span>
            )}

            {/* Clear / Delete Transcript Button */}
            <button
              type="button"
              onClick={handleClearTranscript}
              disabled={!transcript && !formattedContent}
              title="Delete / Clear Transcript"
              className="px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-rose-100 dark:bg-white/10 dark:hover:bg-rose-950/40 text-stone-600 hover:text-rose-600 dark:text-slate-300 dark:hover:text-rose-400 text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-40 disabled:pointer-events-none"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>

            {/* Copy Button */}
            <button
              type="button"
              onClick={handleCopy}
              disabled={!formattedContent}
              className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-white/10 dark:hover:bg-white/15 text-stone-800 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-emerald-700 dark:text-emerald-400">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>

            {/* Save to Folder Button */}
            <button
              type="button"
              onClick={handleQuickSave}
              disabled={!formattedContent}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all active:scale-95 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Save {format.toUpperCase()}</span>
            </button>
          </div>

          {/* Saved Notification Banner */}
          {savedMessage && (
            <div className="py-1 px-3 my-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-medium">
              {savedMessage}
            </div>
          )}

          {/* Main Transcript Display Area */}
          <div className="flex-1 overflow-y-auto pt-3 space-y-3 font-sans pr-1 select-text">
            {isLoading ? (
              <div className="h-full flex flex-col items-center justify-center gap-3 text-stone-400">
                <Loader2 className="w-8 h-8 animate-spin text-emerald-500" />
                <span className="text-xs font-mono">Extracting speech transcripts...</span>
              </div>
            ) : filteredSegments.length > 0 ? (
              filteredSegments.map((seg, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-xl bg-stone-50/70 hover:bg-stone-100/80 dark:bg-white/[0.03] dark:hover:bg-white/[0.06] border border-[#DDD7CB]/70 dark:border-white/5 transition-colors group"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-800 dark:text-emerald-300">
                      {formatTimecode(seg.start)}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigator.clipboard.writeText(seg.text)}
                      title="Copy segment text"
                      className="opacity-0 group-hover:opacity-100 transition-opacity p-1 text-stone-400 hover:text-stone-800 dark:hover:text-white"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                  </div>
                  <p className="text-xs text-stone-800 dark:text-slate-200 leading-relaxed">
                    {seg.text}
                  </p>
                </div>
              ))
            ) : transcript?.text ? (
              <div className="p-3 whitespace-pre-wrap text-xs text-stone-800 dark:text-slate-200 leading-relaxed">
                {formattedContent}
              </div>
            ) : engine === 'whisper' && !whisperStatus.installed ? (
              <div className="h-full flex flex-col items-center justify-center gap-3 text-stone-500 dark:text-slate-400 text-center p-6">
                <div className="p-3.5 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shadow-sm">
                  <Cpu className="w-8 h-8" />
                </div>
                <div className="text-sm font-bold text-stone-800 dark:text-slate-200">
                  Local Whisper AI Ready to Install
                </div>
                <div className="text-xs text-stone-500 dark:text-slate-400 max-w-sm leading-relaxed">
                  Extract verbatim transcripts, punctuation, and timecodes on-device with whisper.cpp. No cloud rate limits, no API tokens needed.
                </div>
                <button
                  type="button"
                  disabled={whisperStatus.isDownloading}
                  onClick={() => handleInstallWhisper(whisperModel)}
                  className="mt-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition-all flex items-center gap-2 active:scale-95 disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download & Install Whisper ({whisperModel === 'small' ? '~466 MB' : '~142 MB'})</span>
                </button>
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center gap-2 text-stone-400 text-center p-6">
                <FileText className="w-10 h-10 stroke-1 text-stone-300 dark:text-slate-600" />
                <div className="text-xs font-semibold text-stone-600 dark:text-slate-400">
                  No Transcript Loaded
                </div>
                <div className="text-[11px] text-stone-500 dark:text-slate-500 max-w-xs">
                  Click &apos;Extract Platform Captions&apos; or use &apos;Local Whisper AI&apos; to generate full transcripts.
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  </div>
  )
}
