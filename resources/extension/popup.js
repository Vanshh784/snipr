document.addEventListener('DOMContentLoaded', async () => {
  const statusDot = document.getElementById('statusDot')
  const statusText = document.getElementById('statusText')
  const snipPageBtn = document.getElementById('snipPageBtn')
  const streamsList = document.getElementById('streamsList')
  const streamCountBadge = document.getElementById('streamCountBadge')
  const hoverToggle = document.getElementById('hoverToggle')
  const interceptToggle = document.getElementById('interceptToggle')
  const openAppBtn = document.getElementById('openAppBtn')

  let activeTab = null
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true })
    activeTab = tabs[0]
  } catch (_) {}

  // 1. Check Snipr connection status
  async function checkConnection() {
    try {
      const res = await fetch('http://127.0.0.1:48291/ping', { method: 'GET' })
      const data = await res.json()
      if (data && data.ok) {
        statusDot.className = 'dot connected'
        statusText.textContent = 'Connected'
        return true
      }
    } catch (_) {}

    statusDot.className = 'dot'
    statusText.innerHTML = 'Offline <a class="wake-link" id="wakeLink">Wake</a>'
    const wakeLink = document.getElementById('wakeLink')
    if (wakeLink) {
      wakeLink.addEventListener('click', () => {
        window.open('snipr://wake', '_blank')
        setTimeout(checkConnection, 1200)
      })
    }
    return false
  }

  checkConnection()

  // 2. Load and bind toggles
  chrome.storage.local.get(['hoverButtonEnabled', 'interceptDownloads'], (res) => {
    hoverToggle.checked = res.hoverButtonEnabled !== false
    interceptToggle.checked = res.interceptDownloads !== false
  })

  hoverToggle.addEventListener('change', () => {
    chrome.storage.local.set({ hoverButtonEnabled: hoverToggle.checked })
  })

  interceptToggle.addEventListener('change', () => {
    chrome.storage.local.set({ interceptDownloads: interceptToggle.checked })
  })

  // 3. "Snip Current Page" action
  snipPageBtn.addEventListener('click', async () => {
    if (!activeTab || !activeTab.url) return

    snipPageBtn.style.opacity = '0.7'
    snipPageBtn.innerText = 'Sending to Snipr...'

    try {
      let cookieStr = ''
      const isYouTube = activeTab.url.includes('youtube.com') || activeTab.url.includes('youtu.be')
      if (!isYouTube) {
        const cookies = await chrome.cookies.getAll({ url: activeTab.url })
        cookieStr = cookies.map((c) => `${c.name}=${c.value}`).join('; ')
      }

      await fetch('http://127.0.0.1:48291/snip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: activeTab.url,
          title: activeTab.title || '',
          headers: {
            referer: activeTab.url,
            cookie: cookieStr,
            userAgent: navigator.userAgent
          }
        })
      })

      snipPageBtn.style.opacity = '1'
      snipPageBtn.style.background = '#16a34a'
      snipPageBtn.innerText = 'Snipped Successfully!'
      setTimeout(() => {
        window.close()
      }, 1000)
    } catch (err) {
      snipPageBtn.style.opacity = '1'
      snipPageBtn.innerText = 'Could not reach Snipr'
      // Try opening via deep link protocol fallback
      window.open(`snipr://${encodeURIComponent(activeTab.url)}`, '_blank')
    }
  })

  // 3b. "Grab Page Assets" action
  const scrapeAssetsBtn = document.getElementById('scrapeAssetsBtn')
  if (scrapeAssetsBtn) {
    scrapeAssetsBtn.addEventListener('click', async () => {
      if (!activeTab || !activeTab.id) return
      scrapeAssetsBtn.style.opacity = '0.7'
      scrapeAssetsBtn.innerText = 'Scanning DOM assets...'

      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: activeTab.id },
          func: () => {
            const assets = []
            const seen = new Set()
            const addAsset = (url, type, name, ext) => {
              if (!url || url.startsWith('data:') || seen.has(url)) return
              if (url.includes('google-analytics') || url.includes('/pixel') || url.includes('doubleclick') || url.includes('facebook.com/tr')) return
              seen.add(url)
              assets.push({
                url,
                type,
                name: name || url.split('/').pop().split('?')[0] || 'asset',
                extension: ext || ''
              })
            }

            // 1. Downloadable links
            document.querySelectorAll('a[href]').forEach((a) => {
              const href = a.href
              const m = href.match(/\.([a-zA-Z0-9]{2,5})(?:[?#]|$)/)
              if (m) {
                const ext = m[1].toLowerCase()
                let cat = 'documents'
                if (['zip', 'rar', '7z', 'tar', 'gz', 'iso', 'dmg', 'exe', 'msi', 'bin', 'apk'].includes(ext)) cat = 'archives'
                else if (['mp4', 'mkv', 'webm', 'avi', 'mov', 'mp3', 'flac', 'wav', 'aac', 'm4a'].includes(ext)) cat = 'media'
                else if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'ico', 'bmp', 'tiff', 'avif'].includes(ext)) cat = 'images'
                addAsset(href, cat, a.textContent.trim() || a.title, ext)
              }
            })

            // 2. Images & SVGs
            document.querySelectorAll('img[src], picture source[srcset]').forEach((img) => {
              const src = img.currentSrc || img.src || img.getAttribute('srcset')?.split(' ')[0]
              if (src && !src.startsWith('data:')) {
                const ext = src.split('.').pop()?.split('?')[0]?.toLowerCase() || 'jpg'
                addAsset(src, 'images', img.alt || img.title || '', ext)
              }
            })

            // 3. Audio & Video elements
            document.querySelectorAll('video[src], video source[src], audio[src], audio source[src]').forEach((v) => {
              const src = v.src
              if (src) {
                const ext = src.split('.').pop()?.split('?')[0]?.toLowerCase() || 'mp4'
                addAsset(src, 'media', '', ext)
              }
            })

            return {
              pageTitle: document.title || 'Page Assets',
              pageUrl: window.location.href,
              assets: assets.slice(0, 300)
            }
          }
        })

        const payload = results[0]?.result
        if (payload && payload.assets && payload.assets.length > 0) {
          await fetch('http://127.0.0.1:48291/scrape-assets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          })
          scrapeAssetsBtn.style.opacity = '1'
          scrapeAssetsBtn.innerText = `Sent ${payload.assets.length} Assets!`
          setTimeout(() => window.close(), 1000)
        } else {
          scrapeAssetsBtn.style.opacity = '1'
          scrapeAssetsBtn.innerText = 'No downloadable assets found'
          setTimeout(() => {
            scrapeAssetsBtn.innerText = 'Grab Page Assets (1-Click)'
          }, 2000)
        }
      } catch (err) {
        console.error('Asset scrape error:', err)
        scrapeAssetsBtn.style.opacity = '1'
        scrapeAssetsBtn.innerText = 'Could not scan page'
        setTimeout(() => {
          scrapeAssetsBtn.innerText = 'Grab Page Assets (1-Click)'
        }, 2000)
      }
    })
  }

  // 4. Load detected streams on current tab
  if (activeTab && activeTab.id) {
    chrome.runtime.sendMessage({ action: 'getTabStreams', tabId: activeTab.id }, (response) => {
      if (chrome.runtime.lastError) return
      const streams = response?.streams || []
      streamCountBadge.textContent = `${streams.length} found`

      if (streams.length === 0) {
        streamsList.innerHTML = '<div class="empty-streams">No media streams captured yet. Play a video to sniff streams.</div>'
        return
      }

      streamsList.innerHTML = ''
      streams.forEach((stream) => {
        const card = document.createElement('div')
        card.className = 'stream-card'

        const leftCol = document.createElement('div')
        leftCol.style.cssText = 'flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px;'

        const headerRow = document.createElement('div')
        headerRow.style.cssText = 'display: flex; align-items: center; gap: 6px;'

        const formatBadge = document.createElement('span')
        formatBadge.className = 'stream-format'
        formatBadge.textContent = stream.badge || stream.format || 'STREAM'

        const labelText = document.createElement('span')
        labelText.style.cssText = 'font-size: 12px; font-weight: 600; color: #f8fafc; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;'
        labelText.textContent = stream.label || stream.filename || 'Media Stream'

        headerRow.appendChild(formatBadge)
        headerRow.appendChild(labelText)

        const subText = document.createElement('span')
        subText.className = 'stream-url'
        subText.title = stream.url
        subText.textContent = stream.subtitle || stream.url

        leftCol.appendChild(headerRow)
        leftCol.appendChild(subText)

        const snipBtn = document.createElement('button')
        snipBtn.className = 'stream-snip-btn'
        snipBtn.textContent = 'Snip'

        snipBtn.addEventListener('click', async () => {
          snipBtn.textContent = 'Downloading...'
          snipBtn.style.background = '#16a34a'
          let cookieStr = ''
          let streamUrl = stream.url || ''
          if (streamUrl.startsWith('blob:') && activeTab?.url) {
            streamUrl = activeTab.url
          }
          const streamTitle = (activeTab?.title || 'Stream').replace(/\s*-\s*YouTube$/i, '').trim()

          try {
            const isYouTube = (streamUrl && (streamUrl.includes('youtube.com') || streamUrl.includes('youtu.be'))) ||
              (activeTab?.url && (activeTab.url.includes('youtube.com') || activeTab.url.includes('youtu.be')))
            if (activeTab?.url && !isYouTube) {
              const cookies = await chrome.cookies.getAll({ url: activeTab.url })
              cookieStr = cookies.map((c) => `${c.name}=${c.value}`).join('; ')
            }
          } catch (_) {}

          await fetch('http://127.0.0.1:48291/snip', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url: streamUrl,
              title: streamTitle,
              quality: stream.quality || 'best',
              headers: {
                referer: activeTab?.url || '',
                cookie: cookieStr,
                userAgent: navigator.userAgent
              }
            })
          }).catch(() => {
            window.open(`snipr://${encodeURIComponent(streamUrl)}`, '_blank')
          })
          setTimeout(() => {
            snipBtn.textContent = 'Snip'
            snipBtn.style.background = ''
          }, 1500)
        })

        card.appendChild(leftCol)
        card.appendChild(snipBtn)
        streamsList.appendChild(card)
      })
    })
  }

  // 5. Open Snipr app deep link
  openAppBtn.addEventListener('click', () => {
    window.open('snipr://open', '_blank')
  })

  // 6. Customizable Intercepted File Types Logic
  const fileTypesHeader = document.getElementById('fileTypesHeader')
  const fileTypesBody = document.getElementById('fileTypesBody')
  const fileTypesChevron = document.getElementById('fileTypesChevron')
  const fileTypesCount = document.getElementById('fileTypesCount')
  const extChipsContainer = document.getElementById('extChipsContainer')
  const newExtInput = document.getElementById('newExtInput')
  const addExtBtn = document.getElementById('addExtBtn')
  const resetExtsBtn = document.getElementById('resetExtsBtn')

  let currentExts = []

  if (fileTypesHeader && fileTypesBody) {
    fileTypesHeader.addEventListener('click', () => {
      const isHidden = fileTypesBody.style.display === 'none'
      fileTypesBody.style.display = isHidden ? 'flex' : 'none'
      fileTypesChevron.textContent = isHidden ? '▲' : '▼'
    })
  }

  function renderExtChips(exts) {
    currentExts = exts.map((e) => e.toLowerCase()).sort()
    if (fileTypesCount) {
      fileTypesCount.textContent = `(${currentExts.length} active)`
    }
    if (!extChipsContainer) return
    extChipsContainer.innerHTML = ''

    currentExts.forEach((ext) => {
      const chip = document.createElement('span')
      chip.className = 'ext-chip'

      const label = document.createElement('span')
      label.textContent = `.${ext}`

      const delBtn = document.createElement('span')
      delBtn.className = 'ext-chip-del'
      delBtn.textContent = '×'
      delBtn.title = `Remove .${ext}`

      delBtn.addEventListener('click', (e) => {
        e.stopPropagation()
        const updated = currentExts.filter((item) => item !== ext)
        chrome.runtime.sendMessage({ action: 'setInterceptExts', exts: updated }, (res) => {
          if (res && res.exts) {
            renderExtChips(res.exts)
          }
        })
      })

      chip.appendChild(label)
      chip.appendChild(delBtn)
      extChipsContainer.appendChild(chip)
    })
  }

  // Fetch initial active extensions from background
  chrome.runtime.sendMessage({ action: 'getInterceptExts' }, (res) => {
    if (res && res.exts) {
      renderExtChips(res.exts)
    }
  })

  function handleAddExt() {
    if (!newExtInput) return
    const rawVal = newExtInput.value.trim().toLowerCase().replace(/^\./, '')
    if (!rawVal) return
    if (currentExts.includes(rawVal)) {
      newExtInput.value = ''
      return
    }

    const updated = [...currentExts, rawVal]
    chrome.runtime.sendMessage({ action: 'setInterceptExts', exts: updated }, (res) => {
      if (res && res.exts) {
        renderExtChips(res.exts)
        newExtInput.value = ''
      }
    })
  }

  if (addExtBtn) {
    addExtBtn.addEventListener('click', handleAddExt)
  }

  if (newExtInput) {
    newExtInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        handleAddExt()
      }
    })
  }

  if (resetExtsBtn) {
    resetExtsBtn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ action: 'resetInterceptExts' }, (res) => {
        if (res && res.exts) {
          renderExtChips(res.exts)
        }
      })
    })
  }

  // --- Per-Site Disable / Enable Logic ---
  const siteCard = document.getElementById('siteCard')
  const siteDomain = document.getElementById('siteDomain')
  const siteStatus = document.getElementById('siteStatus')
  const siteToggle = document.getElementById('siteToggle')
  const disabledSitesHeader = document.getElementById('disabledSitesHeader')
  const disabledSitesChevron = document.getElementById('disabledSitesChevron')
  const disabledSitesBody = document.getElementById('disabledSitesBody')
  const disabledSitesContainer = document.getElementById('disabledSitesContainer')
  const disabledSitesCount = document.getElementById('disabledSitesCount')

  let currentHostname = ''
  if (activeTab && activeTab.url) {
    try {
      const u = new URL(activeTab.url)
      if (u.protocol.startsWith('http')) {
        currentHostname = u.hostname.toLowerCase()
      } else {
        currentHostname = u.protocol.replace(':', '') + ' page'
      }
    } catch (_) {}
  }

  if (siteDomain) {
    siteDomain.textContent = currentHostname || 'No active web page'
  }

  function isCurrentSiteDisabled(disabledList, hostname) {
    if (!hostname || !Array.isArray(disabledList)) return false
    const h = hostname.toLowerCase()
    return disabledList.some((s) => {
      const site = s.toLowerCase().trim()
      return site && (h === site || h.endsWith('.' + site))
    })
  }

  function updateSiteUI(disabledList) {
    const isSpecialPage = !currentHostname || !currentHostname.includes('.')
    if (isSpecialPage) {
      if (siteToggle) {
        siteToggle.disabled = true
        siteToggle.checked = false
      }
      if (siteStatus) {
        siteStatus.textContent = 'Browser System Page'
        siteStatus.style.color = '#94A3B8'
      }
      return
    }

    const disabled = isCurrentSiteDisabled(disabledList, currentHostname)
    if (siteToggle) {
      siteToggle.disabled = false
      siteToggle.checked = !disabled
    }
    if (siteCard) {
      if (disabled) {
        siteCard.classList.add('disabled')
      } else {
        siteCard.classList.remove('disabled')
      }
    }
    if (siteStatus) {
      if (disabled) {
        siteStatus.textContent = 'Disabled on this site'
        siteStatus.style.color = '#EF4444'
      } else {
        siteStatus.textContent = 'Active on this site'
        siteStatus.style.color = '#22C55E'
      }
    }
  }

  function renderDisabledSites(disabledList) {
    if (!disabledSitesContainer) return
    const list = Array.isArray(disabledList) ? disabledList : []
    if (disabledSitesCount) {
      disabledSitesCount.textContent = `(${list.length} disabled)`
    }
    disabledSitesContainer.innerHTML = ''

    if (list.length === 0) {
      const empty = document.createElement('span')
      empty.style.cssText = 'font-size: 10px; color: #64748B; padding: 2px 0;'
      empty.textContent = 'No sites disabled. Snipr is active everywhere.'
      disabledSitesContainer.appendChild(empty)
      return
    }

    list.forEach((domain) => {
      const chip = document.createElement('span')
      chip.className = 'ext-chip'

      const label = document.createElement('span')
      label.textContent = domain

      const delBtn = document.createElement('span')
      delBtn.className = 'ext-chip-del'
      delBtn.textContent = '×'
      delBtn.title = `Re-enable Snipr on ${domain}`

      delBtn.addEventListener('click', (e) => {
        e.stopPropagation()
        chrome.storage.local.get(['disabledSites'], (res) => {
          const prev = Array.isArray(res.disabledSites) ? res.disabledSites : []
          const updated = prev.filter((d) => d.toLowerCase() !== domain.toLowerCase())
          chrome.storage.local.set({ disabledSites: updated }, () => {
            updateSiteUI(updated)
            renderDisabledSites(updated)
          })
        })
      })

      chip.appendChild(label)
      chip.appendChild(delBtn)
      disabledSitesContainer.appendChild(chip)
    })
  }

  // Load disabled sites from storage
  chrome.storage.local.get(['disabledSites'], (res) => {
    const list = Array.isArray(res.disabledSites) ? res.disabledSites : []
    updateSiteUI(list)
    renderDisabledSites(list)
  })

  // Listen for storage changes
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.disabledSites) {
      const list = Array.isArray(changes.disabledSites.newValue) ? changes.disabledSites.newValue : []
      updateSiteUI(list)
      renderDisabledSites(list)
    }
  })

  // Toggle switch handler
  if (siteToggle) {
    siteToggle.addEventListener('change', () => {
      if (!currentHostname || !currentHostname.includes('.')) return
      const enable = siteToggle.checked
      chrome.storage.local.get(['disabledSites'], (res) => {
        let list = Array.isArray(res.disabledSites) ? [...res.disabledSites] : []
        const h = currentHostname.toLowerCase()
        if (enable) {
          // Remove from disabled list
          list = list.filter((s) => s.toLowerCase() !== h)
        } else {
          // Add to disabled list
          if (!list.some((s) => s.toLowerCase() === h)) {
            list.push(h)
          }
        }
        chrome.storage.local.set({ disabledSites: list }, () => {
          updateSiteUI(list)
          renderDisabledSites(list)
        })
      })
    })
  }

  // Toggle collapsible disabled sites drawer
  if (disabledSitesHeader && disabledSitesBody && disabledSitesChevron) {
    disabledSitesHeader.addEventListener('click', () => {
      const isHidden = disabledSitesBody.style.display === 'none'
      disabledSitesBody.style.display = isHidden ? 'flex' : 'none'
      disabledSitesChevron.textContent = isHidden ? '▲' : '▼'
    })
  }
})
