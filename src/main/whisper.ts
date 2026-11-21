import { app } from 'electron'
import { join } from 'path'
import { existsSync, mkdirSync, createWriteStream, rmSync, readdirSync, readFileSync, unlinkSync, statSync } from 'fs'
import { spawn, execSync } from 'child_process'
import https from 'https'
import http from 'http'
import { getBinaryPaths } from './binaries'
import { WhisperModelSize, WhisperStatus, TranscriptResult } from '../shared/types'

function getWhisperDir(): string {
  const dir = join(app.getPath('userData'), 'whisper')
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true })
  }
  return dir
}

function getModelsDir(): string {
  const dir = join(getWhisperDir(), 'models')
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true })
  }
  return dir
}

export function findWhisperExecutable(): string | null {
  const baseDir = getWhisperDir()
  const possibleNames = ['whisper-cli.exe', 'main.exe']

  for (const name of possibleNames) {
    const directPath = join(baseDir, name)
    if (existsSync(directPath)) return directPath
  }

  // Check subdirectories inside whisper dir in case extracted into a subfolder
  try {
    const entries = readdirSync(baseDir, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.isDirectory()) {
        for (const name of possibleNames) {
          const subPath = join(baseDir, entry.name, name)
          if (existsSync(subPath)) return subPath
        }
      }
    }
  } catch (_) {}

  return null
}

export function getInstalledModels(): WhisperModelSize[] {
  const modelsDir = getModelsDir()
  const installed: WhisperModelSize[] = []
  const candidates: WhisperModelSize[] = ['tiny', 'base', 'small']

  for (const size of candidates) {
    const modelPath = join(modelsDir, `ggml-${size}.bin`)
    if (existsSync(modelPath)) {
      installed.push(size)
    }
  }

  return installed
}

export function getWhisperStatus(): WhisperStatus {
  const exe = findWhisperExecutable()
  const installedModels = getInstalledModels()
  const isInstalled = Boolean(exe && installedModels.length > 0)

  return {
    installed: isInstalled,
    modelsInstalled: installedModels,
    isDownloading: false,
    downloadProgress: 0,
    downloadSpeed: '',
    statusMessage: isInstalled
      ? `Whisper AI ready (${installedModels.join(', ')})`
      : 'Whisper AI is not yet installed'
  }
}

export function deleteWhisperFiles(): boolean {
  const dir = getWhisperDir()
  try {
    if (existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true })
    }
    return true
  } catch (e) {
    console.error('[Whisper] Failed to delete whisper files:', e)
    return false
  }
}

async function getWhisperBinaryUrl(): Promise<string> {
  const fallbackUrl = 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip'
  try {
    const res = await new Promise<string>((resolve, reject) => {
      const req = https.get(
        'https://api.github.com/repos/ggml-org/whisper.cpp/releases',
        { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Snipr/1.0' } },
        (res) => {
          let data = ''
          res.on('data', (c) => (data += c))
          res.on('end', () => resolve(data))
        }
      )
      req.on('error', reject)
      req.setTimeout(6000, () => {
        req.destroy()
        reject(new Error('GitHub API timeout'))
      })
    })

    const releases = JSON.parse(res)
    if (Array.isArray(releases)) {
      for (const rel of releases) {
        if (rel.assets && Array.isArray(rel.assets)) {
          const zipAsset = rel.assets.find((a: any) => a.name === 'whisper-bin-x64.zip')
          if (zipAsset && zipAsset.browser_download_url) {
            return zipAsset.browser_download_url
          }
        }
      }
    }
  } catch (err) {
    console.warn('[Whisper] Could not query latest GitHub release assets, using fallback:', err)
  }
  return fallbackUrl
}

// Helper to follow HTTP redirects and download with progress callback
function downloadFileWithProgress(
  url: string,
  destPath: string,
  onProgress: (percent: number, speed: string, transferredBytes: number, totalBytes: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    let resolved = false
    const requestUrl = (curUrl: string, redirectCount = 0) => {
      if (redirectCount > 10) {
        reject(new Error('Too many HTTP redirects'))
        return
      }

      const client = curUrl.startsWith('https') ? https : http

      const req = client.get(
        curUrl,
        {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Snipr/1.0',
            Accept: '*/*'
          }
        },
        (res) => {
          // Handle HTTP redirects (301, 302, 303, 307, 308)
          if (res.statusCode && [301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
            let nextUrl = res.headers.location
            if (!nextUrl.startsWith('http')) {
              const parsed = new URL(curUrl)
              nextUrl = new URL(nextUrl, parsed.origin).toString()
            }
            requestUrl(nextUrl, redirectCount + 1)
            return
          }

          if (res.statusCode !== 200) {
            reject(new Error(`Failed to download: HTTP ${res.statusCode}`))
            return
          }

          const totalBytes = parseInt(res.headers['content-length'] || '0', 10)
          let downloadedBytes = 0
          let lastTime = Date.now()
          let lastDownloaded = 0
          let speed = ''

          const fileStream = createWriteStream(destPath)

          res.on('data', (chunk) => {
            downloadedBytes += chunk.length
            fileStream.write(chunk)

            const now = Date.now()
            if (now - lastTime >= 250) {
              const timeDiffSec = (now - lastTime) / 1000
              const bytesDiff = downloadedBytes - lastDownloaded
              const speedBytesPerSec = bytesDiff / (timeDiffSec || 1)
              speed = (speedBytesPerSec / (1024 * 1024)).toFixed(1) + ' MB/s'
              lastTime = now
              lastDownloaded = downloadedBytes

              const percent = totalBytes > 0 ? Math.round((downloadedBytes / totalBytes) * 100) : 0
              onProgress(percent, speed, downloadedBytes, totalBytes)
            }
          })

          res.on('end', () => {
            fileStream.end()
          })

          fileStream.on('finish', () => {
            if (!resolved) {
              resolved = true
              onProgress(100, speed, downloadedBytes, totalBytes)
              resolve()
            }
          })

          fileStream.on('error', (err) => {
            if (!resolved) {
              resolved = true
              try {
                if (existsSync(destPath)) unlinkSync(destPath)
              } catch (_) {}
              reject(err)
            }
          })

          res.on('error', (err) => {
            fileStream.end()
            if (!resolved) {
              resolved = true
              try {
                if (existsSync(destPath)) unlinkSync(destPath)
              } catch (_) {}
              reject(err)
            }
          })
        }
      )

      req.on('error', (err) => {
        if (!resolved) {
          resolved = true
          reject(err)
        }
      })
    }

    requestUrl(url)
  })
}

/**
 * Downloads Whisper binary and the chosen model size on demand.
 */
export async function downloadWhisper(
  modelSize: WhisperModelSize = 'base',
  onStatusUpdate: (status: WhisperStatus) => void
): Promise<boolean> {
  const whisperDir = getWhisperDir()
  const modelsDir = getModelsDir()

  let exePath = findWhisperExecutable()

  // 1. Download binary archive if not present
  if (!exePath) {
    onStatusUpdate({
      installed: false,
      modelsInstalled: getInstalledModels(),
      isDownloading: true,
      downloadProgress: 5,
      downloadSpeed: '',
      statusMessage: 'Connecting to Whisper repository...'
    })

    const zipDest = join(whisperDir, 'whisper-bin-x64.zip')
    const binaryUrl = await getWhisperBinaryUrl()

    try {
      await downloadFileWithProgress(binaryUrl, zipDest, (percent, speed, transferredBytes, totalBytes) => {
        onStatusUpdate({
          installed: false,
          modelsInstalled: getInstalledModels(),
          isDownloading: true,
          downloadProgress: Math.min(45, Math.max(5, Math.round(percent * 0.45))),
          downloadSpeed: speed,
          transferredMb: (transferredBytes / (1024 * 1024)).toFixed(1),
          totalMb: (totalBytes / (1024 * 1024)).toFixed(1),
          statusMessage: `Downloading Whisper engine (${percent}%)...`
        })
      })

      // Extract ZIP using PowerShell Expand-Archive
      onStatusUpdate({
        installed: false,
        modelsInstalled: getInstalledModels(),
        isDownloading: true,
        downloadProgress: 48,
        downloadSpeed: '',
        statusMessage: 'Extracting Whisper binaries...'
      })

      execSync(`powershell -NoProfile -Command "Expand-Archive -Path '${zipDest}' -DestinationPath '${whisperDir}' -Force"`, {
        windowsHide: true
      })

      // Remove zip file to save space
      if (existsSync(zipDest)) {
        unlinkSync(zipDest)
      }

      exePath = findWhisperExecutable()
      if (!exePath) {
        throw new Error('Whisper executable not found after extraction')
      }
    } catch (binErr: any) {
      console.error('[Whisper] Failed to download or extract binary:', binErr)
      onStatusUpdate({
        installed: false,
        modelsInstalled: getInstalledModels(),
        isDownloading: false,
        downloadProgress: 0,
        downloadSpeed: '',
        statusMessage: 'Failed to download Whisper binary',
        error: binErr.message
      })
      return false
    }
  }

  // 2. Download the chosen GGML model from Hugging Face
  const modelFile = `ggml-${modelSize}.bin`
  const modelDest = join(modelsDir, modelFile)

  if (!existsSync(modelDest)) {
    onStatusUpdate({
      installed: false,
      modelsInstalled: getInstalledModels(),
      isDownloading: true,
      downloadProgress: 50,
      downloadSpeed: '',
      statusMessage: `Downloading ${modelSize} AI model from Hugging Face...`
    })

    const modelUrl = `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${modelFile}`

    try {
      await downloadFileWithProgress(modelUrl, modelDest, (percent, speed, transferredBytes, totalBytes) => {
        onStatusUpdate({
          installed: false,
          modelsInstalled: getInstalledModels(),
          isDownloading: true,
          downloadProgress: 50 + Math.round(percent * 0.5),
          downloadSpeed: speed,
          transferredMb: (transferredBytes / (1024 * 1024)).toFixed(1),
          totalMb: (totalBytes / (1024 * 1024)).toFixed(1),
          statusMessage: `Downloading ${modelSize} model (${percent}% at ${speed})...`
        })
      })
    } catch (modelErr: any) {
      console.error('[Whisper] Failed to download model:', modelErr)
      if (existsSync(modelDest)) unlinkSync(modelDest)
      onStatusUpdate({
        installed: false,
        modelsInstalled: getInstalledModels(),
        isDownloading: false,
        downloadProgress: 0,
        downloadSpeed: '',
        statusMessage: `Failed to download ${modelSize} model`,
        error: modelErr.message
      })
      return false
    }
  }

  const installedModels = getInstalledModels()
  onStatusUpdate({
    installed: true,
    modelsInstalled: installedModels,
    isDownloading: false,
    downloadProgress: 100,
    downloadSpeed: '',
    statusMessage: `Whisper AI enabled with ${modelSize} model!`
  })

  return true
}

/**
 * Transcribe any media URL or local video/audio file using local whisper.cpp.
 */
export async function transcribeWithWhisper(
  sourceUrlOrPath: string,
  title: string = 'Transcript',
  modelSize: WhisperModelSize = 'base'
): Promise<TranscriptResult> {
  const exePath = findWhisperExecutable()
  if (!exePath) {
    throw new Error('Whisper AI is not installed. Please enable it in the transcript options.')
  }

  const modelPath = join(getModelsDir(), `ggml-${modelSize}.bin`)
  if (!existsSync(modelPath)) {
    throw new Error(`Whisper model ${modelSize} is not downloaded.`)
  }

  const { ffmpeg, ytDlp } = getBinaryPaths()
  const tempDir = join(app.getPath('userData'), 'whisper-temp')
  if (!existsSync(tempDir)) mkdirSync(tempDir, { recursive: true })

  const filePrefix = `trans_${Date.now()}`
  const tempWav = join(tempDir, `${filePrefix}.wav`)
  const outBase = join(tempDir, filePrefix)

  let localInputPath = sourceUrlOrPath

  // Resolve snipr-media:// URLs to local disk path if possible
  if (localInputPath.startsWith('snipr-media://')) {
    localInputPath = decodeURIComponent(localInputPath.replace(/^snipr-media:\/\/(?:media\/\?path=)?/i, ''))
    localInputPath = localInputPath.replace(/^\/([a-zA-Z]:)/, '$1')
  }

  // Check if source is a remote web URL or non-existent local file
  const isRemote = /^https?:\/\//i.test(localInputPath) || !existsSync(localInputPath)

  try {
    if (isRemote) {
      console.log(`[Whisper] Pre-downloading audio track with yt-dlp: ${sourceUrlOrPath}`)
      const rawAudioTemplate = join(tempDir, `${filePrefix}_raw.%(ext)s`)
      await new Promise<void>((resolve, reject) => {
        const ytdlpArgs = [
          '-f',
          'bestaudio/best',
          '--no-playlist',
          '--windows-filenames',
          '-o',
          rawAudioTemplate,
          sourceUrlOrPath
        ]
        const proc = spawn(ytDlp, ytdlpArgs, { windowsHide: true })
        let stderr = ''
        proc.stderr.on('data', (d) => {
          stderr += d.toString()
        })
        proc.on('close', (code) => {
          if (code === 0) resolve()
          else reject(new Error(`yt-dlp audio download failed with exit code ${code}: ${stderr.slice(-200)}`))
        })
        proc.on('error', reject)
      })

      // Locate downloaded audio file in tempDir
      const files = readdirSync(tempDir)
      const downloaded = files.find((f) => f.startsWith(`${filePrefix}_raw`))
      if (!downloaded) {
        throw new Error('yt-dlp downloaded audio file could not be located in temporary directory.')
      }
      localInputPath = join(tempDir, downloaded)
      const st = statSync(localInputPath)
      if (st.size < 1024) {
        throw new Error(`Downloaded audio track is too small or corrupt (${st.size} bytes).`)
      }
    }

    // 1. Extract 16kHz Mono 16-bit PCM WAV using FFmpeg
    console.log(`[Whisper] Extracting 16kHz mono audio from local file: ${localInputPath}`)
    await new Promise<void>((resolve, reject) => {
      const ffArgs = ['-y', '-i', localInputPath, '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', tempWav]
      const ff = spawn(ffmpeg, ffArgs, { windowsHide: true })
      let ffErr = ''
      ff.stderr.on('data', (d) => {
        ffErr += d.toString()
      })
      ff.on('close', (code) => {
        if (code === 0 && existsSync(tempWav) && statSync(tempWav).size > 1024) {
          resolve()
        } else {
          reject(new Error(`FFmpeg audio extraction failed with exit code ${code}: ${ffErr.slice(-200)}`))
        }
      })
      ff.on('error', reject)
    })

    // 2. Run whisper-cli.exe
    console.log(`[Whisper] Running whisper-cli with model: ${modelSize}...`)
    const whisperArgs = [
      '-m', modelPath,
      '-f', tempWav,
      '-otxt',
      '-osrt',
      '-oj',
      '-of', outBase,
      '--threads', '4'
    ]

    await new Promise<void>((resolve, reject) => {
      const proc = spawn(exePath, whisperArgs, { windowsHide: true })
      let errLogs = ''

      proc.stderr?.on('data', (d) => {
        errLogs += d.toString()
      })

      proc.on('close', (code) => {
        if (code === 0) {
          resolve()
        } else {
          reject(new Error(`Whisper transcription failed with exit code ${code}: ${errLogs.slice(-200)}`))
        }
      })

      proc.on('error', reject)
    })

    // 3. Read generated output files
    let textContent = ''
    let srtContent = ''
    let jsonContent = ''
    const segments: { start: number; end: number; text: string }[] = []

    const txtFile = `${outBase}.txt`
    const srtFile = `${outBase}.srt`
    const jsonFile = `${outBase}.json`

    if (existsSync(txtFile)) {
      textContent = readFileSync(txtFile, 'utf-8').trim()
    }
    if (existsSync(srtFile)) {
      srtContent = readFileSync(srtFile, 'utf-8').trim()
    }
    if (existsSync(jsonFile)) {
      jsonContent = readFileSync(jsonFile, 'utf-8').trim()
      try {
        const parsed = JSON.parse(jsonContent)
        if (parsed.transcription && Array.isArray(parsed.transcription)) {
          for (const seg of parsed.transcription) {
            segments.push({
              start: (seg.offsets?.from || 0) / 1000,
              end: (seg.offsets?.to || 0) / 1000,
              text: seg.text?.trim() || ''
            })
          }
        }
      } catch (_) {}
    }

    return {
      title,
      language: 'en',
      text: textContent || 'No speech detected.',
      srt: srtContent,
      json: jsonContent,
      segments
    }
  } finally {
    // Clean up temporary files created for this transcription job
    try {
      if (existsSync(tempDir)) {
        const remaining = readdirSync(tempDir)
        for (const f of remaining) {
          if (f.startsWith(filePrefix)) {
            try {
              unlinkSync(join(tempDir, f))
            } catch (_) {}
          }
        }
      }
    } catch (_) {}
  }
}
