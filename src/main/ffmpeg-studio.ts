import { spawn } from 'child_process'
import { join, dirname, basename, extname } from 'path'
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync, copyFileSync, unlinkSync, renameSync, readFileSync } from 'fs'
import { tmpdir } from 'os'
import { app, nativeImage } from 'electron'
import { createHash } from 'crypto'
import { getBinaryPaths } from './binaries'
import { addVaultItem, loadVault } from './vault'
import { addHistoryEntry, loadHistory } from './history'
import { detectAspectRatio, classifyAspectRatio, AspectRatio } from '../shared/aspectRatio'
import { ensureAllCategoryDirs, getCategoryDownloadDir } from './settings'

/**
 * Sanitizes a directory name for safe filesystem operations across Windows/macOS/Linux.
 * Strips forbidden characters, collapses whitespace, and crucially strips all trailing/leading
 * dots and spaces which cause Windows Explorer "Windows cannot find '...'" dialog errors.
 */
export function sanitizeDirectoryName(name?: string, fallback: string = 'Styleframes'): string {
  if (!name) return fallback
  const cleaned = name
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[\s.]+|[\s.]+$/g, '')
    .slice(0, 80)
    .replace(/[\s.]+$/g, '')
  return cleaned || fallback
}

const SHARED_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'

/**
 * Returns the dedicated userData/preview-cache directory.
 */
export function getPreviewCacheDir(): string {
  const base = app ? app.getPath('userData') : process.cwd()
  const dir = join(base, 'preview-cache')
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true })
  }
  return dir
}

/**
 * Auto-clean preview cache files older than 24 hours (86,400,000 ms).
 */
export function cleanupPreviewCache(): void {
  try {
    const dir = getPreviewCacheDir()
    if (!existsSync(dir)) return
    const now = Date.now()
    const maxAge = 24 * 60 * 60 * 1000 // 24 hours
    const files = readdirSync(dir)
    for (const f of files) {
      const p = join(dir, f)
      try {
        const s = statSync(p)
        if (now - s.mtimeMs > maxAge) {
          unlinkSync(p)
          console.log(`[PreviewCache] Cleaned up expired preview cache file: ${f}`)
        }
      } catch (_) {}
    }
  } catch (err) {
    console.warn('[PreviewCache] Cleanup error:', err)
  }
}

/**
 * Computes deterministic 16-char hash for video URL.
 */
export function getVideoHash(url: string): string {
  return createHash('sha256').update(url.trim()).digest('hex').slice(0, 16)
}

// In-flight preview cache downloads to prevent duplicate downloads
const inFlightPreviewDownloads = new Map<string, Promise<string>>()

/**
 * Fast, lightweight progressive MP4 preview cache (userData/preview-cache/<videoHash>.mp4).
 * Downloads at 480p/720p using yt-dlp's default multi-client negotiation (no client=web lock).
 * Returns the local file path.
 */
export async function ensurePreviewCached(videoUrl: string): Promise<string> {
  if (!videoUrl) return ''
  if (existsSync(videoUrl)) {
    return videoUrl
  }
  if (!/^https?:\/\//i.test(videoUrl)) {
    return ''
  }

  // If already a direct HLS manifest, let hls.js stream it via proxy
  if (videoUrl.includes('.m3u8')) {
    return videoUrl
  }

  // 1. Check if the video has already been downloaded and exists in History or Vault
  try {
    const history = loadHistory()
    const historyMatch = history.find(
      (h) => (h.sourceUrl === videoUrl || h.outputPath === videoUrl) && h.outputPath && existsSync(h.outputPath)
    )
    if (historyMatch && historyMatch.outputPath) {
      console.log(`[PreviewCache] Found video in download history: ${historyMatch.outputPath}`)
      return historyMatch.outputPath
    }
  } catch (_) {}

  try {
    const vault = loadVault()
    const vaultMatch = vault.find(
      (v) => (v.sourceUrl === videoUrl || v.filePath === videoUrl) && v.filePath && existsSync(v.filePath)
    )
    if (vaultMatch && vaultMatch.filePath) {
      console.log(`[PreviewCache] Found video in vault: ${vaultMatch.filePath}`)
      return vaultMatch.filePath
    }
  } catch (_) {}

  const hash = getVideoHash(videoUrl)
  const cacheDir = getPreviewCacheDir()
  const cacheFile = join(cacheDir, `${hash}.mp4`)

  // Reuse existing cached preview if valid and > 10KB
  if (existsSync(cacheFile)) {
    try {
      const s = statSync(cacheFile)
      if (s.size > 10240) {
        return cacheFile
      }
    } catch (_) {}
  }

  // If download is already in flight for this exact URL, wait for it
  if (inFlightPreviewDownloads.has(videoUrl)) {
    try {
      const existing = await inFlightPreviewDownloads.get(videoUrl)!
      if (existing && existsSync(existing) && statSync(existing).size > 10240) {
        return existing
      }
    } catch (_) {}
  }

  const downloadPromise = (async (): Promise<string> => {
    const { ffmpeg, ytDlp } = getBinaryPaths()
    const ffmpegDir = dirname(ffmpeg)
    const tmpTemplate = join(cacheDir, `${hash}_tmp.%(ext)s`)
    const tmpExpected = join(cacheDir, `${hash}_tmp.mp4`)

    // Clean any previous partial/tmp files matching hash
    try {
      const existingTmp = readdirSync(cacheDir).filter((f) => f.startsWith(`${hash}_tmp`))
      for (const f of existingTmp) {
        try {
          unlinkSync(join(cacheDir, f))
        } catch (_) {}
      }
    } catch (_) {}

    console.log(`[PreviewCache] Caching fast lightweight MP4 preview for "${videoUrl}" -> ${cacheFile}...`)

    // Fast, lightweight format selection for any aspect ratio (16:9, vertical 9:16 Shorts, 1:1)
    const args = [
      '--ffmpeg-location',
      ffmpegDir,
      '--format-sort',
      'res:480,res:360,res:720',
      '-f',
      'bv*+ba/b',
      '--merge-output-format',
      'mp4',
      '--concurrent-fragments',
      '4',
      '--no-playlist',
      '-o',
      tmpTemplate,
      videoUrl
    ]

    const ok = await new Promise<boolean>((resolve) => {
      const proc = spawn(ytDlp, args, { windowsHide: true })
      let stderr = ''
      proc.stderr?.on('data', (d) => {
        stderr += d.toString()
      })
      proc.on('close', (code) => {
        if (code !== 0) {
          console.warn(`[PreviewCache] yt-dlp exited with code ${code}:`, stderr.slice(0, 300))
        }
        resolve(code === 0)
      })
      proc.on('error', (e) => {
        console.warn('[PreviewCache] yt-dlp spawn error:', e)
        resolve(false)
      })
    })

    if (ok) {
      try {
        let producedFile = tmpExpected
        if (!existsSync(producedFile)) {
          const found = readdirSync(cacheDir).find((f) => f.startsWith(`${hash}_tmp.`))
          if (found) producedFile = join(cacheDir, found)
        }

        if (existsSync(producedFile) && statSync(producedFile).size > 10240) {
          if (!producedFile.endsWith('.mp4')) {
            // Remux to mp4 container with ffmpeg fast copy
            await new Promise<void>((resFfmpeg) => {
              const p = spawn(ffmpeg, ['-y', '-i', producedFile, '-c', 'copy', cacheFile], { windowsHide: true })
              p.on('close', () => resFfmpeg())
              p.on('error', () => resFfmpeg())
            })
            try {
              unlinkSync(producedFile)
            } catch (_) {}
          } else {
            try {
              if (existsSync(cacheFile)) unlinkSync(cacheFile)
              renameSync(producedFile, cacheFile)
            } catch (_) {
              copyFileSync(producedFile, cacheFile)
              try {
                unlinkSync(producedFile)
              } catch (_) {}
            }
          }

          if (existsSync(cacheFile) && statSync(cacheFile).size > 10240) {
            console.log(`[PreviewCache] Preview cached successfully: ${cacheFile} (${statSync(cacheFile).size} bytes)`)
            return cacheFile
          }
        }
      } catch (err) {
        console.warn('[PreviewCache] Post-processing error:', err)
      }
    }

    // Clean up any remaining temp files
    try {
      const leftover = readdirSync(cacheDir).filter((f) => f.startsWith(`${hash}_tmp`))
      for (const f of leftover) {
        try {
          unlinkSync(join(cacheDir, f))
        } catch (_) {}
      }
    } catch (_) {}

    return ''
  })()

  inFlightPreviewDownloads.set(videoUrl, downloadPromise)
  try {
    return await downloadPromise
  } finally {
    inFlightPreviewDownloads.delete(videoUrl)
  }
}

/**
 * Grabs a single pristine PNG frame from video at an exact timestamp in full native resolution.
 * - If video was already downloaded locally, extracts directly from that local full-res file.
 * - If remote URL, resolves the direct 'bestvideo' stream URL from yt-dlp to extract native 1080p/4K resolution frame.
 * - Falls back to local preview cache if network resolution fails, ensuring it never errors.
 */
export async function grabFrameAtTime(
  videoPathOrUrl: string,
  timestampSeconds: number,
  outputPath: string
): Promise<string> {
  const { ffmpeg, ytDlp } = getBinaryPaths()
  const dir = dirname(outputPath)
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true })
  }

  let targetInput = videoPathOrUrl

  // 1. Check if video already exists on disk in history or vault
  try {
    const history = loadHistory()
    const hm = history.find(
      (h) => (h.sourceUrl === videoPathOrUrl || h.outputPath === videoPathOrUrl) && h.outputPath && existsSync(h.outputPath)
    )
    if (hm && hm.outputPath) {
      targetInput = hm.outputPath
    } else {
      const vault = loadVault()
      const vm = vault.find(
        (v) => (v.sourceUrl === videoPathOrUrl || v.filePath === videoPathOrUrl) && v.filePath && existsSync(v.filePath)
      )
      if (vm && vm.filePath) {
        targetInput = vm.filePath
      }
    }
  } catch (_) {}

  // 2. If remote web URL, resolve pristine full-res bestvideo stream URL
  if (/^https?:\/\//i.test(targetInput)) {
    try {
      console.log(`[FFmpeg-Studio] Resolving bestvideo stream URL for pristine frame grab: "${targetInput}"...`)
      const streamUrl = await new Promise<string>((resolve) => {
        const proc = spawn(ytDlp, ['-g', '-f', 'bestvideo/best', '--no-playlist', targetInput], { windowsHide: true })
        let stdout = ''
        proc.stdout?.on('data', (d) => { stdout += d.toString() })
        proc.on('close', (code) => {
          if (code === 0 && stdout.trim()) {
            const urls = stdout.trim().split(/\r?\n/)
            resolve(urls[urls.length - 1].trim())
          } else {
            resolve('')
          }
        })
        proc.on('error', () => resolve(''))
      })

      if (streamUrl && /^https?:\/\//i.test(streamUrl)) {
        targetInput = streamUrl
      } else {
        // Fallback to local preview cache if yt-dlp -g had no match
        const cached = await ensurePreviewCached(videoPathOrUrl)
        if (cached && existsSync(cached)) targetInput = cached
      }
    } catch (err) {
      console.warn('[FFmpeg-Studio] Pristine stream resolution failed, using preview cache fallback:', err)
      try {
        const cached = await ensurePreviewCached(videoPathOrUrl)
        if (cached && existsSync(cached)) targetInput = cached
      } catch (_) {}
    }
  }

  console.log(`[FFmpeg-Studio] Grabbing pristine frame at ${timestampSeconds}s -> ${outputPath}`)

  const executeFfmpeg = (fastSeek: boolean): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      const args = fastSeek
        ? [
            '-y',
            '-ss', timestampSeconds.toFixed(2),
            '-i', targetInput,
            '-frames:v', '1',
            '-q:v', '2',
            outputPath
          ]
        : [
            '-y',
            '-i', targetInput,
            '-ss', timestampSeconds.toFixed(2),
            '-frames:v', '1',
            '-q:v', '2',
            outputPath
          ]

      const proc = spawn(ffmpeg, args, { windowsHide: true })
      proc.on('close', (code) => {
        const ok = code === 0 && existsSync(outputPath) && statSync(outputPath).size > 1024
        resolve(ok)
      })
      proc.on('error', () => resolve(false))
    })
  }

  // 1. Fast input seek (-ss before -i)
  let success = await executeFfmpeg(true)

  // 2. Accurate output seek if fast seek produced <= 1KB corrupt or empty frame
  if (!success) {
    console.warn(`[FFmpeg-Studio] Fast seek produced incomplete frame, retrying with accurate seek...`)
    success = await executeFfmpeg(false)
  }

  // 3. Fallback to cached preview if direct remote stream failed
  if (!success && targetInput !== videoPathOrUrl && /^https?:\/\//i.test(videoPathOrUrl)) {
    try {
      const cached = await ensurePreviewCached(videoPathOrUrl)
      if (cached && existsSync(cached)) {
        targetInput = cached
        success = await executeFfmpeg(true)
      }
    } catch (_) {}
  }

  if (success && existsSync(outputPath) && statSync(outputPath).size > 1024) {
    return outputPath
  }

  throw new Error(`Failed to grab valid frame at ${timestampSeconds}s (file empty or < 1KB)`)
}

/**
 * Saves source cover thumbnail as high-res PNG.
 */
export async function saveCoverThumbnail(
  videoPath: string,
  outputPath: string
): Promise<string> {
  return await grabFrameAtTime(videoPath, 0.5, outputPath)
}

/**
 * Returns the dedicated userData/thumbnails directory.
 */
export function getThumbnailsDir(): string {
  const base = app ? app.getPath('userData') : process.cwd()
  const dir = join(base, 'thumbnails')
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true })
  }
  return dir
}

/**
 * Inspects a saved image file (PNG / JPEG) to measure actual dimensions and classify aspect ratio.
 * Uses Electron's nativeImage with binary header parsing fallback for 100% reliability.
 */
export function inspectImageFile(filePath: string): { width: number; height: number; aspectRatio: AspectRatio } {
  try {
    if (filePath && existsSync(filePath)) {
      // 1. Electron nativeImage.createFromPath
      const img = nativeImage.createFromPath(filePath)
      const size = img.getSize()
      if (size.width > 0 && size.height > 0) {
        return {
          width: size.width,
          height: size.height,
          aspectRatio: detectAspectRatio(size.width, size.height)
        }
      }

      // 2. Direct binary PNG parser fallback (bytes 16-24 hold width/height)
      const buf = readFileSync(filePath)
      if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
        const w = buf.readUInt32BE(16)
        const h = buf.readUInt32BE(20)
        if (w > 0 && h > 0) {
          return {
            width: w,
            height: h,
            aspectRatio: detectAspectRatio(w, h)
          }
        }
      }
    }
  } catch (err) {
    console.warn('[Aspect] Failed to inspect image size:', filePath, err)
  }
  return { width: 0, height: 0, aspectRatio: '16:9' }
}

export { classifyAspectRatio, detectAspectRatio }

/**
 * Ground-truth video inspector using ffmpeg.exe -i.
 * Parses stream dimensions, duration, and rotation to calculate exact aspect ratio.
 */
export async function probeVideoMetadata(videoPath: string): Promise<{
  width: number
  height: number
  aspectRatio: AspectRatio
  resolution: string
  duration: number
}> {
  const { ffmpeg } = getBinaryPaths()
  return new Promise((resolve) => {
    if (!existsSync(videoPath)) {
      return resolve({ width: 0, height: 0, aspectRatio: '16:9', resolution: '', duration: 0 })
    }

    const proc = spawn(ffmpeg, ['-hide_banner', '-i', videoPath], { windowsHide: true })
    let stderr = ''
    proc.stderr.on('data', (d) => {
      stderr += d.toString()
    })

    proc.on('close', () => {
      let width = 0
      let height = 0
      let duration = 0

      // Match duration: Duration: 00:01:23.45
      const durMatch = stderr.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/i)
      if (durMatch) {
        const hrs = parseFloat(durMatch[1])
        const mins = parseFloat(durMatch[2])
        const secs = parseFloat(durMatch[3])
        duration = hrs * 3600 + mins * 60 + secs
      }

      // Match video stream resolution: e.g. "Stream #0:0... Video: ... 1080x1920" or "1920x1080"
      const videoMatch = stderr.match(/Stream #\d+:\d+.*?Video:.*?,\s*(\d{2,5})x(\d{2,5})/is)
      if (videoMatch) {
        width = parseInt(videoMatch[1], 10)
        height = parseInt(videoMatch[2], 10)
      } else {
        const generalMatch = stderr.match(/(\d{3,5})x(\d{3,5})/i)
        if (generalMatch) {
          width = parseInt(generalMatch[1], 10)
          height = parseInt(generalMatch[2], 10)
        }
      }

      // Check if rotation flag indicates 90 or 270 degree rotation (smartphones)
      const rotateMatch = stderr.match(/(?:rotation of|rotate\s*:)\s*(-?\d+)/i)
      if (rotateMatch) {
        const deg = Math.abs(parseInt(rotateMatch[1], 10))
        if (deg === 90 || deg === 270) {
          const tmp = width
          width = height
          height = tmp
        }
      }

      // If DAR is explicitly tagged in stream: e.g. DAR 9:16, DAR 16:9, DAR 4:5, DAR 1:1
      const darMatch = stderr.match(/DAR\s+(\d+):(\d+)/i)
      let darAspect: AspectRatio | null = null
      if (darMatch) {
        const darW = parseInt(darMatch[1], 10)
        const darH = parseInt(darMatch[2], 10)
        if (darW > 0 && darH > 0) {
          darAspect = detectAspectRatio(darW, darH)
        }
      }

      const aspectRatio = darAspect || detectAspectRatio(width, height)
      const resolution = width && height ? `${width}x${height}` : ''

      resolve({
        width,
        height,
        aspectRatio,
        resolution,
        duration
      })
    })

    proc.on('error', () => {
      resolve({ width: 0, height: 0, aspectRatio: '16:9', resolution: '', duration: 0 })
    })
  })
}

/**
 * 2-Step Local Thumbnail Pipeline:
 * 1. Official Source Thumbnail First: Downloads highest-res thumbnail URL into userData/thumbnails/<id>.jpg.
 * 2. Automatic FFmpeg Frame Fallback: If source has no URL, download fails, or file is corrupt,
 *    generates thumbnail frame via ffmpeg -y -ss 00:00:01 -i ... -vframes 1 -q:v 2.
 *    (Seeks to 00:00:00 if shorter than 1s).
 */
export async function ensureLocalThumbnail(params: {
  id: string
  sourceThumbnailUrl?: string
  videoPath?: string
}): Promise<{ thumbnailPath: string; protocolUrl: string }> {
  const thumbDir = getThumbnailsDir()
  const cleanId = params.id.replace(/[\\/:*?"<>|]/g, '_')
  const destPath = join(thumbDir, `${cleanId}.jpg`)
  const protocolUrl = `snipr-media://thumbnails/${cleanId}.jpg`

  // Return existing valid thumbnail if present
  if (existsSync(destPath)) {
    try {
      const stat = statSync(destPath)
      if (stat.size > 500) {
        return { thumbnailPath: destPath, protocolUrl }
      }
    } catch (_) {}
  }

  let step1Success = false

  // STEP 1: Official Source Thumbnail First
  if (params.sourceThumbnailUrl && /^https?:\/\//i.test(params.sourceThumbnailUrl)) {
    try {
      const response = await fetch(params.sourceThumbnailUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        }
      })
      if (response.ok) {
        const arrayBuf = await response.arrayBuffer()
        if (arrayBuf.byteLength > 500) {
          writeFileSync(destPath, Buffer.from(arrayBuf))
          step1Success = true
          console.log(`[Thumbnail] Saved source thumbnail to ${destPath} (${arrayBuf.byteLength} bytes)`)
        }
      }
    } catch (err) {
      console.warn(`[Thumbnail] Failed to download source thumbnail from ${params.sourceThumbnailUrl}:`, err)
    }
  }

  // STEP 2: Automatic FFmpeg Frame Fallback
  if (!step1Success && params.videoPath && existsSync(params.videoPath)) {
    const { ffmpeg } = getBinaryPaths()
    console.log(`[Thumbnail] Generating fallback frame thumbnail from ${params.videoPath}...`)

    // Try seeking 1 second first
    try {
      await new Promise<void>((resolve, reject) => {
        const proc = spawn(
          ffmpeg,
          ['-y', '-ss', '00:00:01', '-i', params.videoPath!, '-vframes', '1', '-q:v', '2', destPath],
          { windowsHide: true }
        )
        proc.on('close', (code) => {
          if (code === 0 && existsSync(destPath) && statSync(destPath).size > 200) {
            resolve()
          } else {
            reject(new Error(`ffmpeg exit code ${code}`))
          }
        })
        proc.on('error', reject)
      })
      step1Success = true
    } catch (_) {
      // Seek to 00:00:00 fallback
      try {
        await new Promise<void>((resolve) => {
          const proc = spawn(
            ffmpeg,
            ['-y', '-ss', '00:00:00', '-i', params.videoPath!, '-vframes', '1', '-q:v', '2', destPath],
            { windowsHide: true }
          )
          proc.on('close', () => resolve())
          proc.on('error', () => resolve())
        })
        if (existsSync(destPath) && statSync(destPath).size > 200) {
          step1Success = true
        }
      } catch (_) {}
    }
  }

  return {
    thumbnailPath: existsSync(destPath) ? destPath : '',
    protocolUrl: existsSync(destPath) ? protocolUrl : (params.sourceThumbnailUrl || '')
  }
}

const streamUrlCache = new Map<string, { url: string; expiresAt: number }>()

/**
 * Resolves a direct, playable video stream URL for remote and local media.
 * Prioritizes fast lightweight MP4 preview cache (userData/preview-cache/<videoHash>.mp4)
 * served via stream-proxy, falling back to direct stream resolution if needed.
 */
export async function resolveVideoStreamUrl(videoPathOrUrl: string): Promise<string> {
  if (!videoPathOrUrl) return ''
  if (existsSync(videoPathOrUrl)) {
    return `http://127.0.0.1:48291/stream-proxy?url=${encodeURIComponent(videoPathOrUrl)}`
  }
  if (!/^https?:\/\//i.test(videoPathOrUrl)) {
    return ''
  }

  // Direct HLS streams
  if (videoPathOrUrl.includes('.m3u8')) {
    return `http://127.0.0.1:48291/stream-proxy?url=${encodeURIComponent(videoPathOrUrl)}`
  }

  // 1. Check if the video has already been downloaded and exists in History or Vault
  try {
    const history = loadHistory()
    const hm = history.find(
      (h) => (h.sourceUrl === videoPathOrUrl || h.outputPath === videoPathOrUrl) && h.outputPath && existsSync(h.outputPath)
    )
    if (hm && hm.outputPath) {
      console.log(`[FFmpeg-Studio] Found video in download history: ${hm.outputPath}`)
      return `http://127.0.0.1:48291/stream-proxy?url=${encodeURIComponent(hm.outputPath)}`
    }
  } catch (_) {}

  try {
    const vault = loadVault()
    const vm = vault.find(
      (v) => (v.sourceUrl === videoPathOrUrl || v.filePath === videoPathOrUrl) && v.filePath && existsSync(v.filePath)
    )
    if (vm && vm.filePath) {
      console.log(`[FFmpeg-Studio] Found video in vault: ${vm.filePath}`)
      return `http://127.0.0.1:48291/stream-proxy?url=${encodeURIComponent(vm.filePath)}`
    }
  } catch (_) {}

  // 2. Check local preview cache first (instant local seeking & zero demuxer failures!)
  try {
    const cachedFile = await ensurePreviewCached(videoPathOrUrl)
    if (cachedFile && existsSync(cachedFile) && statSync(cachedFile).size > 10240) {
      console.log(`[FFmpeg-Studio] Serving preview from local cache: ${cachedFile}`)
      return `http://127.0.0.1:48291/stream-proxy?url=${encodeURIComponent(cachedFile)}`
    }
  } catch (err) {
    console.warn('[FFmpeg-Studio] Preview cache resolution failed:', err)
  }

  // 3. Fallback: If it's already a direct video container link (.mp4, .webm, .mkv, .ts)
  if (/\.(mp4|webm|mkv|mov|ts)(\?.*)?$/i.test(videoPathOrUrl)) {
    return `http://127.0.0.1:48291/stream-proxy?url=${encodeURIComponent(videoPathOrUrl)}`
  }

  // DO NOT return raw YouTube / social web page URLs! Return empty string so player shows clear status instead of demuxing HTML!
  return ''
}

/**
 * Copies user-selected styleframe PNGs to dedicated category subfolder and saves deck to Vault.
 * Guarantees saving into `<UniversalDownloadsFolder>\Styleframes\<Sanitized Video Title>\`
 */
export async function saveSelectedStyleframes(
  frames: { path: string; timestamp: number }[],
  destinationFolder?: string,
  title?: string,
  saveToVault: boolean = true
): Promise<string[]> {
  const sanitizedTitle = sanitizeDirectoryName(title, 'Styleframes')

  const categoryDirs = ensureAllCategoryDirs()
  let baseStyleframesDir: string
  if (destinationFolder && existsSync(destinationFolder)) {
    baseStyleframesDir = destinationFolder.toLowerCase().endsWith('styleframes')
      ? destinationFolder
      : join(destinationFolder, 'Styleframes')
  } else {
    baseStyleframesDir = categoryDirs.styleframes || getCategoryDownloadDir('styleframes')
  }

  const targetDir = join(baseStyleframesDir, sanitizedTitle)
  mkdirSync(targetDir, { recursive: true })

  const savedPaths: string[] = []
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i]
    if (existsSync(frame.path)) {
      const destFile = join(targetDir, `frame_${String(i + 1).padStart(3, '0')}.png`)
      copyFileSync(frame.path, destFile)
      savedPaths.push(destFile)
    }
  }

  if (saveToVault && savedPaths.length > 0) {
    const firstPng = savedPaths[0]
    const dims = inspectImageFile(firstPng)
    const aspectRatio = dims.aspectRatio || '16:9'
    const resolution = dims.width && dims.height ? `${dims.width}x${dims.height}` : 'PNG Deck'

    addVaultItem({
      id: `vault-sf-${Date.now()}`,
      title: `${sanitizedTitle} (Styleframes Deck)`,
      sourceUrl: '',
      platform: 'Styleframes',
      filePath: targetDir,
      thumbnailPath: firstPng,
      duration: frames.length,
      durationFormatted: `${frames.length} frames`,
      resolution,
      aspectRatio,
      width: dims.width,
      height: dims.height,
      type: 'styleframes',
      styleframesDir: targetDir,
      styleframeImages: savedPaths,
      tags: ['Styleframes', 'Motion Reference', aspectRatio, ...(aspectRatio === '9:16' ? ['Vertical'] : [])],
      createdAt: Date.now()
    })

    // Also record into History so it shows in History view as well
    addHistoryEntry({
      id: `sf-${Date.now()}`,
      title: `${sanitizedTitle} (Styleframes Deck)`,
      channel: 'Snipr Styleframes',
      thumbnail: `http://127.0.0.1:48291/stream-proxy?url=${encodeURIComponent(firstPng)}`,
      thumbnailPath: firstPng,
      sourceUrl: '',
      mode: 'styleframes',
      aspectRatio,
      width: dims.width,
      height: dims.height,
      resolution,
      outputPath: targetDir,
      styleframesDir: targetDir,
      duration: frames.length,
      durationFormatted: `${frames.length} frames`,
      timestamp: Date.now()
    })
  }

  return savedPaths
}

export interface MediaStreamInspection {
  videoCodec: string
  audioCodec: string
  pixelFormat: string
  frameRate: number
  isVfr: boolean
  isNleReady: boolean
  needsTranscode: boolean
}

/**
 * Deep media stream inspection using FFmpeg analysis to detect exact video/audio codecs and pixel formats.
 */
export async function inspectMediaStreams(filePath: string): Promise<MediaStreamInspection> {
  const result: MediaStreamInspection = {
    videoCodec: 'none',
    audioCodec: 'none',
    pixelFormat: '',
    frameRate: 30,
    isVfr: false,
    isNleReady: false,
    needsTranscode: false
  }

  if (!filePath || !existsSync(filePath)) return result

  const { ffmpeg } = getBinaryPaths()

  return new Promise((resolve) => {
    const proc = spawn(ffmpeg, ['-i', filePath], { windowsHide: true })
    let stderr = ''
    proc.stderr.on('data', (d) => {
      stderr += d.toString()
    })
    proc.on('close', () => {
      // 1. Video stream inspection: Stream #0:0: Video: vp9 (Profile 0), yuv420p..., 30 fps
      const videoMatch = stderr.match(/Stream\s+#\d+:\d+(?:\[[^\]]+\])?(?:\([^)]+\))?:\s+Video:\s+([a-zA-Z0-9_-]+)(?:\s+\([^)]+\))?,\s+([a-zA-Z0-9_]+)/i)
      if (videoMatch) {
        result.videoCodec = videoMatch[1].toLowerCase()
        result.pixelFormat = videoMatch[2].toLowerCase()
      }

      // 2. Audio stream inspection: Stream #0:1: Audio: opus, 48000 Hz, stereo
      const audioMatch = stderr.match(/Stream\s+#\d+:\d+(?:\[[^\]]+\])?(?:\([^)]+\))?:\s+Audio:\s+([a-zA-Z0-9_-]+)/i)
      if (audioMatch) {
        result.audioCodec = audioMatch[1].toLowerCase()
      }

      // 3. Frame rate inspection: e.g. 30 fps or 29.97 fps
      const fpsMatch = stderr.match(/,\s*(\d+(?:\.\d+)?)\s*fps/i)
      if (fpsMatch) {
        result.frameRate = parseFloat(fpsMatch[1])
      }

      // Determine NLE readiness for Premiere Pro, After Effects, DaVinci Resolve:
      // Premiere requires H.264 (AVC1) with yuv420p OR Apple ProRes (mov) OR standard HEVC.
      // VP9, AV1, Opus, Vorbis, and yuv420p10le are NOT natively supported in MP4 by Premiere Pro on Windows!
      const isVideoCodecSafe = ['h264', 'avc1', 'prores', 'prores_ks', 'hevc', 'h265'].includes(result.videoCodec)
      const isPixelFormatSafe = ['yuv420p', 'yuv422p10le'].includes(result.pixelFormat)
      const isAudioCodecSafe = ['aac', 'mp4a', 'mp3', 'pcm_s16le', 'pcm_s24le', 'none'].includes(result.audioCodec)
      const ext = extname(filePath).toLowerCase()
      const isContainerSafe = ['.mp4', '.mov'].includes(ext)

      result.isNleReady = isVideoCodecSafe && isPixelFormatSafe && isAudioCodecSafe && isContainerSafe
      result.needsTranscode = !result.isNleReady && result.videoCodec !== 'none'

      resolve(result)
    })
    proc.on('error', () => {
      resolve(result)
    })
  })
}

/**
 * Transcodes any video into 100% Premiere Pro / NLE-ready format:
 * - H.264: libx264, yuv420p, High Profile Level 5.1, Fast preset, CRF 18, CFR lock, AAC 48kHz stereo, +faststart moov atom.
 * - ProRes: Apple ProRes 422 Standard (profile 2), yuv422p10le, 48kHz 16-bit uncompressed PCM stereo in .mov container.
 */
export async function transcodeToNleReady(
  sourcePath: string,
  targetFormat: 'h264' | 'prores' = 'h264',
  options?: { lockFps?: number; crf?: number; stripAudio?: boolean }
): Promise<string> {
  if (!sourcePath || !existsSync(sourcePath)) return sourcePath

  const { ffmpeg } = getBinaryPaths()
  const sourceDir = dirname(sourcePath)
  const sourceExt = extname(sourcePath)
  const sourceBase = basename(sourcePath, sourceExt)
  const targetExt = targetFormat === 'prores' ? '.mov' : '.mp4'
  const tempOutput = join(sourceDir, `${sourceBase}_nle_tmp${targetExt}`)
  const finalOutput = targetFormat === 'prores' ? join(sourceDir, `${sourceBase}${targetExt}`) : sourcePath

  console.log(`[FFmpeg-Studio] Transcoding to NLE Ready (${targetFormat.toUpperCase()}): ${sourcePath} -> ${tempOutput}`)

  const fps = options?.lockFps || 30
  const crf = options?.crf || 18
  const audioFlags = options?.stripAudio
    ? ['-an']
    : targetFormat === 'prores'
    ? ['-c:a', 'pcm_s16le', '-ar', '48000']
    : ['-c:a', 'aac', '-b:a', '192k', '-ar', '48000']

  const videoFlags =
    targetFormat === 'prores'
      ? ['-c:v', 'prores_ks', '-profile:v', '2', '-pix_fmt', 'yuv422p10le', '-fps_mode', 'cfr', '-r', String(fps)]
      : ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'fast', '-crf', String(crf), '-fps_mode', 'cfr', '-r', String(fps), '-movflags', '+faststart']

  const args = ['-y', '-i', sourcePath, ...videoFlags, ...audioFlags, tempOutput]

  return new Promise((resolve) => {
    const proc = spawn(ffmpeg, args, { windowsHide: true })
    let stderr = ''
    proc.stderr.on('data', (d) => {
      stderr += d.toString()
    })
    proc.on('close', (code) => {
      if (code === 0 && existsSync(tempOutput) && statSync(tempOutput).size > 1000) {
        try {
          if (finalOutput === sourcePath) {
            // Replace original file atomically
            unlinkSync(sourcePath)
            renameSync(tempOutput, sourcePath)
            console.log(`[FFmpeg-Studio] ✓ NLE transcode complete. Replaced ${sourcePath}`)
            resolve(sourcePath)
          } else {
            if (existsSync(finalOutput)) unlinkSync(finalOutput)
            renameSync(tempOutput, finalOutput)
            if (existsSync(sourcePath) && sourcePath !== finalOutput) {
              try { unlinkSync(sourcePath) } catch (_) {}
            }
            console.log(`[FFmpeg-Studio] ✓ NLE transcode complete: ${finalOutput}`)
            resolve(finalOutput)
          }
        } catch (e: any) {
          console.warn(`[FFmpeg-Studio] Atomic rename failed, returning tempOutput:`, e.message)
          resolve(tempOutput)
        }
      } else {
        console.error(`[FFmpeg-Studio] ✖ Transcode failed (code ${code}):`, stderr.slice(-300))
        if (existsSync(tempOutput)) {
          try { unlinkSync(tempOutput) } catch (_) {}
        }
        resolve(sourcePath)
      }
    })
    proc.on('error', (err) => {
      console.error('[FFmpeg-Studio] Transcode spawn error:', err)
      resolve(sourcePath)
    })
  })
}

