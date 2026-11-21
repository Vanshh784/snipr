import { app, net, BrowserWindow, shell } from 'electron'
import { join } from 'path'
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  copyFileSync,
  unlinkSync,
  rmSync,
  statSync,
  watch,
  FSWatcher
} from 'fs'
import { VaultItem } from '../shared/types'
import { ensureAllCategoryDirs } from './settings'
import { loadHistory } from './history'

let cachedVault: VaultItem[] | null = null
let vaultWatcher: FSWatcher | null = null
let watchDebounceTimer: NodeJS.Timeout | null = null

function getVaultFilePath(): string {
  return join(app.getPath('userData'), 'snipr-vault.json')
}

export function broadcastVaultUpdated(items: VaultItem[]): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('vault:updated', items)
    }
  }
}

function getThumbnailsDir(): string {
  const dir = join(app.getPath('userData'), 'thumbnails')
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true })
  }
  return dir
}

/**
 * Resolves any protocol or relative file path to a clean absolute filesystem path.
 */
export function resolveItemDiskPath(rawPath?: string): string {
  if (!rawPath) return ''
  let cleaned = rawPath.trim()
  if (cleaned.startsWith('snipr-media://media/?path=')) {
    cleaned = decodeURIComponent(cleaned.replace('snipr-media://media/?path=', ''))
  } else if (cleaned.startsWith('snipr-media://file/')) {
    cleaned = decodeURIComponent(cleaned.replace('snipr-media://file/', ''))
  } else if (cleaned.startsWith('file:///')) {
    cleaned = decodeURIComponent(cleaned.replace('file:///', ''))
  }
  if (process.platform === 'win32') {
    cleaned = cleaned.replace(/^\/([a-zA-Z]:)/, '$1').replace(/\//g, '\\')
  }
  return cleaned
}

/**
 * Permanently deletes physical media files and directories from the folder on disk.
 */
export function deleteItemFilesFromDisk(item: VaultItem): void {
  // 1. Delete main file at filePath
  if (item.filePath) {
    const diskPath = resolveItemDiskPath(item.filePath)
    if (diskPath && existsSync(diskPath)) {
      try {
        const s = statSync(diskPath)
        if (s.isDirectory()) {
          rmSync(diskPath, { recursive: true, force: true })
          console.log(`[Vault] Deleted directory from folder: ${diskPath}`)
        } else {
          unlinkSync(diskPath)
          console.log(`[Vault] Deleted file from folder: ${diskPath}`)
        }
      } catch (err) {
        console.warn(`[Vault] Failed to delete file on disk: ${diskPath}`, err)
      }
    }
  }

  // 2. Delete styleframesDir if present and separate from filePath
  if (item.styleframesDir) {
    const dirPath = resolveItemDiskPath(item.styleframesDir)
    if (dirPath && existsSync(dirPath)) {
      try {
        rmSync(dirPath, { recursive: true, force: true })
        console.log(`[Vault] Deleted styleframes directory from folder: ${dirPath}`)
      } catch (err) {
        console.warn(`[Vault] Failed to delete styleframesDir: ${dirPath}`, err)
      }
    }
  }

  // 3. Delete styleframe individual images if present on disk
  if (Array.isArray(item.styleframeImages) && item.styleframeImages.length > 0) {
    for (const img of item.styleframeImages) {
      const imgPath = resolveItemDiskPath(img)
      if (imgPath && existsSync(imgPath)) {
        try {
          unlinkSync(imgPath)
        } catch (_) { }
      }
    }
  }

  // 4. Delete cached thumbnail in userData/thumbnails/
  if (item.id) {
    const cleanId = item.id.replace(/[\\/:*?"<>|]/g, '_')
    const thumbPath = join(getThumbnailsDir(), `${cleanId}.jpg`)
    if (existsSync(thumbPath)) {
      try {
        unlinkSync(thumbPath)
      } catch (_) { }
    }
  }
}

/**
 * Raw load of vault items from snipr-vault.json without auto-pruning.
 */
function loadVaultRaw(): VaultItem[] {
  const filePath = getVaultFilePath()
  if (!existsSync(filePath)) {
    return []
  }

  try {
    const raw = readFileSync(filePath, 'utf-8')
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item) => !(item.type === 'transcript' && !item.filePath))
  } catch (e) {
    console.error('[Vault] Error loading vault raw:', e)
    return []
  }
}

/**
 * Bi-directional sync: If a file has been deleted from its folder on disk,
 * automatically prune it from the Vault while leaving History intact.
 */
export function pruneMissingVaultItems(): VaultItem[] {
  const vault = loadVaultRaw()
  let changed = false
  const remaining: VaultItem[] = []

  for (const item of vault) {
    let fileStillExists = false

    // 1. Check primary filePath
    if (item.filePath) {
      const diskPath = resolveItemDiskPath(item.filePath)
      if (diskPath && existsSync(diskPath)) {
        fileStillExists = true
      }
    }

    // 2. For styleframes, check styleframesDir or individual images
    if (!fileStillExists && item.type === 'styleframes') {
      if (item.styleframesDir) {
        const dirPath = resolveItemDiskPath(item.styleframesDir)
        if (dirPath && existsSync(dirPath)) {
          fileStillExists = true
        }
      }
      if (!fileStillExists && Array.isArray(item.styleframeImages) && item.styleframeImages.length > 0) {
        for (const img of item.styleframeImages) {
          const imgDisk = resolveItemDiskPath(img)
          if (imgDisk && existsSync(imgDisk)) {
            fileStillExists = true
            break
          }
        }
      }
    }

    if (fileStillExists) {
      // Auto-heal missing or broken thumbnail
      if (item.type !== 'transcript' && (!item.thumbnailPath || item.thumbnailPath.trim() === '')) {
        let healedThumb = ''
        const cleanId = item.id.replace(/[\\/:*?"<>|]/g, '_')
        const thumbOnDisk = join(getThumbnailsDir(), `${cleanId}.jpg`)
        if (existsSync(thumbOnDisk)) {
          healedThumb = `snipr-media://thumbnails/${cleanId}.jpg`
        }

        // Cross-reference history for thumbnail and metadata
        const history = loadHistory()
        const targetLower = item.filePath ? item.filePath.toLowerCase() : ''
        const histMatch = history.find(
          (h) => (h.outputPath && targetLower && h.outputPath.toLowerCase() === targetLower) ||
                 (item.sourceUrl && h.sourceUrl === item.sourceUrl)
        )

        if (histMatch) {
          if (!healedThumb) {
            if (histMatch.thumbnail) {
              healedThumb = histMatch.thumbnail
            } else if (histMatch.thumbnailPath && existsSync(histMatch.thumbnailPath)) {
              healedThumb = histMatch.thumbnailPath
            } else if (histMatch.id) {
              const histClean = histMatch.id.replace(/[\\/:*?"<>|]/g, '_')
              const histThumbOnDisk = join(getThumbnailsDir(), `${histClean}.jpg`)
              if (existsSync(histThumbOnDisk)) {
                healedThumb = `snipr-media://thumbnails/${histClean}.jpg`
              }
            }
          }

          // Also heal duration, formatted duration, resolution, and aspect ratio
          if (!item.duration && histMatch.duration) {
            item.duration = histMatch.duration
            changed = true
          }
          if (!item.durationFormatted && histMatch.durationFormatted) {
            item.durationFormatted = histMatch.durationFormatted
            changed = true
          }
          if ((!item.resolution || item.resolution === 'Original') && histMatch.resolution) {
            item.resolution = histMatch.resolution
            changed = true
          }
          if (histMatch.aspectRatio && (!item.aspectRatio || item.aspectRatio === '16:9')) {
            item.aspectRatio = histMatch.aspectRatio
            changed = true
          }
        }

        if (healedThumb) {
          item.thumbnailPath = healedThumb
          changed = true
          console.log(`[Vault] Auto-healed thumbnail for "${item.title}": ${healedThumb}`)
        }
      }

      remaining.push(item)
    } else {
      console.log(`[Vault] File missing from disk, auto-pruning from Vault: "${item.title}" (${item.filePath})`)
      changed = true
      if (item.id) {
        const cleanId = item.id.replace(/[\\/:*?"<>|]/g, '_')
        const thumb = join(getThumbnailsDir(), `${cleanId}.jpg`)
        if (existsSync(thumb)) {
          try {
            unlinkSync(thumb)
          } catch (_) { }
        }
      }
    }
  }

  if (changed) {
    saveVault(remaining)
  } else {
    cachedVault = remaining
  }
  return remaining
}

export function loadVault(): VaultItem[] {
  return pruneMissingVaultItems()
}

export function saveVault(items: VaultItem[]): void {
  cachedVault = items
  try {
    const filePath = getVaultFilePath()
    writeFileSync(filePath, JSON.stringify(items, null, 2), 'utf-8')
    broadcastVaultUpdated(items)
  } catch (e) {
    console.error('[Vault] Error saving vault:', e)
  }
}

export function addVaultItem(item: VaultItem): VaultItem {
  const vault = loadVaultRaw()
  // Check if item already exists by filePath (case-insensitive) or sourceUrl
  const itemPathLower = item.filePath ? item.filePath.toLowerCase() : ''
  const existingIdx = vault.findIndex(
    (v) =>
      (itemPathLower && v.filePath && v.filePath.toLowerCase() === itemPathLower) ||
      (item.sourceUrl && v.sourceUrl === item.sourceUrl && v.type === item.type)
  )

  if (existingIdx >= 0) {
    // Merge updates preserving existing valid fields
    const existing = vault[existingIdx]
    const mergedTags = Array.from(new Set([...(existing.tags || []), ...(item.tags || [])]))
    const updated: VaultItem = {
      ...existing,
      ...item,
      id: existing.id || item.id,
      title: item.title || existing.title,
      sourceUrl: item.sourceUrl || existing.sourceUrl,
      platform: existing.platform && existing.platform !== 'Local' ? existing.platform : (item.platform || existing.platform || 'Local'),
      filePath: item.filePath || existing.filePath,
      thumbnailPath: existing.thumbnailPath || item.thumbnailPath || '',
      duration: existing.duration || item.duration || 0,
      durationFormatted: existing.durationFormatted || item.durationFormatted || '',
      resolution: (existing.resolution && existing.resolution !== 'Original') ? existing.resolution : (item.resolution || existing.resolution || 'Original'),
      aspectRatio: existing.aspectRatio || item.aspectRatio || '16:9',
      tags: mergedTags
    }

    // Auto-heal thumbnail if still empty
    if (!updated.thumbnailPath && updated.type !== 'transcript') {
      const cleanId = (existing.id || item.id).replace(/[\\/:*?"<>|]/g, '_')
      const thumbDisk = join(getThumbnailsDir(), `${cleanId}.jpg`)
      if (existsSync(thumbDisk)) {
        updated.thumbnailPath = `snipr-media://thumbnails/${cleanId}.jpg`
      } else {
        const history = loadHistory()
        const histMatch = history.find(
          (h) => (h.outputPath && updated.filePath && h.outputPath.toLowerCase() === updated.filePath.toLowerCase()) ||
                 (updated.sourceUrl && h.sourceUrl === updated.sourceUrl)
        )
        if (histMatch) {
          if (histMatch.thumbnail) {
            updated.thumbnailPath = histMatch.thumbnail
          } else if (histMatch.id) {
            const histClean = histMatch.id.replace(/[\\/:*?"<>|]/g, '_')
            const histThumbDisk = join(getThumbnailsDir(), `${histClean}.jpg`)
            if (existsSync(histThumbDisk)) {
              updated.thumbnailPath = `snipr-media://thumbnails/${histClean}.jpg`
            }
          }
        }
      }
    }

    vault[existingIdx] = updated
    saveVault(vault)
    return updated
  } else {
    // Brand new item: if missing thumbnail, check disk and history
    if (!item.thumbnailPath && item.type !== 'transcript') {
      const cleanId = item.id.replace(/[\\/:*?"<>|]/g, '_')
      const thumbDisk = join(getThumbnailsDir(), `${cleanId}.jpg`)
      if (existsSync(thumbDisk)) {
        item.thumbnailPath = `snipr-media://thumbnails/${cleanId}.jpg`
      } else {
        const history = loadHistory()
        const histMatch = history.find(
          (h) => (h.outputPath && item.filePath && h.outputPath.toLowerCase() === item.filePath.toLowerCase()) ||
                 (item.sourceUrl && h.sourceUrl === item.sourceUrl)
        )
        if (histMatch) {
          if (histMatch.thumbnail) {
            item.thumbnailPath = histMatch.thumbnail
          } else if (histMatch.id) {
            const histClean = histMatch.id.replace(/[\\/:*?"<>|]/g, '_')
            const histThumbDisk = join(getThumbnailsDir(), `${histClean}.jpg`)
            if (existsSync(histThumbDisk)) {
              item.thumbnailPath = `snipr-media://thumbnails/${histClean}.jpg`
            }
          }
          if (!item.duration && histMatch.duration) item.duration = histMatch.duration
          if (!item.durationFormatted && histMatch.durationFormatted) item.durationFormatted = histMatch.durationFormatted
          if ((!item.resolution || item.resolution === 'Original') && histMatch.resolution) item.resolution = histMatch.resolution
          if (histMatch.aspectRatio) item.aspectRatio = histMatch.aspectRatio
        }
      }
    }

    vault.unshift(item)
    // Keep up to 1000 items in vault
    if (vault.length > 1000) {
      vault.pop()
    }
    saveVault(vault)
    return item
  }
}

export function updateVaultItem(id: string, updates: Partial<VaultItem>): VaultItem | null {
  const vault = loadVault()
  const idx = vault.findIndex((v) => v.id === id)
  if (idx === -1) return null

  const updated: VaultItem = {
    ...vault[idx],
    ...updates
  }
  vault[idx] = updated
  saveVault(vault)
  return updated
}

/**
 * Deletes item from the Vault AND permanently removes the file from the folder itself on disk.
 * Download history in snipr-history.json remains untouched so users can Re-Grab anytime.
 */
export function removeVaultItem(id: string): boolean {
  const vault = loadVaultRaw()
  const itemToDelete = vault.find((v) => v.id === id)
  if (!itemToDelete) return false

  // Delete physical file(s) from the folder on disk
  deleteItemFilesFromDisk(itemToDelete)

  // Remove from vault store
  const filtered = vault.filter((v) => v.id !== id)
  saveVault(filtered)
  return true
}

export function addTagToVaultItem(id: string, tag: string): VaultItem | null {
  const trimmed = tag.trim()
  if (!trimmed) return null
  const vault = loadVault()
  const item = vault.find((v) => v.id === id)
  if (!item) return null

  if (!item.tags.includes(trimmed)) {
    item.tags.push(trimmed)
    saveVault(vault)
  }
  return item
}

export function removeTagFromVaultItem(id: string, tag: string): VaultItem | null {
  const vault = loadVault()
  const item = vault.find((v) => v.id === id)
  if (!item) return null

  item.tags = item.tags.filter((t) => t !== tag)
  saveVault(vault)
  return item
}

export function detectPlatform(url: string): string {
  if (!url) return 'Direct'
  if (/youtube\.com|youtu\.be/i.test(url)) return 'YouTube'
  if (/vimeo\.com/i.test(url)) return 'Vimeo'
  if (/tiktok\.com/i.test(url)) return 'TikTok'
  if (/instagram\.com/i.test(url)) return 'Instagram'
  if (/twitter\.com|x\.com/i.test(url)) return 'X / Twitter'
  if (/twitch\.tv/i.test(url)) return 'Twitch'
  return 'Web'
}

/**
 * Automatically monitors the universal download folders for deleted files,
 * keeping the Vault synced with the filesystem in real time.
 */
export function initVaultFolderWatcher(): void {
  if (vaultWatcher) return
  try {
    const paths = ensureAllCategoryDirs()
    if (existsSync(paths.base)) {
      vaultWatcher = watch(paths.base, { recursive: true }, () => {
        if (watchDebounceTimer) clearTimeout(watchDebounceTimer)
        watchDebounceTimer = setTimeout(() => {
          pruneMissingVaultItems()
        }, 600)
      })
      console.log(`[Vault] Watching directory for file deletions: ${paths.base}`)
    }
  } catch (err) {
    console.warn('[Vault] Failed to initialize folder watcher:', err)
  }
}

export function stopVaultFolderWatcher(): void {
  if (watchDebounceTimer) {
    clearTimeout(watchDebounceTimer)
    watchDebounceTimer = null
  }
  if (vaultWatcher) {
    try {
      vaultWatcher.close()
    } catch (_) { }
    vaultWatcher = null
  }
}
