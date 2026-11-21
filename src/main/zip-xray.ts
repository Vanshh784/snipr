import { join } from 'path'
import { writeFileSync, mkdirSync } from 'fs'
import { inflateRawSync } from 'zlib'
import { RemoteZipInspection, ZipFileEntry } from '../shared/types'

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
}

/**
 * Inspects a remote .zip archive's Central Directory via HTTP Range requests without downloading the archive
 */
export async function inspectRemoteZip(
  url: string,
  headers?: { cookie?: string; referer?: string; userAgent?: string }
): Promise<RemoteZipInspection> {
  const reqHeaders: Record<string, string> = {
    Range: 'bytes=-65536',
    'User-Agent':
      headers?.userAgent ||
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
  }
  if (headers?.cookie) reqHeaders['Cookie'] = headers.cookie
  if (headers?.referer) reqHeaders['Referer'] = headers.referer

  console.log(`[ZipXRay] Fetching End-of-Central-Directory tail for ${url}...`)

  const res = await fetch(url, { headers: reqHeaders })
  if (!res.ok && res.status !== 206) {
    throw new Error(`Server returned HTTP ${res.status}. Server might not support HTTP Byte Ranges.`)
  }

  const arrayBuffer = await res.arrayBuffer()
  const buf = Buffer.from(arrayBuffer)

  // Find End of Central Directory record (signature: 0x06054b50 -> 'PK\x05\x06')
  let eocdOffset = -1
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }

  if (eocdOffset === -1) {
    throw new Error('Valid ZIP End-of-Central-Directory record not found in tail buffer.')
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10)
  const cdSize = buf.readUInt32LE(eocdOffset + 12)
  const cdOffset = buf.readUInt32LE(eocdOffset + 16)

  console.log(`[ZipXRay] Found EOCD: ${totalEntries} entries, CD size: ${cdSize} bytes, CD offset: ${cdOffset}`)

  // Get total file length from Content-Range header if present
  const contentRange = res.headers.get('content-range')
  let fileLength = 0
  if (contentRange) {
    const match = contentRange.match(/\/(\d+)$/)
    if (match) fileLength = parseInt(match[1], 10)
  }

  let cdBuf = buf
  let cdRelativeStart = 0

  if (fileLength > 0 && cdOffset >= fileLength - buf.length) {
    cdRelativeStart = cdOffset - (fileLength - buf.length)
  } else if (cdSize > buf.length) {
    // Central directory is larger than tail buffer, fetch exact range
    console.log(`[ZipXRay] Fetching full Central Directory range: ${cdOffset}-${cdOffset + cdSize}...`)
    const cdRes = await fetch(url, {
      headers: {
        ...reqHeaders,
        Range: `bytes=${cdOffset}-${cdOffset + cdSize - 1}`
      }
    })
    const cdAb = await cdRes.arrayBuffer()
    cdBuf = Buffer.from(cdAb)
    cdRelativeStart = 0
  }

  // Parse Central Directory File Headers (signature: 0x02014b50 -> 'PK\x01\x02')
  const files: ZipFileEntry[] = []
  let pos = cdRelativeStart
  let totalBytes = 0

  while (pos < cdBuf.length - 46 && files.length < totalEntries) {
    const sig = cdBuf.readUInt32LE(pos)
    if (sig !== 0x02014b50) break

    const compMethod = cdBuf.readUInt16LE(pos + 10)
    const compressedSize = cdBuf.readUInt32LE(pos + 20)
    const uncompressedSize = cdBuf.readUInt32LE(pos + 24)
    const fileNameLen = cdBuf.readUInt16LE(pos + 28)
    const extraLen = cdBuf.readUInt16LE(pos + 30)
    const commentLen = cdBuf.readUInt16LE(pos + 32)
    const localHeaderOffset = cdBuf.readUInt32LE(pos + 42)

    const filename = cdBuf.toString('utf-8', pos + 46, pos + 46 + fileNameLen)
    const isDirectory = filename.endsWith('/') || (cdBuf.readUInt8(pos + 38) & 0x10) !== 0

    if (!isDirectory) {
      totalBytes += uncompressedSize
      files.push({
        filename,
        compressedSize,
        uncompressedSize,
        compressedSizeFormatted: formatBytes(compressedSize),
        uncompressedSizeFormatted: formatBytes(uncompressedSize),
        offset: localHeaderOffset,
        compressionMethod: compMethod,
        isDirectory
      })
    }

    pos += 46 + fileNameLen + extraLen + commentLen
  }

  return {
    url,
    totalFiles: files.length,
    totalUncompressedBytes: totalBytes,
    totalUncompressedSizeFormatted: formatBytes(totalBytes),
    files
  }
}

/**
 * Extracts a single file entry from a remote zip using HTTP Range requests
 */
export async function extractSingleFileFromRemoteZip(
  url: string,
  entry: ZipFileEntry,
  outputDir: string,
  headers?: { cookie?: string; referer?: string; userAgent?: string }
): Promise<string> {
  const reqHeaders: Record<string, string> = {
    'User-Agent':
      headers?.userAgent ||
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
  }
  if (headers?.cookie) reqHeaders['Cookie'] = headers.cookie
  if (headers?.referer) reqHeaders['Referer'] = headers.referer

  // Read local file header to find exact data start
  // Local file header is 30 bytes + filenameLength + extraFieldLength
  const rangeEnd = entry.offset + 30 + 1024 + entry.compressedSize
  reqHeaders['Range'] = `bytes=${entry.offset}-${rangeEnd}`

  console.log(`[ZipXRay] Range fetching file "${entry.filename}" (${rangeEnd - entry.offset} bytes)...`)

  const res = await fetch(url, { headers: reqHeaders })
  const ab = await res.arrayBuffer()
  const buf = Buffer.from(ab)

  const sig = buf.readUInt32LE(0)
  if (sig !== 0x04034b50) {
    throw new Error('Local file header signature mismatch.')
  }

  const nameLen = buf.readUInt16LE(26)
  const extraLen = buf.readUInt16LE(28)
  const dataStart = 30 + nameLen + extraLen
  const compressedData = buf.subarray(dataStart, dataStart + entry.compressedSize)

  let uncompressedData: Buffer
  if (entry.compressionMethod === 0) {
    // Stored (no compression)
    uncompressedData = compressedData
  } else if (entry.compressionMethod === 8) {
    // Deflate
    uncompressedData = inflateRawSync(compressedData)
  } else {
    throw new Error(`Unsupported compression method ${entry.compressionMethod}`)
  }

  mkdirSync(outputDir, { recursive: true })
  const cleanName = entry.filename.split('/').pop() || 'extracted_file'
  const outPath = join(outputDir, cleanName)
  writeFileSync(outPath, uncompressedData)

  console.log(`[ZipXRay] Saved "${cleanName}" (${uncompressedData.length} bytes) to ${outPath}`)
  return outPath
}
