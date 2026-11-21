import { spawn, execSync } from 'child_process'
import { join } from 'path'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { getBinaryPaths } from './binaries'
import { isCookieError, sanitizeYtDlpError } from './ytdlp'
import { TranscriptResult, BrowserCookieType } from '../shared/types'

export interface SubtitleParseResult {
  text: string
  srt: string
  segments: { start: number; end: number; text: string }[]
}

/**
 * Parses raw VTT/SRT content into clean paragraph text, standardized SRT subtitles,
 * and timecoded segment objects ({ start, end, text }).
 */
export function parseSubtitleContent(rawSubtitle: string): SubtitleParseResult {
  const lines = rawSubtitle.replace(/\r\n/g, '\n').split('\n')
  const segments: { start: number; end: number; text: string }[] = []

  let currentStart = -1
  let currentEnd = -1
  let currentTexts: string[] = []
  let lastText = ''

  function parseTime(t: string): number {
    const clean = t.trim().replace(',', '.')
    const parts = clean.split(':')
    if (parts.length === 3) {
      return parseFloat(parts[0]) * 3600 + parseFloat(parts[1]) * 60 + parseFloat(parts[2])
    } else if (parts.length === 2) {
      return parseFloat(parts[0]) * 60 + parseFloat(parts[1])
    }
    return 0
  }

  function commitCue() {
    if (currentStart >= 0 && currentEnd >= 0 && currentTexts.length > 0) {
      const combined = currentTexts.join(' ').replace(/\s+/g, ' ').trim()
      if (combined && combined !== lastText) {
        segments.push({
          start: Math.round(currentStart * 1000) / 1000,
          end: Math.round(currentEnd * 1000) / 1000,
          text: combined
        })
        lastText = combined
      }
    }
    currentStart = -1
    currentEnd = -1
    currentTexts = []
  }

  const timeRegex = /^((?:\d{2}:)?\d{2}:\d{2}[.,]\d{3})\s+-->\s+((?:\d{2}:)?\d{2}:\d{2}[.,]\d{3})/

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i].trim()
    if (!rawLine) {
      commitCue()
      continue
    }

    if (
      rawLine.startsWith('WEBVTT') ||
      rawLine.startsWith('Kind:') ||
      rawLine.startsWith('Language:') ||
      rawLine.startsWith('NOTE') ||
      /^\d+$/.test(rawLine)
    ) {
      continue
    }

    const match = rawLine.match(timeRegex)
    if (match) {
      commitCue()
      currentStart = parseTime(match[1])
      currentEnd = parseTime(match[2])
      continue
    }

    if (currentStart >= 0) {
      let clean = rawLine
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .trim()
      if (clean) {
        currentTexts.push(clean)
      }
    }
  }
  commitCue()

  function formatSrtTime(sec: number): string {
    const h = Math.floor(sec / 3600)
    const m = Math.floor((sec % 3600) / 60)
    const s = Math.floor(sec % 60)
    const ms = Math.floor((sec % 1) * 1000)
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`
  }

  const srtCues = segments
    .map((seg, idx) => `${idx + 1}\n${formatSrtTime(seg.start)} --> ${formatSrtTime(seg.end)}\n${seg.text}\n`)
    .join('\n')

  const plainText = cleanSubtitleText(rawSubtitle)

  return {
    text: plainText,
    srt: srtCues,
    segments
  }
}

/**
 * Clean VTT/SRT text into human-readable paragraphs, removing timestamps,
 * tags (<c>, <00:00:00>, <b>, etc.) and deduplicating rolling subtitle repeats.
 */
export function cleanSubtitleText(rawSubtitle: string): string {
  // Normalize line endings
  const lines = rawSubtitle.replace(/\r\n/g, '\n').split('\n')
  const cleanedLines: string[] = []
  let lastLine = ''

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim()

    // Skip empty lines
    if (!line) continue

    // Skip WEBVTT header & cues
    if (
      line.startsWith('WEBVTT') ||
      line.startsWith('Kind:') ||
      line.startsWith('Language:') ||
      line.startsWith('NOTE') ||
      /^\d+$/.test(line) // SRT cue number
    ) {
      continue
    }

    // Skip timestamp lines: e.g. 00:00:01.360 --> 00:00:03.040
    if (/^\d{2}:\d{2}(?::\d{2})?[.,]\d{3}\s+-->\s+\d{2}:\d{2}(?::\d{2})?[.,]\d{3}/.test(line)) {
      continue
    }

    // Strip HTML/VTT tags like <c.colorE5E5E5>, </c>, <00:01:23.456>, <b>, <i>, etc.
    line = line.replace(/<[^>]+>/g, '').trim()

    // Decode HTML entities
    line = line
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")

    if (!line) continue

    // Filter out duplicate rolling auto-captions (YouTube often repeats previous phrase)
    if (line === lastLine) continue
    if (lastLine && line.startsWith(lastLine)) {
      line = line.slice(lastLine.length).trim()
    }

    if (line) {
      cleanedLines.push(line)
      lastLine = line
    }
  }

  // Group sentences into readable paragraphs (approx every 4-6 lines or on sentence endings)
  const paragraphs: string[] = []
  let currentPara: string[] = []

  for (const line of cleanedLines) {
    currentPara.push(line)
    if (currentPara.length >= 4 && /[.!?♪]$/.test(line)) {
      paragraphs.push(currentPara.join(' '))
      currentPara = []
    }
  }

  if (currentPara.length > 0) {
    paragraphs.push(currentPara.join(' '))
  }

  return paragraphs.join('\n\n')
}

// Detect if Node.js is accessible to pass to yt-dlp for JS challenge solving
let cachedHasNode: boolean | null = null
function isNodeAvailable(): boolean {
  if (cachedHasNode !== null) return cachedHasNode
  try {
    execSync('where.exe node', { stdio: 'ignore' })
    cachedHasNode = true
  } catch {
    cachedHasNode = false
  }
  return cachedHasNode
}

/**
 * Robust transcript extraction using bundled yt-dlp.
 * Prioritizes original spoken captions (en-orig), standard English, and regional variants,
 * then cleans and formats into readable paragraphs.
 */
export async function fetchTranscript(
  targetUrl: string,
  videoTitle?: string,
  cookiesBrowser?: BrowserCookieType
): Promise<TranscriptResult> {
  const { ytDlp } = getBinaryPaths()
  const displayTitle = videoTitle || 'Video Transcript'
  const tempDir = mkdtempSync(join(tmpdir(), 'snipr-trans-'))

  try {
    const hasNode = isNodeAvailable()
    const args: string[] = [
      '--no-config',
      ...(hasNode ? ['--js-runtimes', 'node'] : []),
      '--skip-download',
      '--write-subs',
      '--write-auto-subs',
      // Prioritize English spoken original, English variants, and fallback
      '--sub-langs',
      'en-orig,en,en-US,en-GB,en.*',
      '--sub-format',
      'vtt',
      '--no-playlist',
      '--no-warnings'
    ]

    if (cookiesBrowser && cookiesBrowser !== 'none') {
      args.push('--cookies-from-browser', cookiesBrowser)
    }

    args.push(
      '-P',
      tempDir,
      '-o',
      'sub.%(ext)s',
      targetUrl
    )

    console.log(`[Transcript] Spawning yt-dlp for subtitle extraction (hasNode: ${hasNode})...`)

    let stderrBuffer = ''

    await new Promise<void>((resolve) => {
      const proc = spawn(ytDlp, args, { windowsHide: true })

      proc.stdout?.on('data', (d) => {
        const str = d.toString().trim()
        if (str) console.log(`[Transcript] yt-dlp: ${str}`)
      })

      proc.stderr?.on('data', (d) => {
        const str = d.toString().trim()
        if (str) {
          stderrBuffer += str + '\n'
          console.log(`[Transcript] yt-dlp err: ${str}`)
        }
      })

      // Crucial: resolve regardless of exit code because yt-dlp can exit with 1
      // on secondary warnings or partial lang misses even when the primary VTT file was downloaded!
      proc.on('close', (code) => {
        console.log(`[Transcript] yt-dlp finished with exit code ${code}`)
        resolve()
      })

      proc.on('error', (err) => {
        console.warn('[Transcript] spawn error:', err)
        resolve()
      })
    })

    const files = readdirSync(tempDir)
    console.log(`[Transcript] Files generated in tempDir:`, files)

    // Select the best subtitle file from the downloaded items
    const subFile =
      files.find((f) => f.includes('en-orig') && (f.endsWith('.vtt') || f.endsWith('.srt'))) ||
      files.find((f) => f.includes('en') && (f.endsWith('.vtt') || f.endsWith('.srt'))) ||
      files.find((f) => f.endsWith('.vtt') || f.endsWith('.srt'))

    if (!subFile) {
      // Automatic self-healing: If cookie extraction failed, retry without cookies!
      if (cookiesBrowser && cookiesBrowser !== 'none' && isCookieError(stderrBuffer)) {
        console.warn(
          `[Transcript] Browser cookie extraction failed. Automatically retrying transcript extraction without cookies...`
        )
        return await fetchTranscript(targetUrl, videoTitle, 'none')
      }

      console.warn('[Transcript] No subtitle files matched in tempDir')
      return {
        title: displayTitle,
        language: 'en',
        text: 'No captions or transcript could be found for this video. The creator may not have enabled subtitles.',
        segments: []
      }
    }

    const raw = readFileSync(join(tempDir, subFile), 'utf-8')
    const parsed = parseSubtitleContent(raw)

    return {
      title: displayTitle,
      language: subFile.includes('en-orig') ? 'en-orig' : 'en',
      text: parsed.text || 'No readable speech was detected in this media.',
      srt: parsed.srt,
      segments: parsed.segments
    }
  } catch (error: any) {
    console.error('[Transcript] Extraction caught unexpected error:', error)
    return {
      title: displayTitle,
      language: 'en',
      text: `Unable to extract transcript: ${error?.message || 'Unknown extraction error'}.`,
      segments: []
    }
  } finally {
    try {
      rmSync(tempDir, { recursive: true, force: true })
    } catch (_) {}
  }
}
