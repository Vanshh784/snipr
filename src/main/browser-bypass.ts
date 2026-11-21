/**
 * Browser Bypass Registry
 * Whitelists URLs & hostnames that encountered Cloudflare challenge or single-use token invalidation,
 * so the companion browser extension lets Chrome download them natively in the active browser session.
 */

const browserBypassEntries = new Map<string, number>()

export function addBrowserBypass(rawUrl: string): void {
  if (!rawUrl) return
  const now = Date.now()
  const lower = rawUrl.toLowerCase().trim()
  browserBypassEntries.set(lower, now)
  try {
    const u = new URL(rawUrl)
    browserBypassEntries.set(u.origin.toLowerCase(), now)
    browserBypassEntries.set(u.hostname.toLowerCase(), now)
  } catch (_) {}
}

export function isBrowserBypassed(rawUrl: string): boolean {
  if (!rawUrl) return false
  const now = Date.now()
  const lower = rawUrl.toLowerCase().trim()
  for (const [key, timestamp] of browserBypassEntries.entries()) {
    if (now - timestamp > 10 * 60 * 1000) {
      browserBypassEntries.delete(key)
      continue
    }
    if (lower.includes(key) || key.includes(lower)) {
      return true
    }
  }
  return false
}
