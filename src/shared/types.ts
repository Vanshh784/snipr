import { AspectRatio } from './aspectRatio'
export type { AspectRatio } from './aspectRatio'

export type DownloadMode = 'video' | 'audio' | 'transcript' | 'styleframes'

export type VideoQuality = '8k' | '4k' | '1440p' | '1080p' | '720p' | '480p' | '360p' | 'best' | 'audio'

export type BrowserCookieType = 'none' | 'chrome' | 'edge' | 'brave' | 'firefox'

export type StudioPreset = 'standard' | 'nle-ready' | 'clean-audio'

export interface StudioOptions {
  containerCodec: 'auto' | 'h264' | 'prores'
  lockCfr: 'off' | '30' | '60'
  stripAudio: boolean
  saveCoverThumbnail: boolean
  audioFormat: 'mp3' | 'wav' | 'flac' | 'm4a'
  normalizeLoudness: boolean // -14 LUFS
  removeSponsorblock: boolean
}

export interface ProjectDestination {
  folder: string
  prefix: string // e.g. "Ref_", "Broll_", "SFX_"
}

export interface Chapter {
  title: string
  start_time: number
  end_time: number
}

export interface HeatmapPoint {
  start_time: number
  end_time: number
  value: number
}

export interface FormatOption {
  quality: VideoQuality
  label: string
  height: number
  ext: string
  estimatedBytes: number
  estimatedSizeFormatted: string
  isAvailable: boolean
}

export interface MediaMetadata {
  id: string
  url: string
  title: string
  channel: string
  duration: number
  durationFormatted: string
  thumbnail: string
  heatmap: HeatmapPoint[]
  formats: FormatOption[]
  audioEstimatedBytes: number
  audioEstimatedSizeFormatted: string
  hasSubtitles: boolean
  chapters?: Chapter[]
  fps?: number
  width?: number
  height?: number
  aspectRatio?: AspectRatio
  streamUrl?: string
  currentTime?: number
  isPlaylist?: boolean
  playlistCount?: number
  playlistEntries?: MediaMetadata[]
}

export interface DownloadProgress {
  itemId: string
  percent: number
  speed?: string
  eta?: string
  downloadedSize?: string
  totalSize?: string
  status: 'downloading' | 'processing' | 'completed' | 'error'
  outputPath?: string
  styleframesDir?: string
  error?: string
}

export interface DownloadRequest {
  itemId: string
  url: string
  title: string
  mode: DownloadMode
  quality?: VideoQuality
  trimStart?: number
  trimEnd?: number
  outputDir?: string
  editorReady?: boolean
  cookiesBrowser?: BrowserCookieType
  preset?: StudioPreset
  studioOptions?: StudioOptions
  destination?: ProjectDestination
  thumbnailUrl?: string
  channel?: string
  duration?: number
  aspectRatio?: AspectRatio
  hasRetriedWithoutCookies?: boolean
  headers?: {
    referer?: string
    origin?: string
    userAgent?: string
    cookie?: string
  }
}

export interface DownloadJob {
  jobId: string
  kind?: 'video' | 'file'
  url: string
  title: string
  filename: string
  destinationFolder: string
  outputPath?: string
  status: 'starting' | 'downloading' | 'completed' | 'error' | 'cancelled' | 'paused'
  progress: number
  speed: string
  eta: string
  downloadedSize: string
  totalSize: string
  format?: string
  quality?: VideoQuality
  error?: string
  isHtmlError?: boolean
  refererUrl?: string
  isPaused?: boolean
}

export interface AppSettings {
  downloadPath: string
  theme: 'system' | 'dark' | 'light'
  globalShortcut: string
  autoPasteOnShortcut: boolean
  editorReady: boolean
  browserCookies: BrowserCookieType
  clipboardWatcher: boolean
  minimizeToTray: boolean
  soundEnabled: boolean
  zoomFactor: number
  categorizeSubfolders?: boolean
  customInterceptExts?: string[]
  activeProjectDestination?: ProjectDestination
  whisperModel?: WhisperModelSize
  speedLimitEnabled?: boolean
  speedLimitMBps?: number
  gamingAutoThrottleEnabled?: boolean
}

export interface ScheduleSettings {
  enabled: boolean
  startTime: string // "01:00"
  stopTime: string // "06:30"
  onFinishAction: 'none' | 'sleep' | 'shutdown'
}

export type SmartRuleTrigger = 'media:completed' | 'file:completed' | 'download:failed'

export interface SmartRuleCondition {
  field: 'domain' | 'aspectRatio' | 'duration' | 'fileExtension' | 'filenameKeyword'
  operator: 'equals' | 'contains' | 'greaterThan' | 'lessThan'
  value: string | number
}

export type SmartRuleActionType =
  | 'nle-transcode'
  | 'index-mobileclip'
  | 'unpack-archive'
  | 'route-folder'
  | 'tag-vault'

export interface SmartRuleAction {
  type: SmartRuleActionType
  params?: Record<string, any>
}

export interface SmartRule {
  id: string
  name: string
  description?: string
  enabled: boolean
  trigger: SmartRuleTrigger
  conditions: SmartRuleCondition[]
  actions: SmartRuleAction[]
  createdAt: number
}

export interface SmartRuleLogEntry {
  id: string
  timestamp: number
  ruleId: string
  ruleName: string
  trigger: SmartRuleTrigger
  targetFile: string
  status: 'success' | 'failed' | 'rolled-back'
  message: string
}

export interface ZipFileEntry {
  filename: string
  compressedSize: number
  uncompressedSize: number
  compressedSizeFormatted: string
  uncompressedSizeFormatted: string
  offset: number
  compressionMethod: number // 0 = stored, 8 = deflated
  isDirectory: boolean
}

export interface RemoteZipInspection {
  url: string
  totalFiles: number
  totalUncompressedBytes: number
  totalUncompressedSizeFormatted: string
  files: ZipFileEntry[]
}

export interface DetectedStyleframe {
  id: string
  path: string
  previewUrl: string
  timestamp: number
  timestampFormatted: string
  score?: number
}

export interface TranscriptResult {
  title: string
  language: string
  text: string
  srt?: string
  json?: string
  segments: {
    start: number
    end: number
    text: string
  }[]
}

export interface DownloadHistoryItem {
  id: string
  title: string
  channel: string
  thumbnail: string
  thumbnailPath?: string
  sourceUrl: string
  mode: DownloadMode | 'file' | 'archive'
  quality?: VideoQuality
  aspectRatio?: AspectRatio
  width?: number
  height?: number
  resolution?: string
  editorReady?: boolean
  outputPath: string
  styleframesDir?: string
  fileSize?: string
  duration?: number
  durationFormatted?: string
  timestamp: number
}

export interface EngineUpdateStatus {
  currentVersion: string
  isUpdating: boolean
  statusMessage: string
  updateAvailable?: boolean
  newVersion?: string
  error?: string
}

export type WhisperModelSize = 'tiny' | 'base' | 'small'

export interface WhisperStatus {
  installed: boolean
  modelsInstalled: WhisperModelSize[]
  isDownloading: boolean
  downloadProgress: number
  downloadSpeed: string
  transferredMb?: string
  totalMb?: string
  statusMessage: string
  error?: string
}

export type TranscriptSource = 'platform' | 'whisper'

export interface VaultItem {
  id: string
  title: string
  channel?: string
  sourceUrl: string
  platform: string
  filePath: string
  thumbnailPath: string
  duration: number
  durationFormatted: string
  resolution: string
  aspectRatio: AspectRatio
  width?: number
  height?: number
  type: 'video' | 'audio' | 'styleframes' | 'transcript' | 'archive' | 'file'
  styleframesDir?: string
  styleframeImages?: string[]
  tags: string[]
  transcriptText?: string
  transcriptSegments?: { start: number; end: number; text: string }[]
  fileSizeFormatted?: string
  createdAt: number
}

export type FileCategory =
  | 'all'
  | 'active'
  | 'archives'
  | 'programs'
  | 'video'
  | 'audio'
  | 'documents'
  | 'creative'
  | 'torrents'
  | 'media'
  | 'other'
  | 'completed'

export interface TorrentFileItem {
  index: number
  path: string
  length: number
  lengthFormatted: string
  selected: boolean
}

export interface FileDownloadItem {
  id: string
  gid?: string
  url: string
  filename: string
  fileSize: number
  fileSizeFormatted: string
  downloaded: number
  downloadedFormatted: string
  progress: number // 0-100
  speed: number // bytes/sec
  speedFormatted: string
  eta: string
  status: 'queued' | 'downloading' | 'paused' | 'completed' | 'error'
  category: FileCategory
  outputPath: string
  chunks: number[] // 16 values between 0.0 and 1.0
  numChunks: number
  referer?: string
  cookies?: string
  userAgent?: string
  error?: string
  createdAt: number
  completedAt?: number
  isTorrent?: boolean
  numSeeders?: number
  connections?: number
  torrentFiles?: TorrentFileItem[]
  mirrors?: string[]
  needsFileSelection?: boolean
  useCurlFallback?: boolean
  isHtmlError?: boolean
  rangeNotSupported?: boolean
}

export interface FileDownloadRequest {
  url: string
  filename?: string
  fileSize?: number
  cookies?: string
  referer?: string
  userAgent?: string
  destinationFolder?: string
  mirrors?: string[]
  torrentFilePath?: string
  torrentBase64?: string
  selectedFiles?: number[]
}

export interface PageAssetItem {
  id: string
  url: string
  filename: string
  type: 'archive' | 'document' | 'image' | 'media' | 'other'
  extension: string
  size?: number
  sizeFormatted?: string
  previewUrl?: string
}

export interface PageScrapePayload {
  pageTitle: string
  pageUrl: string
  assets: PageAssetItem[]
}

export interface SnifferStream {
  id: string
  url: string
  pageUrl: string
  title?: string
  format: 'm3u8' | 'mpd' | 'mp4' | 'webm' | 'mp3' | 'other'
  mimeType?: string
  headers?: {
    referer?: string
    userAgent?: string
    cookie?: string
  }
  timestamp: number
}

export interface DetectedBrowser {
  id: 'chrome' | 'edge' | 'brave' | 'vivaldi' | 'opera'
  name: string
  executablePath: string
  extensionsUrl: string
  installed: boolean
}

