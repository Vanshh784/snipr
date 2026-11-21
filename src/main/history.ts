import { app, BrowserWindow } from 'electron'
import { join } from 'path'
import { readFileSync, writeFileSync, existsSync } from 'fs'
import { DownloadHistoryItem } from '../shared/types'

function getHistoryPath(): string {
  const userDir = app ? app.getPath('userData') : process.cwd()
  return join(userDir, 'snipr-history.json')
}

export function broadcastHistoryUpdated(items: DownloadHistoryItem[]): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('history:updated', items)
    }
  }
}

export function loadHistory(): DownloadHistoryItem[] {
  try {
    const p = getHistoryPath()
    if (existsSync(p)) {
      const data = JSON.parse(readFileSync(p, 'utf-8'))
      if (Array.isArray(data)) {
        // Exclude unsaved ghost transcript items that have no saved file on disk
        return data.filter((item) => !(item.mode === 'transcript' && !item.outputPath))
      }
    }
  } catch (err) {
    console.error('[History] Failed to read history:', err)
  }
  return []
}

export function saveHistory(items: DownloadHistoryItem[]): void {
  try {
    writeFileSync(getHistoryPath(), JSON.stringify(items.slice(0, 500), null, 2), 'utf-8')
    broadcastHistoryUpdated(items)
  } catch (err) {
    console.error('[History] Failed to save history:', err)
  }
}

export function addHistoryEntry(item: DownloadHistoryItem): DownloadHistoryItem[] {
  const items = loadHistory()
  // Filter out any duplicate with the same ID or same output path
  const filtered = items.filter((h) => h.id !== item.id && h.outputPath !== item.outputPath)
  const updated = [item, ...filtered].slice(0, 500)
  saveHistory(updated)
  return updated
}

export function removeHistoryEntry(id: string): DownloadHistoryItem[] {
  const items = loadHistory()
  const updated = items.filter((h) => h.id !== id)
  saveHistory(updated)
  return updated
}

export function clearHistory(): DownloadHistoryItem[] {
  saveHistory([])
  return []
}
