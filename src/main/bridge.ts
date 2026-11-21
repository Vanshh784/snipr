import http from 'http'
import https from 'https'
import { existsSync, statSync, createReadStream } from 'fs'
import { fileURLToPath } from 'url'
import { BrowserWindow } from 'electron'
import { addFileDownload, getAllFileItems, recordCompletedFile } from './aria2'
import { openDownloadPopup, openFileDownloadPopup } from './download-popup'
import { fetchMetadata } from './ytdlp'
import { addBrowserBypass, isBrowserBypassed } from './browser-bypass'

let server: http.Server | null = null
const BRIDGE_PORT = 48291
const BRIDGE_HOST = '127.0.0.1'

// 3-second deduplication cache for incoming video snipping requests
const recentSnipRequests = new Map<string, { time: number; jobId: string }>()

export { addBrowserBypass, isBrowserBypassed }

export function startBridgeServer(mainWindow: BrowserWindow): void {
  if (server) return

  server = http.createServer((req, res) => {
    // CORS headers for browser extensions & local streaming
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, HEAD')
    res.setHeader('Access-Control-Allow-Headers', '*')
    res.setHeader('Access-Control-Expose-Headers', '*')

    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }

    const parsedUrl = new URL(req.url || '/', `http://${BRIDGE_HOST}:${BRIDGE_PORT}`)
    const pathname = parsedUrl.pathname

    // 1. GET /ping -> { ok: true, app: "Snipr" }
    if (req.method === 'GET' && pathname === '/ping') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, app: 'Snipr', version: '1.0.0' }))
      return
    }

    // 1b. GET /stream-proxy?url=... -> Streams local or remote video with Range & CORS support
    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/stream-proxy') {
      const target = parsedUrl.searchParams.get('url')
      if (!target) {
        res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' })
        res.end(JSON.stringify({ ok: false, error: 'Missing url query param' }))
        return
      }

      // Reject non-stream HTML web pages
      if (/youtube\.com\/watch|youtu\.be|instagram\.com|tiktok\.com|twitter\.com|x\.com/i.test(target)) {
        res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' })
        res.end(JSON.stringify({ ok: false, error: 'Target is a web page, not a direct media stream' }))
        return
      }

      // Handle local file paths
      let localTarget = target
      if (localTarget.startsWith('file:///')) {
        try {
          localTarget = fileURLToPath(localTarget)
        } catch (_) {
          localTarget = decodeURIComponent(localTarget.replace(/^file:\/\/\/?/i, ''))
        }
      } else if (localTarget.startsWith('snipr-media://')) {
        localTarget = decodeURIComponent(localTarget.replace(/^snipr-media:\/\/(?:media\/\?path=)?/i, ''))
      }
      localTarget = localTarget.replace(/^\/([a-zA-Z]:)/, '$1')

      if (existsSync(localTarget)) {
        try {
          const stat = statSync(localTarget)
          const range = req.headers.range
          const ext = localTarget.split('.').pop()?.toLowerCase() || 'mp4'
          const mimeType = ext === 'webm' ? 'video/webm' : ext === 'mkv' ? 'video/x-matroska' : 'video/mp4'
          if (range) {
            const parts = range.replace(/bytes=/, '').split('-')
            const start = parseInt(parts[0], 10) || 0
            const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1
            const chunksize = end - start + 1
            const file = createReadStream(localTarget, { start, end })
            res.writeHead(206, {
              'Content-Range': `bytes ${start}-${end}/${stat.size}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': chunksize,
              'Content-Type': mimeType,
              'Access-Control-Allow-Origin': '*'
            })
            file.pipe(res)
            req.on('close', () => {
              file.destroy()
            })
          } else {
            res.writeHead(200, {
              'Content-Length': stat.size,
              'Content-Type': mimeType,
              'Accept-Ranges': 'bytes',
              'Access-Control-Allow-Origin': '*'
            })
            const file = createReadStream(localTarget)
            file.pipe(res)
            req.on('close', () => {
              file.destroy()
            })
          }
          return
        } catch (err: any) {
          res.writeHead(500, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' })
          res.end(JSON.stringify({ ok: false, error: err.message }))
          return
        }
      }

      // Remote stream proxy
      try {
        const forwardHeaders: Record<string, string | string[] | undefined> = {
          'User-Agent':
            req.headers['user-agent'] ||
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
          Accept: '*/*',
          Range: req.headers['range'] || 'bytes=0-'
        }

        // Custom headers passed via query param
        if (parsedUrl.searchParams.get('headers')) {
          try {
            const extra = JSON.parse(parsedUrl.searchParams.get('headers')!)
            Object.assign(forwardHeaders, extra)
          } catch (_) {}
        }

        // Custom referer & origin for YouTube / CDN streams
        const targetUrlObj = new URL(target)
        if (targetUrlObj.hostname.includes('googlevideo.com') || targetUrlObj.hostname.includes('youtube.com')) {
          forwardHeaders['Referer'] = 'https://www.youtube.com/'
          forwardHeaders['Origin'] = 'https://www.youtube.com'
        } else if (parsedUrl.searchParams.get('referer')) {
          forwardHeaders['Referer'] = parsedUrl.searchParams.get('referer')!
        } else if (req.headers['referer']) {
          forwardHeaders['Referer'] = req.headers['referer']
        }

        if (parsedUrl.searchParams.get('cookie')) {
          forwardHeaders['Cookie'] = parsedUrl.searchParams.get('cookie')!
        }

        let activeProxyReq: http.ClientRequest | null = null

        const fetchWithRedirects = (currentUrlStr: string, hopsLeft: number): void => {
          if (hopsLeft <= 0) {
            if (!res.headersSent) {
              res.writeHead(508, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' })
              res.end(JSON.stringify({ ok: false, error: 'Too many redirects in stream proxy' }))
            }
            return
          }

          const currentUrl = new URL(currentUrlStr)
          const currentClient = currentUrl.protocol === 'https:' ? https : http

          const requestHeaders = { ...forwardHeaders }
          delete requestHeaders['host']

          const proxyReq = currentClient.request(
            currentUrlStr,
            {
              method: req.method,
              headers: requestHeaders as any,
              rejectUnauthorized: false
            },
            (proxyRes) => {
              // Automatically follow HTTP 301, 302, 303, 307, 308 redirects on server
              if (
                proxyRes.statusCode &&
                [301, 302, 303, 307, 308].includes(proxyRes.statusCode) &&
                proxyRes.headers.location
              ) {
                try {
                  const nextUrl = new URL(proxyRes.headers.location, currentUrlStr).href
                  console.log(`[StreamProxy] Following redirect ${proxyRes.statusCode} -> ${nextUrl.slice(0, 100)}...`)
                  proxyRes.resume()
                  fetchWithRedirects(nextUrl, hopsLeft - 1)
                  return
                } catch (_) {}
              }

              const contentType = proxyRes.headers['content-type'] || 'video/mp4'
              const isM3u8 =
                currentUrlStr.includes('.m3u8') ||
                contentType.includes('application/vnd.apple.mpegurl') ||
                contentType.includes('application/x-mpegURL')

              if (isM3u8 && req.method === 'GET') {
                let m3u8Body = ''
                proxyRes.setEncoding('utf-8')
                proxyRes.on('data', (c) => (m3u8Body += c))
                proxyRes.on('end', () => {
                  const queryAddons: string[] = []
                  if (parsedUrl.searchParams.get('referer')) {
                    queryAddons.push(`referer=${encodeURIComponent(parsedUrl.searchParams.get('referer')!)}`)
                  }
                  if (parsedUrl.searchParams.get('cookie')) {
                    queryAddons.push(`cookie=${encodeURIComponent(parsedUrl.searchParams.get('cookie')!)}`)
                  }
                  const extraQuery = queryAddons.length > 0 ? `&${queryAddons.join('&')}` : ''

                  const rewritten = m3u8Body
                    .split('\n')
                    .map((line) => {
                      const trimmed = line.trim()
                      if (!trimmed || trimmed.startsWith('#')) return line
                      try {
                        const absoluteSegmentUrl = new URL(trimmed, currentUrlStr).href
                        return `http://${BRIDGE_HOST}:${BRIDGE_PORT}/stream-proxy?url=${encodeURIComponent(absoluteSegmentUrl)}${extraQuery}`
                      } catch (_) {
                        return line
                      }
                    })
                    .join('\n')

                  res.writeHead(proxyRes.statusCode || 200, {
                    'Content-Type': 'application/vnd.apple.mpegurl',
                    'Content-Length': Buffer.byteLength(rewritten),
                    'Access-Control-Allow-Origin': '*',
                    'Access-Control-Allow-Headers': 'Range, Content-Type, Accept',
                    'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges'
                  })
                  res.end(rewritten)
                })
                return
              }

              const responseHeaders: Record<string, any> = {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
                'Access-Control-Allow-Headers': 'Range, Content-Type, Accept',
                'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges',
                'Accept-Ranges': proxyRes.headers['accept-ranges'] || 'bytes',
                'Content-Type': proxyRes.headers['content-type'] || 'video/mp4'
              }

              if (proxyRes.headers['content-length']) {
                responseHeaders['Content-Length'] = proxyRes.headers['content-length']
              }
              if (proxyRes.headers['content-range']) {
                responseHeaders['Content-Range'] = proxyRes.headers['content-range']
              }

              if (proxyRes.statusCode && proxyRes.statusCode >= 400) {
                res.writeHead(proxyRes.statusCode, {
                  'Content-Type': 'application/json',
                  'Access-Control-Allow-Origin': '*'
                })
                res.end(JSON.stringify({ ok: false, status: proxyRes.statusCode, error: 'Upstream stream request failed' }))
                return
              }

              const statusCode = proxyRes.statusCode || (req.headers['range'] ? 206 : 200)
              res.writeHead(statusCode, responseHeaders)
              proxyRes.pipe(res)
            }
          )

          activeProxyReq = proxyReq

          proxyReq.on('error', (err) => {
            console.warn('[Bridge] Stream proxy error:', err.message)
            if (!res.headersSent) {
              res.writeHead(502, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' })
              res.end(JSON.stringify({ ok: false, error: err.message }))
            }
          })

          proxyReq.end()
        }

        req.on('close', () => {
          if (activeProxyReq) activeProxyReq.destroy()
        })

        fetchWithRedirects(target, 5)
      } catch (err: any) {
        console.error('[Bridge] Stream proxy failed for target:', err)
        if (!res.headersSent) {
          res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' })
          res.end(JSON.stringify({ ok: false, error: err.message }))
        }
      }
      return
    }

    // 2. POST /snip -> { url, title, quality, mode, headers?: { referer, userAgent, cookie } }
    if (req.method === 'POST' && pathname === '/snip') {
      let body = ''
      req.on('data', (chunk) => (body += chunk))
      req.on('end', async () => {
        try {
          const payload = JSON.parse(body || '{}')
          let targetUrl = (payload.url || '').trim()

          // Blob URL safety: in-memory MediaSource blobs cannot be downloaded by yt-dlp/ffmpeg
          if (targetUrl.startsWith('blob:')) {
            if (payload.pageUrl && /^https?:\/\//i.test(payload.pageUrl)) {
              console.log(`[Bridge] Auto-substituting in-memory blob URL with pageUrl: ${payload.pageUrl}`)
              targetUrl = payload.pageUrl
            } else if (payload.headers?.referer && /^https?:\/\//i.test(payload.headers.referer)) {
              console.log(`[Bridge] Auto-substituting in-memory blob URL with referer page: ${payload.headers.referer}`)
              targetUrl = payload.headers.referer
            } else if (payload.headers?.origin && /^https?:\/\//i.test(payload.headers.origin)) {
              console.log(`[Bridge] Auto-substituting in-memory blob URL with origin: ${payload.headers.origin}`)
              targetUrl = payload.headers.origin
            }
          }

          if (!targetUrl || targetUrl.startsWith('blob:')) {
            res.writeHead(400, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ ok: false, error: 'Blob URLs exist only in browser memory. Please use the page URL.' }))
            return
          }

          // Strict 3-second deduplication: ignore rapid duplicate signals for the same target + quality
          const chosenQuality = payload.quality || 'best'
          const dedupeKey = `${targetUrl.toLowerCase()}|${chosenQuality}`
          const now = Date.now()
          const existing = recentSnipRequests.get(dedupeKey)
          if (existing && now - existing.time < 3000) {
            console.log(`[Bridge] Deduplicated duplicate snip request for: ${targetUrl} (${chosenQuality})`)
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ ok: true, status: 'deduplicated', jobId: existing.jobId, url: targetUrl }))
            return
          }

          console.log(`[Bridge] Incoming Snip: ${targetUrl} [Quality: ${chosenQuality}] (Title: ${payload.title || 'Untitled'})`)

          // Spawn separate compact IDM-style download popup window!
          // NEVER touch or restore the main Snipr window or paste into URL bar!
          const jobId = openDownloadPopup({
            url: targetUrl,
            title: payload.title || '',
            headers: payload.headers || {},
            quality: chosenQuality,
            mode: payload.mode || (chosenQuality === 'audio' ? 'audio' : 'video')
          })

          recentSnipRequests.set(dedupeKey, { time: now, jobId })

          // Periodically purge old dedupe entries
          if (recentSnipRequests.size > 100) {
            for (const [k, v] of recentSnipRequests.entries()) {
              if (now - v.time > 10000) recentSnipRequests.delete(k)
            }
          }

          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: true, status: 'downloading', jobId, url: targetUrl }))
        } catch (err: any) {
          res.writeHead(500, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: err.message }))
        }
      })
      return
    }

    // 3. POST /download-file -> { url, finalUrl, filename, fileSize, cookies, referer, userAgent }
    if (req.method === 'POST' && pathname === '/download-file') {
      let body = ''
      req.on('data', (chunk) => (body += chunk))
      req.on('end', async () => {
        try {
          const payload = JSON.parse(body || '{}')
          let targetUrl = (payload.finalUrl || payload.url || '').trim()

          // Blob URL safety: in-memory MediaSource blobs cannot be downloaded by yt-dlp/ffmpeg
          if (targetUrl.startsWith('blob:')) {
            if (payload.pageUrl && /^https?:\/\//i.test(payload.pageUrl)) {
              console.log(`[Bridge] Auto-substituting in-memory blob URL with pageUrl: ${payload.pageUrl}`)
              targetUrl = payload.pageUrl
            } else if (payload.headers?.referer && /^https?:\/\//i.test(payload.headers.referer)) {
              console.log(`[Bridge] Auto-substituting in-memory blob URL with referer page: ${payload.headers.referer}`)
              targetUrl = payload.headers.referer
            } else if (payload.headers?.origin && /^https?:\/\//i.test(payload.headers.origin)) {
              console.log(`[Bridge] Auto-substituting in-memory blob URL with origin: ${payload.headers.origin}`)
              targetUrl = payload.headers.origin
            }
          }

          if (!targetUrl || targetUrl.startsWith('blob:')) {
            res.writeHead(400, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ ok: false, error: 'Blob URLs exist only in browser memory. Please use the page URL.' }))
            return
          }

          console.log(`[Bridge] Incoming file download: ${targetUrl} (filename: ${payload.filename || 'auto'})`)

          // Prepare mirrors if both initial url and redirected finalUrl exist
          const mirrors: string[] = []
          if (payload.finalUrl && payload.url && payload.finalUrl !== payload.url) {
            mirrors.push(payload.url)
          }

          // Add to aria2 engine
          const item = await addFileDownload({
            url: targetUrl,
            filename: payload.filename,
            fileSize: payload.fileSize,
            cookies: payload.cookies,
            referer: payload.referer,
            userAgent: payload.userAgent,
            mirrors
          })

          // Spawn the standalone compact Download Progress popup window!
          // NEVER restore or bring up the main Snipr app window!
          const popupJobId = openFileDownloadPopup(item)

          // Silently notify the main window if open
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('bridge:downloadFile', {
              id: item.id,
              filename: item.filename,
              url: item.url,
              fileSizeFormatted: item.fileSizeFormatted
            })
            mainWindow.webContents.send('files:updated', getAllFileItems())
          }

          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: true, id: item.id, popupJobId, filename: item.filename, status: 'started' }))
        } catch (err: any) {
          console.error('[Bridge] File download error:', err)
          res.writeHead(500, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: err.message }))
        }
      })
      return
    }

    // 4. POST /record-completed-file -> { url, filename, fileSize, outputPath, category }
    if (req.method === 'POST' && pathname === '/record-completed-file') {
      let body = ''
      req.on('data', (chunk) => (body += chunk))
      req.on('end', async () => {
        try {
          const payload = JSON.parse(body || '{}')
          if (!payload.filename || !payload.outputPath) {
            res.writeHead(400, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ ok: false, error: 'Missing filename or outputPath' }))
            return
          }

          console.log(`[Bridge] Recording completed browser file: ${payload.filename} (${payload.fileSize} bytes)`)
          const item = recordCompletedFile({
            url: payload.url || payload.finalUrl || '',
            filename: payload.filename,
            fileSize: payload.fileSize || 0,
            outputPath: payload.outputPath,
            category: payload.category
          })

          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: true, id: item.id, status: 'completed' }))
        } catch (err: any) {
          console.error('[Bridge] Record completed file error:', err)
          res.writeHead(500, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: err.message }))
        }
      })
      return
    }

    // 4. POST /scrape-assets -> { pageTitle, pageUrl, assets: [] }
    if (req.method === 'POST' && pathname === '/scrape-assets') {
      let body = ''
      req.on('data', (chunk) => (body += chunk))
      req.on('end', async () => {
        try {
          const payload = JSON.parse(body || '{}')
          const assets = payload.assets || []

          console.log(`[Bridge] Received ${assets.length} scraped page assets from ${payload.pageUrl || 'page'}`)

          if (mainWindow && !mainWindow.isDestroyed()) {
            if (mainWindow.isMinimized()) mainWindow.restore()
            mainWindow.show()
            mainWindow.focus()
            mainWindow.webContents.send('bridge:pageAssets', {
              pageTitle: payload.pageTitle || 'Scraped Page',
              pageUrl: payload.pageUrl || '',
              assets
            })
          }

          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: true, count: assets.length }))
        } catch (err: any) {
          console.error('[Bridge] Scrape assets error:', err)
          res.writeHead(500, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: err.message }))
        }
      })
      return
    }

    // 5. POST /add-browser-bypass -> { url: string }
    if (req.method === 'POST' && pathname === '/add-browser-bypass') {
      let body = ''
      req.on('data', (chunk) => (body += chunk))
      req.on('end', () => {
        try {
          const payload = JSON.parse(body || '{}')
          if (payload.url) {
            addBrowserBypass(payload.url)
            console.log(`[Bridge] Added URL to browser bypass registry: ${payload.url}`)
          }
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: true, bypassed: true }))
        } catch (err: any) {
          res.writeHead(400, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: err.message }))
        }
      })
      return
    }

    // 6. GET /is-bypassed?url=... -> { ok: true, bypassed: boolean }
    if (req.method === 'GET' && pathname === '/is-bypassed') {
      const targetUrl = parsedUrl.searchParams.get('url') || ''
      const bypassed = isBrowserBypassed(targetUrl)
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, bypassed }))
      return
    }

    // 7. POST /video-metadata -> { url: string } -> { ok: true, formats, maxResolution, title }
    if (req.method === 'POST' && pathname === '/video-metadata') {
      let body = ''
      req.on('data', (chunk) => (body += chunk))
      req.on('end', async () => {
        try {
          const payload = JSON.parse(body || '{}')
          const targetUrl = (payload.url || '').trim()
          if (!targetUrl) {
            res.writeHead(400, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ ok: false, error: 'Missing url' }))
            return
          }
          const meta = await fetchMetadata(targetUrl)
          const maxRes = meta.formats.find((f) => f.isAvailable)?.label || meta.formats[0]?.label || '1080p'
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(
            JSON.stringify({
              ok: true,
              title: meta.title,
              maxResolution: maxRes,
              formats: meta.formats || [],
              duration: meta.duration
            })
          )
        } catch (err: any) {
          res.writeHead(500, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: err.message }))
        }
      })
      return
    }

    // Default 404
    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ ok: false, error: 'Endpoint not found' }))
  })

  server.on('error', (err: any) => {
    if (err.code === 'EADDRINUSE') {
      console.warn(`[Bridge] Port ${BRIDGE_PORT} in use, will not start bridge server.`)
    } else {
      console.error('[Bridge] Server error:', err)
    }
  })

  server.listen(BRIDGE_PORT, BRIDGE_HOST, () => {
    console.log(`[Bridge] Local companion bridge listening on http://${BRIDGE_HOST}:${BRIDGE_PORT}`)
  })
}

export function stopBridgeServer(): void {
  if (server) {
    try {
      server.close()
    } catch (_) {}
    server = null
  }
}
