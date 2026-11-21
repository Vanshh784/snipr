import { contextBridge, ipcRenderer } from 'electron'
import {
  DownloadRequest,
  DownloadProgress,
  AppSettings,
  MediaMetadata,
  TranscriptResult,
  DownloadMode,
  BrowserCookieType,
  DownloadHistoryItem,
  EngineUpdateStatus,
  VaultItem,
  WhisperStatus,
  WhisperModelSize,
  FileDownloadItem,
  FileDownloadRequest,
  DetectedBrowser,
  TorrentFileItem,
  PageScrapePayload,
  ProjectDestination,
  DownloadJob,
  VideoQuality,
  DetectedStyleframe,
  ScheduleSettings,
  SmartRule,
  SmartRuleLogEntry,
  RemoteZipInspection,
  ZipFileEntry,
  AspectRatio
} from '../shared/types'

export interface CategoryPaths {
  base: string
  video: string
  audio: string
  transcripts: string
  styleframes: string
}

export interface IElectronAPI {
  // Platform
  platform: NodeJS.Platform

  // Window controls
  minimize: () => Promise<void>
  maximize: () => Promise<boolean>
  close: () => Promise<void>
  isMaximized: () => Promise<boolean>
  setTitleBarOverlay: (overlay: { color?: string; symbolColor?: string; height?: number }) => Promise<boolean>
  onMaximizeChange: (callback: (isMax: boolean) => void) => () => void

  // System & Dialogs
  readClipboard: () => Promise<string>
  chooseFolder: (defaultPath?: string) => Promise<string | null>
  openFile: (path: string) => Promise<void>
  showInFolder: (path: string) => Promise<void>
  startDrag: (filePath: string, thumbnail?: string) => void
  openDownloadsFolder: (category?: DownloadMode) => Promise<void>
  getCategoryPaths: () => Promise<CategoryPaths>
  getSettings: () => Promise<AppSettings>
  setSettings: (settings: Partial<AppSettings>) => Promise<AppSettings>
  onSettingsChanged: (callback: (settings: Partial<AppSettings>) => void) => () => void

  // Zoom control
  setZoom: (factor: number) => Promise<number>
  getZoom: () => Promise<number>

  // History
  getHistory: () => Promise<DownloadHistoryItem[]>
  removeHistoryItem: (id: string) => Promise<DownloadHistoryItem[]>
  clearHistory: () => Promise<DownloadHistoryItem[]>

  // Visual Asset Vault (Swipe File)
  getVault: () => Promise<VaultItem[]>
  addVaultItem: (item: VaultItem) => Promise<VaultItem>
  updateVaultItem: (id: string, updates: Partial<VaultItem>) => Promise<VaultItem | null>
  removeVaultItem: (id: string) => Promise<boolean>
  addVaultTag: (id: string, tag: string) => Promise<VaultItem | null>
  removeVaultTag: (id: string, tag: string) => Promise<VaultItem | null>

  // Local Whisper AI
  getWhisperStatus: () => Promise<WhisperStatus>
  downloadWhisper: (modelSize: WhisperModelSize) => Promise<boolean>
  installWhisper: (modelSize: WhisperModelSize) => Promise<boolean>
  deleteWhisper: () => Promise<boolean>
  uninstallWhisper: () => Promise<boolean>
  transcribeWhisper: (sourceUrlOrPath: string, title?: string, modelSize?: WhisperModelSize) => Promise<TranscriptResult>
  onWhisperStatusUpdate: (callback: (status: WhisperStatus) => void) => () => void

  // Frame Grabber
  grabFrame: (
    videoPathOrUrl: string,
    timestampSeconds: number,
    title?: string,
    destination?: ProjectDestination,
    canvasFallbackDataUrl?: string
  ) => Promise<{ filePath: string; filename: string; previewUrl?: string; dataUrl?: string; aspectRatio?: AspectRatio; width?: number; height?: number } | null>

  // Engine
  getEngineVersion: () => Promise<string>
  updateEngine: () => Promise<{ success: boolean; version: string; message: string }>
  onEngineUpdateStatus: (callback: (status: EngineUpdateStatus) => void) => () => void

  // Media
  fetchMetadata: (url: string, cookiesBrowser?: BrowserCookieType) => Promise<MediaMetadata>
  startDownload: (req: DownloadRequest) => Promise<void>
  cancelDownload: (itemId: string) => Promise<boolean>
  makeNleReady: (filePath: string) => Promise<{ success: boolean; filePath?: string; error?: string }>
  onDownloadProgress: (callback: (prog: DownloadProgress) => void) => () => void

  // Transcript
  fetchTranscript: (url: string, title?: string, cookiesBrowser?: BrowserCookieType) => Promise<TranscriptResult>
  saveTranscript: (payload: { defaultFilename: string; text: string; title?: string; sourceUrl?: string }) => Promise<string | null>
  quickSaveTranscript: (payload: { filename: string; text: string; title?: string; sourceUrl?: string }) => Promise<string>

  // Quick Grab Shortcut
  onQuickGrab: (callback: (url: string) => void) => () => void

  // 16x Multi-Segment Files (aria2)
  getFiles: () => Promise<FileDownloadItem[]>
  addFileDownload: (req: FileDownloadRequest) => Promise<FileDownloadItem>
  pauseFileDownload: (id: string) => Promise<boolean>
  resumeFileDownload: (id: string) => Promise<boolean>
  cancelFileDownload: (id: string, deleteFile?: boolean) => Promise<boolean>
  refreshFileDownloadUrl: (id: string, newUrl: string) => Promise<boolean>
  clearCompletedFiles: () => Promise<FileDownloadItem[]>
  addDownloadMirror: (id: string, mirrorUrl: string) => Promise<boolean>
  getTorrentFiles: (id: string) => Promise<TorrentFileItem[]>
  selectTorrentFiles: (id: string, selectedIndices: number[]) => Promise<boolean>
  addTorrentFile: (torrentData: string, filename?: string) => Promise<FileDownloadItem>
  pickTorrentFile: () => Promise<FileDownloadItem | null>
  onFilesUpdated: (callback: (items: FileDownloadItem[]) => void) => () => void
  onAddMagnet: (callback: (magnetUrl: string) => void) => () => void

  // Browsers & Extension Installer
  detectBrowsers: () => Promise<DetectedBrowser[]>
  installExtensionForBrowser: (browserId: string) => Promise<{ success: boolean; extensionPath: string; message: string }>
  getExtensionPath: () => Promise<string>

  // Standalone IDM-Style Download Progress Popup
  getDownloadJob: (jobId: string) => Promise<DownloadJob | null>
  changePopupQuality: (jobId: string, quality: VideoQuality) => Promise<boolean>
  pauseDownloadJob: (jobId: string) => Promise<boolean>
  resumeDownloadJob: (jobId: string) => Promise<boolean>
  cancelDownloadJob: (jobId: string) => Promise<boolean>
  closeDownloadJob: (jobId: string) => Promise<boolean>
  minimizeDownloadJob: (jobId: string) => Promise<boolean>
  maximizeDownloadJob: (jobId: string) => Promise<boolean>
  onDownloadJobUpdate: (callback: (job: DownloadJob) => void) => () => void
  openExternal: (url: string) => Promise<boolean>

  // Real-Time History & Vault Events
  onHistoryUpdated: (callback: (items: DownloadHistoryItem[]) => void) => () => void
  onVaultUpdated: (callback: (items: VaultItem[]) => void) => () => void
  onLibraryUpdated?: (callback: () => void) => () => void

  // Studio Stream, Styleframes & AI
  getStreamUrl: (url: string) => Promise<string>
  saveSelectedStyleframes: (
    frames: { path: string; timestamp: number }[],
    destinationFolder: string,
    title?: string,
    saveToVault?: boolean
  ) => Promise<string[]>
  searchVaultVisual: (query: string) => Promise<string[]>

  // Speed Limiter & Gaming Auto-Throttle
  setSpeedLimit: (mbps: number) => Promise<boolean>
  getSpeedLimit: () => Promise<number>
  toggleAutoThrottle: (enabled: boolean) => Promise<boolean>

  // Scheduler & Auto Sleep / Shutdown
  getScheduler: () => Promise<ScheduleSettings>
  setScheduler: (settings: Partial<ScheduleSettings>) => Promise<ScheduleSettings>
  abortShutdown: () => Promise<boolean>
  onShutdownWarning: (callback: (payload: { timeoutSeconds: number }) => void) => () => void

  // Smart Rules Automation Engine
  getSmartRules: () => Promise<SmartRule[]>
  setSmartRules: (rules: SmartRule[]) => Promise<SmartRule[]>
  getSmartRuleLogs: () => Promise<SmartRuleLogEntry[]>

  // Remote Archive X-Ray
  inspectRemoteZip: (url: string, headers?: any) => Promise<RemoteZipInspection>
  extractRemoteZipFile: (url: string, entry: ZipFileEntry, outputDir: string, headers?: any) => Promise<string>

  // Standalone IDM-Style Download Progress Popup
  getAllDownloadJobs: () => Promise<DownloadJob[]>
  changeDownloadDestination: (jobId: string, newFolder: string) => Promise<boolean>

  // Bridge Companion Events
  onBridgeSnip: (callback: (payload: { url: string; title: string; headers?: any }) => void) => () => void
  onBridgeDownloadFile: (callback: (payload: { id: string; filename: string; url: string; fileSizeFormatted?: string }) => void) => () => void
  onBridgePageAssets: (callback: (payload: PageScrapePayload) => void) => () => void
}

const api: IElectronAPI = {
  platform: process.platform,

  minimize: () => ipcRenderer.invoke('window:minimize'),
  maximize: () => ipcRenderer.invoke('window:maximize'),
  close: () => ipcRenderer.invoke('window:close'),
  isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  setTitleBarOverlay: (overlay) => ipcRenderer.invoke('window:setTitleBarOverlay', overlay),
  onMaximizeChange: (callback) => {
    const handler = (_: any, isMax: boolean) => callback(isMax)
    ipcRenderer.on('app:maximizeChange', handler)
    return () => ipcRenderer.removeListener('app:maximizeChange', handler)
  },

  readClipboard: () => ipcRenderer.invoke('clipboard:read'),
  chooseFolder: (defaultPath) => ipcRenderer.invoke('dialog:chooseFolder', defaultPath),
  openFile: (path) => ipcRenderer.invoke('shell:openFile', path),
  showInFolder: (path) => ipcRenderer.invoke('shell:showInFolder', path),
  startDrag: (filePath, thumbnail) => ipcRenderer.send('drag:start', filePath, thumbnail),
  openDownloadsFolder: (category) => ipcRenderer.invoke('settings:openDownloadsFolder', category),
  getCategoryPaths: () => ipcRenderer.invoke('settings:getCategoryPaths'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (settings) => ipcRenderer.invoke('settings:set', settings),
  onSettingsChanged: (callback) => {
    const handler = (_: any, s: Partial<AppSettings>) => callback(s)
    ipcRenderer.on('settings:changed', handler)
    return () => ipcRenderer.removeListener('settings:changed', handler)
  },

  setZoom: (factor) => ipcRenderer.invoke('zoom:set', factor),
  getZoom: () => ipcRenderer.invoke('zoom:get'),

  getHistory: () => ipcRenderer.invoke('history:get'),
  removeHistoryItem: (id) => ipcRenderer.invoke('history:remove', id),
  clearHistory: () => ipcRenderer.invoke('history:clear'),

  // Vault
  getVault: () => ipcRenderer.invoke('vault:get'),
  addVaultItem: (item) => ipcRenderer.invoke('vault:add', item),
  updateVaultItem: (id, updates) => ipcRenderer.invoke('vault:update', id, updates),
  removeVaultItem: (id) => ipcRenderer.invoke('vault:remove', id),
  addVaultTag: (id, tag) => ipcRenderer.invoke('vault:addTag', id, tag),
  removeVaultTag: (id, tag) => ipcRenderer.invoke('vault:removeTag', id, tag),

  // Whisper
  getWhisperStatus: () => ipcRenderer.invoke('whisper:getStatus'),
  downloadWhisper: (modelSize) => ipcRenderer.invoke('whisper:download', modelSize),
  installWhisper: (modelSize) => ipcRenderer.invoke('whisper:install', modelSize),
  deleteWhisper: () => ipcRenderer.invoke('whisper:delete'),
  uninstallWhisper: () => ipcRenderer.invoke('whisper:uninstall'),
  transcribeWhisper: (sourceUrlOrPath, title, modelSize) =>
    ipcRenderer.invoke('whisper:transcribe', sourceUrlOrPath, title, modelSize),
  onWhisperStatusUpdate: (callback) => {
    const handler = (_: any, status: WhisperStatus) => callback(status)
    ipcRenderer.on('whisper:statusUpdate', handler)
    return () => ipcRenderer.removeListener('whisper:statusUpdate', handler)
  },

  // Frame Grab
  grabFrame: (videoPathOrUrl, timestampSeconds, title, destination, canvasFallbackDataUrl) =>
    ipcRenderer.invoke('frame:grab', videoPathOrUrl, timestampSeconds, title, destination, canvasFallbackDataUrl),

  // Engine
  getEngineVersion: () => ipcRenderer.invoke('engine:getVersion'),
  updateEngine: () => ipcRenderer.invoke('engine:update'),
  onEngineUpdateStatus: (callback) => {
    const handler = (_: any, status: EngineUpdateStatus) => callback(status)
    ipcRenderer.on('engine:updateStatus', handler)
    return () => ipcRenderer.removeListener('engine:updateStatus', handler)
  },

  fetchMetadata: (url, cookiesBrowser) => ipcRenderer.invoke('media:fetchMetadata', url, cookiesBrowser),
  startDownload: (req) => ipcRenderer.invoke('media:startDownload', req),
  cancelDownload: (itemId) => ipcRenderer.invoke('media:cancelDownload', itemId),
  makeNleReady: (filePath) => ipcRenderer.invoke('media:makeNleReady', filePath),
  onDownloadProgress: (callback) => {
    const handler = (_: any, prog: DownloadProgress) => callback(prog)
    ipcRenderer.on('media:downloadProgress', handler)
    return () => ipcRenderer.removeListener('media:downloadProgress', handler)
  },

  fetchTranscript: (url, title, cookiesBrowser) => ipcRenderer.invoke('transcript:fetch', url, title, cookiesBrowser),
  saveTranscript: (payload) => ipcRenderer.invoke('transcript:save', payload),
  quickSaveTranscript: (payload) => ipcRenderer.invoke('transcript:quickSave', payload),

  onQuickGrab: (callback) => {
    const handler = (_: any, url: string) => callback(url)
    ipcRenderer.on('app:quickGrab', handler)
    return () => ipcRenderer.removeListener('app:quickGrab', handler)
  },

  // 16x Multi-Segment Files (aria2)
  getFiles: () => ipcRenderer.invoke('files:get'),
  addFileDownload: (req) => ipcRenderer.invoke('files:add', req),
  pauseFileDownload: (id) => ipcRenderer.invoke('files:pause', id),
  resumeFileDownload: (id) => ipcRenderer.invoke('files:resume', id),
  cancelFileDownload: (id, deleteFile) => ipcRenderer.invoke('files:cancel', id, deleteFile),
  refreshFileDownloadUrl: (id, newUrl) => ipcRenderer.invoke('files:refreshUrl', id, newUrl),
  clearCompletedFiles: () => ipcRenderer.invoke('files:clearCompleted'),
  addDownloadMirror: (id, mirrorUrl) => ipcRenderer.invoke('files:addMirror', id, mirrorUrl),
  getTorrentFiles: (id) => ipcRenderer.invoke('files:getTorrentFiles', id),
  selectTorrentFiles: (id, selectedIndices) => ipcRenderer.invoke('files:selectTorrentFiles', id, selectedIndices),
  addTorrentFile: (torrentData, filename) => ipcRenderer.invoke('files:addTorrentFile', torrentData, filename),
  pickTorrentFile: () => ipcRenderer.invoke('files:pickTorrentFile'),
  onFilesUpdated: (callback) => {
    const handler = (_: any, items: FileDownloadItem[]) => callback(items)
    ipcRenderer.on('files:updated', handler)
    return () => ipcRenderer.removeListener('files:updated', handler)
  },
  onAddMagnet: (callback) => {
    const handler = (_: any, url: string) => callback(url)
    ipcRenderer.on('files:addMagnet', handler)
    return () => ipcRenderer.removeListener('files:addMagnet', handler)
  },

  // Browsers & Extension Installer
  detectBrowsers: () => ipcRenderer.invoke('browsers:detect'),
  installExtensionForBrowser: (browserId) => ipcRenderer.invoke('browsers:installExtension', browserId),
  getExtensionPath: () => ipcRenderer.invoke('browsers:getExtensionPath'),

  // Standalone IDM-Style Download Progress Popup
  getDownloadJob: (jobId: string) => ipcRenderer.invoke('download-popup:getJob', jobId),
  getAllDownloadJobs: () => ipcRenderer.invoke('download-popup:getAllJobs'),
  changeDownloadDestination: (jobId: string, newFolder: string) =>
    ipcRenderer.invoke('download-popup:changeDestination', jobId, newFolder),
  changePopupQuality: (jobId: string, quality: VideoQuality) =>
    ipcRenderer.invoke('download-popup:changeQuality', jobId, quality),
  pauseDownloadJob: (jobId: string) => ipcRenderer.invoke('download-popup:pause', jobId),
  resumeDownloadJob: (jobId: string) => ipcRenderer.invoke('download-popup:resume', jobId),
  cancelDownloadJob: (jobId: string) => ipcRenderer.invoke('download-popup:cancel', jobId),
  closeDownloadJob: (jobId: string) => ipcRenderer.invoke('download-popup:close', jobId),
  minimizeDownloadJob: (jobId: string) => ipcRenderer.invoke('download-popup:minimize', jobId),
  maximizeDownloadJob: (jobId: string) => ipcRenderer.invoke('download-popup:maximize', jobId),
  openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url),
  onDownloadJobUpdate: (callback: (job: DownloadJob) => void) => {
    const handler = (_: any, job: DownloadJob) => callback(job)
    ipcRenderer.on('download-popup:update', handler)
    return () => ipcRenderer.removeListener('download-popup:update', handler)
  },

  // Studio Stream, Styleframes & AI
  getStreamUrl: (url: string) => ipcRenderer.invoke('media:getStreamUrl', url),
  saveSelectedStyleframes: (frames, destinationFolder, title, saveToVault) =>
    ipcRenderer.invoke('media:saveSelectedStyleframes', frames, destinationFolder, title, saveToVault),
  searchVaultVisual: (query) => ipcRenderer.invoke('vault:searchVisual', query),

  // Speed Limiter & Gaming Auto-Throttle
  setSpeedLimit: (mbps: number) => ipcRenderer.invoke('speedLimit:set', mbps),
  getSpeedLimit: () => ipcRenderer.invoke('speedLimit:get'),
  toggleAutoThrottle: (enabled: boolean) => ipcRenderer.invoke('speedLimit:toggleAutoThrottle', enabled),

  // Scheduler & Auto Sleep / Shutdown
  getScheduler: () => ipcRenderer.invoke('scheduler:get'),
  setScheduler: (settings) => ipcRenderer.invoke('scheduler:set', settings),
  abortShutdown: () => ipcRenderer.invoke('scheduler:abortShutdown'),
  onShutdownWarning: (callback) => {
    const handler = (_: any, payload: { timeoutSeconds: number }) => callback(payload)
    ipcRenderer.on('scheduler:shutdown-warning', handler)
    return () => ipcRenderer.removeListener('scheduler:shutdown-warning', handler)
  },

  // Smart Rules Automation Engine
  getSmartRules: () => ipcRenderer.invoke('smartRules:get'),
  setSmartRules: (rules) => ipcRenderer.invoke('smartRules:set', rules),
  getSmartRuleLogs: () => ipcRenderer.invoke('smartRules:getLogs'),

  // Remote Archive X-Ray
  inspectRemoteZip: (url, headers) => ipcRenderer.invoke('zipXray:inspect', url, headers),
  extractRemoteZipFile: (url, entry, outputDir, headers) =>
    ipcRenderer.invoke('zipXray:extract', url, entry, outputDir, headers),

  // Real-Time History & Vault Events
  onHistoryUpdated: (callback) => {
    const handler = (_: any, items: DownloadHistoryItem[]) => callback(items)
    ipcRenderer.on('history:updated', handler)
    return () => ipcRenderer.removeListener('history:updated', handler)
  },
  onVaultUpdated: (callback) => {
    const handler = (_: any, items: VaultItem[]) => callback(items)
    ipcRenderer.on('vault:updated', handler)
    return () => ipcRenderer.removeListener('vault:updated', handler)
  },
  onLibraryUpdated: (callback) => {
    const handler = () => callback()
    ipcRenderer.on('library:updated', handler)
    return () => ipcRenderer.removeListener('library:updated', handler)
  },

  // Bridge Companion Events
  onBridgeSnip: (callback) => {
    const handler = (_: any, payload: any) => callback(payload)
    ipcRenderer.on('bridge:snip', handler)
    return () => ipcRenderer.removeListener('bridge:snip', handler)
  },
  onBridgeDownloadFile: (callback) => {
    const handler = (_: any, payload: any) => callback(payload)
    ipcRenderer.on('bridge:downloadFile', handler)
    return () => ipcRenderer.removeListener('bridge:downloadFile', handler)
  },
  onBridgePageAssets: (callback) => {
    const handler = (_: any, payload: PageScrapePayload) => callback(payload)
    ipcRenderer.on('bridge:pageAssets', handler)
    return () => ipcRenderer.removeListener('bridge:pageAssets', handler)
  }
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore
  window.api = api
}
