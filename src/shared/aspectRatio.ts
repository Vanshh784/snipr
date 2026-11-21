export type AspectRatio = '9:16' | '4:5' | '1:1' | '4:3' | '16:9' | '21:9' | 'other'

/**
 * Calculates aspect ratio = width / height and classifies cleanly:
 * - ratio <= 0.62 (e.g. 1080x1920) -> '9:16'
 * - 0.62 < ratio <= 0.85 (e.g. 1080x1350) -> '4:5'
 * - 0.85 < ratio <= 1.15 (e.g. 1080x1080) -> '1:1'
 * - 1.15 < ratio <= 1.50 (e.g. 1440x1080) -> '4:3'
 * - 1.50 < ratio <= 2.05 (e.g. 1920x1080) -> '16:9'
 * - ratio > 2.05 (e.g. 2560x1080) -> '21:9'
 */
export function detectAspectRatio(width?: number, height?: number): AspectRatio {
  if (!width || !height || width <= 0 || height <= 0) {
    return '16:9'
  }
  const ratio = width / height
  if (ratio <= 0.62) return '9:16'
  if (ratio <= 0.85) return '4:5'
  if (ratio <= 1.15) return '1:1'
  if (ratio <= 1.50) return '4:3'
  if (ratio <= 2.05) return '16:9'
  return '21:9'
}

/**
 * Backward compatibility alias for classifyAspectRatio
 */
export const classifyAspectRatio = detectAspectRatio

/**
 * Returns Tailwind aspect-ratio utility class for containers
 */
export function getAspectRatioClass(aspectRatio?: string): string {
  switch (aspectRatio) {
    case '9:16':
      return 'aspect-[9/16]'
    case '4:5':
      return 'aspect-[4/5]'
    case '1:1':
      return 'aspect-square'
    case '4:3':
      return 'aspect-[4/3]'
    case '21:9':
      return 'aspect-[21/9]'
    case '16:9':
    default:
      return 'aspect-video'
  }
}

/**
 * Returns styling classes for aspect ratio badges across Dark Mode & warm Paper-Notebook Light Mode
 */
export function getAspectRatioBadgeClasses(aspectRatio?: string): string {
  switch (aspectRatio) {
    case '9:16':
      return 'bg-fuchsia-600/90 text-white border-fuchsia-400/50 shadow-fuchsia-950/20'
    case '4:5':
      return 'bg-purple-600/90 text-white border-purple-400/50 shadow-purple-950/20'
    case '1:1':
      return 'bg-amber-600/90 text-white border-amber-400/50 shadow-amber-950/20'
    case '4:3':
      return 'bg-blue-600/90 text-white border-blue-400/50 shadow-blue-950/20'
    case '21:9':
      return 'bg-emerald-600/90 text-white border-emerald-400/50 shadow-emerald-950/20'
    case '16:9':
    default:
      return 'bg-stone-900/80 dark:bg-black/75 text-amber-200 dark:text-cyan-300 border-stone-700/60 dark:border-cyan-500/30'
  }
}

/**
 * Returns light tone badges for list / drawer rows
 */
export function getAspectRatioPillClasses(aspectRatio?: string): string {
  switch (aspectRatio) {
    case '9:16':
      return 'bg-fuchsia-500/15 text-fuchsia-800 dark:text-fuchsia-300 border-fuchsia-500/30'
    case '4:5':
      return 'bg-purple-500/15 text-purple-800 dark:text-purple-300 border-purple-500/30'
    case '1:1':
      return 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30'
    case '4:3':
      return 'bg-blue-500/15 text-blue-800 dark:text-blue-300 border-blue-500/30'
    case '21:9':
      return 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30'
    case '16:9':
    default:
      return 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-300 border-cyan-500/30'
  }
}
