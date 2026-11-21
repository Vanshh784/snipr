import { app, clipboard, shell } from 'electron'
import { join } from 'path'
import { existsSync, mkdirSync, cpSync } from 'fs'
import { execSync, spawn } from 'child_process'
import { DetectedBrowser } from '../shared/types'
import { getExtensionPath } from './binaries'

interface BrowserDefinition {
  id: 'chrome' | 'edge' | 'brave' | 'arc' | 'vivaldi' | 'opera'
  name: string
  macAppName: string
  exeNames: string[]
  extensionsUrl: string
  knownPathsWin: string[]
  knownPathsMac: string[]
}

const BROWSER_DEFS: BrowserDefinition[] = [
  {
    id: 'chrome',
    name: 'Google Chrome',
    macAppName: 'Google Chrome',
    exeNames: ['chrome.exe'],
    extensionsUrl: 'chrome://extensions',
    knownPathsWin: [
      join(process.env['PROGRAMFILES'] || 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
      join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google\\Chrome\\Application\\chrome.exe'),
      join(process.env['LOCALAPPDATA'] || '', 'Google\\Chrome\\Application\\chrome.exe')
    ],
    knownPathsMac: [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      join(process.env['HOME'] || '', 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
    ]
  },
  {
    id: 'edge',
    name: 'Microsoft Edge',
    macAppName: 'Microsoft Edge',
    exeNames: ['msedge.exe'],
    extensionsUrl: 'edge://extensions',
    knownPathsWin: [
      join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Microsoft\\Edge\\Application\\msedge.exe'),
      join(process.env['PROGRAMFILES'] || 'C:\\Program Files', 'Microsoft\\Edge\\Application\\msedge.exe'),
      join(process.env['LOCALAPPDATA'] || '', 'Microsoft\\Edge\\Application\\msedge.exe')
    ],
    knownPathsMac: [
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      join(process.env['HOME'] || '', 'Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge')
    ]
  },
  {
    id: 'brave',
    name: 'Brave Browser',
    macAppName: 'Brave Browser',
    exeNames: ['brave.exe'],
    extensionsUrl: 'brave://extensions',
    knownPathsWin: [
      join(process.env['PROGRAMFILES'] || 'C:\\Program Files', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'),
      join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'),
      join(process.env['LOCALAPPDATA'] || '', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe')
    ],
    knownPathsMac: [
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
      join(process.env['HOME'] || '', 'Applications/Brave Browser.app/Contents/MacOS/Brave Browser')
    ]
  },
  {
    id: 'arc',
    name: 'Arc',
    macAppName: 'Arc',
    exeNames: ['Arc.exe'],
    extensionsUrl: 'arc://extensions',
    knownPathsWin: [
      join(process.env['LOCALAPPDATA'] || '', 'TheBrowserCompany\\Arc\\Arc.exe')
    ],
    knownPathsMac: [
      '/Applications/Arc.app/Contents/MacOS/Arc',
      join(process.env['HOME'] || '', 'Applications/Arc.app/Contents/MacOS/Arc')
    ]
  },
  {
    id: 'vivaldi',
    name: 'Vivaldi',
    macAppName: 'Vivaldi',
    exeNames: ['vivaldi.exe'],
    extensionsUrl: 'vivaldi://extensions',
    knownPathsWin: [
      join(process.env['LOCALAPPDATA'] || '', 'Vivaldi\\Application\\vivaldi.exe'),
      join(process.env['PROGRAMFILES'] || 'C:\\Program Files', 'Vivaldi\\Application\\vivaldi.exe')
    ],
    knownPathsMac: [
      '/Applications/Vivaldi.app/Contents/MacOS/Vivaldi',
      join(process.env['HOME'] || '', 'Applications/Vivaldi.app/Contents/MacOS/Vivaldi')
    ]
  },
  {
    id: 'opera',
    name: 'Opera / Opera GX',
    macAppName: 'Opera',
    exeNames: ['opera.exe', 'launcher.exe'],
    extensionsUrl: 'opera://extensions',
    knownPathsWin: [
      join(process.env['LOCALAPPDATA'] || '', 'Programs\\Opera\\opera.exe'),
      join(process.env['LOCALAPPDATA'] || '', 'Programs\\Opera GX\\opera.exe'),
      join(process.env['PROGRAMFILES'] || 'C:\\Program Files', 'Opera\\launcher.exe')
    ],
    knownPathsMac: [
      '/Applications/Opera.app/Contents/MacOS/Opera',
      '/Applications/Opera GX.app/Contents/MacOS/Opera GX',
      join(process.env['HOME'] || '', 'Applications/Opera.app/Contents/MacOS/Opera')
    ]
  }
]

function queryRegistryAppPath(exeName: string): string | null {
  if (process.platform !== 'win32') return null
  try {
    const hives = [
      `HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${exeName}`,
      `HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${exeName}`
    ]

    for (const hive of hives) {
      try {
        const output = execSync(`reg query "${hive}" /ve`, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] })
        const match = output.match(/REG_SZ\s+(.*)$/m)
        if (match && match[1]) {
          const cleanPath = match[1].trim().replace(/^"|"$/g, '')
          if (existsSync(cleanPath)) {
            return cleanPath
          }
        }
      } catch (_) {}
    }
  } catch (_) {}
  return null
}

export function detectInstalledBrowsers(): DetectedBrowser[] {
  const results: DetectedBrowser[] = []
  const isMac = process.platform === 'darwin'

  for (const b of BROWSER_DEFS) {
    let resolvedExe = ''

    if (isMac) {
      for (const p of b.knownPathsMac) {
        if (p && existsSync(p)) {
          resolvedExe = p
          break
        }
      }
    } else {
      // 1. Check known Windows paths
      for (const p of b.knownPathsWin) {
        if (p && existsSync(p)) {
          resolvedExe = p
          break
        }
      }

      // 2. Check Windows Registry App Paths
      if (!resolvedExe) {
        for (const exe of b.exeNames) {
          const regPath = queryRegistryAppPath(exe)
          if (regPath) {
            resolvedExe = regPath
            break
          }
        }
      }
    }

    results.push({
      id: b.id as any,
      name: b.name,
      executablePath: resolvedExe,
      extensionsUrl: b.extensionsUrl,
      installed: Boolean(resolvedExe)
    })
  }

  return results
}

function tryRegisterWindowsRegistry(browserId: string, extPath: string): void {
  if (process.platform !== 'win32') return
  try {
    const regRoots: Record<string, string> = {
      chrome: 'HKCU\\Software\\Google\\Chrome\\Extensions',
      edge: 'HKCU\\Software\\Microsoft\\Edge\\Extensions',
      brave: 'HKCU\\Software\\BraveSoftware\\Brave-Browser\\Extensions'
    }
    const root = regRoots[browserId]
    if (root) {
      const keyName = 'sniprcompanion'
      execSync(`reg add "${root}\\${keyName}" /v "path" /t REG_SZ /d "${extPath}" /f`, { stdio: 'ignore' })
    }
  } catch (_) {}
}

/**
 * On macOS, Chrome cannot browse inside Snipr.app/Contents/Resources to load unpacked extensions.
 * We automatically export the extension directory into ~/Library/Application Support/Snipr/extension
 */
export function getExportedExtensionPath(): string {
  const sourcePath = getExtensionPath()
  if (process.platform === 'darwin' && app) {
    const targetDir = join(app.getPath('appData'), 'Snipr', 'extension')
    try {
      mkdirSync(targetDir, { recursive: true })
      cpSync(sourcePath, targetDir, { recursive: true, force: true })
      console.log(`[ExtensionInstaller] Exported extension to ${targetDir}`)
      return targetDir
    } catch (e) {
      console.warn('[ExtensionInstaller] Failed to export extension to Application Support:', e)
      return sourcePath
    }
  }
  return sourcePath
}

export function launchBrowserExtensionInstaller(browserId: string): {
  success: boolean
  extensionPath: string
  message: string
} {
  const extensionPath = getExportedExtensionPath()
  // 1. Copy exact unpacked directory to clipboard
  clipboard.writeText(extensionPath)

  // 2. Platform-specific registration / file-manager reveal
  if (process.platform === 'darwin') {
    // Open Finder directly to the unpacked folder so user can drag-and-drop or Cmd+V
    shell.openPath(extensionPath).catch(() => shell.showItemInFolder(extensionPath))
  } else {
    tryRegisterWindowsRegistry(browserId, extensionPath)
  }

  const browsers = detectInstalledBrowsers()
  const target = browsers.find((b) => b.id === browserId)

  if (target && target.executablePath && existsSync(target.executablePath)) {
    try {
      if (process.platform === 'darwin') {
        spawn('open', ['-a', target.executablePath, target.extensionsUrl], {
          detached: true,
          stdio: 'ignore'
        }).unref()
      } else {
        spawn(target.executablePath, [target.extensionsUrl], {
          detached: true,
          stdio: 'ignore'
        }).unref()
      }

      return {
        success: true,
        extensionPath,
        message: `Opened ${target.name} extensions. Unpacked extension folder copied to clipboard and revealed in Finder/Explorer!`
      }
    } catch (err: any) {
      return {
        success: false,
        extensionPath,
        message: `Failed to launch ${target.name}: ${err.message}`
      }
    }
  }

  return {
    success: false,
    extensionPath,
    message: `Browser executable not found. Folder path copied to clipboard!`
  }
}
