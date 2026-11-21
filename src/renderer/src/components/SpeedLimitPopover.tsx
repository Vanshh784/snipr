import React, { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Gauge, Gamepad2, ChevronDown, Check, Zap } from 'lucide-react'

interface SpeedLimitPopoverProps {
  onSpeedChanged?: (mbps: number) => void
}

export const SpeedLimitPopover: React.FC<SpeedLimitPopoverProps> = ({ onSpeedChanged }) => {
  const [isOpen, setIsOpen] = useState(false)
  const [enabled, setEnabled] = useState(false)
  const [limitMBps, setLimitMBps] = useState<number>(5)
  const [autoThrottle, setAutoThrottle] = useState(false)
  const popoverRef = useRef<HTMLDivElement>(null)

  // Load initial settings
  useEffect(() => {
    window.api.getSettings().then((s) => {
      if (s) {
        setEnabled(s.speedLimitEnabled ?? false)
        setLimitMBps(s.speedLimitMBps || 5)
        setAutoThrottle(s.gamingAutoThrottleEnabled ?? false)
      }
    })
  }, [])

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [isOpen])

  const handleToggleLimiter = async (val: boolean) => {
    setEnabled(val)
    const effectiveSpeed = val ? limitMBps : 0
    await window.api.setSpeedLimit(effectiveSpeed)
    onSpeedChanged?.(effectiveSpeed)
  }

  const handleSelectPreset = async (val: number) => {
    setLimitMBps(val)
    if (enabled) {
      await window.api.setSpeedLimit(val)
      onSpeedChanged?.(val)
    }
  }

  const handleToggleAutoThrottle = async (val: boolean) => {
    setAutoThrottle(val)
    await window.api.toggleAutoThrottle(val)
  }

  return (
    <div className="relative" ref={popoverRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        title="Speed Limit & Gaming Auto-Throttle"
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono transition-all border shadow-sm ${
          enabled
            ? 'bg-amber-500/15 border-amber-600/40 text-amber-900 dark:bg-cyan-500/15 dark:border-cyan-500/40 dark:text-cyan-200 font-semibold'
            : 'bg-[#EFECE4] hover:bg-[#E8E4DA] border-[#DDD7CB] text-stone-700 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:border-slate-700/80 dark:text-slate-300'
        }`}
      >
        <Gauge className="w-3 h-3 text-amber-600 dark:text-cyan-400" />
        <span>{enabled ? `${limitMBps} MB/s` : 'Unlimited'}</span>
        {autoThrottle && (
          <span title="Gaming Auto-Throttle Active">
            <Gamepad2 className="w-2.5 h-2.5 text-amber-600 dark:text-cyan-400 animate-pulse" />
          </span>
        )}
        <ChevronDown className={`w-2.5 h-2.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.96 }}
            className="absolute right-0 top-full mt-1.5 w-72 rounded-2xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-2xl p-3 z-50 flex flex-col gap-3 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#E5DFD3] dark:border-white/[0.08]">
              <div className="flex items-center gap-1.5 font-bold text-stone-900 dark:text-slate-100">
                <Gauge className="w-3.5 h-3.5 text-amber-600 dark:text-cyan-400" />
                <span>Bandwidth Limiter</span>
              </div>

              {/* Manual ON/OFF Toggle */}
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => handleToggleLimiter(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-8 h-4 bg-stone-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all dark:bg-white/20 peer-checked:bg-amber-600 dark:peer-checked:bg-cyan-500" />
              </label>
            </div>

            {/* Presets */}
            <div className="space-y-1.5">
              <span className="text-[10px] uppercase font-semibold text-stone-500 dark:text-slate-400 tracking-wider">
                Download Rate Cap
              </span>
              <div className="grid grid-cols-4 gap-1.5">
                {[1, 2, 5, 10].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => handleSelectPreset(rate)}
                    className={`py-1 rounded-lg text-center font-mono font-bold transition-all border ${
                      limitMBps === rate
                        ? 'bg-amber-600 text-white dark:bg-cyan-500 dark:text-black border-transparent shadow-sm'
                        : 'bg-[#EFECE4] dark:bg-white/[0.05] border-[#DDD7CB] dark:border-white/10 text-stone-700 dark:text-slate-300 hover:bg-stone-200'
                    }`}
                  >
                    {rate}M
                  </button>
                ))}
              </div>
            </div>

            {/* Gaming / Call Auto-Throttle */}
            <div className="pt-2 border-t border-[#E5DFD3] dark:border-white/[0.08] flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 font-bold text-stone-900 dark:text-slate-100">
                  <Gamepad2 className="w-3.5 h-3.5 text-amber-600 dark:text-cyan-400" />
                  <span>Gaming / Call Throttle</span>
                </div>

                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoThrottle}
                    onChange={(e) => handleToggleAutoThrottle(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-8 h-4 bg-stone-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all dark:bg-white/20 peer-checked:bg-amber-600 dark:peer-checked:bg-cyan-500" />
                </label>
              </div>

              <p className="text-[10px] text-stone-500 dark:text-slate-400 leading-snug">
                Automatically throttles background downloads to 20% while Discord, Zoom, Steam, or games are running.
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
