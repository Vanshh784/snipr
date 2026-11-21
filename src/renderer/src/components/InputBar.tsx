import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Link2, ClipboardPaste, ArrowRight, Loader2, X, ListPlus } from 'lucide-react'

interface InputBarProps {
  onFetch: (input: string) => void
  isLoading: boolean
  externalUrl?: string
}

export const InputBar: React.FC<InputBarProps> = ({ onFetch, isLoading, externalUrl }) => {
  const [value, setValue] = useState('')

  useEffect(() => {
    if (externalUrl) {
      setValue(externalUrl)
    }
  }, [externalUrl])

  const handlePasteClipboard = async () => {
    try {
      const text = await window.api.readClipboard()
      if (text) {
        setValue(text)
        onFetch(text)
      }
    } catch (e) {
      console.error('Failed to read clipboard:', e)
    }
  }

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!value.trim() || isLoading) return
    onFetch(value.trim())
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  // Count links if multiline
  const lines = value.split(/[\r\n]+/).map((l) => l.trim()).filter((l) => /^https?:\/\//i.test(l))
  const isMulti = lines.length > 1

  return (
    <div className="w-full max-w-3xl mx-auto px-2 mt-2">
      <form onSubmit={handleSubmit} className="relative">
        <div
          className={`group relative flex items-center bg-[#EFECE4] dark:bg-[#0f111a]/95 backdrop-blur-3xl rounded-2xl sm:rounded-3xl border transition-all duration-300 shadow-[0_2px_8px_rgba(28,25,23,0.06)] dark:shadow-2xl ${
            isLoading
              ? 'border-amber-500/50 ring-2 ring-amber-500/20 dark:border-cyan-500/50 dark:ring-cyan-500/30'
              : 'border-[#DDD7CB] hover:border-stone-400/60 dark:border-white/[0.1] dark:hover:border-white/20 focus-within:border-[#C2410C]/60 focus-within:ring-4 focus-within:ring-[#C2410C]/15 dark:focus-within:border-cyan-400/80 dark:focus-within:ring-cyan-500/15'
          }`}
        >
          {/* Leading Icon */}
          <div className="pl-4 sm:pl-5 pr-2 text-stone-500 group-focus-within:text-[#C2410C] dark:text-slate-400 dark:group-focus-within:text-cyan-400 transition-colors">
            {isMulti ? (
              <ListPlus className="w-5 h-5 text-amber-600 dark:text-indigo-400 animate-pulse" />
            ) : (
              <Link2 className="w-5 h-5" />
            )}
          </div>

          {/* Text Input / Multiline Textarea */}
          <textarea
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={isMulti ? Math.min(lines.length + 1, 4) : 1}
            placeholder="Paste a link or multiple links..."
            aria-label="Paste media link or multiple URLs"
            disabled={isLoading}
            className="w-full bg-transparent py-3.5 sm:py-4 px-2 text-sm sm:text-base text-[#1C1917] dark:text-slate-100 placeholder:text-[#8C857B] dark:placeholder:text-slate-500 focus:outline-none resize-none font-medium leading-relaxed"
          />

          {/* Action buttons inside bar */}
          <div className="flex items-center gap-2 pr-3">
            {value.trim() && !isLoading && (
              <button
                type="button"
                onClick={() => setValue('')}
                aria-label="Clear input bar"
                className="p-1.5 rounded-full text-stone-400 hover:text-stone-700 hover:bg-stone-200/60 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-white/10 transition-colors focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none"
                title="Clear"
              >
                <X className="w-4 h-4" />
              </button>
            )}

            {!value.trim() && !isLoading && (
              <motion.button
                type="button"
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.96 }}
                onClick={handlePasteClipboard}
                aria-label="Paste URL from clipboard"
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-800 dark:text-slate-200 bg-[#FAF8F4] hover:bg-[#F5F1E8] dark:bg-white/[0.08] dark:hover:bg-white/[0.15] rounded-xl border border-[#DDD7CB] dark:border-white/[0.1] transition-all shadow-sm focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none"
                title="Paste from Clipboard"
              >
                <ClipboardPaste className="w-3.5 h-3.5 text-amber-600 dark:text-cyan-400" />
                <span>Paste</span>
              </motion.button>
            )}

            <button
              type="submit"
              disabled={!value.trim() || isLoading}
              aria-label="Fetch media details"
              className={`p-2 sm:p-2.5 rounded-xl sm:rounded-2xl transition-all shadow-md focus-visible:ring-2 focus-visible:ring-amber-500 dark:focus-visible:ring-cyan-400 focus-visible:outline-none ${
                value.trim() && !isLoading
                  ? 'bg-gradient-to-r from-[#D97706] to-[#C2410C] hover:from-amber-600 hover:to-orange-700 dark:from-cyan-600 dark:via-blue-600 dark:to-indigo-600 dark:hover:from-cyan-500 dark:hover:to-indigo-500 text-white shadow-orange-950/20 dark:shadow-cyan-500/30 active:scale-95'
                  : 'text-stone-400 dark:text-slate-600 cursor-not-allowed bg-stone-200/50 dark:bg-white/[0.03]'
              }`}
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 animate-spin text-amber-600 dark:text-cyan-400" />
              ) : (
                <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5" />
              )}
            </button>
          </div>
        </div>

        {/* Multi-link badge indicator */}
        <AnimatePresence>
          {isMulti && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="absolute -bottom-6 left-4 flex items-center gap-1.5 text-xs text-indigo-400 font-semibold"
            >
              <span>Batch Queue Ready: {lines.length} media links detected</span>
            </motion.div>
          )}
        </AnimatePresence>
      </form>
    </div>
  )
}
