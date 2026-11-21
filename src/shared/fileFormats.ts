import { FileCategory } from './types'

export interface FormatDefinition {
  ext: string
  category: FileCategory
  label: string
  color: string
}

export const ARCHIVE_EXTENSIONS = [
  'zip', 'rar', '7z', 'tar', 'gz', 'gzip', 'bz2', 'xz', 'ace', 'arj', 'lzh', 'sit', 'sitx', 'z'
]

export const PROGRAM_EXTENSIONS = [
  'exe', 'msi', 'msu', 'bin', 'img', 'iso', 'dmg', 'pkg', 'deb', 'appimage', 'apk', 'sea'
]

export const VIDEO_EXTENSIONS = [
  'mp4', 'mkv', 'mov', 'avi', 'wmv', 'webm', 'flv', 'f4v', 'm4v', 'mpg', 'mpeg', 'mpe', 'mpa', '3gp', 'asf', 'ogv', 'qt', 'rm', 'rmvb', 'ts', 'm3u8', 'mpd'
]

export const AUDIO_EXTENSIONS = [
  'mp3', 'm4a', 'aac', 'wav', 'wma', 'ogg', 'flac', 'aif', 'aiff', 'ra', 'opus'
]

export const DOCUMENT_EXTENSIONS = [
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'pps', 'plj', 'tif', 'tiff', 'epub', 'csv', 'txt', 'rtf'
]

export const CREATIVE_EXTENSIONS = [
  'psd', 'psb', 'ai', 'eps', 'aep', 'prproj', 'drp', 'blend', 'c4d', 'fbx', 'obj', 'glb', 'ttf', 'otf', 'woff2', 'lut', 'cube'
]

export const TORRENT_EXTENSIONS = ['torrent']

export const DEFAULT_INTERCEPT_EXTENSIONS: string[] = [
  ...ARCHIVE_EXTENSIONS,
  ...PROGRAM_EXTENSIONS,
  ...VIDEO_EXTENSIONS,
  ...AUDIO_EXTENSIONS,
  ...DOCUMENT_EXTENSIONS,
  ...CREATIVE_EXTENSIONS,
  ...TORRENT_EXTENSIONS
]

export const DOWNLOADABLE_MIME_PATTERNS = [
  'application/zip',
  'application/x-zip-compressed',
  'application/x-rar-compressed',
  'application/vnd.rar',
  'application/x-7z-compressed',
  'application/x-tar',
  'application/gzip',
  'application/x-bzip2',
  'application/x-xz',
  'application/x-msdownload',
  'application/x-msi',
  'application/x-iso9660-image',
  'application/x-apple-diskimage',
  'application/vnd.android.package-archive',
  'application/pdf',
  'application/x-bittorrent',
  'image/vnd.adobe.photoshop',
  'application/postscript',
  'video/',
  'audio/'
]

export const EXCLUDED_MIME_PATTERNS = [
  'text/html',
  'text/css',
  'application/javascript',
  'text/javascript',
  'application/json',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'image/avif',
  'image/x-icon'
]

export const CATEGORY_FOLDERS: Record<FileCategory, string> = {
  archives: 'Archives',
  programs: 'Programs',
  video: 'Video',
  audio: 'Audio',
  documents: 'Documents',
  creative: 'Creative',
  torrents: 'Torrents',
  media: 'Media',
  other: 'Other',
  all: '',
  active: '',
  completed: ''
}

export function detectFileCategory(filename: string, mimeType?: string): FileCategory {
  const clean = (filename || '').toLowerCase().trim()
  const cleanMime = (mimeType || '').toLowerCase().trim()

  if (clean.endsWith('.torrent') || cleanMime.includes('bittorrent')) {
    return 'torrents'
  }

  // Multi-part archives check: e.g. .r00, .r01, .001, .part01.rar
  if (/\.(r\d\d|\d{3}|part\d+\.rar)$/i.test(clean)) {
    return 'archives'
  }

  const dotIdx = clean.lastIndexOf('.')
  const ext = dotIdx !== -1 ? clean.slice(dotIdx + 1).split(/[?#]/)[0] : ''

  if (ARCHIVE_EXTENSIONS.includes(ext) || cleanMime.includes('zip') || cleanMime.includes('rar') || cleanMime.includes('7z') || cleanMime.includes('tar') || cleanMime.includes('gzip')) {
    return 'archives'
  }

  if (PROGRAM_EXTENSIONS.includes(ext) || cleanMime.includes('msdownload') || cleanMime.includes('msi') || cleanMime.includes('iso9660') || cleanMime.includes('android.package')) {
    return 'programs'
  }

  if (VIDEO_EXTENSIONS.includes(ext) || cleanMime.startsWith('video/') || cleanMime.includes('mpegurl') || cleanMime.includes('dash+xml')) {
    return 'video'
  }

  if (AUDIO_EXTENSIONS.includes(ext) || cleanMime.startsWith('audio/')) {
    return 'audio'
  }

  if (DOCUMENT_EXTENSIONS.includes(ext) || cleanMime.includes('pdf') || cleanMime.includes('msword') || cleanMime.includes('officedocument') || cleanMime.includes('csv')) {
    return 'documents'
  }

  if (CREATIVE_EXTENSIONS.includes(ext) || cleanMime.includes('photoshop') || cleanMime.includes('postscript') || cleanMime.startsWith('font/')) {
    return 'creative'
  }

  return 'other'
}

export interface FormatBadge {
  label: string
  bg: string
  text: string
  border: string
}

export function getFormatBadgeInfo(filename: string, category?: FileCategory): FormatBadge {
  const clean = (filename || '').toLowerCase().trim()
  const dotIdx = clean.lastIndexOf('.')
  let ext = dotIdx !== -1 ? clean.slice(dotIdx + 1).split(/[?#]/)[0].toUpperCase() : ''

  if (/\.r\d\d$/i.test(clean)) ext = 'RAR-PART'
  else if (/\.\d{3}$/i.test(clean)) ext = 'SPLIT'

  const resolvedCategory = category || detectFileCategory(filename)

  switch (resolvedCategory) {
    case 'archives':
      return {
        label: ext || 'ZIP',
        bg: 'bg-amber-500/15 dark:bg-amber-500/20',
        text: 'text-amber-800 dark:text-amber-300',
        border: 'border-amber-500/30 dark:border-amber-500/40'
      }
    case 'programs':
      return {
        label: ext || 'EXE',
        bg: 'bg-rose-500/15 dark:bg-rose-500/20',
        text: 'text-rose-800 dark:text-rose-300',
        border: 'border-rose-500/30 dark:border-rose-500/40'
      }
    case 'video':
      return {
        label: ext || 'MP4',
        bg: 'bg-blue-500/15 dark:bg-cyan-500/20',
        text: 'text-blue-800 dark:text-cyan-300',
        border: 'border-blue-500/30 dark:border-cyan-500/40'
      }
    case 'audio':
      return {
        label: ext || 'MP3',
        bg: 'bg-purple-500/15 dark:bg-purple-500/20',
        text: 'text-purple-800 dark:text-purple-300',
        border: 'border-purple-500/30 dark:border-purple-500/40'
      }
    case 'documents':
      return {
        label: ext || 'DOC',
        bg: 'bg-emerald-500/15 dark:bg-emerald-500/20',
        text: 'text-emerald-800 dark:text-emerald-300',
        border: 'border-emerald-500/30 dark:border-emerald-500/40'
      }
    case 'creative':
      return {
        label: ext || 'DESIGN',
        bg: 'bg-fuchsia-500/15 dark:bg-fuchsia-500/20',
        text: 'text-fuchsia-800 dark:text-fuchsia-300',
        border: 'border-fuchsia-500/30 dark:border-fuchsia-500/40'
      }
    case 'torrents':
      return {
        label: 'TORRENT',
        bg: 'bg-indigo-500/15 dark:bg-indigo-500/20',
        text: 'text-indigo-800 dark:text-indigo-300',
        border: 'border-indigo-500/30 dark:border-indigo-500/40'
      }
    default:
      return {
        label: ext || 'FILE',
        bg: 'bg-stone-500/15 dark:bg-slate-500/20',
        text: 'text-stone-800 dark:text-slate-300',
        border: 'border-stone-500/30 dark:border-slate-500/40'
      }
  }
}
