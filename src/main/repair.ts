import { existsSync, readFileSync, renameSync } from 'fs'
import { join } from 'path'
import { app } from 'electron'
import { loadHistory, saveHistory } from './history'
import { loadVault, saveVault, addVaultItem } from './vault'
import { probeVideoMetadata, ensureLocalThumbnail, getThumbnailsDir, inspectImageFile } from './ffmpeg-studio'

function cleanPathString(p?: string): string {
  if (!p) return ''
  return p.replace(/[\s.]+$/g, '').trim()
}

function resolveDiskPath(pathOrUrl?: string): string {
  if (!pathOrUrl) return ''
  if (existsSync(pathOrUrl)) return pathOrUrl
  if (pathOrUrl.startsWith('snipr-media://media/?path=')) {
    const decoded = decodeURIComponent(pathOrUrl.replace('snipr-media://media/?path=', ''))
    if (existsSync(decoded)) return decoded
  }
  if (pathOrUrl.startsWith('snipr-media://thumbnails/')) {
    const filename = decodeURIComponent(pathOrUrl.replace('snipr-media://thumbnails/', ''))
    const full = join(getThumbnailsDir(), filename)
    if (existsSync(full)) return full
  }
  return ''
}

/**
 * Lightweight background startup check that scans existing items in history.json and vault.json:
 * 1. Styleframes auto-fix: inspects thumbnail/first PNG to update vertical styleframes from 16:9 to 9:16.
 * 2. Video aspect ratio probe: automatically runs ffmpeg probe to detect accurate aspect ratio (9:16, 16:9, 1:1, 4:5, etc.).
 * 3. Thumbnail generation: generates crisp local thumbnails if missing.
 */
export async function autoRepairHistoryAndVault(): Promise<void> {
  console.log('[Auto-Repair] Initiating startup scan for History and Vault items...')
  const thumbDir = getThumbnailsDir()

  try {
    // Check if alternate vault.json exists and merge
    try {
      const userDir = app ? app.getPath('userData') : process.cwd()
      const altVaultPath = join(userDir, 'vault.json')
      if (existsSync(altVaultPath)) {
        const raw = readFileSync(altVaultPath, 'utf-8')
        const items = JSON.parse(raw)
        if (Array.isArray(items)) {
          for (const item of items) addVaultItem(item)
        }
      }
    } catch (_) {}

    // 1. Scan and repair History items
    const history = loadHistory()
    let historyChanged = false

    for (const item of history) {
      let itemUpdated = false

      // Clean trailing dots / spaces from paths
      if (item.outputPath && /[\s.]+$/.test(item.outputPath)) {
        const cleaned = cleanPathString(item.outputPath)
        if (cleaned !== item.outputPath) {
          item.outputPath = cleaned
          itemUpdated = true
        }
      }
      if (item.styleframesDir && /[\s.]+$/.test(item.styleframesDir)) {
        const cleaned = cleanPathString(item.styleframesDir)
        if (cleaned !== item.styleframesDir) {
          item.styleframesDir = cleaned
          itemUpdated = true
        }
      }

      // Styleframes in History
      const isStyleframesHistory =
        item.mode === 'styleframes' ||
        (item.outputPath && (item.outputPath.endsWith('.png') || item.outputPath.includes('_styleframes')))

      if (isStyleframesHistory) {
        let samplePng = resolveDiskPath(item.thumbnailPath) || resolveDiskPath(item.thumbnail)
        if (!samplePng && item.outputPath) {
          if (item.outputPath.endsWith('.png') && existsSync(item.outputPath)) {
            samplePng = item.outputPath
          } else if (existsSync(item.outputPath)) {
            const frame1 = join(item.outputPath, 'frame_001.png')
            if (existsSync(frame1)) samplePng = frame1
          }
        }

        if (samplePng && existsSync(samplePng)) {
          const dims = inspectImageFile(samplePng)
          if (dims.width > 0 && dims.height > 0) {
            item.width = dims.width
            item.height = dims.height
            item.resolution = `${dims.width}x${dims.height}`
            if (item.aspectRatio !== dims.aspectRatio) {
              console.log(`[Auto-Repair] History styleframe "${item.title}" aspect updated: ${item.aspectRatio} -> ${dims.aspectRatio} (${dims.width}x${dims.height})`)
              item.aspectRatio = dims.aspectRatio
              itemUpdated = true
            }
          }
        }
      } else if (item.outputPath && existsSync(item.outputPath)) {
        // Video aspect ratio check
        const ext = item.outputPath.split('.').pop()?.toLowerCase() || ''
        const isVideoFile = ['mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v'].includes(ext)
        if (item.mode === 'video' || isVideoFile) {
          const probe = await probeVideoMetadata(item.outputPath)
          if (probe.aspectRatio && (probe.aspectRatio !== item.aspectRatio || !item.width || !item.height)) {
            console.log(`[Auto-Repair] History video "${item.title}" aspect updated: ${item.aspectRatio} -> ${probe.aspectRatio} (${probe.width}x${probe.height})`)
            item.aspectRatio = probe.aspectRatio
            item.resolution = probe.resolution || item.resolution
            item.width = probe.width || item.width
            item.height = probe.height || item.height
            itemUpdated = true
          }
        }

        // Check local thumbnail
        const cleanId = item.id.replace(/[\\/:*?"<>|]/g, '_')
        const expectedThumb = join(thumbDir, `${cleanId}.jpg`)

        if (!existsSync(expectedThumb)) {
          const thumbResult = await ensureLocalThumbnail({
            id: item.id,
            sourceThumbnailUrl: item.thumbnail && item.thumbnail.startsWith('http') ? item.thumbnail : undefined,
            videoPath: item.outputPath
          })
          if (thumbResult.thumbnailPath) {
            item.thumbnailPath = thumbResult.thumbnailPath
            item.thumbnail = thumbResult.protocolUrl
            itemUpdated = true
          }
        } else {
          const protocolUrl = `snipr-media://thumbnails/${cleanId}.jpg`
          if (item.thumbnail !== protocolUrl || item.thumbnailPath !== expectedThumb) {
            item.thumbnail = protocolUrl
            itemUpdated = true
          }
        }
      }

      if (itemUpdated) {
        historyChanged = true
      }
    }

    if (historyChanged) {
      saveHistory(history)
      console.log('[Auto-Repair] History items successfully repaired and saved')
    }

    // 2. Scan and repair Vault items
    const vault = loadVault()
    let vaultChanged = false

    for (const item of vault) {
      let itemUpdated = false

      // Clean trailing dots / spaces from paths
      if (item.filePath && /[\s.]+$/.test(item.filePath)) {
        const cleaned = cleanPathString(item.filePath)
        if (cleaned !== item.filePath) {
          item.filePath = cleaned
          itemUpdated = true
        }
      }
      if (item.styleframesDir && /[\s.]+$/.test(item.styleframesDir)) {
        const cleaned = cleanPathString(item.styleframesDir)
        if (cleaned !== item.styleframesDir) {
          item.styleframesDir = cleaned
          itemUpdated = true
        }
      }
      if (item.styleframeImages && item.styleframeImages.length > 0) {
        const cleanedImages = item.styleframeImages.map((img) => cleanPathString(img))
        if (JSON.stringify(cleanedImages) !== JSON.stringify(item.styleframeImages)) {
          item.styleframeImages = cleanedImages
          itemUpdated = true
        }
      }

      // Styleframes in Vault
      if (item.type === 'styleframes' || item.styleframesDir || (item.styleframeImages && item.styleframeImages.length > 0)) {
        let samplePng = resolveDiskPath(item.thumbnailPath)
        if (!samplePng && item.styleframeImages && item.styleframeImages.length > 0) {
          for (const img of item.styleframeImages) {
            const resolved = resolveDiskPath(img)
            if (resolved && existsSync(resolved)) {
              samplePng = resolved
              break
            }
          }
        }
        if (!samplePng && item.filePath) {
          if (item.filePath.endsWith('.png') && existsSync(item.filePath)) {
            samplePng = item.filePath
          } else if (existsSync(item.filePath)) {
            const frame1 = join(item.filePath, 'frame_001.png')
            if (existsSync(frame1)) samplePng = frame1
          }
        }

        if (samplePng && existsSync(samplePng)) {
          const dims = inspectImageFile(samplePng)
          if (dims.width > 0 && dims.height > 0) {
            item.width = dims.width
            item.height = dims.height
            item.resolution = `${dims.width}x${dims.height}`
            if (item.aspectRatio !== dims.aspectRatio) {
              console.log(`[Auto-Repair] Vault styleframe "${item.title}" aspect updated: ${item.aspectRatio} -> ${dims.aspectRatio} (${dims.width}x${dims.height})`)
              item.aspectRatio = dims.aspectRatio
              itemUpdated = true
            }
            if (dims.aspectRatio === '9:16') {
              if (!item.tags.includes('9:16')) { item.tags.push('9:16'); itemUpdated = true; }
              if (!item.tags.includes('Vertical')) { item.tags.push('Vertical'); itemUpdated = true; }
              const filteredTags = item.tags.filter((t) => t !== '16:9')
              if (filteredTags.length !== item.tags.length) {
                item.tags = filteredTags
                itemUpdated = true
              }
            }
          }
        }
      } else if (item.filePath && existsSync(item.filePath)) {
        // Video in Vault
        const ext = item.filePath.split('.').pop()?.toLowerCase() || ''
        const isVideoFile = ['mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v'].includes(ext)
        if (item.type === 'video' || isVideoFile) {
          const probe = await probeVideoMetadata(item.filePath)
          if (probe.aspectRatio) {
            if (probe.aspectRatio !== item.aspectRatio || !item.width || !item.height) {
              console.log(`[Auto-Repair] Vault video "${item.title}" aspect updated: ${item.aspectRatio} -> ${probe.aspectRatio} (${probe.width}x${probe.height})`)
              item.aspectRatio = probe.aspectRatio
              item.resolution = probe.resolution || item.resolution
              item.width = probe.width || item.width
              item.height = probe.height || item.height
              itemUpdated = true
            }

            // Sync aspect ratio tags
            const ratioTags = ['9:16', '16:9', '4:5', '1:1', '4:3', '21:9']
            const withoutOldRatio = item.tags.filter((t) => !ratioTags.includes(t))
            const newTags = [...withoutOldRatio, probe.aspectRatio]
            if (probe.aspectRatio === '9:16' && !newTags.includes('Vertical')) newTags.push('Vertical')
            if (probe.aspectRatio === '4:5') {
              if (!newTags.includes('Vertical')) newTags.push('Vertical')
              if (!newTags.includes('Portrait')) newTags.push('Portrait')
            }
            if (probe.aspectRatio === '1:1' && !newTags.includes('Square')) newTags.push('Square')
            if (probe.aspectRatio === '16:9' && !newTags.includes('Landscape')) newTags.push('Landscape')
            if (JSON.stringify(newTags) !== JSON.stringify(item.tags)) {
              item.tags = newTags
              itemUpdated = true
            }
          }
        }

        const cleanId = item.id.replace(/[\\/:*?"<>|]/g, '_')
        const expectedThumb = join(thumbDir, `${cleanId}.jpg`)

        if (!existsSync(expectedThumb)) {
          const thumbResult = await ensureLocalThumbnail({
            id: item.id,
            sourceThumbnailUrl:
              item.thumbnailPath && item.thumbnailPath.startsWith('http')
                ? item.thumbnailPath
                : undefined,
            videoPath: item.filePath
          })
          if (thumbResult.thumbnailPath) {
            item.thumbnailPath = thumbResult.protocolUrl
            itemUpdated = true
          }
        } else {
          const protocolUrl = `snipr-media://thumbnails/${cleanId}.jpg`
          if (item.thumbnailPath !== protocolUrl) {
            item.thumbnailPath = protocolUrl
            itemUpdated = true
          }
        }
      }

      if (itemUpdated) {
        vaultChanged = true
      }
    }

    if (vaultChanged) {
      saveVault(vault)
      console.log('[Auto-Repair] Vault items successfully repaired and saved')
    }
  } catch (err) {
    console.warn('[Auto-Repair] Scan finished with warning:', err)
  }
}
