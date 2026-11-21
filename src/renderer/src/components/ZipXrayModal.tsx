import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { Archive, Download, X, Search, FileText, CheckCircle2, AlertCircle } from 'lucide-react'
import { RemoteZipInspection, ZipFileEntry } from '../types'

interface ZipXrayModalProps {
  isOpen: boolean
  onClose: () => void
}

export const ZipXrayModal: React.FC<ZipXrayModalProps> = ({ isOpen, onClose }) => {
  const [zipUrl, setZipUrl] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [inspection, setInspection] = useState<RemoteZipInspection | null>(null)
  const [searchFilter, setSearchFilter] = useState('')
  const [extractingFile, setExtractingFile] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  if (!isOpen) return null

  const handleInspect = async () => {
    if (!zipUrl.trim()) return
    setIsLoading(true)
    setErrorMsg(null)
    try {
      const res = await window.api.inspectRemoteZip(zipUrl.trim())
      setInspection(res)
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to inspect remote zip archive.')
    } finally {
      setIsLoading(false)
    }
  }

  const handleExtractFile = async (entry: ZipFileEntry) => {
    if (!inspection) return
    setExtractingFile(entry.filename)
    try {
      const folder = (await window.api.getCategoryPaths()).base
      const savedPath = await window.api.extractRemoteZipFile(inspection.url, entry, folder)
      alert(`Extracted single file to: ${savedPath}`)
    } catch (err: any) {
      alert(`Extraction failed: ${err.message}`)
    } finally {
      setExtractingFile(null)
    }
  }

  const filteredFiles = (inspection?.files || []).filter((f) =>
    f.filename.toLowerCase().includes(searchFilter.toLowerCase())
  )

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
              <Archive className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold">Remote Archive X-Ray</h2>
              <p className="text-[11px] text-stone-500 dark:text-slate-400">
                Inspect and extract single files without downloading the entire .zip archive
              </p>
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

        {/* URL Input Bar */}
        <div className="p-4 border-b border-[#E5DFD3] dark:border-white/[0.08] flex gap-2">
          <input
            type="text"
            value={zipUrl}
            onChange={(e) => setZipUrl(e.target.value)}
            placeholder="Paste remote .zip URL (e.g. https://.../pack.zip)"
            className="flex-1 px-3.5 py-2 rounded-xl bg-[#FAF8F4] dark:bg-white/[0.04] border border-[#DDD7CB] dark:border-white/10 text-xs font-mono outline-none"
          />
          <button
            type="button"
            disabled={isLoading || !zipUrl.trim()}
            onClick={handleInspect}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 dark:bg-cyan-500 dark:hover:bg-cyan-400 text-white dark:text-black font-bold text-xs shadow-md transition-all disabled:opacity-50"
          >
            {isLoading ? 'Scanning Tail...' : 'X-Ray ZIP'}
          </button>
        </div>

        {errorMsg && (
          <div className="mx-6 mt-3 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Results Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-3">
          {inspection ? (
            <>
              {/* Archive Stats */}
              <div className="flex items-center justify-between text-xs font-mono text-stone-600 dark:text-slate-400 pb-2 border-b border-[#E5DFD3] dark:border-white/[0.08]">
                <span>
                  Total Files: <strong>{inspection.totalFiles}</strong>
                </span>
                <span>
                  Uncompressed Size: <strong>{inspection.totalUncompressedSizeFormatted}</strong>
                </span>
              </div>

              {/* Filter */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-stone-400" />
                <input
                  type="text"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Filter files in archive..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#FAF8F4] dark:bg-white/[0.03] border border-[#DDD7CB] dark:border-white/10 text-xs outline-none"
                />
              </div>

              {/* Files List */}
              <div className="space-y-1.5 max-h-[340px] overflow-y-auto">
                {filteredFiles.map((f, i) => (
                  <div
                    key={i}
                    className="p-2.5 rounded-xl bg-[#FAF8F4] dark:bg-white/[0.03] border border-[#DDD7CB] dark:border-white/10 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-amber-600 dark:text-cyan-400 flex-shrink-0" />
                      <span className="font-mono truncate">{f.filename}</span>
                    </div>

                    <div className="flex items-center gap-3 flex-shrink-0">
                      <span className="text-[11px] font-mono text-stone-500 dark:text-slate-400">
                        {f.uncompressedSizeFormatted}
                      </span>
                      <button
                        type="button"
                        disabled={extractingFile === f.filename}
                        onClick={() => handleExtractFile(f)}
                        className="px-2.5 py-1 rounded-lg bg-amber-600 dark:bg-cyan-500 text-white dark:text-black font-semibold text-[11px] shadow-sm hover:opacity-90 transition-opacity disabled:opacity-50"
                      >
                        {extractingFile === f.filename ? 'Extracting...' : 'Extract'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="py-16 text-center text-xs text-stone-400 dark:text-slate-500 flex flex-col items-center gap-2">
              <Archive className="w-8 h-8 opacity-40" />
              <span>Paste a remote .zip link to inspect its Central Directory without downloading the file.</span>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  )
}
