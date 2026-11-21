import { app, BrowserWindow } from 'electron'
import { join, extname, basename, dirname } from 'path'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs'
import { exec } from 'child_process'
import { SmartRule, SmartRuleTrigger, SmartRuleLogEntry } from '../shared/types'
import { addVaultItem, loadVault, addTagToVaultItem, detectPlatform } from './vault'
import { loadHistory } from './history'
import { transcodeToNleReady } from './ffmpeg-studio'

let mainWindowRef: BrowserWindow | null = null

const STARTER_RULES: SmartRule[] = [
  {
    id: 'starter-1',
    name: 'Auto-Unpack Archives',
    description: 'Automatically unpacks completed .zip and .rar files into clean subfolders',
    enabled: true,
    trigger: 'file:completed',
    conditions: [
      { field: 'fileExtension', operator: 'equals', value: 'zip' }
    ],
    actions: [
      { type: 'unpack-archive' }
    ],
    createdAt: Date.now()
  },
  {
    id: 'starter-2',
    name: '9:16 Shorts to Social Reference',
    description: 'Auto-tags vertical shorts and reels in Visual Reference Vault',
    enabled: true,
    trigger: 'media:completed',
    conditions: [
      { field: 'aspectRatio', operator: 'equals', value: '9:16' }
    ],
    actions: [
      { type: 'tag-vault', params: { tag: 'Shorts' } }
    ],
    createdAt: Date.now()
  },
  {
    id: 'starter-3',
    name: 'NLE CFR Lock on Editing Video',
    description: 'Locks frame rate to constant 30fps CFR for Premiere & After Effects',
    enabled: false,
    trigger: 'media:completed',
    conditions: [
      { field: 'fileExtension', operator: 'equals', value: 'mp4' }
    ],
    actions: [
      { type: 'nle-transcode' }
    ],
    createdAt: Date.now()
  }
]

function getRulesPath(): string {
  return join(app.getPath('userData'), 'smart-rules.json')
}

function getLogPath(): string {
  return join(app.getPath('userData'), 'smart-rules-activity.json')
}

export function loadSmartRules(): SmartRule[] {
  const p = getRulesPath()
  if (!existsSync(p)) {
    try {
      writeFileSync(p, JSON.stringify(STARTER_RULES, null, 2), 'utf-8')
      return STARTER_RULES
    } catch (_) {
      return STARTER_RULES
    }
  }
  try {
    return JSON.parse(readFileSync(p, 'utf-8'))
  } catch (_) {
    return STARTER_RULES
  }
}

export function saveSmartRules(rules: SmartRule[]): SmartRule[] {
  try {
    writeFileSync(getRulesPath(), JSON.stringify(rules, null, 2), 'utf-8')
  } catch (err) {
    console.error('[SmartRules] Failed to save rules:', err)
  }
  return rules
}

export function loadSmartRuleLogs(): SmartRuleLogEntry[] {
  const p = getLogPath()
  if (!existsSync(p)) return []
  try {
    return JSON.parse(readFileSync(p, 'utf-8'))
  } catch (_) {
    return []
  }
}

function appendLog(entry: Omit<SmartRuleLogEntry, 'id' | 'timestamp'>): void {
  const current = loadSmartRuleLogs()
  const newEntry: SmartRuleLogEntry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    ...entry
  }
  const updated = [newEntry, ...current].slice(0, 50) // 50-entry rolling log
  try {
    writeFileSync(getLogPath(), JSON.stringify(updated, null, 2), 'utf-8')
  } catch (_) {}

  if (mainWindowRef && !mainWindowRef.isDestroyed()) {
    mainWindowRef.webContents.send('smart-rules:log-updated', updated)
  }
}

export function initSmartRules(mainWindow?: BrowserWindow): void {
  if (mainWindow) mainWindowRef = mainWindow
}

/**
 * Triggers rules orchestrator on events
 */
export async function triggerSmartRules(
  trigger: SmartRuleTrigger,
  context: {
    targetFile: string
    url?: string
    domain?: string
    aspectRatio?: string
    duration?: number
    fileExtension?: string
    filename?: string
  }
): Promise<void> {
  const rules = loadSmartRules()
  const activeRules = rules.filter((r) => r.enabled && r.trigger === trigger)

  for (const rule of activeRules) {
    let matches = true

    for (const cond of rule.conditions) {
      let actualVal: any = ''
      if (cond.field === 'domain') actualVal = context.domain || (context.url ? new URL(context.url).hostname : '')
      else if (cond.field === 'aspectRatio') actualVal = context.aspectRatio || ''
      else if (cond.field === 'duration') actualVal = context.duration || 0
      else if (cond.field === 'fileExtension') actualVal = (context.fileExtension || extname(context.targetFile)).replace('.', '').toLowerCase()
      else if (cond.field === 'filenameKeyword') actualVal = context.filename || basename(context.targetFile)

      if (cond.operator === 'equals') {
        if (String(actualVal).toLowerCase() !== String(cond.value).toLowerCase()) matches = false
      } else if (cond.operator === 'contains') {
        if (!String(actualVal).toLowerCase().includes(String(cond.value).toLowerCase())) matches = false
      } else if (cond.operator === 'greaterThan') {
        if (Number(actualVal) <= Number(cond.value)) matches = false
      } else if (cond.operator === 'lessThan') {
        if (Number(actualVal) >= Number(cond.value)) matches = false
      }

      if (!matches) break
    }

    if (!matches) continue

    console.log(`[SmartRules] Executing matched rule: ${rule.name} on ${context.targetFile}`)

    try {
      for (const action of rule.actions) {
        if (action.type === 'unpack-archive') {
          // Unpack zip / rar
          const targetDir = join(dirname(context.targetFile), basename(context.targetFile, extname(context.targetFile)))
          mkdirSync(targetDir, { recursive: true })
          if (context.targetFile.toLowerCase().endsWith('.zip')) {
            // PowerShell Expand-Archive built-in
            exec(`powershell -NoProfile -Command "Expand-Archive -LiteralPath '${context.targetFile}' -DestinationPath '${targetDir}' -Force"`, { windowsHide: true })
          }
        } else if (action.type === 'nle-transcode') {
          if (context.targetFile && existsSync(context.targetFile)) {
            const converted = await transcodeToNleReady(context.targetFile, 'h264', { lockFps: 30 })
            context.targetFile = converted
          }
        } else if (action.type === 'tag-vault') {
          if (action.params?.tag && existsSync(context.targetFile)) {
            // Check if item already exists in vault by filePath or URL
            const vault = loadVault()
            const targetLower = context.targetFile.toLowerCase()
            const existing = vault.find(
              (v) => (v.filePath && v.filePath.toLowerCase() === targetLower) ||
                     (context.url && v.sourceUrl === context.url)
            )

            if (existing) {
              // Simply add tag without wiping thumbnail or metadata
              addTagToVaultItem(existing.id, action.params.tag)
            } else {
              // Inherit thumbnail, duration, and metadata from history if available
              const history = loadHistory()
              const histMatch = history.find(
                (h) => (h.outputPath && h.outputPath.toLowerCase() === targetLower) ||
                       (context.url && h.sourceUrl === context.url)
              )

              addVaultItem({
                id: histMatch?.id || `vault-${Date.now()}`,
                title: histMatch?.title || context.filename || basename(context.targetFile),
                sourceUrl: histMatch?.sourceUrl || context.url || '',
                platform: histMatch ? detectPlatform(histMatch.sourceUrl) : (context.domain || 'Local'),
                filePath: context.targetFile,
                thumbnailPath: histMatch?.thumbnail || histMatch?.thumbnailPath || '',
                duration: histMatch?.duration || context.duration || 0,
                durationFormatted: histMatch?.durationFormatted || '',
                resolution: histMatch?.resolution || 'Original',
                aspectRatio: (histMatch?.aspectRatio || (context.aspectRatio as any)) || '16:9',
                type: 'video',
                tags: [action.params.tag],
                createdAt: Date.now()
              })
            }
          }
        }
      }

      appendLog({
        ruleId: rule.id,
        ruleName: rule.name,
        trigger,
        targetFile: context.targetFile,
        status: 'success',
        message: `Successfully executed ${rule.actions.length} action(s).`
      })
    } catch (err: any) {
      console.error(`[SmartRules] Execution failed for ${rule.name}:`, err)
      appendLog({
        ruleId: rule.id,
        ruleName: rule.name,
        trigger,
        targetFile: context.targetFile,
        status: 'failed',
        message: err.message || 'Execution failed'
      })
    }
  }
}
