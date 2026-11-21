import { app, BrowserWindow } from 'electron'
import { join } from 'path'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { exec } from 'child_process'
import { ScheduleSettings } from '../shared/types'
import { pauseAllFileDownloads, resumeAllFileDownloads, areAllFileDownloadsFinished } from './aria2'

let mainWindowRef: BrowserWindow | null = null
let schedulerTimer: NodeJS.Timeout | null = null
let shutdownPending = false

const DEFAULT_SCHEDULE: ScheduleSettings = {
  enabled: false,
  startTime: '01:00',
  stopTime: '06:30',
  onFinishAction: 'none'
}

function getSchedulerConfigPath(): string {
  return join(app.getPath('userData'), 'scheduler.json')
}

export function loadScheduleSettings(): ScheduleSettings {
  const p = getSchedulerConfigPath()
  if (!existsSync(p)) return DEFAULT_SCHEDULE
  try {
    const raw = readFileSync(p, 'utf-8')
    return { ...DEFAULT_SCHEDULE, ...JSON.parse(raw) }
  } catch (_) {
    return DEFAULT_SCHEDULE
  }
}

export function saveScheduleSettings(settings: Partial<ScheduleSettings>): ScheduleSettings {
  const current = loadScheduleSettings()
  const updated: ScheduleSettings = { ...current, ...settings }
  try {
    writeFileSync(getSchedulerConfigPath(), JSON.stringify(updated, null, 2), 'utf-8')
  } catch (err) {
    console.error('[Scheduler] Failed to write scheduler.json:', err)
  }
  syncSchedulerState()
  return updated
}

/**
 * Checks if current time HH:MM is within start and stop window
 */
function isWithinTimeWindow(startTime: string, stopTime: string): boolean {
  const now = new Date()
  const currentMinutes = now.getHours() * 60 + now.getMinutes()

  const [sH, sM] = startTime.split(':').map((n) => parseInt(n, 10) || 0)
  const [eH, eM] = stopTime.split(':').map((n) => parseInt(n, 10) || 0)
  const startMinutes = sH * 60 + sM
  const endMinutes = eH * 60 + eM

  if (startMinutes <= endMinutes) {
    return currentMinutes >= startMinutes && currentMinutes <= endMinutes
  } else {
    // Overnight window (e.g. 23:00 to 06:00)
    return currentMinutes >= startMinutes || currentMinutes <= endMinutes
  }
}

export function initScheduler(mainWindow?: BrowserWindow): void {
  if (mainWindow) mainWindowRef = mainWindow
  syncSchedulerState()
}

export function syncSchedulerState(): void {
  const config = loadScheduleSettings()
  if (!config.enabled) {
    if (schedulerTimer) {
      clearInterval(schedulerTimer)
      schedulerTimer = null
    }
    return
  }

  if (!schedulerTimer) {
    console.log('[Scheduler] Active window scheduler started.')
    schedulerTimer = setInterval(checkScheduleWindow, 30000) // check every 30s
    checkScheduleWindow()
  }
}

let wasInWindow = true

async function checkScheduleWindow(): Promise<void> {
  const config = loadScheduleSettings()
  if (!config.enabled) return

  const inWindow = isWithinTimeWindow(config.startTime, config.stopTime)

  if (!inWindow && wasInWindow) {
    console.log('[Scheduler] Outside active window. Pausing active transfers...')
    wasInWindow = false
    await pauseAllFileDownloads()
  } else if (inWindow && !wasInWindow) {
    console.log('[Scheduler] Entering active window. Resuming transfers...')
    wasInWindow = true
    await resumeAllFileDownloads()
  }
}

/**
 * Called when all downloads complete to evaluate On-Finish Action
 */
export function checkQueueCompletionAndTriggerAction(): void {
  const config = loadScheduleSettings()
  if (config.onFinishAction === 'none') return
  if (!areAllFileDownloadsFinished()) return
  if (shutdownPending) return

  shutdownPending = true
  console.log(`[Scheduler] All queues finished. Triggering action: ${config.onFinishAction}`)

  if (config.onFinishAction === 'sleep') {
    if (process.platform === 'darwin') {
      console.log('[Scheduler] Putting macOS to sleep via pmset...')
      exec('pmset sleepnow')
    } else {
      console.log('[Scheduler] Putting Windows to sleep...')
      exec('rundll32.exe powrprof.dll,SetSuspendState 0,1,0', { windowsHide: true })
    }
    shutdownPending = false
  } else if (config.onFinishAction === 'shutdown') {
    console.log('[Scheduler] Initiating shutdown with 30s countdown...')
    // Notify renderer for countdown dialog
    if (mainWindowRef && !mainWindowRef.isDestroyed()) {
      mainWindowRef.webContents.send('scheduler:shutdown-warning', { timeoutSeconds: 30 })
    }
    if (process.platform === 'darwin') {
      // 30 second delay then tell System Events to shut down
      setTimeout(() => {
        if (shutdownPending) {
          exec('osascript -e \'tell app "System Events" to shut down\'')
        }
      }, 30000)
    } else {
      exec('shutdown /s /t 30 /c "Snipr download queue completed. Shutting down PC in 30 seconds..."', { windowsHide: true })
    }
  }
}

export function abortShutdown(): void {
  console.log('[Scheduler] User aborted shutdown!')
  shutdownPending = false
  if (process.platform === 'win32') {
    exec('shutdown /a', { windowsHide: true })
  }
  if (mainWindowRef && !mainWindowRef.isDestroyed()) {
    mainWindowRef.webContents.send('scheduler:shutdown-aborted')
  }
}
