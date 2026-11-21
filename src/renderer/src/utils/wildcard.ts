export interface WildcardExpansionResult {
  isWildcard: boolean
  originalUrl: string
  pattern?: string
  count: number
  urls: string[]
}

const WILDCARD_REGEX = /\[(?:(\d+)-(\d+)(?::(\d+))?|([a-zA-Z])-([a-zA-Z]))\]/

export function analyzeWildcardUrl(input: string): WildcardExpansionResult {
  const trimmed = input.trim()
  const match = trimmed.match(WILDCARD_REGEX)

  if (!match) {
    return {
      isWildcard: false,
      originalUrl: trimmed,
      count: trimmed ? 1 : 0,
      urls: trimmed ? [trimmed] : []
    }
  }

  const results: string[] = []

  // Case 1: Numeric range e.g. [01-20] or [1-100:2]
  if (match[1] !== undefined && match[2] !== undefined) {
    const rawStart = match[1]
    const rawEnd = match[2]
    const padLen = rawStart.length
    const start = parseInt(rawStart, 10)
    const end = parseInt(rawEnd, 10)
    const step = match[3] ? Math.max(1, parseInt(match[3], 10)) : 1

    if (start <= end) {
      for (let i = start; i <= end; i += step) {
        const numStr = String(i).padStart(padLen, '0')
        results.push(trimmed.replace(match[0], numStr))
        if (results.length >= 250) break
      }
    }
  }
  // Case 2: Letter range e.g. [a-z] or [A-Z]
  else if (match[4] && match[5]) {
    const startCode = match[4].charCodeAt(0)
    const endCode = match[5].charCodeAt(0)
    if (startCode <= endCode) {
      for (let code = startCode; code <= endCode; code++) {
        results.push(trimmed.replace(match[0], String.fromCharCode(code)))
        if (results.length >= 250) break
      }
    }
  }

  return {
    isWildcard: results.length > 1,
    originalUrl: trimmed,
    pattern: match[0],
    count: results.length,
    urls: results
  }
}
