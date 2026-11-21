import { app } from 'electron'
import { join } from 'path'
import { existsSync, chmodSync } from 'fs'

export interface BinaryPaths {
  ytDlp: string
  ffmpeg: string
  aria2c: string
}

let cachedPaths: BinaryPaths | null = null

function ensureExecutablePermissions(filePath: string): void {
  if (process.platform === 'darwin' && existsSync(filePath)) {
    try {
      chmodSync(filePath, 0o755)
    } catch (err) {
      console.warn(`[Binaries] Failed to chmod 755 on ${filePath}:`, err)
    }
  }
}

function resolveBinaryCandidate(baseDirs: string[], platformFolder: string, binaryBaseName: string, ext: string, archSpecificName?: string): string {
  const candidates: string[] = []

  for (const base of baseDirs) {
    // 1. Arch-specific name in platform subfolder (e.g. bin/darwin/ffmpeg-arm64)
    if (archSpecificName) {
      candidates.push(join(base, platformFolder, `${archSpecificName}${ext}`))
    }
    // 2. Standard name in platform subfolder (e.g. bin/darwin/ffmpeg or bin/win32/ffmpeg.exe)
    candidates.push(join(base, platformFolder, `${binaryBaseName}${ext}`))
    // 3. Fallback in root bin folder (e.g. bin/ffmpeg.exe or bin/ffmpeg)
    candidates.push(join(base, `${binaryBaseName}${ext}`))
  }

  for (const cand of candidates) {
    if (existsSync(cand)) {
      ensureExecutablePermissions(cand)
      return cand
    }
  }

  // Return the standard candidate even if not yet on disk
  return candidates[0] || join(baseDirs[0] || process.cwd(), `${binaryBaseName}${ext}`)
}

export function getBinaryPaths(): BinaryPaths {
  if (cachedPaths) return cachedPaths

  const isPackaged = app ? app.isPackaged : false
  const platform = process.platform === 'darwin' ? 'darwin' : 'win32'
  const ext = process.platform === 'win32' ? '.exe' : ''
  const arch = process.arch // 'arm64' or 'x64'

  const appPath = app ? app.getAppPath() : process.cwd()
  const baseDirs: string[] = []

  if (isPackaged) {
    baseDirs.push(join(process.resourcesPath, 'bin'))
  }
  baseDirs.push(join(appPath, 'resources', 'bin'))
  baseDirs.push(join(process.cwd(), 'resources', 'bin'))

  const ytDlpCandidate = resolveBinaryCandidate(baseDirs, platform, 'yt-dlp', ext)
  const ffmpegCandidate = resolveBinaryCandidate(
    baseDirs,
    platform,
    'ffmpeg',
    ext,
    platform === 'darwin' ? `ffmpeg-${arch}` : undefined
  )
  const aria2cCandidate = resolveBinaryCandidate(
    baseDirs,
    platform,
    'aria2c',
    ext,
    platform === 'darwin' ? `aria2c-${arch}` : undefined
  )

  cachedPaths = {
    ytDlp: ytDlpCandidate,
    ffmpeg: ffmpegCandidate,
    aria2c: aria2cCandidate
  }

  console.log(`[Binaries] Platform: ${process.platform} (${process.arch})`)
  console.log('[Binaries] yt-dlp path:', ytDlpCandidate, 'exists:', existsSync(ytDlpCandidate))
  console.log('[Binaries] ffmpeg path:', ffmpegCandidate, 'exists:', existsSync(ffmpegCandidate))
  console.log('[Binaries] aria2c path:', aria2cCandidate, 'exists:', existsSync(aria2cCandidate))

  return cachedPaths
}

export function getAria2cPath(): string {
  return getBinaryPaths().aria2c
}

export function getExtensionPath(): string {
  const isPackaged = app ? app.isPackaged : false
  if (isPackaged) {
    const candidate = join(process.resourcesPath, 'extension')
    if (existsSync(candidate)) return candidate
  }

  const appPath = app ? app.getAppPath() : process.cwd()
  const candidate1 = join(appPath, 'extension')
  if (existsSync(candidate1)) return candidate1

  const candidate2 = join(process.cwd(), 'extension')
  if (existsSync(candidate2)) return candidate2

  const candidate3 = join(appPath, 'resources', 'extension')
  if (existsSync(candidate3)) return candidate3

  return candidate1
}

export function getAppIconPath(): string {
  const isPackaged = app ? app.isPackaged : false
  const basePath = isPackaged ? process.resourcesPath : join(app ? app.getAppPath() : process.cwd(), 'resources')

  if (process.platform === 'darwin') {
    const icnsCandidate = join(basePath, 'icon.icns')
    if (existsSync(icnsCandidate)) return icnsCandidate
    const pngCandidate = join(basePath, 'icon.png')
    if (existsSync(pngCandidate)) return pngCandidate
  } else {
    const icoCandidate = join(basePath, 'icon.ico')
    if (existsSync(icoCandidate)) return icoCandidate
    const pngCandidate = join(basePath, 'icon.png')
    if (existsSync(pngCandidate)) return pngCandidate
  }

  return join(process.cwd(), 'resources', 'icon.png')
}

export function getTrayIconPath(): string {
  const isPackaged = app ? app.isPackaged : false
  const basePath = isPackaged ? process.resourcesPath : join(app ? app.getAppPath() : process.cwd(), 'resources')

  const trayCandidate = join(basePath, 'tray.png')
  if (existsSync(trayCandidate)) return trayCandidate

  const iconTrayCandidate = join(basePath, 'icon-tray.png')
  if (existsSync(iconTrayCandidate)) return iconTrayCandidate

  return getAppIconPath()
}
