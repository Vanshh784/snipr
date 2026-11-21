import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Clock, Moon, Power, X, ShieldAlert, AlertTriangle } from 'lucide-react'
import { ScheduleSettings } from '../types'

interface SchedulerModalProps {
  isOpen: boolean
  onClose: () => void
}

export const SchedulerModal: React.FC<SchedulerModalProps> = ({ isOpen, onClose }) => {
  const [settings, setSettings] = useState<ScheduleSettings>({
    enabled: false,
    startTime: '01:00',
    stopTime: '06:30',
    onFinishAction: 'none'
  })

  // Shutdown warning dialog state
  const [shutdownCountdown, setShutdownCountdown] = useState<number | null>(null)

  useEffect(() => {
    window.api.getScheduler().then((s) => {
      if (s) setSettings(s)
    })

    const unsub = window.api.onShutdownWarning((payload) => {
      setShutdownCountdown(payload.timeoutSeconds || 30)
    })

    return () => {
      unsub?.()
    }
  }, [])

  useEffect(() => {
    if (shutdownCountdown === null || shutdownCountdown <= 0) return
    const timer = setInterval(() => {
      setShutdownCountdown((prev) => (prev && prev > 1 ? prev - 1 : 0))
    }, 1000)
    return () => clearInterval(timer)
  }, [shutdownCountdown])

  const handleToggleEnabled = async (val: boolean) => {
    const next = { ...settings, enabled: val }
    setSettings(next)
    await window.api.setScheduler(next)
  }

  const handleTimeChange = async (key: 'startTime' | 'stopTime', val: string) => {
    const next = { ...settings, [key]: val }
    setSettings(next)
    await window.api.setScheduler(next)
  }

  const handleActionChange = async (act: 'none' | 'sleep' | 'shutdown') => {
    const next = { ...settings, onFinishAction: act }
    setSettings(next)
    await window.api.setScheduler(next)
  }

  const handleAbortShutdown = async () => {
    await window.api.abortShutdown()
    setShutdownCountdown(null)
  }

  return (
    <>
      {/* Configuration Modal */}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="w-full max-w-md rounded-3xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-2xl p-6 text-stone-900 dark:text-slate-100 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#E5DFD3] dark:border-white/[0.08]">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-600 dark:bg-cyan-500/20 dark:text-cyan-400 flex items-center justify-center">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold">Download Scheduler</h2>
                  <p className="text-[11px] text-stone-500 dark:text-slate-400">Automate night downloads & power states</p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-stone-400 hover:text-stone-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Enable Schedule Toggle */}
            <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#FAF8F4] dark:bg-white/[0.03] border border-[#DDD7CB] dark:border-white/10">
              <span className="text-xs font-bold">Enable Active Schedule Window</span>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.enabled}
                  onChange={(e) => handleToggleEnabled(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-stone-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all dark:bg-white/20 peer-checked:bg-amber-600 dark:peer-checked:bg-cyan-500" />
              </label>
            </div>

            {/* Time Window */}
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1 text-xs">
                <label className="text-[10.5px] uppercase font-semibold text-stone-500 dark:text-slate-400">
                  Start Time
                </label>
                <input
                  type="time"
                  value={settings.startTime}
                  onChange={(e) => handleTimeChange('startTime', e.target.value)}
                  className="px-3 py-2 rounded-xl bg-[#FAF8F4] dark:bg-white/[0.04] border border-[#DDD7CB] dark:border-white/10 font-mono text-xs font-bold outline-none"
                />
              </div>

              <div className="flex flex-col gap-1 text-xs">
                <label className="text-[10.5px] uppercase font-semibold text-stone-500 dark:text-slate-400">
                  Stop Time
                </label>
                <input
                  type="time"
                  value={settings.stopTime}
                  onChange={(e) => handleTimeChange('stopTime', e.target.value)}
                  className="px-3 py-2 rounded-xl bg-[#FAF8F4] dark:bg-white/[0.04] border border-[#DDD7CB] dark:border-white/10 font-mono text-xs font-bold outline-none"
                />
              </div>
            </div>

            {/* On-Finish Action */}
            <div className="flex flex-col gap-2 pt-2 border-t border-[#E5DFD3] dark:border-white/[0.08] text-xs">
              <span className="text-[10.5px] uppercase font-semibold text-stone-500 dark:text-slate-400">
                When All Queues Finish
              </span>

              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'none', label: 'Do Nothing', icon: Clock },
                  { id: 'sleep', label: 'Sleep PC', icon: Moon },
                  { id: 'shutdown', label: 'Shut Down PC', icon: Power }
                ].map((act) => {
                  const Icon = act.icon
                  const isSelected = settings.onFinishAction === act.id
                  return (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => handleActionChange(act.id as any)}
                      className={`p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition-all ${
                        isSelected
                          ? 'bg-amber-600 text-white dark:bg-cyan-500 dark:text-black font-bold border-transparent shadow-sm'
                          : 'bg-[#FAF8F4] dark:bg-white/[0.03] border-[#DDD7CB] dark:border-white/10 text-stone-600 dark:text-slate-300 hover:bg-stone-200'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span className="text-[10px] leading-tight text-center">{act.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {/* 30-Second Abortable Shutdown Warning Modal */}
      <AnimatePresence>
        {shutdownCountdown !== null && shutdownCountdown > 0 && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-sm rounded-3xl bg-red-950/90 border border-red-500/50 p-6 text-white text-center flex flex-col items-center gap-4 shadow-2xl"
            >
              <div className="w-12 h-12 rounded-2xl bg-red-500/20 text-red-400 flex items-center justify-center animate-bounce">
                <AlertTriangle className="w-6 h-6" />
              </div>

              <div>
                <h3 className="text-base font-bold">Automatic Shutdown in Progress</h3>
                <p className="text-xs text-red-200 mt-1">
                  All active Snipr queues have completed. Your PC will shut down in:
                </p>
                <div className="text-4xl font-extrabold font-mono text-red-400 my-2">{shutdownCountdown}s</div>
              </div>

              <button
                type="button"
                onClick={handleAbortShutdown}
                className="w-full py-2.5 rounded-xl bg-white text-red-950 font-bold text-xs hover:bg-red-100 transition-colors shadow-lg active:scale-95"
              >
                Abort Shutdown
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  )
}
