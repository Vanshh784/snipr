import { Tray, Menu, BrowserWindow, clipboard, nativeImage } from 'electron'
import { getTrayIconPath } from './binaries'
import { loadSettings, saveSettings } from './settings'

let tray: Tray | null = null
let clipboardWatcherTimer: NodeJS.Timeout | null = null
let lastClipboardText = ''
let isQuitting = false

export function setQuitting(val: boolean): void {
  isQuitting = val
}

export function getIsQuitting(): boolean {
  return isQuitting
}

const MEDIA_URL_REGEX = /^(https?:\/\/)?(www\.|m\.)?(youtube\.com|youtu\.be|tiktok\.com|instagram\.com|twitter\.com|x\.com|vimeo\.com|soundcloud\.com|reddit\.com|facebook\.com|fb\.watch|threads\.net)\/[^\s]+/i

export function createSystemTray(mainWindow: BrowserWindow): Tray {
  if (tray) return tray

  const iconPath = getTrayIconPath()
  const trayIcon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
  tray = new Tray(trayIcon)

  function updateMenu(): void {
    const settings = loadSettings()
    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Open Snipr',
        click: () => {
          if (mainWindow.isMinimized()) mainWindow.restore()
          mainWindow.show()
          mainWindow.focus()
        }
      },
      {
        label: 'Paste & Fetch Clipboard',
        click: () => {
          if (mainWindow.isMinimized()) mainWindow.restore()
          mainWindow.show()
          mainWindow.focus()
          const text = clipboard.readText().trim()
          if (text && /^(https?:\/\/)/i.test(text)) {
            mainWindow.webContents.send('app:quickGrab', text)
          }
        }
      },
      { type: 'separator' },
      {
        label: 'Auto Clipboard Watcher',
        type: 'checkbox',
        checked: settings.clipboardWatcher,
        click: (item) => {
          saveSettings({ clipboardWatcher: item.checked })
          setupClipboardWatcher(mainWindow, item.checked)
          mainWindow.webContents.send('settings:changed', { clipboardWatcher: item.checked })
          updateMenu()
        }
      },
      {
        label: 'Minimize to Tray on Close',
        type: 'checkbox',
        checked: settings.minimizeToTray,
        click: (item) => {
          saveSettings({ minimizeToTray: item.checked })
          mainWindow.webContents.send('settings:changed', { minimizeToTray: item.checked })
          updateMenu()
        }
      },
      { type: 'separator' },
      {
        label: 'Quit Snipr',
        click: () => {
          isQuitting = true
          mainWindow.destroy()
        }
      }
    ])

    tray?.setToolTip('Snipr - Precision Media Downloader')
    tray?.setContextMenu(contextMenu)
  }

  updateMenu()

  tray.on('click', () => {
    if (mainWindow.isVisible()) {
      if (mainWindow.isFocused()) {
        mainWindow.hide()
      } else {
        mainWindow.focus()
      }
    } else {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    }
  })

  // Initialize clipboard watcher if active in settings
  const currentSettings = loadSettings()
  if (currentSettings.clipboardWatcher) {
    setupClipboardWatcher(mainWindow, true)
  }

  return tray
}

export function setupClipboardWatcher(mainWindow: BrowserWindow, enable: boolean): void {
  if (clipboardWatcherTimer) {
    clearInterval(clipboardWatcherTimer)
    clipboardWatcherTimer = null
  }

  if (!enable) return

  lastClipboardText = clipboard.readText().trim()

  clipboardWatcherTimer = setInterval(() => {
    try {
      const currentText = clipboard.readText().trim()
      if (currentText && currentText !== lastClipboardText) {
        lastClipboardText = currentText
        if (MEDIA_URL_REGEX.test(currentText) || /^(https?:\/\/)/i.test(currentText)) {
          console.log('[ClipboardWatcher] Detected media URL:', currentText)
          if (!mainWindow.isDestroyed()) {
            if (mainWindow.isMinimized()) mainWindow.restore()
            mainWindow.show()
            mainWindow.focus()
            mainWindow.webContents.send('app:quickGrab', currentText)
          }
        }
      }
    } catch (_) {}
  }, 1000)
}
