import { app } from 'electron'
import { join } from 'path'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs'
import { AppSettings, DownloadMode, FileCategory } from '../shared/types'
import { CATEGORY_FOLDERS } from '../shared/fileFormats'

function getSettingsPath(): string {
  const userDir = app ? app.getPath('userData') : process.cwd()
  return join(userDir, 'snipr-settings.json')
}

function getLegacySettingsPath(): string {
  const userDir = app ? app.getPath('userData') : process.cwd()
  return join(userDir, 'id4-settings.json')
}

export function getDefaultBaseDownloadPath(): string {
  const downloadsDir = app ? app.getPath('downloads') : join(process.env.USERPROFILE || process.env.HOME || process.cwd(), 'Downloads')
  return join(downloadsDir, 'Snipr Downloads')
}

export function loadSettings(): AppSettings {
  const defaultSettings: AppSettings = {
    downloadPath: getDefaultBaseDownloadPath(),
    theme: 'system',
    globalShortcut: 'CommandOrControl+Alt+D',
    autoPasteOnShortcut: true,
    editorReady: false,
    browserCookies: 'none',
    clipboardWatcher: false,
    minimizeToTray: false,
    soundEnabled: true,
    zoomFactor: 1.0,
    categorizeSubfolders: true
  }

  try {
    const currentPath = getSettingsPath()
    const legacyPath = getLegacySettingsPath()

    let fileToRead = ''
    if (existsSync(currentPath)) {
      fileToRead = currentPath
    } else if (existsSync(legacyPath)) {
      fileToRead = legacyPath
    }

    if (fileToRead) {
      const parsed = JSON.parse(readFileSync(fileToRead, 'utf-8'))
      // Upgrade default downloadPath if legacy or unset
      if (
        !parsed.downloadPath ||
        parsed.downloadPath === (app ? app.getPath('downloads') : '') ||
        parsed.downloadPath.endsWith('ID4 Downloads')
      ) {
        // If legacy folder exists, keep using it or switch to Snipr Downloads
        parsed.downloadPath = getDefaultBaseDownloadPath()
      }
      return { ...defaultSettings, ...parsed }
    }
  } catch (e) {
    console.error('[Settings] Failed to load settings:', e)
  }

  return defaultSettings
}

export function saveSettings(settings: Partial<AppSettings>): AppSettings {
  const current = loadSettings()
  const updated = { ...current, ...settings }
  try {
    writeFileSync(getSettingsPath(), JSON.stringify(updated, null, 2), 'utf-8')
  } catch (e) {
    console.error('[Settings] Failed to save settings:', e)
  }
  return updated
}

/**
 * Returns the universal category download folder based on mode,
 * automatically creating the subfolder if it does not yet exist.
 * - Video: <baseDir>/Video
 * - Audio: <baseDir>/Audio
 * - Transcript: <baseDir>/Transcripts
 */
export function getCategoryDownloadDir(mode: DownloadMode): string {
  const settings = loadSettings()
  const baseDir = settings.downloadPath || getDefaultBaseDownloadPath()

  let subfolder = 'Video'
  if (mode === 'audio') {
    subfolder = 'Audio'
  } else if (mode === 'transcript') {
    subfolder = 'Transcripts'
  } else if (mode === 'styleframes') {
    subfolder = 'Styleframes'
  }

  const categoryPath = join(baseDir, subfolder)
  if (!existsSync(categoryPath)) {
    try {
      mkdirSync(categoryPath, { recursive: true })
    } catch (err) {
      console.error(`[Settings] Failed to create category dir ${categoryPath}:`, err)
    }
  }

  return categoryPath
}

export function ensureAllCategoryDirs(): {
  base: string
  video: string
  audio: string
  transcripts: string
  styleframes: string
} {
  const settings = loadSettings()
  const base = settings.downloadPath || getDefaultBaseDownloadPath()
  const video = join(base, 'Video')
  const audio = join(base, 'Audio')
  const transcripts = join(base, 'Transcripts')
  const styleframes = join(base, 'Styleframes')

  for (const dir of [base, video, audio, transcripts, styleframes]) {
    if (!existsSync(dir)) {
      try {
        mkdirSync(dir, { recursive: true })
      } catch (_) {}
    }
  }

  return { base, video, audio, transcripts, styleframes }
}

export function getCategoryTargetFolder(category: FileCategory, customBase?: string): string {
  const settings = loadSettings()
  const baseDir = customBase || settings.downloadPath || getDefaultBaseDownloadPath()

  if (settings.categorizeSubfolders === false) {
    return baseDir
  }

  const folderName = CATEGORY_FOLDERS[category] || 'Other'
  const target = join(baseDir, folderName)
  if (!existsSync(target)) {
    try {
      mkdirSync(target, { recursive: true })
    } catch (_) {}
  }
  return target
}
