/**
 * Snipr Companion Extension - Content Script
 * 100% Trusted-Types CSP Compliant Floating Video "Snip" Tab & Alt-Key Bypass
 */

;(() => {
  let isHoverEnabled = true
  let isSnipCooldown = false
  let isSiteDisabled = false

  const currentHostname = window.location.hostname ? window.location.hostname.toLowerCase() : ''

  function checkSiteDisabled(disabledList) {
    if (!Array.isArray(disabledList) || !currentHostname) return false
    return disabledList.some((site) => {
      const s = site.toLowerCase().trim()
      return s && (currentHostname === s || currentHostname.endsWith('.' + s))
    })
  }

  // Read initial configuration
  chrome.storage.local.get(['hoverButtonEnabled', 'disabledSites'], (res) => {
    if (res.hoverButtonEnabled !== undefined) {
      isHoverEnabled = res.hoverButtonEnabled
    }
    isSiteDisabled = checkSiteDisabled(res.disabledSites)
    if (isSiteDisabled) {
      removeHoverButton()
    }
  })

  chrome.storage.onChanged.addListener((changes) => {
    if (changes.hoverButtonEnabled) {
      isHoverEnabled = changes.hoverButtonEnabled.newValue
      if (!isHoverEnabled) removeHoverButton()
    }
    if (changes.disabledSites) {
      isSiteDisabled = checkSiteDisabled(changes.disabledSites.newValue)
      if (isSiteDisabled) removeHoverButton()
    }
  })

  function safeSendMessage(msg, callback) {
    try {
      if (!chrome.runtime?.id) return
      chrome.runtime.sendMessage(msg, (res) => {
        if (chrome.runtime.lastError) {}
        if (callback) callback(res)
      })
    } catch (_) {}
  }

  // 1. Alt-Key Download Bypass & Ctrl+Shift Forced Snipr Interception
  window.addEventListener(
    'click',
    (e) => {
      if (isSiteDisabled) return
      // Alt-Key Bypass: If user holds Alt while clicking a link, skip Snipr interception!
      if (e.altKey) {
        let el = e.target
        while (el && el !== document.body) {
          if (el.tagName === 'A' && el.href) {
            safeSendMessage({ action: 'setAltBypass', url: el.href })
            break
          }
          el = el.parentElement
        }
        return
      }

      // Ctrl + Shift + Click (or Cmd + Shift + Click on macOS): Force Snipr Interception on ANY link!
      if ((e.ctrlKey || e.metaKey) && e.shiftKey) {
        let el = e.target
        while (el && el !== document.body) {
          if (el.tagName === 'A' && el.href) {
            safeSendMessage({ action: 'setForceIntercept', url: el.href })
            break
          }
          el = el.parentElement
        }
      }
    },
    true
  )

  // 2. IDM-Style Isolated Floating Video Snip Pill
  let hostEl = null
  let shadowRoot = null
  let pillContainer = null
  let mainPillBtn = null
  let streamsMenu = null
  let currentTargetMedia = null
  let hideTimeout = null
  let cachedStreams = []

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

  function isNativeVideoPlatform() {
    const host = window.location.hostname.toLowerCase()
    return NATIVE_YTDLP_DOMAINS.some((d) => host.includes(d))
  }

  function getCleanVideoTitle() {
    // 1. Meta og:title
    const ogTitle = document.querySelector('meta[property="og:title"]')?.getAttribute('content')
    if (ogTitle && ogTitle.trim().length > 1) {
      return ogTitle
        .replace(/[\r\n\t\x00-\x1f]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    }
    // 2. YouTube specific title
    const ytTitle = document.querySelector('h1.ytd-watch-metadata yt-formatted-string, #title h1')?.textContent?.trim()
    if (ytTitle) {
      return ytTitle
        .replace(/[\r\n\t\x00-\x1f]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    }
    // 3. Document title cleaned
    let docTitle = document.title || 'Video'
    docTitle = docTitle
      .replace(/\s*-\s*YouTube$/i, '')
      .replace(/\s*\|\s*Vimeo$/i, '')
      .replace(/\s*-\s*Twitch$/i, '')
      .replace(/\s*-\s*Dailymotion$/i, '')
      .replace(/\s*•\s*Instagram.*$/i, '')
      .replace(/[\r\n\t\x00-\x1f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    return docTitle || 'Video'
  }

  function getInstagramMediaUrl(targetEl) {
    if (!window.location.hostname.includes('instagram.com')) return null
    // 1. If currently on a post/reel page directly:
    const match = window.location.pathname.match(/\/(p|reel|reels)\/([A-Za-z0-9_-]+)/)
    if (match) {
      return `${window.location.origin}/${match[1]}/${match[2]}/`
    }
    // 2. Search enclosing containers (article, modal, feed item) for post/reel link
    if (targetEl) {
      let container = targetEl.closest('article, [role="dialog"], div[tabindex="-1"], section, main')
      if (container) {
        const postLink = container.querySelector('a[href*="/p/"], a[href*="/reel/"]')
        if (postLink && postLink.href) {
          return postLink.href
        }
      }
    }
    return null
  }

  // Safe SVG Helper (Zero innerHTML for strict Trusted Types CSP on YouTube)
  function createSvgElement(tag, attrs = {}) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
    for (const [key, val] of Object.entries(attrs)) {
      el.setAttribute(key, val)
    }
    return el
  }

  function createScissorsIcon() {
    const svg = createSvgElement('svg', {
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2.5',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      class: 'snipr-icon'
    })
    const c1 = createSvgElement('circle', { cx: '6', cy: '6', r: '3' })
    const c2 = createSvgElement('circle', { cx: '6', cy: '18', r: '3' })
    const l1 = createSvgElement('line', { x1: '20', y1: '4', x2: '8.12', y2: '15.88' })
    const l2 = createSvgElement('line', { x1: '14.47', y1: '14.48', x2: '20', y2: '20' })
    const l3 = createSvgElement('line', { x1: '8.12', y1: '8.12', x2: '12', y2: '12' })
    svg.appendChild(c1)
    svg.appendChild(c2)
    svg.appendChild(l1)
    svg.appendChild(l2)
    svg.appendChild(l3)
    return svg
  }

  function createChevronIcon() {
    const svg = createSvgElement('svg', {
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      class: 'snipr-chevron'
    })
    const poly = createSvgElement('polyline', { points: '6 9 12 15 18 9' })
    svg.appendChild(poly)
    return svg
  }

  function createCheckIcon() {
    const svg = createSvgElement('svg', {
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: '#FFFFFF',
      'stroke-width': '3',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      class: 'snipr-icon'
    })
    const poly = createSvgElement('polyline', { points: '20 6 9 17 4 12' })
    svg.appendChild(poly)
    return svg
  }

  function createHoverPill() {
    if (hostEl) return

    hostEl = document.createElement('div')
    hostEl.id = 'snipr-extension-root'
    hostEl.style.cssText =
      'position: absolute; top: 0; left: 0; width: 0; height: 0; z-index: 2147483647; pointer-events: none;'

    shadowRoot = hostEl.attachShadow({ mode: 'closed' })

    const style = document.createElement('style')
    style.textContent = `
      :host {
        all: initial;
      }
      .snipr-wrapper {
        position: fixed;
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 6px;
        z-index: 2147483647;
        pointer-events: auto;
        user-select: none;
        opacity: 0;
        transform: translateY(-4px) scale(0.96);
        transition: opacity 0.18s cubic-bezier(0.16, 1, 0.3, 1), transform 0.18s cubic-bezier(0.16, 1, 0.3, 1);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      }
      .snipr-wrapper.visible {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
      .snipr-pill {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        padding: 6px 13px;
        background: rgba(18, 20, 28, 0.94);
        color: #FFFFFF;
        border: 1px solid rgba(255, 255, 255, 0.2);
        border-radius: 9999px;
        font-size: 11.5px;
        font-weight: 600;
        letter-spacing: 0.02em;
        cursor: pointer;
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(0, 0, 0, 0.1);
        transition: all 0.15s ease;
      }
      .snipr-pill:hover {
        background: #C2410C;
        border-color: rgba(255, 255, 255, 0.35);
        box-shadow: 0 6px 24px rgba(194, 65, 12, 0.5);
        transform: translateY(-1px);
      }
      .snipr-pill.success {
        background: #16A34A !important;
        border-color: rgba(255, 255, 255, 0.4) !important;
      }
      .snipr-icon {
        width: 14px;
        height: 14px;
        flex-shrink: 0;
      }
      .snipr-chevron {
        width: 12px;
        height: 12px;
        opacity: 0.75;
        transition: transform 0.15s ease;
      }
      .snipr-dropdown-open .snipr-chevron {
        transform: rotate(180deg);
      }
      .snipr-streams-menu {
        display: none;
        flex-direction: column;
        gap: 3px;
        min-width: 270px;
        max-width: 360px;
        max-height: 420px;
        overflow-y: auto;
        padding: 6px;
        background: rgba(18, 20, 28, 0.96);
        border: 1px solid rgba(255, 255, 255, 0.18);
        border-radius: 12px;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.6);
        backdrop-filter: blur(16px);
        -webkit-backdrop-filter: blur(16px);
      }
      .snipr-dropdown-open .snipr-streams-menu {
        display: flex;
      }
      .stream-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 7px 10px;
        border-radius: 7px;
        color: #E2E8F0;
        cursor: pointer;
        transition: background 0.12s;
        text-align: left;
      }
      .stream-item:hover {
        background: rgba(194, 65, 12, 0.35);
        color: #FFFFFF;
      }
      .stream-col-left {
        display: flex;
        flex-direction: column;
        gap: 2px;
        flex: 1;
        min-width: 0;
      }
      .stream-main-title {
        font-size: 11.5px;
        font-weight: 600;
        color: #F8FAFC;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .stream-sub-title {
        font-size: 10px;
        color: #94A3B8;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .stream-item:hover .stream-sub-title {
        color: #CBD5E1;
      }
      .stream-badge {
        font-size: 9px;
        font-weight: 700;
        text-transform: uppercase;
        padding: 2px 6px;
        border-radius: 4px;
        background: rgba(255, 255, 255, 0.1);
        color: #E2E8F0;
        border: 1px solid rgba(255, 255, 255, 0.15);
        flex-shrink: 0;
      }
      .stream-badge.green {
        background: rgba(34, 197, 94, 0.2);
        color: #4ade80;
        border-color: rgba(34, 197, 94, 0.3);
      }
      .stream-badge.blue {
        background: rgba(56, 189, 248, 0.2);
        color: #38BDF8;
        border-color: rgba(56, 189, 248, 0.3);
      }
      .stream-badge.teal {
        background: rgba(45, 212, 191, 0.2);
        color: #2dd4bf;
        border-color: rgba(45, 212, 191, 0.3);
      }
      .stream-badge.orange {
        background: rgba(251, 146, 60, 0.2);
        color: #fb923c;
        border-color: rgba(251, 146, 60, 0.3);
      }
      .stream-badge.purple {
        background: rgba(168, 85, 247, 0.2);
        color: #c084fc;
        border-color: rgba(168, 85, 247, 0.3);
      }
      .snipr-menu-title {
        font-size: 11px;
        font-weight: 700;
        color: #F8FAFC;
        padding: 5px 8px 6px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.1);
        margin-bottom: 4px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    `
    shadowRoot.appendChild(style)

    pillContainer = document.createElement('div')
    pillContainer.className = 'snipr-wrapper'

    mainPillBtn = document.createElement('div')
    mainPillBtn.className = 'snipr-pill'

    const snipIcon = createScissorsIcon()
    const snipText = document.createElement('span')
    snipText.className = 'snipr-text'
    snipText.textContent = 'Snip Video'
    const chevronIcon = createChevronIcon()

    mainPillBtn.appendChild(snipIcon)
    mainPillBtn.appendChild(snipText)
    mainPillBtn.appendChild(chevronIcon)

    streamsMenu = document.createElement('div')
    streamsMenu.className = 'snipr-streams-menu'

    mainPillBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      e.preventDefault()

      safeSendMessage({ action: 'getTabStreams' }, (res) => {
        cachedStreams = res?.streams || []
        renderStreamsMenu()
        const isNative = isNativeVideoPlatform()
        if (isNative || (cachedStreams && cachedStreams.length > 0)) {
          pillContainer.classList.toggle('snipr-dropdown-open')
        } else {
          triggerSnip()
        }
      })
    })

    mainPillBtn.addEventListener('mouseenter', () => {
      refreshStreams()
    })

    pillContainer.addEventListener('mouseenter', () => {
      if (hideTimeout) clearTimeout(hideTimeout)
    })

    pillContainer.addEventListener('mouseleave', () => {
      hideTimeout = setTimeout(() => {
        if (pillContainer) {
          pillContainer.classList.remove('visible')
          pillContainer.classList.remove('snipr-dropdown-open')
        }
      }, 1200)
    })

    pillContainer.addEventListener('click', (e) => {
      e.stopPropagation()
    })

    pillContainer.appendChild(mainPillBtn)
    pillContainer.appendChild(streamsMenu)
    shadowRoot.appendChild(pillContainer)
    ;(document.body || document.documentElement).appendChild(hostEl)
  }

  document.addEventListener('click', () => {
    if (pillContainer?.classList.contains('snipr-dropdown-open')) {
      pillContainer.classList.remove('snipr-dropdown-open')
    }
  })

  function refreshStreams() {
    safeSendMessage({ action: 'getTabStreams' }, (res) => {
      cachedStreams = res?.streams || []
      renderStreamsMenu()
    })
  }

  // Live YouTube Player data reported from Main World
  let ytMainWorldData = { levels: [], formats: [] }

  function initYouTubePageBridge() {
    if (!window.location.hostname.includes('youtube.com')) return
    if (document.getElementById('snipr-yt-inspector')) return

    const script = document.createElement('script')
    script.id = 'snipr-yt-inspector'
    script.textContent = `
      (function() {
        function scanYT() {
          try {
            const mp = document.getElementById('movie_player') || document.querySelector('.html5-video-player');
            let levels = [];
            let adaptiveFormats = [];
            if (mp) {
              if (typeof mp.getAvailableQualityLevels === 'function') {
                levels = mp.getAvailableQualityLevels() || [];
              }
              if (typeof mp.getPlayerResponse === 'function') {
                const pr = mp.getPlayerResponse();
                adaptiveFormats = pr?.streamingData?.adaptiveFormats || [];
              }
            }
            if (!levels.length && window.ytplayer?.config?.args?.raw_player_response) {
              try {
                const rpr = JSON.parse(window.ytplayer.config.args.raw_player_response);
                adaptiveFormats = rpr?.streamingData?.adaptiveFormats || [];
              } catch (_) {}
            }
            if (levels.length || adaptiveFormats.length) {
              window.postMessage({
                type: 'SNIPR_YT_QUALITIES_RESPONSE',
                levels: levels,
                adaptiveFormats: adaptiveFormats
              }, '*');
            }
          } catch (_) {}
        }
        window.addEventListener('message', function(e) {
          if (e.data && e.data.type === 'SNIPR_REQUEST_YT_QUALITIES') {
            scanYT();
          }
        });
        setInterval(scanYT, 2500);
        scanYT();
      })();
    `
    ;(document.head || document.documentElement).appendChild(script)
  }

  window.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'SNIPR_YT_QUALITIES_RESPONSE') {
      if (Array.isArray(e.data.levels) && e.data.levels.length > 0) {
        ytMainWorldData.levels = e.data.levels
      }
      if (Array.isArray(e.data.adaptiveFormats) && e.data.adaptiveFormats.length > 0) {
        ytMainWorldData.formats = e.data.adaptiveFormats
      }
    }
  })

  initYouTubePageBridge()

  function getYouTubeDetectedQualities() {
    if (!window.location.hostname.includes('youtube.com')) return null

    // Request fresh scan from main world
    try {
      window.postMessage({ type: 'SNIPR_REQUEST_YT_QUALITIES' }, '*')
    } catch (_) {}

    let formats = ytMainWorldData.formats && ytMainWorldData.formats.length > 0 ? ytMainWorldData.formats : null

    // 1. Scan embedded script tags for ytInitialPlayerResponse
    if (!formats) {
      for (const s of document.scripts) {
        const text = s.textContent || ''
        if (text.includes('adaptiveFormats') && text.includes('qualityLabel')) {
          try {
            const match =
              text.match(/ytInitialPlayerResponse\s*=\s*({.+?});(?:\s*var|\s*<\/script>|\s*$)/) ||
              text.match(/ytInitialPlayerResponse\s*=\s*({.+?});/)
            if (match && match[1]) {
              const parsed = JSON.parse(match[1])
              if (Array.isArray(parsed?.streamingData?.adaptiveFormats)) {
                formats = parsed.streamingData.adaptiveFormats
                break
              }
            }
          } catch (_) {}
        }
      }
    }

    if (Array.isArray(formats) && formats.length > 0) {
      const map = new Map()
      for (const f of formats) {
        if (!f.height || !f.qualityLabel) continue
        const h = f.height
        if (!map.has(h)) {
          let qualityKey = `${h}p`
          if (h >= 4320) qualityKey = '8k'
          else if (h >= 2160) qualityKey = '4k'
          else if (h >= 1440) qualityKey = '1440p'
          else if (h >= 1080) qualityKey = '1080p'
          else if (h >= 720) qualityKey = '720p'
          else if (h >= 480) qualityKey = '480p'
          else if (h >= 360) qualityKey = '360p'

          let resTitle = `${h}p`
          let badge = `${h}P`
          let badgeClass = 'teal'
          if (h >= 4320) {
            resTitle = '8K Ultra HD (4320p)'
            badge = '8K'
            badgeClass = 'purple'
          } else if (h >= 2160) {
            resTitle = '4K Ultra HD (2160p)'
            badge = '4K'
            badgeClass = 'blue'
          } else if (h >= 1440) {
            resTitle = '1440p Quad HD (2K)'
            badge = '2K'
            badgeClass = 'blue'
          } else if (h >= 1080) {
            resTitle = '1080p Full HD'
            badge = '1080P'
            badgeClass = 'blue'
          } else if (h >= 720) {
            resTitle = '720p HD'
            badge = '720P'
            badgeClass = 'teal'
          } else if (h >= 480) {
            resTitle = '480p SD'
            badge = '480P'
            badgeClass = 'orange'
          } else if (h >= 360) {
            resTitle = '360p SD'
            badge = '360P'
            badgeClass = 'orange'
          }

          const fpsText = f.fps && f.fps > 30 ? ` • ${f.fps}fps` : ''

          map.set(h, {
            height: h,
            quality: qualityKey,
            mode: 'video',
            label: resTitle,
            sub: `MP4 • ${f.width || ''}x${h}${fpsText} • Native Stream`,
            badge,
            badgeClass,
            fps: f.fps || 30
          })
        }
      }
      const list = Array.from(map.values()).sort((a, b) => b.height - a.height)
      if (list.length > 0) return list
    }

    // 2. Use ytMainWorldData.levels if available (e.g. ['hd2160', 'hd1440', 'hd1080', ...])
    if (Array.isArray(ytMainWorldData.levels) && ytMainWorldData.levels.length > 0) {
      const levelMap = {
        highres: { h: 4320, key: '8k', label: '8K Ultra HD (4320p)', badge: '8K', badgeClass: 'purple' },
        hd4320: { h: 4320, key: '8k', label: '8K Ultra HD (4320p)', badge: '8K', badgeClass: 'purple' },
        hd2160: { h: 2160, key: '4k', label: '4K Ultra HD (2160p)', badge: '4K', badgeClass: 'blue' },
        hd1440: { h: 1440, key: '1440p', label: '1440p Quad HD (2K)', badge: '2K', badgeClass: 'blue' },
        hd1080: { h: 1080, key: '1080p', label: '1080p Full HD', badge: '1080P', badgeClass: 'blue' },
        hd720: { h: 720, key: '720p', label: '720p HD', badge: '720P', badgeClass: 'teal' },
        large: { h: 480, key: '480p', label: '480p SD', badge: '480P', badgeClass: 'orange' },
        medium: { h: 360, key: '360p', label: '360p SD', badge: '360P', badgeClass: 'orange' },
        small: { h: 240, key: '240p', label: '240p SD', badge: '240P', badgeClass: 'orange' },
        tiny: { h: 144, key: '144p', label: '144p SD', badge: '144P', badgeClass: 'orange' }
      }
      const list = []
      for (const lvl of ytMainWorldData.levels) {
        const info = levelMap[lvl]
        if (info && !list.some((x) => x.height === info.h)) {
          list.push({
            height: info.h,
            quality: info.key,
            mode: 'video',
            label: info.label,
            sub: `MP4 • Native YouTube ${info.key.toUpperCase()}`,
            badge: info.badge,
            badgeClass: info.badgeClass,
            fps: 30
          })
        }
      }
      list.sort((a, b) => b.height - a.height)
      if (list.length > 0) return list
    }

    // 3. Fallback: inspect active <video> element's natural resolution
    const v = document.querySelector('video')
    if (v && v.videoHeight > 0) {
      const vh = v.videoHeight
      const allLevels = [
        { h: 4320, key: '8k', label: '8K Ultra HD (4320p)', badge: '8K', badgeClass: 'purple' },
        { h: 2160, key: '4k', label: '4K Ultra HD (2160p)', badge: '4K', badgeClass: 'blue' },
        { h: 1440, key: '1440p', label: '1440p Quad HD (2K)', badge: '2K', badgeClass: 'blue' },
        { h: 1080, key: '1080p', label: '1080p Full HD', badge: '1080P', badgeClass: 'blue' },
        { h: 720, key: '720p', label: '720p HD', badge: '720P', badgeClass: 'teal' },
        { h: 480, key: '480p', label: '480p SD', badge: '480P', badgeClass: 'orange' },
        { h: 360, key: '360p', label: '360p SD', badge: '360P', badgeClass: 'orange' }
      ]
      const filtered = allLevels.filter((lvl) => lvl.h <= Math.max(vh, 1080))
      return filtered.map((lvl) => ({
        height: lvl.h,
        quality: lvl.key,
        mode: 'video',
        label: lvl.label,
        sub: `MP4 • Native Stream`,
        badge: lvl.badge,
        badgeClass: lvl.badgeClass,
        fps: 30
      }))
    }

    return null
  }

  function renderStreamsMenu() {
    if (!streamsMenu) return
    streamsMenu.textContent = ''

    // Pinned Title Header
    const titleHeader = document.createElement('div')
    titleHeader.className = 'snipr-menu-title'
    titleHeader.textContent = getCleanVideoTitle()
    streamsMenu.appendChild(titleHeader)

    const isNative = isNativeVideoPlatform()

    if (isNative) {
      const ytQualities = getYouTubeDetectedQualities()
      let options = []

      if (ytQualities && ytQualities.length > 0) {
        // Dynamic YouTube Video Formats - Displays the actual resolutions available for this video!
        const maxItem = ytQualities[0]
        options.push({
          label: 'Auto / Best Quality',
          sub: `Recommended • Auto-selects highest available (${maxItem.label})`,
          quality: 'best',
          mode: 'video',
          badge: 'BEST',
          badgeClass: 'green'
        })

        ytQualities.forEach((q, idx) => {
          options.push({
            label: q.label,
            sub: idx === 0 ? `${q.sub} • (Max Resolution)` : q.sub,
            quality: q.quality,
            mode: 'video',
            badge: idx === 0 && ytQualities.length > 1 ? `${q.badge} MAX` : q.badge,
            badgeClass: idx === 0 ? 'blue' : q.badgeClass
          })
        })

        options.push({
          label: 'Audio Only (MP3)',
          sub: 'MP3 • 320 kbps Studio Master',
          quality: 'audio',
          mode: 'audio',
          badge: 'AUDIO',
          badgeClass: 'purple'
        })
      } else {
        // Full resolution options ladder for native video platforms (YouTube fallback, Vimeo, Twitter/X, Instagram, TikTok, Reddit)
        options = [
          {
            label: 'Auto / Best Quality',
            sub: 'MP4 • Auto-selects highest available stream (4K/1440p/1080p)',
            quality: 'best',
            mode: 'video',
            badge: 'BEST',
            badgeClass: 'green'
          },
          {
            label: '4K Ultra HD (2160p)',
            sub: 'MP4 • 3840x2160 • Cinematic 4K',
            quality: '4k',
            mode: 'video',
            badge: '4K',
            badgeClass: 'blue'
          },
          {
            label: '1440p Quad HD (2K)',
            sub: 'MP4 • 2560x1440 • 2K QHD',
            quality: '1440p',
            mode: 'video',
            badge: '2K',
            badgeClass: 'blue'
          },
          {
            label: '1080p Full HD',
            sub: 'MP4 • 1920x1080 • Crystal Clear',
            quality: '1080p',
            mode: 'video',
            badge: '1080P',
            badgeClass: 'blue'
          },
          {
            label: '720p HD',
            sub: 'MP4 • 1280x720 • Standard HD',
            quality: '720p',
            mode: 'video',
            badge: '720P',
            badgeClass: 'teal'
          },
          {
            label: '480p SD',
            sub: 'MP4 • 854x480 • Fast Download',
            quality: '480p',
            mode: 'video',
            badge: '480P',
            badgeClass: 'orange'
          },
          {
            label: '360p SD',
            sub: 'MP4 • 640x360 • Lightweight',
            quality: '360p',
            mode: 'video',
            badge: '360P',
            badgeClass: 'orange'
          },
          {
            label: 'Audio Only (MP3)',
            sub: 'MP3 • 320 kbps Studio Master',
            quality: 'audio',
            mode: 'audio',
            badge: 'AUDIO',
            badgeClass: 'purple'
          }
        ]
      }

      options.forEach((opt) => {
        const item = document.createElement('div')
        item.className = 'stream-item'

        const leftCol = document.createElement('div')
        leftCol.className = 'stream-col-left'

        const label = document.createElement('span')
        label.className = 'stream-main-title'
        label.textContent = opt.label

        const sub = document.createElement('span')
        sub.className = 'stream-sub-title'
        sub.textContent = opt.sub

        leftCol.appendChild(label)
        leftCol.appendChild(sub)

        const badge = document.createElement('span')
        badge.className = `stream-badge ${opt.badgeClass}`.trim()
        badge.textContent = opt.badge

        item.appendChild(leftCol)
        item.appendChild(badge)

        item.addEventListener('click', (e) => {
          e.stopPropagation()
          e.preventDefault()
          pillContainer.classList.remove('snipr-dropdown-open')
          triggerSnip(window.location.href, opt.quality, opt.mode)
        })

        streamsMenu.appendChild(item)
      })
      return
    }

    // Custom Webpages: Direct Stream + Detected Streams Menu
    const nonBlobStreams = (cachedStreams || []).filter((s) => s.url && !s.url.startsWith('blob:'))
    const bestStream = nonBlobStreams[0] // Sorted descending by resolution

    // 1. Auto / Best Quality Option (Explicitly displays which quality it will download!)
    const directOption = document.createElement('div')
    directOption.className = 'stream-item'

    const directLeft = document.createElement('div')
    directLeft.className = 'stream-col-left'

    const directLabel = document.createElement('span')
    directLabel.className = 'stream-main-title'
    directLabel.textContent = 'Auto / Best Quality'

    const directSub = document.createElement('span')
    directSub.className = 'stream-sub-title'
    if (bestStream) {
      directSub.textContent = `Recommended • ${bestStream.label || bestStream.format} (${bestStream.subtitle || bestStream.badge})`
    } else {
      directSub.textContent = 'Recommended • Highest available stream'
    }

    directLeft.appendChild(directLabel)
    directLeft.appendChild(directSub)

    const directBadge = document.createElement('span')
    directBadge.className = 'stream-badge green'
    directBadge.textContent = 'BEST'

    directOption.appendChild(directLeft)
    directOption.appendChild(directBadge)

    directOption.addEventListener('click', (e) => {
      e.stopPropagation()
      e.preventDefault()
      pillContainer.classList.remove('snipr-dropdown-open')

      const targetUrl = bestStream?.url || window.location.href
      triggerSnip(targetUrl, bestStream?.quality || 'best', 'video')
    })
    streamsMenu.appendChild(directOption)

    // 2. Detected Media Streams (HLS variants, MP4, DASH - explicitly labeled)
    const seenUrls = new Set()
    nonBlobStreams.forEach((stream) => {
      if (seenUrls.has(stream.url)) return
      seenUrls.add(stream.url)

      const item = document.createElement('div')
      item.className = 'stream-item'

      const leftCol = document.createElement('div')
      leftCol.className = 'stream-col-left'

      const label = document.createElement('span')
      label.className = 'stream-main-title'
      label.textContent = stream.label || stream.filename || 'Media Stream'

      const sub = document.createElement('span')
      sub.className = 'stream-sub-title'
      sub.textContent = stream.subtitle || `${stream.format} • ${stream.filename || stream.url.split('?')[0].split('/').pop()}`

      leftCol.appendChild(label)
      leftCol.appendChild(sub)

      const badge = document.createElement('span')
      let badgeClass = ''
      const bText = stream.badge || stream.format || 'STREAM'
      if (bText.includes('1080') || bText.includes('4K') || bText.includes('BEST')) badgeClass = 'blue'
      else if (bText.includes('720')) badgeClass = 'teal'
      else if (bText.includes('480') || bText.includes('360')) badgeClass = 'orange'
      else if (stream.format === 'MP4') badgeClass = 'green'
      badge.className = `stream-badge ${badgeClass}`.trim()
      badge.textContent = bText

      item.appendChild(leftCol)
      item.appendChild(badge)
      item.title = stream.url

      item.addEventListener('click', (e) => {
        e.stopPropagation()
        e.preventDefault()
        pillContainer.classList.remove('snipr-dropdown-open')
        triggerSnip(stream.url, stream.quality || 'best', 'video')
      })

      streamsMenu.appendChild(item)
    })
  }

  function triggerSnip(explicitUrl, quality = 'best', mode = 'video') {
    // Cooldown Lock: Prevent rapid double-clicks firing multiple download requests
    if (isSnipCooldown) {
      console.log('[Snipr Extension] Snip click locked (cooldown active)')
      return
    }
    isSnipCooldown = true
    setTimeout(() => {
      isSnipCooldown = false
    }, 2000)

    let mediaUrl = explicitUrl
    const pageUrl = window.location.href
    const pageOrigin = window.location.origin
    const isNative = isNativeVideoPlatform()

    // If on Instagram, resolve specific post/reel permalink first
    const instaUrl = getInstagramMediaUrl(currentTargetMedia)
    if (instaUrl) {
      mediaUrl = instaUrl
    } else if (isNative) {
      // If on other natively supported video platform (YouTube, Vimeo, etc.), always pass the page URL
      mediaUrl = pageUrl
    }

    // Guard against in-memory blob URLs
    if (!mediaUrl || mediaUrl.startsWith('blob:')) {
      if (cachedStreams && cachedStreams.length > 0) {
        const streamCandidate = [...cachedStreams].reverse().find((s) => s.url && !s.url.startsWith('blob:'))
        if (streamCandidate) mediaUrl = streamCandidate.url
      }
    }

    if (!mediaUrl || mediaUrl.startsWith('blob:')) {
      const domSrc = currentTargetMedia?.currentSrc || currentTargetMedia?.src || ''
      if (domSrc && !domSrc.startsWith('blob:') && /^https?:\/\//i.test(domSrc)) {
        mediaUrl = domSrc
      }
    }

    if (!mediaUrl || mediaUrl.startsWith('blob:') || !/^https?:\/\//i.test(mediaUrl)) {
      mediaUrl = pageUrl
    }

    const pageTitle = getCleanVideoTitle()

    // Animate button feedback without innerHTML (Trusted Types safe)
    if (mainPillBtn) {
      mainPillBtn.classList.add('success')
      const textSpan = mainPillBtn.querySelector('.snipr-text')
      if (textSpan) textSpan.textContent = 'Downloading...'

      setTimeout(() => {
        if (mainPillBtn) {
          mainPillBtn.classList.remove('success')
          if (textSpan) textSpan.textContent = 'Snip Video'
        }
      }, 2000)
    }

    safeSendMessage({
      action: 'snip',
      payload: {
        url: mediaUrl,
        pageUrl: pageUrl,
        title: pageTitle,
        quality: quality,
        mode: mode,
        headers: {
          referer: pageUrl,
          origin: pageOrigin,
          userAgent: navigator.userAgent
        }
      }
    })
  }

  function positionButton(targetEl) {
    if (!pillContainer || !targetEl) return
    const rect = targetEl.getBoundingClientRect()
    if (rect.width < 140 || rect.height < 90) {
      pillContainer.classList.remove('visible')
      return
    }

    // Guard against offscreen scrolled videos
    if (rect.bottom < 50 || rect.top > window.innerHeight - 30) {
      pillContainer.classList.remove('visible')
      return
    }

    // Anchor right above top-right corner inside viewport
    const top = Math.max(10, rect.top + 12)
    const right = Math.max(12, window.innerWidth - rect.right + 14)

    pillContainer.style.top = `${top}px`
    pillContainer.style.right = `${right}px`
    pillContainer.classList.add('visible')
  }

  function removeHoverButton() {
    if (pillContainer) {
      pillContainer.classList.remove('visible')
      pillContainer.classList.remove('snipr-dropdown-open')
    }
    currentTargetMedia = null
  }

  function attachMediaListeners(mediaEl) {
    if (mediaEl.getAttribute('data-snipr-attached') === 'true') return
    mediaEl.setAttribute('data-snipr-attached', 'true')

    mediaEl.addEventListener('mouseenter', () => {
      if (!isHoverEnabled || isSiteDisabled) return
      createHoverPill()
      currentTargetMedia = mediaEl
      positionButton(mediaEl)
      if (hideTimeout) clearTimeout(hideTimeout)
    })

    mediaEl.addEventListener('mousemove', () => {
      if (!isHoverEnabled || isSiteDisabled) return
      createHoverPill()
      currentTargetMedia = mediaEl
      positionButton(mediaEl)

      if (hideTimeout) clearTimeout(hideTimeout)
      hideTimeout = setTimeout(() => {
        if (pillContainer && !pillContainer.matches(':hover')) {
          pillContainer.classList.remove('visible')
          pillContainer.classList.remove('snipr-dropdown-open')
        }
      }, 4000)
    })

    mediaEl.addEventListener('mouseleave', () => {
      if (hideTimeout) clearTimeout(hideTimeout)
      hideTimeout = setTimeout(() => {
        if (pillContainer && !pillContainer.matches(':hover')) {
          pillContainer.classList.remove('visible')
          pillContainer.classList.remove('snipr-dropdown-open')
        }
      }, 1000)
    })
  }

  // Global mousemove tracker for videos covered by overlay elements (Instagram, TikTok, Reels, Twitter)
  let lastHoverScan = 0
  document.addEventListener(
    'mousemove',
    (e) => {
      if (!isHoverEnabled || isSiteDisabled) return
      const now = performance.now()
      if (now - lastHoverScan < 80) return
      lastHoverScan = now

      // If hovering inside our own pill UI, don't re-scan
      if (pillContainer && pillContainer.contains(e.target)) return

      let video = null
      if (e.target && e.target.tagName === 'VIDEO') {
        video = e.target
      } else if (e.target) {
        // Check if target or parent is an overlay sitting on a video
        const container = e.target.closest('article, [role="dialog"], [role="button"], div._ab1y, div._a9_1, .html5-video-player, div')
        if (container) {
          const v = container.querySelector('video')
          if (v) {
            const vRect = v.getBoundingClientRect()
            if (
              e.clientX >= vRect.left &&
              e.clientX <= vRect.right &&
              e.clientY >= vRect.top &&
              e.clientY <= vRect.bottom
            ) {
              video = v
            }
          }
        }
        if (!video && typeof document.elementsFromPoint === 'function') {
          const elements = document.elementsFromPoint(e.clientX, e.clientY)
          video = elements.find((el) => el.tagName === 'VIDEO')
        }
      }

      if (video) {
        const rect = video.getBoundingClientRect()
        if (rect.width >= 140 && rect.height >= 90) {
          createHoverPill()
          currentTargetMedia = video
          positionButton(video)

          if (hideTimeout) clearTimeout(hideTimeout)
          hideTimeout = setTimeout(() => {
            if (pillContainer && !pillContainer.matches(':hover')) {
              pillContainer.classList.remove('visible')
              pillContainer.classList.remove('snipr-dropdown-open')
            }
          }, 4500)
        }
      }
    },
    { passive: true }
  )

  function scanMediaPlayers() {
    // 1. HTML5 Video Elements
    document.querySelectorAll('video').forEach(attachMediaListeners)

    // 2. Embedded Video Iframes (YouTube, Vimeo, generic player embeds)
    document
      .querySelectorAll('iframe[src*="youtube.com"], iframe[src*="vimeo.com"], iframe[src*="player"], iframe[src*="video"]')
      .forEach(attachMediaListeners)
  }

  // Initial player scan
  scanMediaPlayers()

  // Track dynamic video insertions (YouTube SPA, Twitter/X feed, Instagram, TikTok)
  const observer = new MutationObserver(() => scanMediaPlayers())
  observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true
  })

  // YouTube SPA and window navigation handling
  window.addEventListener('yt-navigate-finish', () => {
    removeHoverButton()
    scanMediaPlayers()
  })

  window.addEventListener('popstate', () => {
    removeHoverButton()
    scanMediaPlayers()
  })

  // Reposition pill on scroll and resize
  window.addEventListener(
    'scroll',
    () => {
      if (currentTargetMedia && pillContainer?.classList.contains('visible')) {
        positionButton(currentTargetMedia)
      }
    },
    { passive: true }
  )

  window.addEventListener(
    'resize',
    () => {
      if (currentTargetMedia && pillContainer?.classList.contains('visible')) {
        positionButton(currentTargetMedia)
      }
    },
    { passive: true }
  )
})()
