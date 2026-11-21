import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  X,
  Copy,
  Check,
  Download,
  FileText,
  Loader2,
  FolderDown,
  Sparkles,
  Cpu,
  Trash2,
  HardDrive,
  FileSpreadsheet,
  FileCode
} from 'lucide-react'
import { TranscriptResult, TranscriptSource, WhisperModelSize, WhisperStatus } from '../types'

interface TranscriptModalProps {
  isOpen: boolean
  onClose: () => void
  mediaUrl?: string
  mediaTitle?: string
  transcript: TranscriptResult | null
  isLoading: boolean
  onTranscribeWhisper?: (modelSize: WhisperModelSize) => Promise<void>
}

export const TranscriptModal: React.FC<TranscriptModalProps> = ({
  isOpen,
  onClose,
  mediaUrl,
  mediaTitle,
  transcript,
  isLoading,
  onTranscribeWhisper
}) => {
  const [source, setSource] = useState<TranscriptSource>('platform')
  const [copied, setCopied] = useState<string | null>(null)
  const [savedPath, setSavedPath] = useState<string | null>(null)

  // Whisper state
  const [whisperStatus, setWhisperStatus] = useState<WhisperStatus>({
    installed: false,
    modelsInstalled: [],
    isDownloading: false,
    downloadProgress: 0,
    downloadSpeed: '',
    statusMessage: ''
  })
  const [selectedModel, setSelectedModel] = useState<WhisperModelSize>('base')
  const [isWhisperRunning, setIsWhisperRunning] = useState(false)

  // Fetch whisper status when opened
  useEffect(() => {
    if (isOpen) {
      window.api.getWhisperStatus().then(setWhisperStatus)
      const unsub = window.api.onWhisperStatusUpdate((s) => {
        setWhisperStatus(s)
      })
      return () => unsub()
    }
  }, [isOpen])

  const handleCopyText = async (text: string, type: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(type)
      setTimeout(() => setCopied(null), 2000)
    } catch (e) {
      console.error('Failed to copy text:', e)
    }
  }

  // Quick 1-click save into Snipr Downloads/Transcripts/ folder
  const handleQuickSave = async (content: string, ext: 'txt' | 'srt' | 'json') => {
    if (!content) return
    try {
      const sanitized = (transcript?.title || 'transcript').replace(/[\\/:*?"<>|]/g, '_').slice(0, 100)
      const res = await window.api.quickSaveTranscript({
        filename: `${sanitized}.${ext}`,
        text: content
      })
      if (res) {
        setSavedPath(res)
        setTimeout(() => setSavedPath(null), 3500)
      }
    } catch (e) {
      console.error('Failed to quick save:', e)
    }
  }

  // Save As file dialog
  const handleSaveAs = async (content: string, ext: 'txt' | 'srt' | 'json') => {
    if (!content) return
    try {
      const sanitized = (transcript?.title || 'transcript').replace(/[\\/:*?"<>|]/g, '_').slice(0, 100)
      const res = await window.api.saveTranscript({
        defaultFilename: `${sanitized}.${ext}`,
        text: content
      })
      if (res) {
        setSavedPath(res)
        setTimeout(() => setSavedPath(null), 3500)
      }
    } catch (e) {
      console.error('Failed to save file:', e)
    }
  }

  // Start Whisper Download
  const handleDownloadWhisper = async () => {
    await window.api.downloadWhisper(selectedModel)
    const updated = await window.api.getWhisperStatus()
    setWhisperStatus(updated)
    // Run transcription immediately after download
    if (updated.installed && onTranscribeWhisper) {
      setIsWhisperRunning(true)
      try {
        await onTranscribeWhisper(selectedModel)
      } finally {
        setIsWhisperRunning(false)
      }
    }
  }

  // Run Local Whisper
  const handleRunWhisper = async () => {
    if (onTranscribeWhisper) {
      setIsWhisperRunning(true)
      try {
        await onTranscribeWhisper(selectedModel)
      } finally {
        setIsWhisperRunning(false)
      }
    }
  }

  // Delete Whisper Files to reclaim disk space
  const handleDeleteWhisper = async () => {
    await window.api.deleteWhisper()
    const updated = await window.api.getWhisperStatus()
    setWhisperStatus(updated)
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
          />

          {/* Modal Dialog */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            transition={{ type: 'spring', damping: 25, stiffness: 350 }}
            className="relative w-full max-w-2xl max-h-[85vh] flex flex-col bg-[#FFFDF9] dark:bg-[#0f111a]/95 border border-[#E5DFD3] dark:border-white/10 rounded-3xl shadow-2xl backdrop-blur-3xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between px-5 py-4 border-b border-[#E5DFD3] dark:border-white/10 gap-2">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#1C1917] dark:text-slate-100 line-clamp-1">
                    {transcript?.title || mediaTitle || 'Transcript / Lyrics Extraction'}
                  </h3>
                  <p className="text-[11px] text-[#57534E] dark:text-slate-400">Cleaned & formatted text • Saves to Snipr Downloads/Transcripts</p>
                </div>
              </div>

              {/* Source Switcher Pill */}
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EFECE4] dark:bg-slate-950/70 border border-[#DDD7CB] dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setSource('platform')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    source === 'platform'
                      ? 'bg-[#047857] text-white shadow-sm dark:bg-emerald-500/20 dark:text-emerald-300 dark:border dark:border-emerald-500/30'
                      : 'text-[#57534E] hover:text-[#1C1917] dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Platform Captions
                </button>
                <button
                  type="button"
                  onClick={() => setSource('whisper')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 ${
                    source === 'whisper'
                      ? 'bg-[#C2410C] text-white shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300 dark:border dark:border-cyan-500/30'
                      : 'text-[#57534E] hover:text-[#1C1917] dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <Cpu className="w-3 h-3 text-[#C2410C] dark:text-cyan-400" />
                  <span>Whisper AI</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-1.5 rounded-full hover:bg-[#EFECE4] dark:hover:bg-white/10 text-[#8C857B] hover:text-[#1C1917] dark:text-slate-400 dark:hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Whisper Setup or Control Bar when Whisper tab is active */}
            {source === 'whisper' && (
              <div className="bg-[#EFECE4] dark:bg-slate-950/60 border-b border-[#DDD7CB] dark:border-slate-800/80 px-5 py-3">
                {!whisperStatus.installed ? (
                  // Opt-in Whisper Download Card
                  <div className="flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h4 className="text-xs font-semibold text-[#1C1917] dark:text-cyan-300 flex items-center gap-1.5">
                          <Cpu className="w-3.5 h-3.5 text-[#C2410C] dark:text-cyan-400" />
                          <span>Enable Local Whisper AI (whisper.cpp)</span>
                        </h4>
                        <p className="text-[11px] text-[#57534E] dark:text-slate-400 mt-0.5 leading-snug">
                          Transcribes any audio or video locally on your CPU/GPU with zero cloud data transmission. Downloaded on-demand; zero background setup.
                        </p>
                      </div>

                      <div className="flex items-center gap-1">
                        {(['tiny', 'base', 'small'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setSelectedModel(m)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-mono capitalize transition-colors ${
                              selectedModel === m
                                ? 'bg-[#C2410C] text-white font-bold shadow-sm dark:bg-cyan-500 dark:text-black'
                                : 'bg-[#FFFDF9] dark:bg-slate-800 text-[#57534E] dark:text-slate-300 hover:bg-[#DDD7CB] dark:hover:bg-slate-700 border border-[#DDD7CB] dark:border-transparent'
                            }`}
                          >
                            {m} {m === 'base' ? '(142MB)' : m === 'tiny' ? '(75MB)' : '(466MB)'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {whisperStatus.isDownloading ? (
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between text-[11px] text-[#57534E] dark:text-slate-400 font-mono">
                          <span>{whisperStatus.statusMessage}</span>
                          <span>{whisperStatus.downloadSpeed}</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[#DDD7CB] dark:bg-slate-800 overflow-hidden">
                          <div
                            style={{ width: `${whisperStatus.downloadProgress}%` }}
                            className="h-full bg-[#C2410C] dark:bg-cyan-400 transition-all duration-300"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleDownloadWhisper}
                          className="px-3.5 py-1.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-black text-xs font-semibold shadow-md shadow-[#C2410C]/20 dark:shadow-cyan-500/20 transition-all"
                        >
                          Download & Enable Whisper AI
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  // Whisper Ready Controls
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      <span className="text-xs font-medium text-[#1C1917] dark:text-slate-300">
                        Whisper AI Ready ({whisperStatus.modelsInstalled.join(', ')})
                      </span>
                      <button
                        type="button"
                        onClick={handleRunWhisper}
                        disabled={isWhisperRunning}
                        className="ml-2 px-3 py-1 rounded-lg bg-[#C2410C]/10 hover:bg-[#C2410C]/20 border border-[#C2410C]/30 text-[#C2410C] dark:bg-cyan-500/20 dark:hover:bg-cyan-500/30 dark:border-cyan-500/40 dark:text-cyan-300 text-xs font-medium flex items-center gap-1.5"
                      >
                        {isWhisperRunning ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                        <span>{isWhisperRunning ? 'Transcribing...' : 'Run Whisper AI'}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleDeleteWhisper}
                      title="Delete Whisper binaries and models to reclaim disk space"
                      className="text-[10px] text-[#8C857B] hover:text-red-600 dark:text-slate-500 dark:hover:text-red-400 flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Reclaim Disk Space</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Content Area */}
            <div className="flex-1 overflow-y-auto p-5 bg-[#FAF8F4] dark:bg-transparent text-[#1C1917] dark:text-slate-200 text-xs leading-relaxed font-sans select-text">
              {isLoading || isWhisperRunning ? (
                <div className="flex flex-col items-center justify-center py-20 gap-3 text-[#57534E] dark:text-slate-400">
                  <Loader2 className="w-7 h-7 animate-spin text-[#C2410C] dark:text-cyan-400" />
                  <p className="text-xs font-medium">
                    {isWhisperRunning ? 'Running local Whisper AI transcription...' : 'Fetching & formatting transcript text...'}
                  </p>
                </div>
              ) : transcript?.text ? (
                <div className="space-y-4">
                  {transcript.text.split('\n\n').map((para, i) => (
                    <p key={i} className="text-[#1C1917] dark:text-slate-300 leading-relaxed font-sans">
                      {para}
                    </p>
                  ))}
                </div>
              ) : (
                <div className="py-20 text-center text-[#57534E] dark:text-slate-400 text-xs">
                  No transcript available for this media yet.
                </div>
              )}
            </div>

            {/* Bottom Actions Bar */}
            <div className="flex flex-wrap items-center justify-between px-5 py-3.5 border-t border-[#E5DFD3] dark:border-white/10 bg-[#FFFDF9] dark:bg-slate-950/80 gap-2">
              <div className="flex items-center gap-2">
                {/* Copy TXT */}
                <button
                  type="button"
                  onClick={() => transcript?.text && handleCopyText(transcript.text, 'txt')}
                  disabled={!transcript?.text}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EFECE4] hover:bg-[#DDD7CB] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#1C1917] dark:text-slate-200 text-xs font-medium border border-[#DDD7CB] dark:border-slate-700/80 transition-colors"
                >
                  {copied === 'txt' ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied === 'txt' ? 'Copied Text!' : 'Copy Text'}</span>
                </button>

                {/* Copy SRT if available */}
                {transcript?.srt && (
                  <button
                    type="button"
                    onClick={() => handleCopyText(transcript.srt!, 'srt')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EFECE4] hover:bg-[#DDD7CB] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#1C1917] dark:text-slate-200 text-xs font-medium border border-[#DDD7CB] dark:border-slate-700/80 transition-colors"
                  >
                    {copied === 'srt' ? <Check className="w-3.5 h-3.5 text-[#C2410C] dark:text-cyan-400" /> : <FileCode className="w-3.5 h-3.5" />}
                    <span>{copied === 'srt' ? 'Copied SRT!' : 'Copy .SRT'}</span>
                  </button>
                )}
              </div>

              {/* Export Formats */}
              <div className="flex items-center gap-2">
                {/* Save TXT */}
                <button
                  type="button"
                  onClick={() => transcript?.text && handleQuickSave(transcript.text, 'txt')}
                  disabled={!transcript?.text}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white dark:bg-emerald-500/20 dark:hover:bg-emerald-500/30 dark:text-emerald-300 text-xs font-semibold border border-emerald-600 dark:border-emerald-500/30 transition-colors shadow-sm"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Save .TXT</span>
                </button>

                {/* Save SRT (Premiere / DaVinci) */}
                {transcript?.srt && (
                  <button
                    type="button"
                    onClick={() => handleQuickSave(transcript.srt!, 'srt')}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-cyan-500/20 dark:hover:bg-cyan-500/30 dark:text-cyan-300 text-xs font-semibold border border-[#C2410C] dark:border-cyan-500/30 transition-colors shadow-sm"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Save .SRT</span>
                  </button>
                )}

                {/* Save Word-Level JSON */}
                {transcript?.json && (
                  <button
                    type="button"
                    onClick={() => handleQuickSave(transcript.json!, 'json')}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#EFECE4] hover:bg-[#DDD7CB] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#57534E] dark:text-slate-300 text-xs font-medium border border-[#DDD7CB] dark:border-slate-700 transition-colors"
                  >
                    <span>.JSON</span>
                  </button>
                )}
              </div>
            </div>

            {/* Notification popup when saved */}
            <AnimatePresence>
              {savedPath && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  className="absolute bottom-16 left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl bg-emerald-950/90 border border-emerald-500/40 text-emerald-200 text-xs font-medium shadow-2xl backdrop-blur-md"
                >
                  Saved directly to Transcripts/ folder!
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
