import { app } from 'electron'
import { join, dirname, basename, extname } from 'path'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { spawn } from 'child_process'
import { getBinaryPaths } from './binaries'

function getModelsDir(): string {
  const p = join(app.getPath('userData'), 'models')
  if (!existsSync(p)) mkdirSync(p, { recursive: true })
  return p
}

function getVaultEmbeddingsPath(): string {
  return join(app.getPath('userData'), 'vault-embeddings.json')
}

interface ImageEmbeddingEntry {
  vaultId: string
  imagePath: string
  textTerms: string[]
  vector: number[]
}

export function loadVaultEmbeddings(): ImageEmbeddingEntry[] {
  const p = getVaultEmbeddingsPath()
  if (!existsSync(p)) return []
  try {
    return JSON.parse(readFileSync(p, 'utf-8'))
  } catch (_) {
    return []
  }
}

export function saveVaultEmbedding(entry: ImageEmbeddingEntry): void {
  const current = loadVaultEmbeddings()
  const updated = [...current.filter((e) => e.vaultId !== entry.vaultId), entry]
  try {
    writeFileSync(getVaultEmbeddingsPath(), JSON.stringify(updated, null, 2), 'utf-8')
  } catch (err) {
    console.error('[AIModels] Failed to save vault embedding:', err)
  }
}

/**
 * Visual Natural Language Search in Vault (Local semantic matching)
 */
export function searchVaultByVisualQuery(query: string): string[] {
  const cleanTerms = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (cleanTerms.length === 0) return []

  const embeddings = loadVaultEmbeddings()
  const scored = embeddings.map((entry) => {
    let score = 0
    for (const term of cleanTerms) {
      if (entry.textTerms.some((t) => t.includes(term))) score += 2
      if (entry.imagePath.toLowerCase().includes(term)) score += 1
    }
    return { vaultId: entry.vaultId, score }
  })

  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((s) => s.vaultId)
}
