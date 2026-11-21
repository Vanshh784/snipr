import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  X,
  Puzzle,
  ExternalLink,
  Copy,
  Check,
  FolderOpen,
  Chrome,
  Compass,
  Globe,
  ArrowRight,
  ShieldCheck,
  Sparkles
} from 'lucide-react'
import { DetectedBrowser } from '../types'

interface ExtensionModalProps {
  isOpen: boolean
  onClose: () => void
  theme: 'dark' | 'light'
}

export const ExtensionModal: React.FC<ExtensionModalProps> = ({ isOpen, onClose, theme }) => {
  const [browsers, setBrowsers] = useState<DetectedBrowser[]>([])
  const [copiedPath, setCopiedPath] = useState(false)
  const [extensionPath, setExtensionPath] = useState('')
  const [actionMessage, setActionMessage] = useState<string | null>(null)
  const [webStoreUrl, setWebStoreUrl] = useState('')
  const isMac = window.api.platform === 'darwin' || (typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac'))

  useEffect(() => {
    if (isOpen) {
      window.api.detectBrowsers().then(setBrowsers)
      window.api.getExtensionPath().then(setExtensionPath)
    }
  }, [isOpen])

  const handleCopyPath = () => {
    if (extensionPath) {
      navigator.clipboard.writeText(extensionPath)
      setCopiedPath(true)
      setTimeout(() => setCopiedPath(false), 2200)
    }
  }

  const handleInstall = async (browserId: string) => {
    const res = await window.api.installExtensionForBrowser(browserId)
    setCopiedPath(true)
    setActionMessage(res.message)
    setTimeout(() => setCopiedPath(false), 3000)
  }

  const handleOpenFolder = () => {
    if (extensionPath) {
      window.api.showInFolder(extensionPath)
    }
  }

  if (!isOpen) return null

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="relative w-full max-w-xl rounded-2xl bg-[#FFFDF9] dark:bg-[#0c0e14] border border-[#DDD7CB] dark:border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5DFD3] dark:border-white/[0.08] bg-[#FAF8F4] dark:bg-[#12151e]">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-600/10 dark:bg-cyan-500/15 border border-amber-600/20 dark:border-cyan-500/30 flex items-center justify-center text-amber-700 dark:text-cyan-400">
                <Puzzle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-stone-900 dark:text-white flex items-center gap-2">
                  <span>Snipr Browser Companion</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                    Manifest V3
                  </span>
                </h3>
                <p className="text-xs text-stone-600 dark:text-slate-400">
                  Instant video snip, network stream sniffer & IDM-style 16x multi-connection interceptor
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-500 hover:text-stone-900 dark:text-slate-400 dark:hover:text-white hover:bg-stone-200/50 dark:hover:bg-white/10 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Modal Body */}
          <div className="p-6 overflow-y-auto space-y-5">
            {/* Action Feedback Banner */}
            {actionMessage && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2"
              >
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                <span>{actionMessage}</span>
              </motion.div>
            )}

            {/* 1-Click Browser Launch Grid */}
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-slate-400 mb-2.5 flex items-center justify-between">
                <span>1-Click Install in Installed Browsers</span>
                <span className="text-[11px] font-normal lowercase">auto-detected</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {browsers.map((b) => (
                  <div
                    key={b.id}
                    className={`p-3 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                      b.installed
                        ? 'bg-[#F6F3EC] dark:bg-white/[0.04] border-[#DDD7CB] dark:border-white/[0.08] hover:border-amber-600/40 dark:hover:border-cyan-500/40'
                        : 'opacity-50 bg-stone-100 dark:bg-white/[0.02] border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-white dark:bg-slate-800 flex items-center justify-center shadow-sm text-stone-700 dark:text-slate-300">
                        {b.id === 'chrome' && <Chrome className="w-4 h-4 text-amber-600 dark:text-cyan-400" />}
                        {b.id === 'edge' && <Compass className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
                        {b.id === 'brave' && <Globe className="w-4 h-4 text-orange-600 dark:text-orange-400" />}
                        {b.id !== 'chrome' && b.id !== 'edge' && b.id !== 'brave' && (
                          <Globe className="w-4 h-4 text-stone-500 dark:text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-stone-900 dark:text-white truncate">
                          {b.name}
                        </div>
                        <div className="text-[10px] text-stone-500 dark:text-slate-400">
                          {b.installed ? 'Detected' : 'Not installed'}
                        </div>
                      </div>
                    </div>

                    {b.installed ? (
                      <button
                        type="button"
                        onClick={() => handleInstall(b.id)}
                        className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-black shadow-sm transition-all active:scale-95 flex items-center gap-1 flex-shrink-0"
                      >
                        <span>Install</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    ) : (
                      <span className="text-[11px] text-stone-400 dark:text-slate-500">Unavailable</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* 2-Step Visual Guide */}
            <div className="p-4 rounded-xl bg-[#FAF8F4] dark:bg-white/[0.03] border border-[#E5DFD3] dark:border-white/[0.06] space-y-3">
              <div className="text-xs font-bold text-stone-800 dark:text-slate-200 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-600 dark:text-cyan-400" />
                <span>How to finish installation in 5 seconds:</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-white dark:bg-slate-900/60 border border-[#DDD7CB] dark:border-white/[0.06] space-y-1">
                  <div className="font-semibold text-amber-700 dark:text-cyan-400 flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded-full bg-amber-600/15 dark:bg-cyan-500/20 text-center leading-4 text-[10px]">1</span>
                    <span>Turn on Developer Mode</span>
                  </div>
                  <p className="text-stone-600 dark:text-slate-400 text-[11px]">
                    Toggle the switch in the top-right corner of your browser's extensions page.
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-white dark:bg-slate-900/60 border border-[#DDD7CB] dark:border-white/[0.06] space-y-1">
                  <div className="font-semibold text-amber-700 dark:text-cyan-400 flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded-full bg-amber-600/15 dark:bg-cyan-500/20 text-center leading-4 text-[10px]">2</span>
                    <span>Load Unpacked & Select Folder</span>
                  </div>
                  <p className="text-stone-600 dark:text-slate-400 text-[11px]">
                    Click <strong>&quot;Load unpacked&quot;</strong> and{' '}
                    {isMac ? (
                      <>
                        select the exported folder (or press <strong>Cmd+Shift+G</strong> in the picker and <strong>Cmd+V</strong>, path is in clipboard!).
                      </>
                    ) : (
                      <>
                        press <strong>Ctrl+V</strong> (the folder path is already in your clipboard!).
                      </>
                    )}
                  </p>
                </div>
              </div>
            </div>

            {/* Manual Extension Path & Explorer/Finder Button */}
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-stone-700 dark:text-slate-300">
                Unpacked Extension Directory Path:
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={extensionPath}
                  className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-[#EFECE4] dark:bg-slate-950 border border-[#DDD7CB] dark:border-white/10 text-stone-800 dark:text-slate-300 font-mono truncate select-all focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCopyPath}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-stone-200 hover:bg-stone-300 dark:bg-white/10 dark:hover:bg-white/15 text-stone-800 dark:text-white transition-colors flex items-center gap-1.5"
                >
                  {copiedPath ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleOpenFolder}
                  title={isMac ? 'Show extension folder in Finder' : 'Show extension folder in Windows File Explorer'}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-stone-200 hover:bg-stone-300 dark:bg-white/10 dark:hover:bg-white/15 text-stone-800 dark:text-white transition-colors flex items-center gap-1.5"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{isMac ? 'Finder' : 'Explore'}</span>
                </button>
              </div>
            </div>

            {/* Chrome Web Store / Addons Option */}
            <div className="p-3 rounded-xl bg-stone-100 dark:bg-white/[0.02] border border-[#E5DFD3] dark:border-white/[0.05] flex items-center justify-between text-xs text-stone-600 dark:text-slate-400">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-stone-500 dark:text-slate-400" />
                <span>Web Store / Edge Addons store link (optional)</span>
              </div>
              <span className="text-[11px] font-mono opacity-60">Packaged Unpacked Bundle Ready</span>
            </div>
          </div>

          {/* Footer */}
          <div className="px-6 py-3.5 border-t border-[#E5DFD3] dark:border-white/[0.08] bg-[#FAF8F4] dark:bg-[#12151e] flex items-center justify-between text-xs">
            <span className="text-stone-500 dark:text-slate-400">
              Connects to Snipr Bridge on <code className="font-mono text-stone-800 dark:text-slate-200">127.0.0.1:48291</code>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg bg-stone-200 hover:bg-stone-300 dark:bg-white/10 dark:hover:bg-white/20 text-stone-900 dark:text-white font-medium transition-colors"
            >
              Done
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
