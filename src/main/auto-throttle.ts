import { exec } from 'child_process'
import { loadSettings } from './settings'
import { setGlobalDownloadSpeedLimit } from './aria2'

let throttleInterval: NodeJS.Timeout | null = null
let isCurrentlyThrottled = false

// Common games, voice call, conferencing, and streaming apps for Windows
const THROTTLE_PROCESSES_WIN = [
  'discord.exe',
  'zoom.exe',
  'teams.exe',
  'slack.exe',
  'obs64.exe',
  'streamlabs.exe',
  'steam.exe',
  'valorant.exe',
  'riotclientservices.exe',
  'league of legends.exe',
  'cs2.exe',
  'dota2.exe',
  'fortniteclient-win64-shipping.exe',
  'overwatch.exe',
  'gta5.exe',
  'apex.exe',
  'r5apex.exe',
  'cod.exe',
  'battle.net.exe',
  'epicgameslauncher.exe'
]

// Corresponding apps and processes for macOS
const THROTTLE_PROCESSES_MAC = [
  'discord',
  'zoom.us',
  'teams',
  'slack',
  'obs',
  'streamlabs',
  'steam',
  'league of legends',
  'dota2',
  'battle.net',
  'epicgameslauncher',
  'facetime',
  'webex'
]

/**
 * Checks running processes on Windows (via tasklist) or macOS (via ps -eo comm=)
 */
function checkActiveGamingOrCallProcess(): Promise<boolean> {
  return new Promise((resolve) => {
    if (process.platform === 'darwin') {
      exec('ps -eo comm=', (err, stdout) => {
        if (err || !stdout) {
          resolve(false)
          return
        }
        const lower = stdout.toLowerCase()
        const found = THROTTLE_PROCESSES_MAC.some((proc) => lower.includes(proc))
        resolve(found)
      })
    } else {
      exec('tasklist /fo csv /nh', { windowsHide: true }, (err, stdout) => {
        if (err || !stdout) {
          resolve(false)
          return
        }
        const lower = stdout.toLowerCase()
        const found = THROTTLE_PROCESSES_WIN.some((proc) => lower.includes(proc))
        resolve(found)
      })
    }
  })
}

/**
 * Applies speed limit dynamically based on manual setting and auto-throttle
 */
export async function applyEffectiveSpeedLimit(): Promise<void> {
  const settings = loadSettings()
  const isAutoThrottleActive = settings.gamingAutoThrottleEnabled ?? false
  const manualLimitEnabled = settings.speedLimitEnabled ?? false
  const manualLimitMBps = settings.speedLimitMBps || 5

  if (isAutoThrottleActive) {
    const isBusy = await checkActiveGamingOrCallProcess()
    if (isBusy) {
      if (!isCurrentlyThrottled) {
        console.log('[AutoThrottle] Gaming or Call process detected! Throttling download speed to 20%...')
        isCurrentlyThrottled = true
      }
      // Throttle to 20% of manual limit or 1.0 MB/s
      const throttledMBps = manualLimitEnabled ? Math.max(0.5, manualLimitMBps * 0.2) : 1.0
      await setGlobalDownloadSpeedLimit(throttledMBps)
      return
    } else {
      if (isCurrentlyThrottled) {
        console.log('[AutoThrottle] Gaming / Call process exited. Restoring normal download speed.')
        isCurrentlyThrottled = false
      }
    }
  } else {
    isCurrentlyThrottled = false
  }

  // Normal speed control
  if (manualLimitEnabled) {
    await setGlobalDownloadSpeedLimit(manualLimitMBps)
  } else {
    // 0 = Unlimited
    await setGlobalDownloadSpeedLimit(0)
  }
}

/**
 * Starts or stops the 5s auto-throttle polling timer
 */
export function syncAutoThrottleTimer(): void {
  const settings = loadSettings()
  const enabled = settings.gamingAutoThrottleEnabled ?? false

  if (enabled) {
    if (!throttleInterval) {
      console.log('[AutoThrottle] Starting 5s process polling timer.')
      throttleInterval = setInterval(() => {
        applyEffectiveSpeedLimit().catch((err) => console.error('[AutoThrottle] Error:', err))
      }, 5000)
      // Immediate initial check
      applyEffectiveSpeedLimit().catch(() => {})
    }
  } else {
    if (throttleInterval) {
      console.log('[AutoThrottle] Stopped auto-throttle timer.')
      clearInterval(throttleInterval)
      throttleInterval = null
      isCurrentlyThrottled = false
      applyEffectiveSpeedLimit().catch(() => {})
    }
  }
}
