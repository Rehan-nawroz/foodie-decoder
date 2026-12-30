import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const DAY_MS = 24 * 60 * 60 * 1000

export const CACHE_TTL_MS = {
  off: 30 * DAY_MS,
  extract: DAY_MS,
  search: 30 * DAY_MS,
  fdc: 30 * DAY_MS,
} as const

export function normalizeCacheQuery(query: string): string {
  return query
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export const cacheKeys = {
  fdc: (fdcId: number | string) => `fdc:${fdcId}`,
  off: (barcode: string) => `off:${barcode}`,
  extract: (hash: string) => `extract:${hash}`,
  search: (query: string) => `search:${normalizeCacheQuery(query)}`,
} as const

export interface CacheEntry {
  value: unknown
  expiresAt: number
}

export interface CacheOptions {
  filePath?: string | null
  now?: () => number
  maxMemory?: number
}

const DEFAULT_CACHE_FILE = '.cache/foodie-cache.json'

export class JsonCache {
  private readonly memory = new Map<string, CacheEntry>()
  private readonly filePath: string | null
  private readonly now: () => number
  private readonly maxMemory: number
  private loaded = false

  constructor(options: CacheOptions = {}) {
    this.filePath = options.filePath === undefined ? DEFAULT_CACHE_FILE : options.filePath
    this.now = options.now ?? (() => Date.now())
    this.maxMemory = options.maxMemory ?? 500
  }

  private load(): void {
    if (this.loaded) return
    this.loaded = true
    if (!this.filePath || !existsSync(this.filePath)) return
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as {
        entries?: Record<string, CacheEntry>
      }
      if (!parsed || typeof parsed !== 'object' || !parsed.entries) return
      const now = this.now()
      for (const [key, entry] of Object.entries(parsed.entries)) {
        if (!entry || typeof entry.expiresAt !== 'number' || entry.expiresAt <= now) continue
        this.memory.set(key, entry)
      }
    } catch {
      // Corrupt cache file: start fresh.
    }
  }

  private persist(): void {
    if (!this.filePath) return
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      const entries: Record<string, CacheEntry> = {}
      for (const [key, entry] of this.memory.entries()) entries[key] = entry
      const tmp = `${this.filePath}.${process.pid}.tmp`
      writeFileSync(tmp, JSON.stringify({ version: 1, entries }), 'utf8')
      renameSync(tmp, this.filePath)
    } catch {
      // Cache persistence is best-effort; memory still works.
    }
  }

  get<T>(key: string): T | undefined {
    this.load()
    const entry = this.memory.get(key)
    if (!entry) return undefined
    if (entry.expiresAt <= this.now()) {
      this.memory.delete(key)
      this.persist()
      return undefined
    }
    this.memory.delete(key)
    this.memory.set(key, entry)
    return entry.value as T
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    this.load()
    if (!this.memory.has(key) && this.memory.size >= this.maxMemory) {
      const oldest = this.memory.keys().next().value
      if (oldest !== undefined) this.memory.delete(oldest)
    }
    this.memory.delete(key)
    this.memory.set(key, { value, expiresAt: this.now() + ttlMs })
    this.persist()
  }

  delete(key: string): void {
    this.load()
    if (this.memory.delete(key)) this.persist()
  }

  clear(): void {
    this.memory.clear()
    this.loaded = true
    this.persist()
  }

  size(): number {
    this.load()
    return this.memory.size
  }
}

export const defaultCache = new JsonCache({
  filePath: process.env.FOODIE_CACHE_FILE || DEFAULT_CACHE_FILE,
})

export function getCache(): JsonCache {
  return defaultCache
}
