import React, { useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { CheckCircle2, FolderOpen, X, Camera, Download } from 'lucide-react'

export interface ToastData {
  id: string
  title: string
  filename: string
  filePath: string
  icon?: 'camera' | 'check' | 'download'
}

interface ToastProps {
  toast: ToastData | null
  onClose: () => void
  onShowInFolder: (filePath: string) => void
}

export const Toast: React.FC<ToastProps> = ({ toast, onClose, onShowInFolder }) => {
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => {
      onClose()
    }, 6000)
    return () => clearTimeout(timer)
  }, [toast, onClose])

  return (
    <div className="fixed bottom-5 right-5 z-50 pointer-events-none select-none">
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 15, scale: 0.95 }}
            transition={{ type: 'spring', damping: 25, stiffness: 350 }}
            className="pointer-events-auto flex items-center gap-3.5 px-4 py-3 rounded-2xl bg-[#FFFDF9] dark:bg-[#0f111a]/95 border border-[#E5DFD3] dark:border-amber-400/30 text-[#1C1917] dark:text-slate-100 shadow-2xl backdrop-blur-2xl max-w-md ring-1 ring-black/5 dark:ring-white/10"
          >
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 dark:bg-amber-500/20 text-[#C2410C] dark:text-amber-300 flex items-center justify-center flex-shrink-0 border border-amber-500/30">
              {toast.icon === 'camera' ? (
                <Camera className="w-4 h-4 text-[#C2410C] dark:text-amber-400" />
              ) : toast.icon === 'download' ? (
                <Download className="w-4 h-4 text-amber-600 dark:text-cyan-400" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              )}
            </div>

            <div className="flex-1 min-w-0 pr-1">
              <h4 className="text-xs font-bold text-[#1C1917] dark:text-white tracking-tight flex items-center gap-1.5">
                <span>{toast.title}</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/15 text-[#C2410C] dark:text-amber-300 font-mono font-medium border border-amber-500/30">
                  PNG
                </span>
              </h4>
              <p
                title={toast.filename}
                className="text-[11px] font-mono text-[#57534E] dark:text-slate-300 truncate mt-0.5"
              >
                {toast.filename}
              </p>
            </div>

            <div className="flex items-center gap-1.5 flex-shrink-0">
              <button
                type="button"
                onClick={() => onShowInFolder(toast.filePath)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#C2410C]/10 hover:bg-[#C2410C]/20 dark:bg-cyan-500/15 dark:hover:bg-cyan-500/25 border border-[#C2410C]/30 dark:border-cyan-500/30 text-[#C2410C] dark:text-cyan-300 text-xs font-semibold transition-all active:scale-95 shadow-sm"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Show in Folder</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close notification"
                className="p-1 rounded-lg text-[#8C857B] hover:text-[#1C1917] hover:bg-[#EFECE4] dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
