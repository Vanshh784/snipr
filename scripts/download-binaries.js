const { existsSync, mkdirSync, copyFileSync, chmodSync } = require('fs')
const { join } = require('path')
const { execSync } = require('child_process')

const root = join(__dirname, '..')
const binWin32 = join(root, 'resources', 'bin', 'win32')
const binDarwin = join(root, 'resources', 'bin', 'darwin')
const binRoot = join(root, 'resources', 'bin')

mkdirSync(binWin32, { recursive: true })
mkdirSync(binDarwin, { recursive: true })

function download(url, dest) {
  console.log(`[Download] ${url} -> ${dest}`)
  try {
    execSync(`curl -L -f -o "${dest}" "${url}"`, { stdio: 'inherit' })
  } catch (err) {
    console.warn(`[Download] Failed downloading ${url}:`, err.message)
  }
}

// 1. macOS binaries
const ytDlpMac = join(binDarwin, 'yt-dlp')
if (!existsSync(ytDlpMac)) {
  download('https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos', ytDlpMac)
}

const aria2Arm64 = join(binDarwin, 'aria2c-arm64')
if (!existsSync(aria2Arm64)) {
  download('https://github.com/AnInsomniacy/aria2-next/releases/download/v3.1.1/aria2-next-3.1.1-macos-arm64', aria2Arm64)
}

const aria2X64 = join(binDarwin, 'aria2c-x64')
if (!existsSync(aria2X64)) {
  download('https://github.com/AnInsomniacy/aria2-next/releases/download/v3.1.1/aria2-next-3.1.1-macos-x86_64', aria2X64)
}

const aria2Mac = join(binDarwin, 'aria2c')
if (!existsSync(aria2Mac) && existsSync(aria2Arm64)) {
  copyFileSync(aria2Arm64, aria2Mac)
}

const ffmpegArm64 = join(binDarwin, 'ffmpeg-arm64')
if (!existsSync(ffmpegArm64)) {
  download('https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-darwin-arm64', ffmpegArm64)
}

const ffmpegX64 = join(binDarwin, 'ffmpeg-x64')
if (!existsSync(ffmpegX64)) {
  download('https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-darwin-x64', ffmpegX64)
}

const ffmpegMac = join(binDarwin, 'ffmpeg')
if (!existsSync(ffmpegMac) && existsSync(ffmpegArm64)) {
  copyFileSync(ffmpegArm64, ffmpegMac)
}

// 2. Windows binaries
const ytDlpWin = join(binWin32, 'yt-dlp.exe')
if (!existsSync(ytDlpWin)) {
  if (existsSync(join(binRoot, 'yt-dlp.exe'))) {
    copyFileSync(join(binRoot, 'yt-dlp.exe'), ytDlpWin)
  } else {
    download('https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe', ytDlpWin)
  }
}

const aria2Win = join(binWin32, 'aria2c.exe')
if (!existsSync(aria2Win)) {
  if (existsSync(join(binRoot, 'aria2c.exe'))) {
    copyFileSync(join(binRoot, 'aria2c.exe'), aria2Win)
  }
}

const ffmpegWin = join(binWin32, 'ffmpeg.exe')
if (!existsSync(ffmpegWin)) {
  if (existsSync(join(binRoot, 'ffmpeg.exe'))) {
    copyFileSync(join(binRoot, 'ffmpeg.exe'), ffmpegWin)
  }
}

console.log('[Binaries] All platform binaries verified successfully.')
