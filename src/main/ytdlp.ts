import { spawn, ChildProcess } from 'child_process'
import { BrowserWindow } from 'electron'
import { dirname, join, basename, extname, isAbsolute } from 'path'
import { existsSync, readdirSync, unlinkSync, statSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { getBinaryPaths } from './binaries'
import { addHistoryEntry } from './history'
import { addVaultItem, detectPlatform } from './vault'
import { getCategoryDownloadDir } from './settings'
import {
  saveCoverThumbnail,
  classifyAspectRatio,
  probeVideoMetadata,
  ensureLocalThumbnail,
  inspectMediaStreams,
  transcodeToNleReady
} from './ffmpeg-studio'
import { triggerSmartRules } from './smart-rules'
import { checkQueueCompletionAndTriggerAction } from './scheduler'
import {
  MediaMetadata,
  FormatOption,
  HeatmapPoint,
  Chapter,
  DownloadRequest,
  DownloadProgress,
  VideoQuality,
  BrowserCookieType,
  EngineUpdateStatus,
  StudioPreset,
  StudioOptions,
  AspectRatio
} from '../shared/types'

// Store active processes by itemId
const activeProcesses = new Map<string, ChildProcess>()

export function cleanupAllProcesses(): void {
  for (const [id, proc] of activeProcesses.entries()) {
    try {
      if (proc.pid) {
        process.platform === 'win32'
          ? spawn('taskkill', ['/pid', proc.pid.toString(), '/f', '/t'])
          : proc.kill('SIGKILL')
      }
    } catch (e) {
      console.error(`Error killing process for item ${id}:`, e)
    }
  }
  activeProcesses.clear()
}

export function cancelDownload(itemId: string): boolean {
  const proc = activeProcesses.get(itemId)
  if (proc) {
    try {
      if (proc.pid) {
        if (process.platform === 'win32') {
          spawn('taskkill', ['/pid', proc.pid.toString(), '/f', '/t'])
        } else {
          proc.kill('SIGKILL')
        }
      }
    } catch (e) {
      console.error(`Error cancelling download ${itemId}:`, e)
    }
    activeProcesses.delete(itemId)
    return true
  }
  return false
}

function formatDuration(seconds: number): string {
  if (!seconds || isNaN(seconds)) return '00:00'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  }
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return ''
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(1024))
  const val = bytes / Math.pow(1024, i)
  return `${val.toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`
}

export async function getEngineVersion(): Promise<string> {
  const { ytDlp } = getBinaryPaths()
  return new Promise<string>((resolve) => {
    try {
      const proc = spawn(ytDlp, ['--version'], { windowsHide: true })
      let out = ''
      proc.stdout.on('data', (d) => {
        out += d.toString()
      })
      proc.on('close', (code) => {
        if (code === 0 && out.trim()) {
          resolve(out.trim())
        } else {
          resolve('Unknown')
        }
      })
      proc.on('error', () => resolve('Not found'))
    } catch {
      resolve('Error')
    }
  })
}

export async function updateEngine(
  onStatusUpdate: (status: EngineUpdateStatus) => void
): Promise<EngineUpdateStatus> {
  const { ytDlp } = getBinaryPaths()
  const currentVer = await getEngineVersion()

  onStatusUpdate({
    currentVersion: currentVer,
    isUpdating: true,
    statusMessage: 'Checking for updates...'
  })

  return new Promise<EngineUpdateStatus>((resolve) => {
    try {
      const proc = spawn(ytDlp, ['-U'], { windowsHide: true })
      let logs = ''

      proc.stdout.on('data', (d) => {
        const str = d.toString()
        logs += str
        onStatusUpdate({
          currentVersion: currentVer,
          isUpdating: true,
          statusMessage: str.trim().split(/[\r\n]+/).pop() || 'Updating...'
        })
      })

      proc.stderr.on('data', (d) => {
        logs += d.toString()
      })

      proc.on('close', async (code) => {
        const newVer = await getEngineVersion()
        const isUpToDate = logs.includes('is up to date') || logs.includes('up-to-date')
        const updated = logs.includes('Updated yt-dlp') || (newVer !== currentVer && newVer !== 'Unknown')

        const finalStatus: EngineUpdateStatus = {
          currentVersion: newVer,
          isUpdating: false,
          statusMessage: updated
            ? `Successfully updated yt-dlp to version ${newVer}`
            : isUpToDate
              ? `yt-dlp is already at the latest version (${newVer})`
              : code === 0
                ? `Update finished: ${newVer}`
                : `Update completed with code ${code}`,
          updateAvailable: !isUpToDate,
          newVersion: newVer
        }

        onStatusUpdate(finalStatus)
        resolve(finalStatus)
      })

      proc.on('error', (err) => {
        const errStatus: EngineUpdateStatus = {
          currentVersion: currentVer,
          isUpdating: false,
          statusMessage: 'Update check failed',
          error: err.message
        }
        onStatusUpdate(errStatus)
        resolve(errStatus)
      })
    } catch (e: any) {
      const errStatus: EngineUpdateStatus = {
        currentVersion: currentVer,
        isUpdating: false,
        statusMessage: 'Execution failed',
        error: e.message
      }
      onStatusUpdate(errStatus)
      resolve(errStatus)
    }
  })
}

/**
 * Detects if a yt-dlp error was caused by browser cookie database locking,
 * DPAPI/App-Bound Encryption, permission denied, or missing cookie database.
 */
export function isCookieError(msg: string): boolean {
  if (!msg) return false
  const lower = msg.toLowerCase()
  return (
    ((lower.includes('could not copy') || lower.includes('failed to copy') || lower.includes('database is locked') || lower.includes('could not extract')) &&
      lower.includes('cookie')) ||
    lower.includes('cookie database') ||
    lower.includes('app-bound encryption') ||
    ((lower.includes('dpapi') || lower.includes('sqlite3.operationalerror') || lower.includes('permission denied')) &&
      lower.includes('cookie')) ||
    lower.includes('keyring locked') ||
    lower.includes('failed to parse cookies')
  )
}

/**
 * Sanitizes raw yt-dlp / ffmpeg error outputs into human-readable, actionable messages.
 */
export function sanitizeYtDlpError(rawError: string, hadCookies = false): string {
  if (!rawError) return 'An unexpected error occurred while communicating with the media provider.'
  const lower = rawError.toLowerCase()

  if (isCookieError(rawError)) {
    return 'Could not access browser cookies because your browser is currently open and locking its database. Please close your browser completely, or set Browser Cookies to "None" in Settings.'
  }
  if (lower.includes("sign in to confirm you're not a bot") || lower.includes('bot detection')) {
    return "YouTube bot verification triggered. Please wait a few moments, or check for core engine updates in Settings."
  }
  if (lower.includes('sign in to confirm your age') || lower.includes('age-restricted') || lower.includes('inappropriate for some users')) {
    return 'This video is age-restricted. To access it, please close your browser completely before downloading, or enable browser cookies in Settings.'
  }
  if (lower.includes('private video') || lower.includes('this video is private')) {
    return 'This video is private and cannot be accessed without authorization.'
  }
  if (lower.includes('members-only') || lower.includes('join this channel')) {
    return 'This video is members-only content.'
  }
  if (lower.includes('video unavailable') || lower.includes('this video is not available') || lower.includes('does not exist')) {
    return 'This video is unavailable, deleted, or blocked in your country/region.'
  }
  if (lower.includes('http error 429') || lower.includes('too many requests')) {
    return 'Too many requests. The media provider has temporarily rate-limited requests. Please wait a moment and retry.'
  }
  if (lower.includes('http error 403') || lower.includes('forbidden')) {
    return 'Access forbidden by media provider (HTTP 403). The link may have expired or require authentication.'
  }
  if (lower.includes('timed out') || lower.includes('connection reset') || lower.includes('network is unreachable')) {
    return 'Network connection timed out. Please check your internet connection.'
  }
  if (lower.includes('blob url') || lower.includes('[blob]')) {
    return 'This video player uses an in-memory browser blob stream. Please use the webpage URL or snip using the page link.'
  }

  // Clean up redundant yt-dlp "ERROR: " prefixes and links
  const cleaned = rawError
    .replace(/^yt-dlp exited with code \d+:\s*/i, '')
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Error:\s*/i, '')
    .replace(/ERROR:\s*/gi, '')
    .replace(/See https?:\/\/\S+/gi, '')
    .trim()

  return cleaned || 'Download or extraction failed. Please verify the URL and try again.'
}

async function executeFetchMetadata(
  targetUrl: string,
  cookiesBrowser?: BrowserCookieType,
  headers?: { referer?: string; userAgent?: string; cookie?: string; origin?: string }
): Promise<MediaMetadata> {
  const { ytDlp } = getBinaryPaths()

  return new Promise((resolve, reject) => {
    // Blob URL protection: yt-dlp cannot fetch in-memory MediaSource blobs
    if (targetUrl.startsWith('blob:')) {
      if (headers?.referer && /^https?:\/\//i.test(headers.referer)) {
        targetUrl = headers.referer
      } else {
        return reject(
          new Error(
            'This video player uses an in-memory browser blob stream. Please snip using the webpage URL or choose a detected stream from the menu.'
          )
        )
      }
    }

    const isYouTube = targetUrl.includes('youtube.com') || targetUrl.includes('youtu.be')

    const args: string[] = [
      '--no-config',
      '--dump-single-json',
      '--flat-playlist',
      '--no-warnings',
      '--ignore-errors',
      '--js-runtimes',
      'node'
    ]

    // Browser cookies should only be passed if not YouTube and if custom cookie header not already provided
    const hasHeaderCookie = Boolean(headers?.cookie && headers.cookie.trim())
    if (cookiesBrowser && cookiesBrowser !== 'none' && !isYouTube && !hasHeaderCookie) {
      args.push('--cookies-from-browser', cookiesBrowser)
    }

    if (headers) {
      if (headers.referer) args.push('--referer', headers.referer)
      if (headers.origin) args.push('--add-header', `Origin:${headers.origin}`)
      if (headers.userAgent) args.push('--user-agent', headers.userAgent)
      if (headers.cookie && !isYouTube) {
        // Limit cookie header length to avoid Windows 8191 command line buffer overflow
        const safeCookie = headers.cookie.length > 2000 ? headers.cookie.slice(0, 2000) : headers.cookie
        args.push('--add-header', `Cookie:${safeCookie}`)
      }
    }

    args.push(targetUrl)

    console.log(`[fetchMetadata] Spawning yt-dlp:`, ytDlp, args.join(' '))

    const proc = spawn(ytDlp, args, { windowsHide: true })
    let stdoutBuffer = ''
    let stderrBuffer = ''

    proc.stdout.on('data', (chunk: Buffer) => {
      stdoutBuffer += chunk.toString('utf-8')
    })

    proc.stderr.on('data', (chunk: Buffer) => {
      stderrBuffer += chunk.toString('utf-8')
    })

    proc.on('close', (code) => {
      if (code !== 0 && !stdoutBuffer) {
        return reject(
          new Error(`yt-dlp exited with code ${code}: ${stderrBuffer.trim() || 'Unknown error'}`)
        )
      }

      try {
        const trimmed = stdoutBuffer.trim()
        if (!trimmed || trimmed === 'null') {
          return reject(new Error('No metadata returned from video source'))
        }
        const raw = JSON.parse(trimmed)
        if (!raw || typeof raw !== 'object') {
          return reject(new Error('Invalid metadata JSON object returned by yt-dlp'))
        }

        // Check if playlist
        if (raw._type === 'playlist' || (Array.isArray(raw.entries) && raw.entries.length > 0)) {
          const entries: MediaMetadata[] = (raw.entries || []).map((e: any, idx: number) => {
            const duration = e.duration || 0
            const audio320Bytes = Math.round((320 * 1000 / 8) * duration)
            return {
              id: e.id || `pl-item-${idx}`,
              url: e.url || e.webpage_url || targetUrl,
              title: e.title || `Track ${idx + 1}`,
              channel: e.uploader || e.channel || raw.title || 'Playlist',
              duration,
              durationFormatted: formatDuration(duration),
              thumbnail: e.thumbnail || (e.thumbnails && e.thumbnails[0]?.url) || raw.thumbnail || '',
              heatmap: [],
              formats: [],
              audioEstimatedBytes: audio320Bytes,
              audioEstimatedSizeFormatted: formatBytes(audio320Bytes),
              hasSubtitles: false,
              isPlaylist: false
            }
          })

          return resolve({
            id: raw.id || 'playlist',
            url: raw.webpage_url || targetUrl,
            title: raw.title || 'Media Playlist',
            channel: raw.uploader || raw.channel || 'Multiple Creators',
            duration: entries.reduce((acc, curr) => acc + curr.duration, 0),
            durationFormatted: formatDuration(entries.reduce((acc, curr) => acc + curr.duration, 0)),
            thumbnail: raw.thumbnail || (entries[0]?.thumbnail) || '',
            heatmap: [],
            formats: [],
            audioEstimatedBytes: entries.reduce((acc, curr) => acc + curr.audioEstimatedBytes, 0),
            audioEstimatedSizeFormatted: formatBytes(entries.reduce((acc, curr) => acc + curr.audioEstimatedBytes, 0)),
            hasSubtitles: false,
            isPlaylist: true,
            playlistCount: entries.length,
            playlistEntries: entries
          })
        }

        // Single media parsing
        const duration = raw.duration || 0

        // Parse heatmap peaks
        let heatmap: HeatmapPoint[] = []
        if (Array.isArray(raw.heatmap) && raw.heatmap.length > 0) {
          heatmap = raw.heatmap.map((pt: any) => ({
            start_time: pt.start_time || 0,
            end_time: pt.end_time || 0,
            value: pt.value || 0
          }))
        }

        // Parse chapters if available
        const chapters: Chapter[] = []
        if (Array.isArray(raw.chapters) && raw.chapters.length > 0) {
          for (const ch of raw.chapters) {
            chapters.push({
              title: ch.title || 'Chapter',
              start_time: ch.start_time || 0,
              end_time: ch.end_time || 0
            })
          }
        }

        // Parse format options and pre-calculate accurate filesize estimates
        const formatsList = Array.isArray(raw.formats) ? raw.formats : []
        const qualityBuckets: { quality: VideoQuality; height: number; label: string }[] = [
          { quality: '8k', height: 4320, label: '8K Ultra HD' },
          { quality: '4k', height: 2160, label: '4K Ultra HD' },
          { quality: '1440p', height: 1440, label: '1440p QHD' },
          { quality: '1080p', height: 1080, label: '1080p Full HD' },
          { quality: '720p', height: 720, label: '720p HD' },
          { quality: '480p', height: 480, label: '480p SD' },
          { quality: '360p', height: 360, label: '360p Compact' }
        ]

        // Best audio size estimate (320kbps MP3 / ~40KB/sec)
        const audio320Bytes = Math.round((320 * 1000 / 8) * duration)
        const parsedFormats: FormatOption[] = []

        for (const bucket of qualityBuckets) {
          const matchingVideo = formatsList.filter(
            (f: any) => f.vcodec !== 'none' && (f.height === bucket.height || (f.height && Math.abs(f.height - bucket.height) < 40))
          )
          const isAvailable = matchingVideo.length > 0 || (raw.height && raw.height >= bucket.height)

          let estBytes = 0
          if (matchingVideo.length > 0) {
            const bestFmt = matchingVideo[0]
            if (bestFmt.filesize) {
              estBytes = bestFmt.filesize + audio320Bytes
            } else if (bestFmt.filesize_approx) {
              estBytes = bestFmt.filesize_approx + audio320Bytes
            } else if (bestFmt.tbr) {
              estBytes = Math.round((bestFmt.tbr * 1000 / 8) * duration)
            } else if (bestFmt.vbr) {
              estBytes = Math.round(((bestFmt.vbr + 160) * 1000 / 8) * duration)
            }
          }

          if (estBytes === 0 && duration > 0) {
            const bitrateKbps = bucket.height >= 4320 ? 45000 :
              bucket.height >= 2160 ? 25000 :
                bucket.height >= 1440 ? 12000 :
                  bucket.height >= 1080 ? 4500 :
                    bucket.height >= 720 ? 2500 :
                      bucket.height === 480 ? 1000 : 500
            estBytes = Math.round((bitrateKbps * 1000 / 8) * duration)
          }

          parsedFormats.push({
            quality: bucket.quality,
            label: bucket.label,
            height: bucket.height,
            ext: 'mp4',
            estimatedBytes: estBytes,
            estimatedSizeFormatted: formatBytes(estBytes),
            isAvailable
          })
        }

        const hasSubtitles = Boolean(
          (raw.subtitles && Object.keys(raw.subtitles).length > 0) ||
          (raw.automatic_captions && Object.keys(raw.automatic_captions).length > 0)
        )

        // Calculate aspect ratio with multi-layer fallback
        let w = raw.width || 0
        let h = raw.height || 0

        // If width or height missing at top level, search in requested_formats or formats
        if (!w || !h) {
          if (Array.isArray(raw.requested_formats)) {
            for (const f of raw.requested_formats) {
              if (f.width && f.height && f.vcodec !== 'none') {
                w = f.width
                h = f.height
                break
              }
            }
          }
        }
        if ((!w || !h) && Array.isArray(raw.formats)) {
          for (let i = raw.formats.length - 1; i >= 0; i--) {
            const f = raw.formats[i]
            if (f.width && f.height && f.vcodec !== 'none') {
              w = f.width
              h = f.height
              break
            }
          }
        }

        // Automatic platform URL heuristic fallback for vertical short-form platforms
        let aspectRatio: AspectRatio = '16:9'
        const isKnownVerticalUrl =
          targetUrl.includes('/shorts/') ||
          targetUrl.includes('tiktok.com') ||
          targetUrl.includes('instagram.com/reel/') ||
          targetUrl.includes('instagram.com/reels/')

        if (w && h) {
          aspectRatio = classifyAspectRatio(w, h)
        } else if (isKnownVerticalUrl) {
          aspectRatio = '9:16'
          w = 1080
          h = 1920
        } else {
          aspectRatio = '16:9'
          w = 1920
          h = 1080
        }

        resolve({
          id: raw.id,
          url: raw.webpage_url || targetUrl,
          title: raw.title || 'Untitled Media',
          channel: raw.uploader || raw.channel || 'Unknown Creator',
          duration,
          durationFormatted: formatDuration(duration),
          thumbnail: raw.thumbnail || (raw.thumbnails && raw.thumbnails.slice(-1)[0]?.url) || '',
          heatmap,
          formats: parsedFormats,
          audioEstimatedBytes: audio320Bytes,
          audioEstimatedSizeFormatted: formatBytes(audio320Bytes),
          hasSubtitles,
          chapters,
          fps: raw.fps || 30,
          width: w,
          height: h,
          aspectRatio,
          isPlaylist: false
        })
      } catch (err: any) {
        reject(new Error(`Failed to parse yt-dlp metadata: ${err.message}`))
      }
    })

    proc.on('error', (err) => {
      reject(err)
    })
  })
}

/**
 * Resilient, self-healing metadata fetcher.
 * Automatically tries without cookies first to avoid Windows Chrome SQLite lock errors.
 * Automatically handles blob URLs by falling back to referer webpage URL.
 */
export async function fetchMetadata(
  targetUrl: string,
  cookiesBrowser?: BrowserCookieType,
  headers?: { referer?: string; userAgent?: string; cookie?: string }
): Promise<MediaMetadata> {
  // Auto-substitute blob URLs with referer webpage URL
  if (targetUrl.startsWith('blob:') && headers?.referer && /^https?:\/\//i.test(headers.referer)) {
    console.log(`[fetchMetadata] Auto-substituting blob URL with referer page: ${headers.referer}`)
    targetUrl = headers.referer
  }

  try {
    return await executeFetchMetadata(targetUrl, 'none', headers)
  } catch (initialErr: any) {
    const initMsg = initialErr?.message || String(initialErr)
    const lower = initMsg.toLowerCase()
    const needsAuth =
      lower.includes('sign in') ||
      lower.includes('age-restricted') ||
      lower.includes('private video') ||
      lower.includes('login') ||
      lower.includes('bot') ||
      lower.includes('confirm your age') ||
      lower.includes('members-only')

    if (needsAuth && cookiesBrowser && cookiesBrowser !== 'none') {
      console.warn(
        `[fetchMetadata] Non-cookie fetch reported auth required (${initMsg}). Retrying with cookies: ${cookiesBrowser}...`
      )
      try {
        return await executeFetchMetadata(targetUrl, cookiesBrowser, headers)
      } catch (cookieErr: any) {
        const cookieMsg = cookieErr?.message || String(cookieErr)
        if (isCookieError(cookieMsg)) {
          throw new Error(
            `This video requires sign-in, but your browser (${cookiesBrowser}) is currently open and locking its cookie database. Please close your browser completely or use the Snipr Browser Extension.`
          )
        }
        throw new Error(sanitizeYtDlpError(cookieMsg, true))
      }
    }

    throw new Error(sanitizeYtDlpError(initMsg, false))
  }
}

export function startDownload(
  req: DownloadRequest,
  onProgress: (prog: DownloadProgress) => void
): void {
  // Auto-substitute blob URLs with referer webpage URL
  if (req.url.startsWith('blob:')) {
    if (req.headers?.referer && /^https?:\/\//i.test(req.headers.referer)) {
      console.log(`[startDownload] Auto-substituting blob URL with referer page: ${req.headers.referer}`)
      req = { ...req, url: req.headers.referer }
    } else {
      console.warn(`[startDownload] Cannot download blob URL without valid referer page`)
      onProgress({
        itemId: req.itemId,
        percent: 0,
        status: 'error',
        error: 'In-memory blob streams exist only in browser memory. Please snip using the page link or video URL.'
      })
      return
    }
  }

  const { ytDlp, ffmpeg } = getBinaryPaths()
  const ffmpegDir = dirname(ffmpeg)

  const isYouTube = req.url.includes('youtube.com') || req.url.includes('youtu.be')

  const args: string[] = [
    '--no-config',
    '--newline',
    '--progress',
    '--no-playlist',
    '--ignore-errors',
    '--js-runtimes',
    'node',
    '--ffmpeg-location',
    ffmpegDir,
    '--no-part',
    '--windows-filenames'
  ]

  let tempCookiePath = ''

  // Optional Browser Cookie Authentication (skip for YouTube and skip if custom cookie header already provided)
  const hasProvidedCookies = Boolean(req.headers?.cookie && req.headers.cookie.trim())
  if (req.cookiesBrowser && req.cookiesBrowser !== 'none' && !isYouTube && !hasProvidedCookies) {
    args.push('--cookies-from-browser', req.cookiesBrowser)
  }

  // Pass custom request headers if provided (from Chrome Companion Extension / protected CDN)
  if (req.headers) {
    if (req.headers.referer) {
      args.push('--referer', req.headers.referer)
    }
    if (req.headers.origin) {
      args.push('--add-header', `Origin:${req.headers.origin}`)
    }
    if (req.headers.userAgent) {
      args.push('--user-agent', req.headers.userAgent)
    }
    if (req.headers.cookie && !isYouTube) {
      // Use clean Netscape cookie file to handle long cookie strings without Windows 8191 cmdline limit
      try {
        tempCookiePath = join(tmpdir(), `snipr_ytdlp_cookies_${req.itemId}.txt`)
        let host = 'localhost'
        try {
          host = new URL(req.url).hostname
        } catch (_) {}
        const domain = host.startsWith('.') ? host : `.${host}`
        const lines = ['# Netscape HTTP Cookie File']
        req.headers.cookie.split(';').forEach((part) => {
          const eq = part.indexOf('=')
          if (eq !== -1) {
            const k = part.slice(0, eq).trim()
            const v = part.slice(eq + 1).trim()
            if (k) {
              lines.push(`${domain}\tTRUE\t/\tFALSE\t2147483647\t${k}\t${v}`)
            }
          }
        })
        writeFileSync(tempCookiePath, lines.join('\n'), 'utf-8')
        args.push('--cookies', tempCookiePath)
      } catch (_) {
        const safeCookie = req.headers.cookie.length > 2000 ? req.headers.cookie.slice(0, 2000) : req.headers.cookie
        args.push('--add-header', `Cookie:${safeCookie}`)
      }
    }
  }

  // Accelerate downloads with 8-16 parallel fragment workers
  if (req.url.includes('.m3u8') || req.url.includes('/hls/')) {
    args.push('--concurrent-fragments', '16')
  } else {
    args.push('--concurrent-fragments', '8')
  }

  // Destination folder & custom prefix support
  const outputFolder = req.destination?.folder || req.outputDir || process.cwd()
  const prefix = req.destination?.prefix ? req.destination.prefix : ''
  args.push('-P', outputFolder)

  // Clean title template if clean title provided (strip newlines, control chars, and Windows forbidden characters)
  const safeTitle = (req.title || '')
    .replace(/[\r\n\t\x00-\x1f]/g, ' ')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100)

  if (safeTitle) {
    if (isYouTube) {
      args.push('-o', `${prefix}${safeTitle} [%(id)s].%(ext)s`)
    } else {
      args.push('-o', `${prefix}${safeTitle}.%(ext)s`)
    }
  } else {
    if (isYouTube) {
      args.push('-o', `${prefix}%(title).150B [%(id)s].%(ext)s`)
    } else {
      args.push('-o', `${prefix}%(title).150B.%(ext)s`)
    }
  }

  // Force Windows-safe filenames in yt-dlp to prevent Errno 22
  args.push('--windows-filenames')

  // Trimming / download section
  if (
    typeof req.trimStart === 'number' &&
    typeof req.trimEnd === 'number' &&
    req.trimEnd > req.trimStart
  ) {
    const startSec = req.trimStart.toFixed(1)
    const endSec = req.trimEnd.toFixed(1)
    args.push('--download-sections', `*${startSec}-${endSec}`)
    args.push('--force-keyframes-at-cuts')
  }

  // Smart Studio Presets & Options Handling
  const preset: StudioPreset = req.preset || (req.editorReady ? 'nle-ready' : 'standard')
  const studioOpts: StudioOptions | undefined = req.studioOptions

  // Auto-skip SponsorBlock segments if requested
  if (preset === 'clean-audio' || studioOpts?.removeSponsorblock) {
    args.push('--sponsorblock-remove', 'sponsor,intro,outro,selfpromo')
  }

  // Format & Transcode Flags
  if (req.mode === 'audio' || preset === 'clean-audio') {
    const targetAudioFormat = studioOpts?.audioFormat || (preset === 'clean-audio' ? 'wav' : 'mp3')
    const loudFilter = (preset === 'clean-audio' || studioOpts?.normalizeLoudness)
      ? 'loudnorm=I=-14:TP=-1:LRA=11'
      : ''

    if (targetAudioFormat === 'wav') {
      // 48 kHz uncompressed WAV with optional -14 LUFS loudness normalization
      args.push(
        '-x',
        '--audio-format',
        'wav',
        '--postprocessor-args',
        loudFilter ? `ExtractAudio:-ar 48000 -af ${loudFilter}` : 'ExtractAudio:-ar 48000',
        '--add-metadata'
      )
    } else if (targetAudioFormat === 'flac') {
      // Bit-perfect lossless FLAC
      args.push(
        '-x',
        '--audio-format',
        'flac',
        '--audio-quality',
        '0',
        ...(loudFilter ? ['--postprocessor-args', `ExtractAudio:-af ${loudFilter}`] : []),
        '--embed-thumbnail',
        '--add-metadata'
      )
    } else if (targetAudioFormat === 'm4a') {
      // High-efficiency M4A AAC
      args.push(
        '-x',
        '--audio-format',
        'm4a',
        '--audio-quality',
        '0',
        ...(loudFilter ? ['--postprocessor-args', `ExtractAudio:-af ${loudFilter}`] : []),
        '--embed-thumbnail',
        '--add-metadata'
      )
    } else {
      // High-quality 320 kbps MP3
      args.push(
        '-x',
        '--audio-format',
        'mp3',
        '--audio-quality',
        '0',
        ...(loudFilter ? ['--postprocessor-args', `ExtractAudio:-af ${loudFilter}`] : []),
        '--embed-thumbnail',
        '--add-metadata'
      )
    }
  } else {
    // Video mode
    const heightMap: Partial<Record<VideoQuality, number>> = {
      '8k': 4320,
      '4k': 2160,
      '1440p': 1440,
      '1080p': 1080,
      '720p': 720,
      '480p': 480,
      '360p': 360,
      'best': 4320
    }
    const maxH = heightMap[req.quality || '1080p'] || 1080

    // Handle ProRes 422 .mov
    if (studioOpts?.containerCodec === 'prores') {
      const cfrFps = studioOpts?.lockCfr === '60' ? 60 : studioOpts?.lockCfr === '30' ? 30 : 0
      const fpsFilter = cfrFps ? `fps=${cfrFps},` : ''
      const audioFlag = studioOpts?.stripAudio ? '-an' : '-c:a pcm_s16le -ar 48000'

      args.push(
        '-f',
        `bestvideo[height<=?${maxH}]+bestaudio/best[height<=?${maxH}]/best`,
        '--recode-video',
        'mov',
        '--postprocessor-args',
        `VideoConvertor:-c:v prores_ks -profile:v 2 ${fpsFilter ? `-vf ${fpsFilter}` : ''} ${audioFlag}`
      )
    } else if (preset === 'nle-ready' || req.editorReady || studioOpts?.containerCodec === 'h264') {
      // H.264 MP4 with optional Constant Frame Rate lock
      const cfrFps = studioOpts?.lockCfr === '60' ? 60 : studioOpts?.lockCfr === '30' ? 30 : 30
      const audioFlag = studioOpts?.stripAudio ? '-an' : '-c:a aac -b:a 192k -ar 48000'

      args.push(
        '-S',
        'vcodec:h264,res,acodec:m4a',
        '-f',
        `bestvideo[height<=?${maxH}][vcodec^=avc1]+bestaudio[acodec^=mp4a]/bestvideo[height<=?${maxH}][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=?${maxH}]+bestaudio/best[height<=?${maxH}]/best`,
        '--recode-video',
        'mp4',
        '--postprocessor-args',
        `VideoConvertor:-c:v libx264 -preset fast -crf 18 -r ${cfrFps} -vsync cfr ${audioFlag}`
      )
    } else {
      // Standard Best Quality: bestvideo* matches any codec (VP9, AV1, H264) + bestaudio, ffmpeg muxes to MP4!
      const heightFilter = maxH ? `[height<=?${maxH}]` : ''
      args.push(
        '-f',
        `bestvideo*${heightFilter}+bestaudio/best${heightFilter}/best`,
        '--merge-output-format',
        'mp4'
      )
      if (studioOpts?.stripAudio) {
        args.push('--postprocessor-args', 'VideoConvertor:-an')
      }
    }
  }

  // Eliminate HTTP Error 416 (Requested Range Not Satisfiable) by cleaning up any stale matching .part / .ytdl files
  try {
    if (existsSync(outputFolder)) {
      const filesInFolder = readdirSync(outputFolder)
      for (const f of filesInFolder) {
        if (f.endsWith('.part') || f.endsWith('.ytdl')) {
          if (!safeTitle || f.includes(safeTitle.slice(0, 25)) || f.includes(req.itemId)) {
            try {
              unlinkSync(join(outputFolder, f))
            } catch (_) {}
          }
        }
      }
    }
  } catch (_) {}

  args.push(req.url)

  console.log(`[Download ${req.itemId}] Spawning yt-dlp:`, ytDlp, args.join(' '))

  const proc = spawn(ytDlp, args, { windowsHide: true })
  activeProcesses.set(req.itemId, proc)

  let finalDestination = ''
  let recordedSize = ''
  let stdoutBuffer = ''

  proc.stdout.on('data', (dataChunk: Buffer) => {
    stdoutBuffer += dataChunk.toString()
    const lines = dataChunk.toString().split(/[\r\n]+/)
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed) continue

      // Look for destination path
      const destMatch =
        trimmed.match(/\[download\] Destination:\s*(.+)/i) ||
        trimmed.match(/\[Merger\] Merging formats into "(.+)"/i) ||
        trimmed.match(/\[VideoConvertor\] Converting video from .+ to "(.+)"/i) ||
        trimmed.match(/\[ExtractAudio\] Destination:\s*(.+)/i) ||
        trimmed.match(/\[Fixup[A-Za-z0-9]*\] (?:Compressing parameters into|Fixing) "(.+)"/i) ||
        trimmed.match(/\[download\] (.+) has already been downloaded/i)
      if (destMatch && destMatch[1]) {
        finalDestination = destMatch[1].replace(/^"(.*)"$/, '$1').trim()
      }

      // Check progress line:
      if (trimmed.startsWith('[download]')) {
        const percentMatch = trimmed.match(/(\d+(?:\.\d+)?)%/)
        const sizeMatch = trimmed.match(/of\s+(?:~\s*)?([0-9.]+\s*[KMGT]?i?B)/i)
        const speedMatch = trimmed.match(/at\s+([0-9.]+\s*[KMGT]?i?B\/s)/i)
        const etaMatch = trimmed.match(/ETA\s+([0-9:]+)/i)

        if (percentMatch) {
          const percent = parseFloat(percentMatch[1])
          const totalSize = sizeMatch ? sizeMatch[1] : ''
          if (totalSize) recordedSize = totalSize
          const speed = speedMatch ? speedMatch[1] : ''
          const eta = etaMatch ? etaMatch[1] : ''

          onProgress({
            itemId: req.itemId,
            percent,
            speed,
            eta,
            downloadedSize: '',
            totalSize,
            status: percent >= 100 ? 'processing' : 'downloading',
            outputPath: finalDestination
          })
        }
      }
    }
  })

  let stderrBuffer = ''
  proc.stderr.on('data', (dataChunk: Buffer) => {
    const errText = dataChunk.toString()
    stderrBuffer += errText
    console.warn(`[Download ${req.itemId}] stderr:`, errText)
  })

  proc.on('close', async (code) => {
    activeProcesses.delete(req.itemId)
    // Clean up temporary cookie file if created
    if (tempCookiePath && existsSync(tempCookiePath)) {
      try {
        unlinkSync(tempCookiePath)
      } catch (_) {}
    }

    if (code === 0) {
      // Save Cover Thumbnail if requested
      if (
        finalDestination &&
        existsSync(finalDestination) &&
        studioOpts?.saveCoverThumbnail
      ) {
        try {
          const thumbDest = join(dirname(finalDestination), `${basename(finalDestination, extname(finalDestination))}_cover.png`)
          await saveCoverThumbnail(finalDestination, thumbDest)
        } catch (e) {
          console.warn('[Studio] Failed to save cover thumbnail:', e)
        }
      }

      // Ensure finalDestination is fully qualified
      if (finalDestination && !isAbsolute(finalDestination) && outputFolder) {
        finalDestination = join(outputFolder, finalDestination)
      }
      // Fallback: locate newly created file in outputFolder if yt-dlp did not emit destination pattern
      if ((!finalDestination || !existsSync(finalDestination)) && outputFolder && existsSync(outputFolder)) {
        try {
          const files = readdirSync(outputFolder)
          const candidates = files
            .filter((f) => !f.endsWith('.part') && !f.endsWith('.ytdl'))
            .map((f) => {
              try {
                const fullP = join(outputFolder, f)
                return { path: fullP, stat: statSync(fullP) }
              } catch (_) {
                return null
              }
            })
            .filter((c): c is { path: string; stat: any } => c !== null && c.stat.size > 0 && Date.now() - c.stat.mtimeMs < 180000)
            .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs)
          if (candidates.length > 0) {
            finalDestination = candidates[0].path
          }
        } catch (_) {}
      }

      // Record completed download into history & Vault with ground-truth verification
      if (finalDestination && existsSync(finalDestination)) {
        // Automatic NLE Compatibility Check & Transcoder (Guarantees Premiere / AE / DaVinci compatibility)
        let isNleCertified = false
        if (req.mode === 'video') {
          try {
            const streamInfo = await inspectMediaStreams(finalDestination)
            const isNleRequested = preset === 'nle-ready' || req.editorReady || studioOpts?.containerCodec === 'h264' || studioOpts?.containerCodec === 'prores'
            if (isNleRequested || streamInfo.needsTranscode) {
              console.log(`[ytdlp] Video requires NLE conversion (codec: ${streamInfo.videoCodec}, audio: ${streamInfo.audioCodec}, pix: ${streamInfo.pixelFormat}). Transcoding for Premiere Pro...`)
              const targetCodec = studioOpts?.containerCodec === 'prores' ? 'prores' : 'h264'
              const targetFps = studioOpts?.lockCfr === '60' ? 60 : 30
              finalDestination = await transcodeToNleReady(finalDestination, targetCodec, {
                lockFps: targetFps,
                stripAudio: studioOpts?.stripAudio
              })
              isNleCertified = true
            } else if (streamInfo.isNleReady) {
              isNleCertified = true
            }
          } catch (nleErr) {
            console.warn('[ytdlp] NLE compatibility pass error:', nleErr)
          }
        }

        // Post-download ground truth resolution & aspect ratio detection from actual file
        const groundTruth = await probeVideoMetadata(finalDestination)
        const finalAspectRatio = groundTruth.aspectRatio || req.aspectRatio || '16:9'
        const finalResolution = groundTruth.resolution || req.quality || '1080p'
        const finalDuration = groundTruth.duration || req.duration || 0

        // Reliable 2-step thumbnail generation (Official URL -> FFmpeg frame fallback)
        const thumbResult = await ensureLocalThumbnail({
          id: req.itemId,
          sourceThumbnailUrl: req.thumbnailUrl,
          videoPath: finalDestination
        })

        try {
          addHistoryEntry({
            id: req.itemId,
            title: req.title,
            channel: req.channel || '',
            thumbnail: thumbResult.protocolUrl || req.thumbnailUrl || '',
            thumbnailPath: thumbResult.thumbnailPath,
            sourceUrl: req.url,
            mode: req.mode,
            quality: req.quality,
            aspectRatio: finalAspectRatio,
            resolution: finalResolution,
            duration: finalDuration,
            durationFormatted: formatDuration(finalDuration),
            editorReady: req.editorReady || preset === 'nle-ready' || isNleCertified,
            outputPath: finalDestination,
            fileSize: recordedSize,
            timestamp: Date.now()
          })
        } catch (e) {
          console.warn('[History] Error recording history entry:', e)
        }

        // Auto-Index into Reference Visual Asset Vault!
        try {
          const defaultTags: string[] = []
          if (preset === 'nle-ready' || req.editorReady || isNleCertified) defaultTags.push('NLE Ready', 'B-Roll')
          if (preset === 'clean-audio' || req.mode === 'audio') defaultTags.push('Audio', 'VO')
          if (req.mode === 'video') defaultTags.push('Video')
          if (finalAspectRatio) {
            defaultTags.push(finalAspectRatio)
            if (finalAspectRatio === '9:16') defaultTags.push('Vertical')
            else if (finalAspectRatio === '4:5') defaultTags.push('Vertical', 'Portrait')
            else if (finalAspectRatio === '1:1') defaultTags.push('Square')
            else if (finalAspectRatio === '16:9') defaultTags.push('Landscape')
          }

          addVaultItem({
            id: req.itemId,
            title: req.title,
            channel: req.channel,
            sourceUrl: req.url,
            platform: detectPlatform(req.url),
            filePath: finalDestination,
            thumbnailPath: thumbResult.protocolUrl || '',
            duration: finalDuration,
            durationFormatted: formatDuration(finalDuration),
            resolution: finalResolution,
            aspectRatio: finalAspectRatio,
            type: req.mode === 'audio' ? 'audio' : 'video',
            tags: defaultTags,
            fileSizeFormatted: recordedSize,
            createdAt: Date.now()
          })
        } catch (e) {
          console.warn('[Vault] Auto-indexing failed:', e)
        }

        for (const win of BrowserWindow.getAllWindows()) {
          if (!win.isDestroyed()) {
            win.webContents.send('library:updated')
          }
        }
      }

      onProgress({
        itemId: req.itemId,
        percent: 100,
        speed: '',
        eta: '',
        downloadedSize: recordedSize,
        totalSize: recordedSize,
        status: 'completed',
        outputPath: finalDestination
      })

      triggerSmartRules('media:completed', {
        targetFile: finalDestination,
        url: req.url,
        filename: req.title,
        duration: req.duration,
        aspectRatio: req.aspectRatio
      }).catch(() => {})
      checkQueueCompletionAndTriggerAction()
    } else {
      // Clean up 0 B empty file if download failed
      if (finalDestination && existsSync(finalDestination)) {
        try {
          if (statSync(finalDestination).size === 0) {
            unlinkSync(finalDestination)
            console.log(`[Download ${req.itemId}] Removed 0 B empty file on error: ${finalDestination}`)
          }
        } catch (_) {}
      }
      try {
        if (existsSync(outputFolder)) {
          const filesInFolder = readdirSync(outputFolder)
          for (const f of filesInFolder) {
            if (safeTitle && (f.includes(safeTitle.slice(0, 20)) || f.includes(req.itemId))) {
              const fullF = join(outputFolder, f)
              try {
                if (statSync(fullF).size === 0) {
                  unlinkSync(fullF)
                  console.log(`[Download ${req.itemId}] Removed 0 B empty file on error: ${fullF}`)
                }
              } catch (_) {}
            }
          }
        }
      } catch (_) {}

      // Automatic self-healing: if the download failed because of a browser cookie database lock or cookie issue, retry cleanly without cookies!
      if (!req.hasRetriedWithoutCookies && (isCookieError(stderrBuffer) || isCookieError(stdoutBuffer))) {
        console.warn(
          `[Download ${req.itemId}] Browser cookie database locked or failed (${(stderrBuffer || stdoutBuffer).slice(0, 100)}). Automatically retrying download without browser cookies...`
        )
        return startDownload({ ...req, cookiesBrowser: 'none', hasRetriedWithoutCookies: true }, onProgress)
      }

      // If yt-dlp failed on an HLS / .m3u8 link (e.g., protected CDN like b-cdn.net), fallback to direct ffmpeg copy!
      if (req.url.includes('.m3u8') || req.url.includes('/hls/')) {
        console.warn(`[Download ${req.itemId}] yt-dlp exited on .m3u8. Automatically falling back to direct ffmpeg HLS copy...`)
        return startFfmpegHlsDownload(req, onProgress)
      }

      onProgress({
        itemId: req.itemId,
        percent: 0,
        speed: '',
        eta: '',
        downloadedSize: '',
        totalSize: '',
        status: 'error',
        error: sanitizeYtDlpError(
          stderrBuffer || `yt-dlp process exited with code ${code}`,
          Boolean(req.cookiesBrowser && req.cookiesBrowser !== 'none')
        )
      })
    }
  })

  proc.on('error', (err) => {
    if (tempCookiePath && existsSync(tempCookiePath)) {
      try {
        unlinkSync(tempCookiePath)
      } catch (_) {}
    }
    activeProcesses.delete(req.itemId)
    onProgress({
      itemId: req.itemId,
      percent: 0,
      speed: '',
      eta: '',
      downloadedSize: '',
      totalSize: '',
      status: 'error',
      error: sanitizeYtDlpError(err.message, Boolean(req.cookiesBrowser && req.cookiesBrowser !== 'none'))
    })
  })
}

export function startFfmpegHlsDownload(
  req: DownloadRequest,
  onProgress: (prog: DownloadProgress) => void
): void {
  const { ffmpeg } = getBinaryPaths()
  const outputFolder = req.destination?.folder || req.outputDir || getCategoryDownloadDir(req.mode)
  const safeTitle = (req.title || 'Video_' + Date.now()).replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 100)
  const targetFile = join(outputFolder, `${safeTitle}.mp4`)

  const ffmpegArgs: string[] = ['-y']
  let headersStr = ''
  if (req.headers?.referer) headersStr += `Referer: ${req.headers.referer}\r\n`
  if (req.headers?.origin) headersStr += `Origin: ${req.headers.origin}\r\n`
  if (req.headers?.userAgent) headersStr += `User-Agent: ${req.headers.userAgent}\r\n`
  if (req.headers?.cookie) headersStr += `Cookie: ${req.headers.cookie}\r\n`
  if (headersStr) {
    ffmpegArgs.push('-headers', headersStr)
  }
  ffmpegArgs.push('-i', req.url, '-c', 'copy', '-bsf:a', 'aac_adtstoasc', targetFile)

  console.log(`[FFmpeg HLS Fallback ${req.itemId}] Spawning:`, ffmpeg, ffmpegArgs.join(' '))
  const proc = spawn(ffmpeg, ffmpegArgs, { windowsHide: true })
  activeProcesses.set(req.itemId, proc)

  let recordedTime = ''
  proc.stderr.on('data', (chunk: Buffer) => {
    const text = chunk.toString()
    const timeMatch = text.match(/time=(\d+):(\d+):(\d+\.\d+)/)
    if (timeMatch) {
      recordedTime = `${timeMatch[1]}:${timeMatch[2]}:${timeMatch[3].split('.')[0]}`
      const curSec = parseInt(timeMatch[1]) * 3600 + parseInt(timeMatch[2]) * 60 + parseFloat(timeMatch[3])
      const estPercent = req.duration && req.duration > 0 ? Math.min(99, Math.round((curSec / req.duration) * 100)) : 50
      onProgress({
        itemId: req.itemId,
        percent: estPercent,
        speed: 'Streaming HLS',
        eta: '',
        downloadedSize: recordedTime,
        totalSize: req.duration ? formatDuration(req.duration) : '~HLS Stream',
        status: 'downloading',
        outputPath: targetFile
      })
    }
  })

  proc.on('close', async (exitCode) => {
    activeProcesses.delete(req.itemId)
    if (exitCode === 0 && existsSync(targetFile)) {
      // Ground-truth post-download probe
      const groundTruth = await probeVideoMetadata(targetFile)
      const finalAspectRatio = groundTruth.aspectRatio || req.aspectRatio || '16:9'
      const finalResolution = groundTruth.resolution || req.quality || '1080p'
      const finalDuration = groundTruth.duration || req.duration || 0

      const thumbResult = await ensureLocalThumbnail({
        id: req.itemId,
        sourceThumbnailUrl: req.thumbnailUrl,
        videoPath: targetFile
      })

      try {
        addHistoryEntry({
          id: req.itemId,
          title: req.title,
          channel: req.channel || '',
          thumbnail: thumbResult.protocolUrl || req.thumbnailUrl || '',
          thumbnailPath: thumbResult.thumbnailPath,
          sourceUrl: req.url,
          mode: req.mode,
          quality: req.quality,
          aspectRatio: finalAspectRatio,
          resolution: finalResolution,
          duration: finalDuration,
          durationFormatted: formatDuration(finalDuration),
          editorReady: req.editorReady,
          outputPath: targetFile,
          fileSize: recordedTime || 'Completed',
          timestamp: Date.now()
        })
      } catch (e) {
        console.warn('[History] Error recording HLS history entry:', e)
      }

      try {
        addVaultItem({
          id: req.itemId,
          title: req.title,
          channel: req.channel,
          sourceUrl: req.url,
          platform: detectPlatform(req.url),
          filePath: targetFile,
          thumbnailPath: thumbResult.protocolUrl || '',
          duration: finalDuration,
          durationFormatted: formatDuration(finalDuration),
          resolution: finalResolution,
          aspectRatio: finalAspectRatio,
          type: 'video',
          tags: [
            'Video',
            finalAspectRatio,
            ...(finalAspectRatio === '9:16'
              ? ['Vertical']
              : finalAspectRatio === '4:5'
              ? ['Vertical', 'Portrait']
              : finalAspectRatio === '1:1'
              ? ['Square']
              : finalAspectRatio === '16:9'
              ? ['Landscape']
              : [])
          ],
          fileSizeFormatted: recordedTime || 'Stream',
          createdAt: Date.now()
        })
      } catch (e) {
        console.warn('[Vault] Auto-indexing HLS failed:', e)
      }

      onProgress({
        itemId: req.itemId,
        percent: 100,
        speed: '',
        eta: '',
        downloadedSize: recordedTime,
        totalSize: recordedTime,
        status: 'completed',
        outputPath: targetFile
      })

      triggerSmartRules('media:completed', {
        targetFile,
        url: req.url,
        filename: req.title,
        duration: req.duration,
        aspectRatio: req.aspectRatio
      }).catch(() => {})
      checkQueueCompletionAndTriggerAction()
    } else {
      // Clean up 0 B empty file if ffmpeg failed
      if (existsSync(targetFile)) {
        try {
          if (statSync(targetFile).size === 0) {
            unlinkSync(targetFile)
            console.log(`[FFmpeg HLS Fallback ${req.itemId}] Removed 0 B empty file on error: ${targetFile}`)
          }
        } catch (_) {}
      }

      onProgress({
        itemId: req.itemId,
        percent: 0,
        speed: '',
        eta: '',
        downloadedSize: '',
        totalSize: '',
        status: 'error',
        error: 'Failed to download stream via both yt-dlp and ffmpeg HLS engines.'
      })
    }
  })

  proc.on('error', (err) => {
    activeProcesses.delete(req.itemId)
    onProgress({
      itemId: req.itemId,
      percent: 0,
      speed: '',
      eta: '',
      downloadedSize: '',
      totalSize: '',
      status: 'error',
      error: `FFmpeg process error: ${err.message}`
    })
  })
}
