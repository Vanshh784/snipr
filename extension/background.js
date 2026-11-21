/**
 * Snipr Companion Extension - Background Service Worker (Manifest V3)
 * Full IDM-Style Download Interceptor, Network Stream Sniffer & Auto-Wake
 */

const BRIDGE_PORT = 48291
const BRIDGE_URL = `http://127.0.0.1:${BRIDGE_PORT}`

// Tab ID -> Array of detected streams: { url, masterUrl, quality, label, subtitle, badge, format, height, filename, time }
const tabStreams = new Map()

// URLs where user held the 'Alt' key during click (bypasses Snipr to download natively) - Map<string, number> (URL -> expiration timestamp)
const altBypassedUrls = new Map()

// URLs where user requested forced Snipr interception (Ctrl+Shift or context menu) - Map<string, number> (URL -> expiration timestamp)
const forcedInterceptUrls = new Map()

// URLs where browser-session download is enforced (Cloudflare Managed Challenge, single-use tokens, or Open in Browser) - Map<string, number> (URL -> expiration timestamp)
const browserBypassedUrls = new Map()

// Helper to purge stale bypasses across all maps
function cleanStaleBypasses() {
  const now = Date.now()
  for (const [k, exp] of altBypassedUrls.entries()) {
    if (now > exp) altBypassedUrls.delete(k)
  }
  for (const [k, exp] of forcedInterceptUrls.entries()) {
    if (now > exp) forcedInterceptUrls.delete(k)
  }
  for (const [k, exp] of browserBypassedUrls.entries()) {
    if (now > exp) browserBypassedUrls.delete(k)
  }
}

// In-memory interception toggle (synchronous 0ms access) - defaults strictly to true
let interceptDownloads = true
chrome.storage.local.get(['interceptDownloads'], (res) => {
  if (res.interceptDownloads !== undefined) {
    interceptDownloads = Boolean(res.interceptDownloads)
  } else {
    interceptDownloads = true
    chrome.storage.local.set({ interceptDownloads: true })
  }
})

// Comprehensive IDM-grade default file extensions
const DEFAULT_INTERCEPT_EXTS = [
  // Archives & Compressed Packages
  'zip', 'rar', '7z', 'tar', 'gz', 'gzip', 'bz2', 'xz', 'ace', 'arj', 'lzh', 'sit', 'sitx', 'z',
  // Programs, Installers & Disk Images
  'exe', 'msi', 'msu', 'bin', 'img', 'iso', 'dmg', 'pkg', 'deb', 'appimage', 'apk', 'sea',
  // Video & Streams
  'mp4', 'mkv', 'mov', 'avi', 'wmv', 'webm', 'flv', 'f4v', 'm4v', 'mpg', 'mpeg', 'mpe', 'mpa', '3gp', 'asf', 'ogv', 'qt', 'rm', 'rmvb', 'ts',
  // Audio
  'mp3', 'm4a', 'aac', 'wav', 'wma', 'ogg', 'flac', 'aif', 'aiff', 'ra', 'opus',
  // Documents
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'pps', 'plj', 'tif', 'tiff', 'epub', 'csv',
  // Creative & Editor Project Files
  'psd', 'psb', 'ai', 'eps', 'aep', 'prproj', 'drp', 'blend', 'c4d', 'fbx', 'obj', 'glb', 'ttf', 'otf', 'woff2', 'lut', 'cube',
  // BitTorrent
  'torrent'
]

let activeInterceptExts = new Set(DEFAULT_INTERCEPT_EXTS.map((e) => e.toLowerCase()))

// Disabled sites where Snipr should NEVER intercept downloads or sniff streams
let disabledSites = new Set()
chrome.storage.local.get(['disabledSites'], (res) => {
  if (Array.isArray(res.disabledSites)) {
    disabledSites = new Set(res.disabledSites.map((s) => s.toLowerCase().trim()))
  }
})

function isSiteDisabled(input) {
  if (!input || typeof input !== 'string') return false
  let host = input.toLowerCase().trim()
  try {
    if (host.includes('://')) {
      host = new URL(host).hostname.toLowerCase()
    }
  } catch (_) {}
  host = host.split(':')[0]
  if (!host) return false
  for (const site of disabledSites) {
    const s = site.toLowerCase().trim()
    if (s && (host === s || host.endsWith('.' + s))) {
      return true
    }
  }
  return false
}

chrome.storage.local.get(['customInterceptExts'], (res) => {
  if (Array.isArray(res.customInterceptExts) && res.customInterceptExts.length > 0) {
    activeInterceptExts = new Set(res.customInterceptExts.map((e) => e.replace(/^\./, '').toLowerCase()))
  }
})

chrome.storage.onChanged.addListener((changes) => {
  if (changes.interceptDownloads) {
    interceptDownloads = changes.interceptDownloads.newValue
  }
  if (changes.disabledSites) {
    if (Array.isArray(changes.disabledSites.newValue)) {
      disabledSites = new Set(changes.disabledSites.newValue.map((s) => s.toLowerCase().trim()))
    } else {
      disabledSites.clear()
    }
  }
  if (changes.customInterceptExts) {
    if (Array.isArray(changes.customInterceptExts.newValue) && changes.customInterceptExts.newValue.length > 0) {
      activeInterceptExts = new Set(changes.customInterceptExts.newValue.map((e) => e.replace(/^\./, '').toLowerCase()))
    } else {
      activeInterceptExts = new Set(DEFAULT_INTERCEPT_EXTS.map((e) => e.toLowerCase()))
    }
  }
})

// Multi-part archive regex (e.g. .r00, .r01, .001, .002, .part1.rar)
const MULTIPART_ARCHIVE_REGEX = /\.(r\d\d|\d{3}|part\d+\.rar)$/i

// MIME patterns for smart IDM detection
const DOWNLOADABLE_MIME_PATTERNS = [
  'application/zip',
  'application/x-zip-compressed',
  'application/x-rar-compressed',
  'application/vnd.rar',
  'application/x-7z-compressed',
  'application/x-tar',
  'application/gzip',
  'application/x-bzip2',
  'application/x-xz',
  'application/octet-stream',
  'application/x-msdownload',
  'application/x-msi',
  'application/x-iso9660-image',
  'application/x-apple-diskimage',
  'application/vnd.android.package-archive',
  'application/pdf',
  'application/x-bittorrent',
  'image/vnd.adobe.photoshop',
  'application/postscript',
  'video/',
  'audio/'
]

// Helper to extract file extension from filenames or paths
function extractExt(str) {
  if (!str || typeof str !== 'string') return ''
  try {
    const clean = str.split(/[?#]/)[0].trim()
    const lastPart = clean.split(/[\\/]/).pop() || ''
    const dotIdx = lastPart.lastIndexOf('.')
    if (dotIdx !== -1 && dotIdx < lastPart.length - 1) {
      return lastPart.slice(dotIdx + 1).toLowerCase()
    }
  } catch (_) {}
  return ''
}

// Helper to extract file extension from URL search params (e.g. ?file=pack.zip or ?name=archive.rar)
function extractUrlParamExt(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return ''
  try {
    const u = new URL(rawUrl)
    for (const val of u.searchParams.values()) {
      const ext = extractExt(val)
      if (ext && activeInterceptExts.has(ext)) {
        return ext
      }
    }
  } catch (_) {}
  return ''
}

const EXCLUDED_MIME_PATTERNS = [
  'text/html',
  'text/css',
  'application/javascript',
  'text/javascript',
  'application/json',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'image/avif',
  'image/x-icon'
]

const trackedBrowserDownloads = new Map()

// 1. Initialize default storage and context menus
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(['interceptDownloads', 'hoverButtonEnabled'], (res) => {
    if (res.interceptDownloads === undefined) {
      chrome.storage.local.set({ interceptDownloads: true })
    }
    if (res.hoverButtonEnabled === undefined) {
      chrome.storage.local.set({ hoverButtonEnabled: true })
    }
  })

  // Setup right-click context menus
  chrome.contextMenus.create({
    id: 'snipr_page',
    title: 'Snip Page with Snipr',
    contexts: ['page']
  })
  chrome.contextMenus.create({
    id: 'snipr_link',
    title: 'Snip Media Link with Snipr',
    contexts: ['link']
  })
  chrome.contextMenus.create({
    id: 'snipr_media',
    title: 'Snip Video / Audio with Snipr',
    contexts: ['video', 'audio']
  })
  chrome.contextMenus.create({
    id: 'snipr_download_file',
    title: 'Download File with Snipr (16x Multi-Segment)',
    contexts: ['link']
  })
})

const NATIVE_YTDLP_DOMAINS = [
  'youtube.com',
  'youtu.be',
  'vimeo.com',
  'twitter.com',
  'x.com',
  'instagram.com',
  'reddit.com',
  'tiktok.com',
  'facebook.com',
  'fb.watch',
  'twitch.tv',
  'bilibili.com',
  'dailymotion.com',
  'soundcloud.com',
  'threads.net',
  'linkedin.com'
]

// Handle context menus
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const referer = tab?.url || ''
  let origin = ''
  try {
    if (tab?.url) origin = new URL(tab.url).origin
  } catch (_) {}

  const cookies = tab?.url ? await getCookiesForUrl(tab.url, referer) : ''
  const isNativeSite = NATIVE_YTDLP_DOMAINS.some((d) => (tab?.url || '').includes(d))

  if (info.menuItemId === 'snipr_page') {
    const targetUrl = info.pageUrl || tab?.url || ''
    if (targetUrl) {
      postToSnipr('/snip', {
        url: targetUrl,
        pageUrl: tab?.url || targetUrl,
        title: tab?.title || '',
        quality: 'best',
        headers: { referer, origin, cookie: cookies, userAgent: navigator.userAgent }
      })
    }
  } else if (info.menuItemId === 'snipr_link') {
    const targetUrl = info.linkUrl || ''
    if (targetUrl) {
      postToSnipr('/snip', {
        url: targetUrl,
        pageUrl: tab?.url || targetUrl,
        title: tab?.title || '',
        quality: 'best',
        headers: { referer, origin, cookie: cookies, userAgent: navigator.userAgent }
      })
    }
  } else if (info.menuItemId === 'snipr_media') {
    let targetUrl = info.srcUrl || info.linkUrl || tab?.url || ''
    if (isNativeSite || targetUrl.startsWith('blob:')) {
      targetUrl = tab?.url || referer
    }
    if (targetUrl) {
      postToSnipr('/snip', {
        url: targetUrl,
        pageUrl: tab?.url || targetUrl,
        title: tab?.title || '',
        quality: 'best',
        headers: { referer, origin, cookie: cookies, userAgent: navigator.userAgent }
      })
    }
  } else if (info.menuItemId === 'snipr_download_file') {
    const targetUrl = info.linkUrl || ''
    if (targetUrl) {
      const lower = targetUrl.toLowerCase()
      const expiry = Date.now() + 15000
      forcedInterceptUrls.set(lower, expiry)
      forcedInterceptUrls.set(targetUrl, expiry)
      chrome.downloads.download({ url: targetUrl }, () => {
        if (chrome.runtime.lastError) {
          postToSnipr('/download-file', {
            url: targetUrl,
            cookies,
            referer,
            userAgent: navigator.userAgent
          })
        }
      })
    }
  }
})

// Clean up tab stream tracking
chrome.tabs.onRemoved.addListener((tabId) => {
  tabStreams.delete(tabId)
})

// Reset streams on page navigation
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading') {
    tabStreams.set(tabId, [])
    chrome.action.setBadgeText({ tabId, text: '' })
  }
})

function formatBytes(bytes) {
  if (!bytes || bytes <= 0 || isNaN(bytes)) return ''
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`
}

function cleanFilenameFromUrl(targetUrl) {
  try {
    const u = new URL(targetUrl)
    const lastPart = u.pathname.split('/').filter(Boolean).pop()
    if (lastPart && lastPart.includes('.')) {
      return decodeURIComponent(lastPart)
    }
    for (const val of u.searchParams.values()) {
      const p = val.split(/[\\/]/).pop() || ''
      if (p.includes('.') && p.length > 3) {
        return decodeURIComponent(p)
      }
    }
  } catch (_) {}
  return 'download.zip'
}

function cleanStreamName(url) {
  try {
    const clean = url.split('?')[0].split('#')[0]
    return clean.split('/').pop() || 'Media Stream'
  } catch (_) {
    return 'Media Stream'
  }
}

function normalizeBaseUrl(url) {
  try {
    const u = new URL(url)
    return `${u.origin}${u.pathname}`
  } catch (_) {
    return (url || '').split('?')[0].split('#')[0]
  }
}

function addStreamToTab(tabId, streamItem) {
  let list = tabStreams.get(tabId) || []
  const normNew = normalizeBaseUrl(streamItem.url)
  const existingIdx = list.findIndex((s) => normalizeBaseUrl(s.url) === normNew)

  if (existingIdx !== -1) {
    // Update existing stream with latest signed/token URL, size & badge
    list[existingIdx] = { ...list[existingIdx], ...streamItem }
  } else {
    list.push(streamItem)
  }

  // Sort streams descending by quality / height (e.g. 2160p -> 1080p -> 720p -> 480p -> 360p -> stream)
  list.sort((a, b) => {
    const hA = a.height || parseInt(a.quality || '0', 10) || 0
    const hB = b.height || parseInt(b.quality || '0', 10) || 0
    return hB - hA
  })

  tabStreams.set(tabId, list)
  try {
    chrome.action.setBadgeText({
      tabId,
      text: String(list.length)
    }, () => {
      if (chrome.runtime.lastError) {}
    })
    chrome.action.setBadgeBackgroundColor({
      tabId,
      color: '#C2410C'
    }, () => {
      if (chrome.runtime.lastError) {}
    })
  } catch (_) {}
}

const parsedHlsCache = new Map() // masterUrl -> timestamp

// 2. Tab Media Stream Sniffer (chrome.webRequest)
const STREAM_REGEX = /\.(m3u8|mpd|mp4|webm|flv)(\?|#|$)/i
const CHUNK_REGEX = /\.(ts|m4s|aac|vtt|srt)(\?|#|$)/i

// 2a. onBeforeRequest: Rapid early detection for .m3u8 and direct streams
chrome.webRequest.onBeforeRequest.addListener(
  (details) => {
    if (details.tabId < 0) return
    const url = details.url

    // Skip all interception & stream sniffing if user disabled Snipr on this site
    if (isSiteDisabled(url) || isSiteDisabled(details.initiator) || isSiteDisabled(details.documentUrl)) {
      return
    }

    // Proactively sync browser bypasses from Snipr bridge for main navigation
    if (details.type === 'main_frame' || details.type === 'sub_frame') {
      try {
        fetch(`${BRIDGE_URL}/is-bypassed?url=${encodeURIComponent(url)}`)
          .then((r) => r.json())
          .then((res) => {
            if (res && res.bypassed) {
              const now = Date.now()
              const expiry = now + 60000
              const lower = url.toLowerCase()
              browserBypassedUrls.set(lower, expiry)
              browserBypassedUrls.set(url, expiry)
              try {
                const u = new URL(url)
                browserBypassedUrls.set(u.hostname.toLowerCase(), expiry)
                browserBypassedUrls.set(u.origin.toLowerCase(), expiry)
              } catch (_) {}
            }
          })
          .catch(() => {})
      } catch (_) {}
    }

    // Filter out raw slice chunks and non-master fragments
    if (CHUNK_REGEX.test(url) || url.includes('/seg-') || url.includes('/chunk-') || url.includes('segment-')) {
      return
    }

    if (STREAM_REGEX.test(url)) {
      const match = url.match(STREAM_REGEX)
      const format = match ? match[1].toLowerCase() : 'stream'

      if (format === 'm3u8') {
        parseHlsPlaylist(details.tabId, url)
      } else {
        const streamName = cleanStreamName(url)
        let height = 0
        let resLabel = format.toUpperCase()
        if (streamName.includes('2160') || streamName.includes('4k')) { height = 2160; resLabel = '4K UHD' }
        else if (streamName.includes('1440')) { height = 1440; resLabel = '1440p QHD' }
        else if (streamName.includes('1080')) { height = 1080; resLabel = '1080p Full HD' }
        else if (streamName.includes('720')) { height = 720; resLabel = '720p HD' }
        else if (streamName.includes('480')) { height = 480; resLabel = '480p SD' }
        else if (streamName.includes('360')) { height = 360; resLabel = '360p' }

        const streamItem = {
          url,
          format: format.toUpperCase(),
          badge: height ? `${height}P` : format.toUpperCase(),
          quality: height ? `${height}p` : 'best',
          height,
          label: height ? `${resLabel} (${format.toUpperCase()})` : `Direct ${format.toUpperCase()} Stream`,
          subtitle: `${format.toUpperCase()} • ${streamName}`,
          filename: streamName,
          time: Date.now()
        }
        addStreamToTab(details.tabId, streamItem)
      }
    }
  },
  { urls: ['<all_urls>'] }
)

// 2b. onHeadersReceived: Inspect content-type and content-length for exact file sizes
chrome.webRequest.onHeadersReceived.addListener(
  (details) => {
    if (details.tabId < 0) return
    const url = details.url

    // Skip stream sniffing if user disabled Snipr on this site
    if (isSiteDisabled(url) || isSiteDisabled(details.initiator) || isSiteDisabled(details.documentUrl)) {
      return
    }

    if (CHUNK_REGEX.test(url) || url.includes('/seg-') || url.includes('/chunk-') || url.includes('segment-')) {
      return
    }

    const headers = details.responseHeaders || []
    let contentType = ''
    let contentLength = 0

    for (const h of headers) {
      const name = h.name.toLowerCase()
      if (name === 'content-type') contentType = (h.value || '').toLowerCase()
      if (name === 'content-length') contentLength = parseInt(h.value || '0', 10)
    }

    const isVideoOrAudio =
      contentType.startsWith('video/') ||
      contentType.startsWith('audio/') ||
      contentType.includes('application/vnd.apple.mpegurl') ||
      contentType.includes('application/x-mpegurl') ||
      contentType.includes('application/dash+xml') ||
      STREAM_REGEX.test(url)

    if (!isVideoOrAudio) return

    const sizeFormatted = contentLength > 0 ? formatBytes(contentLength) : ''
    const streamName = cleanStreamName(url)

    if (contentType.includes('mpegurl') || url.includes('.m3u8')) {
      parseHlsPlaylist(details.tabId, url)
      return
    }

    // Direct Video / Audio file
    let format = 'MP4'
    if (contentType.includes('webm') || url.includes('.webm')) format = 'WEBM'
    else if (contentType.includes('mp4') || url.includes('.mp4')) format = 'MP4'
    else if (contentType.includes('mkv') || url.includes('.mkv')) format = 'MKV'
    else if (contentType.includes('audio') || url.includes('.mp3')) format = 'MP3'

    let height = 0
    let resLabel = format
    if (streamName.includes('2160') || streamName.includes('4k')) { height = 2160; resLabel = '4K UHD' }
    else if (streamName.includes('1440')) { height = 1440; resLabel = '1440p QHD' }
    else if (streamName.includes('1080')) { height = 1080; resLabel = '1080p Full HD' }
    else if (streamName.includes('720')) { height = 720; resLabel = '720p HD' }
    else if (streamName.includes('480')) { height = 480; resLabel = '480p SD' }
    else if (streamName.includes('360')) { height = 360; resLabel = '360p' }

    const label = height
      ? `${resLabel} (${format})${sizeFormatted ? ` • ${sizeFormatted}` : ''}`
      : `Direct ${format}${sizeFormatted ? ` • ${sizeFormatted}` : ''}`

    const subtitle = `${format}${sizeFormatted ? ` • ${sizeFormatted}` : ''} • ${streamName}`

    addStreamToTab(details.tabId, {
      url,
      format,
      badge: height ? `${height}P` : (sizeFormatted || format),
      quality: height ? `${height}p` : 'best',
      height,
      sizeFormatted,
      label,
      subtitle,
      filename: streamName,
      time: Date.now()
    })
  },
  { urls: ['<all_urls>'] },
  ['responseHeaders']
)

async function parseHlsPlaylist(tabId, masterUrl) {
  if (!masterUrl || masterUrl.startsWith('blob:')) return
  const now = Date.now()
  if (parsedHlsCache.has(masterUrl) && (now - parsedHlsCache.get(masterUrl) < 15000)) {
    return
  }
  parsedHlsCache.set(masterUrl, now)

  // Bound cache size
  if (parsedHlsCache.size > 200) {
    for (const [k, t] of parsedHlsCache.entries()) {
      if (now - t > 60000) parsedHlsCache.delete(k)
    }
  }

  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 2500)
    const res = await fetch(masterUrl, {
      signal: controller.signal,
      headers: { Referer: masterUrl }
    }).catch(() => null)
    clearTimeout(timeout)
    if (!res || !res.ok) {
      addStreamToTab(tabId, {
        url: masterUrl,
        format: 'HLS',
        badge: 'HLS',
        quality: 'best',
        height: 1080,
        label: 'Master HLS Stream',
        subtitle: `HLS • ${cleanStreamName(masterUrl)}`,
        filename: cleanStreamName(masterUrl),
        time: Date.now()
      })
      return
    }

    const text = await res.text()

    if (!text.includes('#EXTM3U')) {
      addStreamToTab(tabId, {
        url: masterUrl,
        format: 'HLS',
        badge: 'HLS',
        quality: 'best',
        height: 1080,
        label: cleanStreamName(masterUrl),
        subtitle: `HLS • ${cleanStreamName(masterUrl)}`,
        filename: cleanStreamName(masterUrl),
        time: Date.now()
      })
      return
    }

    // Master Playlist with #EXT-X-STREAM-INF
    if (text.includes('#EXT-X-STREAM-INF')) {
      const lines = text.split('\n')
      let foundVariants = false

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim()
        if (line.startsWith('#EXT-X-STREAM-INF:')) {
          const resMatch = line.match(/RESOLUTION=(\d+)x(\d+)/i)
          const bwMatch = line.match(/BANDWIDTH=(\d+)/i)
          const height = resMatch ? parseInt(resMatch[2], 10) : 0
          const bwMbps = bwMatch ? (parseInt(bwMatch[1], 10) / 1000000).toFixed(1) : ''

          let variantUrl = ''
          for (let j = i + 1; j < lines.length; j++) {
            const next = lines[j].trim()
            if (next && !next.startsWith('#')) {
              variantUrl = next
              break
            }
          }

          if (height && variantUrl) {
            foundVariants = true
            const resolvedUrl = new URL(variantUrl, masterUrl).href

            let resName = `${height}p`
            if (height >= 2160) resName = '4K UHD'
            else if (height >= 1440) resName = '1440p QHD'
            else if (height >= 1080) resName = '1080p Full HD'
            else if (height >= 720) resName = '720p HD'
            else if (height >= 480) resName = '480p SD'
            else if (height >= 360) resName = '360p'

            const label = `${resName} (HLS)${bwMbps ? ` • ~${bwMbps} Mbps` : ''}`
            const subtitle = `HLS • ${bwMbps ? `~${bwMbps} Mbps • ` : ''}${cleanStreamName(resolvedUrl)}`

            addStreamToTab(tabId, {
              url: resolvedUrl,
              masterUrl: masterUrl,
              quality: `${height}p`,
              height,
              format: 'HLS',
              badge: `${height}P`,
              label,
              subtitle,
              filename: cleanStreamName(resolvedUrl),
              bitrate: bwMbps ? `${bwMbps} Mbps` : '',
              time: Date.now()
            })
          }
        }
      }

      if (!foundVariants) {
        addStreamToTab(tabId, {
          url: masterUrl,
          format: 'HLS',
          badge: 'HLS',
          quality: 'best',
          height: 1080,
          label: 'Master HLS Stream',
          subtitle: `HLS • ${cleanStreamName(masterUrl)}`,
          filename: cleanStreamName(masterUrl),
          time: Date.now()
        })
      }
    } else {
      addStreamToTab(tabId, {
        url: masterUrl,
        format: 'HLS',
        badge: 'HLS',
        quality: 'best',
        height: 720,
        label: cleanStreamName(masterUrl),
        subtitle: `HLS • ${cleanStreamName(masterUrl)}`,
        filename: cleanStreamName(masterUrl),
        time: Date.now()
      })
    }
  } catch (_) {
    addStreamToTab(tabId, {
      url: masterUrl,
      format: 'HLS',
      badge: 'HLS',
      quality: 'best',
      height: 720,
      label: cleanStreamName(masterUrl),
      subtitle: `HLS • ${cleanStreamName(masterUrl)}`,
      filename: cleanStreamName(masterUrl),
      time: Date.now()
    })
  }
}

// 3. IDM-Style General File Download Interception (chrome.downloads)
// Strictly SYNCHRONOUS listener so Chrome halts native downloading immediately!
chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  if (!interceptDownloads) {
    suggest()
    return
  }

  // Check if download originated from a user-disabled site
  if (isSiteDisabled(item.url) || isSiteDisabled(item.finalUrl) || isSiteDisabled(item.referrer)) {
    console.log('[Snipr Extension] Download originated from disabled site, bypassing Snipr:', item.url)
    suggest()
    return
  }

  // Clear any stale bypass entries from memory
  cleanStaleBypasses()

  const rawFilename = item.filename || ''
  const filename = rawFilename.split(/[\\/]/).pop() || ''
  const url = item.url || ''
  const finalUrl = item.finalUrl || url
  const lowerName = filename.toLowerCase()
  const lowerUrl = url.toLowerCase()
  const lowerFinalUrl = finalUrl.toLowerCase()

  const isForced =
    forcedInterceptUrls.has(lowerUrl) ||
    forcedInterceptUrls.has(lowerFinalUrl) ||
    forcedInterceptUrls.has(url) ||
    forcedInterceptUrls.has(finalUrl)

  // Alt-Key Bypass: if user held Alt when clicking, download natively in browser!
  const hasAltBypass =
    altBypassedUrls.has(lowerUrl) ||
    altBypassedUrls.has(lowerFinalUrl) ||
    altBypassedUrls.has(url) ||
    altBypassedUrls.has(finalUrl)

  if (hasAltBypass) {
    altBypassedUrls.delete(lowerUrl)
    altBypassedUrls.delete(lowerFinalUrl)
    altBypassedUrls.delete(url)
    altBypassedUrls.delete(finalUrl)
    console.log('[Snipr Extension] Alt key held - bypassing Snipr download interception:', filename)
    suggest()
    return
  }

  // Extract file extensions from BOTH item.filename AND item.finalUrl AND item.url
  const filenameExt = extractExt(filename)
  const finalUrlExt = extractExt(finalUrl) || extractUrlParamExt(finalUrl)
  const urlExt = extractExt(url) || extractUrlParamExt(url)
  const detectedExt = filenameExt || finalUrlExt || urlExt || ''

  const mime = (item.mime || '').toLowerCase()

  // Match all archive & binary extensions, multipart patterns, or downloadable MIME types
  const isExtMatch = Boolean(
    (filenameExt && activeInterceptExts.has(filenameExt)) ||
    (finalUrlExt && activeInterceptExts.has(finalUrlExt)) ||
    (urlExt && activeInterceptExts.has(urlExt))
  )
  const isMultiPartMatch = MULTIPART_ARCHIVE_REGEX.test(filename) || MULTIPART_ARCHIVE_REGEX.test(finalUrl) || MULTIPART_ARCHIVE_REGEX.test(url)
  const isMimeMatch = Boolean(mime && DOWNLOADABLE_MIME_PATTERNS.some((p) => mime.startsWith(p) || mime === p))

  // Browser Session Bypass: stale bypass entries must NEVER block normal archive/binary files!
  // Only check browser session bypass if it is NOT an archive/binary match and not forced
  let isBypassedForBrowser = false
  if (!isExtMatch && !isMultiPartMatch && !isForced) {
    if (
      browserBypassedUrls.has(lowerUrl) ||
      browserBypassedUrls.has(lowerFinalUrl) ||
      browserBypassedUrls.has(url) ||
      browserBypassedUrls.has(finalUrl)
    ) {
      isBypassedForBrowser = true
    } else {
      try {
        const u1 = new URL(url)
        const u2 = new URL(finalUrl)
        if (
          browserBypassedUrls.has(u1.hostname.toLowerCase()) ||
          browserBypassedUrls.has(u2.hostname.toLowerCase()) ||
          browserBypassedUrls.has(u1.origin.toLowerCase()) ||
          browserBypassedUrls.has(u2.origin.toLowerCase())
        ) {
          isBypassedForBrowser = true
        }
      } catch (_) {}
    }
  }

  if (isBypassedForBrowser) {
    console.log('[Snipr Extension] Browser session bypass active. Downloading in browser and tracking to Snipr Files:', filename)
    trackedBrowserDownloads.set(item.id, {
      url,
      finalUrl,
      filename,
      fileSize: item.fileSize || 0
    })
    suggest()
    return
  }

  // Excluded MIME patterns check (unless forced or explicit extension match)
  if (!isForced && !isExtMatch && !isMultiPartMatch && mime) {
    if (EXCLUDED_MIME_PATTERNS.some((p) => mime === p || mime.startsWith(p))) {
      suggest()
      return
    }
  }

  if (isForced || isExtMatch || isMultiPartMatch || isMimeMatch) {
    if (isForced) {
      forcedInterceptUrls.delete(lowerUrl)
      forcedInterceptUrls.delete(lowerFinalUrl)
      forcedInterceptUrls.delete(url)
      forcedInterceptUrls.delete(finalUrl)
    }

    // REQUIREMENT 4: Immediate Cancel Before Async Cookie/HTTP Calls
    // As soon as detected, call cancel and erase synchronously BEFORE any async calls
    try {
      chrome.downloads.cancel(item.id, () => {
        if (chrome.runtime.lastError) {}
      })
      chrome.downloads.erase({ id: item.id }, () => {
        if (chrome.runtime.lastError) {}
      })
    } catch (_) {}

    console.log(
      '[Snipr Extension] Intercepting file download for Snipr 16x engine:',
      filename || url,
      `[ext=${detectedExt}, mime=${mime}, forced=${isForced}]`
    )

    // REQUIREMENT 5: Full Redirect Cookies + finalUrl Handoff to POST /download-file
    // Collect cookies across BOTH item.url and item.finalUrl (deduplicated into a Cookie header),
    // along with Referer (falling back to active tab's URL) and User-Agent
    ;(async () => {
      let referer = item.referrer || ''
      if (!referer || !/^https?:\/\//i.test(referer)) {
        try {
          const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
          if (tabs && tabs[0]?.url && /^https?:\/\//i.test(tabs[0].url)) {
            referer = tabs[0].url
          }
        } catch (_) {}
      }

      const cookieHeader = await getCookiesForUrls([url, finalUrl], referer)

      let resolvedFilename = filename
      if (!resolvedFilename || resolvedFilename === 'download' || !resolvedFilename.includes('.')) {
        resolvedFilename = cleanFilenameFromUrl(finalUrl || url)
      }
      if (!resolvedFilename || !resolvedFilename.includes('.')) {
        if (detectedExt) resolvedFilename = `download.${detectedExt}`
        else resolvedFilename = 'download.zip'
      }

      await postToSnipr('/download-file', {
        url,
        finalUrl,
        filename: resolvedFilename,
        fileSize: item.fileSize > 0 ? item.fileSize : undefined,
        cookies: cookieHeader,
        referer: referer || '',
        userAgent: navigator.userAgent
      })
    })()

    // Return without calling suggest() since download is cancelled in Chrome!
    return
  }

  suggest()
})

// Track completed browser-session downloads (e.g., Earn Edits single-use tokens) into Snipr Files
chrome.downloads.onChanged.addListener(async (delta) => {
  if (delta.state && delta.state.current === 'complete') {
    if (trackedBrowserDownloads.has(delta.id)) {
      const info = trackedBrowserDownloads.get(delta.id)
      trackedBrowserDownloads.delete(delta.id)

      try {
        const results = await chrome.downloads.search({ id: delta.id })
        if (results && results[0]) {
          const dl = results[0]
          postToSnipr('/record-completed-file', {
            url: dl.url || info.url,
            finalUrl: dl.finalUrl || info.finalUrl,
            filename: dl.filename.split(/[\\/]/).pop() || info.filename,
            fileSize: dl.fileSize || info.fileSize || 0,
            outputPath: dl.filename,
            category: 'archives'
          })
        }
      } catch (e) {
        console.warn('[Snipr Extension] Failed to track completed browser download:', e)
      }
    }
  }
})

// Helper to get formatted cookie string merging multiple URLs (both item.url and item.finalUrl), Referrer, and Root-Domain cookies
async function getCookiesForUrls(urls, referrer) {
  try {
    const cookieMap = new Map()
    const targetUrls = Array.from(new Set((urls || []).filter(Boolean)))

    for (const targetUrl of targetUrls) {
      if (!targetUrl || targetUrl.includes('youtube.com') || targetUrl.includes('youtu.be')) {
        continue
      }

      // 1. Direct URL cookies
      try {
        const urlCookies = await chrome.cookies.getAll({ url: targetUrl })
        for (const c of urlCookies) {
          if (c.name && c.value && !cookieMap.has(c.name)) {
            cookieMap.set(c.name, c.value)
          }
        }
      } catch (_) {}

      // 2. Root domain cookies (e.g. .example.com)
      try {
        const host = new URL(targetUrl).hostname
        const parts = host.split('.')
        if (parts.length >= 2) {
          const rootDomain = parts.slice(-2).join('.')
          const domainCookies = await chrome.cookies.getAll({ domain: rootDomain })
          for (const c of domainCookies) {
            if (c.name && c.value && !cookieMap.has(c.name)) {
              cookieMap.set(c.name, c.value)
            }
          }
        }
        // Google Drive / Docs specific root domains
        if (host.includes('google')) {
          for (const gDomain of ['.google.com', '.googleusercontent.com', 'google.com', 'googleusercontent.com']) {
            try {
              const gCookies = await chrome.cookies.getAll({ domain: gDomain })
              for (const c of gCookies) {
                if (c.name && c.value && !cookieMap.has(c.name)) {
                  cookieMap.set(c.name, c.value)
                }
              }
            } catch (_) {}
          }
        }
      } catch (_) {}
    }

    // 3. Referrer cookies (critical for signed CDN downloads)
    if (referrer && /^https?:\/\//i.test(referrer) && !referrer.includes('youtube.com') && !referrer.includes('youtu.be')) {
      try {
        const refCookies = await chrome.cookies.getAll({ url: referrer })
        for (const c of refCookies) {
          if (c.name && c.value && !cookieMap.has(c.name)) {
            cookieMap.set(c.name, c.value)
          }
        }
      } catch (_) {}
    }

    return Array.from(cookieMap.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ')
  } catch (_) {
    return ''
  }
}

// Backward-compatible single-URL wrapper
async function getCookiesForUrl(url, referrer) {
  return getCookiesForUrls([url], referrer)
}

// Auto-wake Snipr application via registered snipr:// protocol client
function wakeSnipr(payload) {
  try {
    const deepLink = `snipr://open?payload=${encodeURIComponent(JSON.stringify(payload))}`
    chrome.tabs.create({ url: deepLink, active: false }, (tab) => {
      if (tab && tab.id) {
        // Fast close prevents blank tab in Chrome/Edge/Brave/Arc while dispatching protocol
        setTimeout(() => {
          chrome.tabs.remove(tab.id).catch(() => {})
        }, 300)
      }
    })
  } catch (e) {
    console.warn('[Snipr Extension] Failed to trigger snipr:// deep link:', e)
  }
}

// Helper to post payload to Snipr local bridge (with automatic wake-up fallback)
async function postToSnipr(endpoint, payload) {
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 1200)

    const res = await fetch(`${BRIDGE_URL}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal
    })
    clearTimeout(timeoutId)
    return await res.json()
  } catch (err) {
    console.warn('[Snipr Extension] Snipr bridge offline, auto-waking Snipr app via snipr:// protocol...', err)
    const actionType = endpoint === '/download-file' ? 'download-file' : 'snip'
    wakeSnipr({ type: actionType, ...payload })
    return { ok: true, woken: true }
  }
}

// Runtime message listener for popup & content scripts
chrome.runtime.onMessage.addListener((req, sender, sendResponse) => {
  if (req.action === 'getTabStreams') {
    const tabId = req.tabId || sender.tab?.id
    const streams = tabId ? tabStreams.get(tabId) || [] : []
    sendResponse({ streams })
  } else if (req.action === 'setAltBypass') {
    if (req.url) {
      const expiry = Date.now() + 15000
      altBypassedUrls.set(req.url.toLowerCase(), expiry)
      altBypassedUrls.set(req.url, expiry)
    }
    sendResponse({ ok: true })
  } else if (req.action === 'setBrowserBypass') {
    if (req.url) {
      const expiry = Date.now() + 60000
      const lower = req.url.toLowerCase()
      browserBypassedUrls.set(lower, expiry)
      browserBypassedUrls.set(req.url, expiry)
    }
    sendResponse({ ok: true })
  } else if (req.action === 'checkPing') {
    fetch(`${BRIDGE_URL}/ping`, { method: 'GET' })
      .then((r) => r.json())
      .then((data) => sendResponse({ ok: true, data }))
      .catch(() => sendResponse({ ok: false }))
    return true
  } else if (req.action === 'snip') {
    ;(async () => {
      const payload = req.payload || {}
      let targetUrl = payload.url || ''
      const pageUrl = payload.pageUrl || sender.tab?.url || ''
      const isNativeSite = NATIVE_YTDLP_DOMAINS.some((d) => (targetUrl + ' ' + pageUrl).includes(d))

      // If on a natively supported video site (YouTube, Vimeo, etc.), always pass the page URL to yt-dlp
      if (isNativeSite && pageUrl) {
        targetUrl = pageUrl
        payload.url = pageUrl
      }

      // Guard: Never pass a blob: URL to Snipr (MediaSource blobs only exist in browser memory)
      if (targetUrl.startsWith('blob:')) {
        const tabId = sender.tab?.id
        const streams = tabId ? tabStreams.get(tabId) || [] : []
        const validStream = [...streams].reverse().find((s) => s.url && !s.url.startsWith('blob:'))

        if (validStream) {
          targetUrl = validStream.url
        } else if (payload.headers?.referer && /^https?:\/\//i.test(payload.headers.referer)) {
          targetUrl = payload.headers.referer
        } else if (pageUrl && /^https?:\/\//i.test(pageUrl)) {
          targetUrl = pageUrl
        } else if (sender.tab?.url && /^https?:\/\//i.test(sender.tab.url)) {
          targetUrl = sender.tab.url
        }
        payload.url = targetUrl
      }

      const isYouTube = targetUrl.includes('youtube.com') || targetUrl.includes('youtu.be')

      if (payload.url && !isYouTube && (!payload.headers || !payload.headers.cookie)) {
        const cookies = await getCookiesForUrl(payload.url, payload.headers?.referer || pageUrl)
        if (cookies) {
          payload.headers = { ...(payload.headers || {}), cookie: cookies }
        }
      }
      const res = await postToSnipr('/snip', payload)
      sendResponse(res)
    })()
    return true
  } else if (req.action === 'downloadFile') {
    postToSnipr('/download-file', req.payload).then(sendResponse)
    return true
  } else if (req.action === 'setForceIntercept') {
    if (req.url) {
      const expiry = Date.now() + 15000
      const lower = req.url.toLowerCase()
      forcedInterceptUrls.set(lower, expiry)
      forcedInterceptUrls.set(req.url, expiry)
    }
    sendResponse({ ok: true })
  } else if (req.action === 'getInterceptExts') {
    sendResponse({
      exts: Array.from(activeInterceptExts),
      defaultExts: DEFAULT_INTERCEPT_EXTS
    })
  } else if (req.action === 'setInterceptExts') {
    if (Array.isArray(req.exts)) {
      const cleaned = req.exts
        .map((e) => (e || '').replace(/^\./, '').toLowerCase().trim())
        .filter(Boolean)
      activeInterceptExts = new Set(cleaned)
      chrome.storage.local.set({ customInterceptExts: cleaned }, () => {
        sendResponse({ ok: true, exts: Array.from(activeInterceptExts) })
      })
      return true
    }
    sendResponse({ ok: false })
  } else if (req.action === 'resetInterceptExts') {
    activeInterceptExts = new Set(DEFAULT_INTERCEPT_EXTS.map((e) => e.toLowerCase()))
    chrome.storage.local.remove(['customInterceptExts'], () => {
      sendResponse({ ok: true, exts: Array.from(activeInterceptExts) })
    })
    return true
  }
})
