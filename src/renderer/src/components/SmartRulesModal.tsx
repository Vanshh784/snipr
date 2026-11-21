import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Zap, X, Plus, CheckCircle, AlertTriangle, Play, RefreshCw, Trash2, ShieldCheck, Sparkles } from 'lucide-react'
import { SmartRule, SmartRuleLogEntry } from '../types'

interface SmartRulesModalProps {
  isOpen: boolean
  onClose: () => void
}

export const SmartRulesModal: React.FC<SmartRulesModalProps> = ({ isOpen, onClose }) => {
  const [activeTab, setActiveTab] = useState<'rules' | 'activity'>('rules')
  const [rules, setRules] = useState<SmartRule[]>([])
  const [logs, setLogs] = useState<SmartRuleLogEntry[]>([])
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    setIsLoading(true)
    Promise.all([window.api.getSmartRules(), window.api.getSmartRuleLogs()])
      .then(([r, l]) => {
        setRules(r || [])
        setLogs(l || [])
      })
      .finally(() => setIsLoading(false))
  }, [isOpen])

  const handleToggleRule = async (id: string) => {
    const next = rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r))
    setRules(next)
    await window.api.setSmartRules(next)
  }

  const handleDeleteRule = async (id: string) => {
    const next = rules.filter((r) => r.id !== id)
    setRules(next)
    await window.api.setSmartRules(next)
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="w-full max-w-2xl max-h-[85vh] rounded-3xl bg-[#FFFDF9] dark:bg-[#12151e] border border-[#DDD7CB] dark:border-white/10 shadow-2xl flex flex-col overflow-hidden text-stone-900 dark:text-slate-100"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E5DFD3] dark:border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-600 dark:bg-cyan-500/20 dark:text-cyan-400 flex items-center justify-center">
              <Zap className="w-4 h-4 fill-current" />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">Smart Rules Automation Engine</h2>
              <p className="text-[11px] text-stone-500 dark:text-slate-400">
                Self-healing event orchestrator for automatic transcoding, unpack & styleframes
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-stone-400 hover:text-stone-700 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs Bar */}
        <div className="flex items-center px-6 pt-2 border-b border-[#E5DFD3] dark:border-white/[0.08] gap-4 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('rules')}
            className={`pb-2 border-b-2 transition-colors ${
              activeTab === 'rules'
                ? 'border-amber-600 dark:border-cyan-400 text-amber-700 dark:text-cyan-400'
                : 'border-transparent text-stone-500 hover:text-stone-800 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Active Recipes ({rules.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('activity')}
            className={`pb-2 border-b-2 transition-colors ${
              activeTab === 'activity'
                ? 'border-amber-600 dark:border-cyan-400 text-amber-700 dark:text-cyan-400'
                : 'border-transparent text-stone-500 hover:text-stone-800 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Execution Activity Log ({logs.length})
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-3">
          {activeTab === 'rules' ? (
            <div className="space-y-3">
              {rules.map((rule) => (
                <div
                  key={rule.id}
                  className="p-4 rounded-2xl bg-[#FAF8F4] dark:bg-white/[0.03] border border-[#DDD7CB] dark:border-white/10 flex items-center justify-between gap-4"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs">{rule.name}</span>
                      <span className="text-[9.5px] px-2 py-0.2 rounded font-mono uppercase bg-amber-500/15 text-amber-800 dark:bg-cyan-500/15 dark:text-cyan-300 border border-amber-500/30">
                        {rule.trigger}
                      </span>
                    </div>
                    {rule.description && (
                      <p className="text-[11px] text-stone-500 dark:text-slate-400 mt-1 leading-snug">
                        {rule.description}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-3 flex-shrink-0">
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={() => handleToggleRule(rule.id)}
                        className="sr-only peer"
                      />
                      <div className="w-9 h-5 bg-stone-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all dark:bg-white/20 peer-checked:bg-amber-600 dark:peer-checked:bg-cyan-500" />
                    </label>

                    <button
                      type="button"
                      onClick={() => handleDeleteRule(rule.id)}
                      className="text-stone-400 hover:text-red-500 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              {logs.length === 0 ? (
                <div className="py-12 text-center text-xs text-stone-400 dark:text-slate-500">
                  No automated actions executed yet. Rules trigger automatically upon media completion.
                </div>
              ) : (
                logs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-xl bg-[#FAF8F4] dark:bg-white/[0.03] border border-[#DDD7CB] dark:border-white/10 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      {log.status === 'success' ? (
                        <CheckCircle className="w-4 h-4 text-emerald-500 flex-shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold">{log.ruleName}</div>
                        <div className="text-[11px] text-stone-500 dark:text-slate-400 truncate">
                          {log.targetFile}
                        </div>
                        <div className="text-[10px] text-stone-400 mt-0.5">{log.message}</div>
                      </div>
                    </div>

                    <span className="text-[10px] font-mono text-stone-400 flex-shrink-0">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  )
}
