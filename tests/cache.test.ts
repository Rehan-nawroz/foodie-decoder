import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  CACHE_TTL_MS,
  JsonCache,
  cacheKeys,
  normalizeCacheQuery,
} from '../server/services/cache'

const tempDirs: string[] = []

function tempCacheFile(): string {
  const dir = mkdtempSync(join(tmpdir(), 'foodie-cache-'))
  tempDirs.push(dir)
  return join(dir, 'cache.json')
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('cache key helpers', () => {
  it('builds the documented namespaced keys', () => {
    expect(cacheKeys.fdc(123)).toBe('fdc:123')
    expect(cacheKeys.off('3017620422003')).toBe('off:3017620422003')
    expect(cacheKeys.extract('abc')).toBe('extract:abc')
    expect(cacheKeys.search('  Whole   Milk ')).toBe('search:whole milk')
    expect(normalizeCacheQuery('Greek-Yogurt, plain!')).toBe('greek yogurt plain')
  })

  it('exposes TTLs for each namespace', () => {
    expect(CACHE_TTL_MS.extract).toBe(24 * 60 * 60 * 1000)
    expect(CACHE_TTL_MS.off).toBe(30 * 24 * 60 * 60 * 1000)
    expect(CACHE_TTL_MS.search).toBe(30 * 24 * 60 * 60 * 1000)
    expect(CACHE_TTL_MS.fdc).toBe(30 * 24 * 60 * 60 * 1000)
  })
})

describe('JsonCache', () => {
  it('stores and reads values in memory and expires them after TTL', () => {
    let now = 1000
    const cache = new JsonCache({ filePath: null, now: () => now })
    cache.set('extract:a', { ok: true }, 500)
    expect(cache.get<{ ok: boolean }>('extract:a')).toEqual({ ok: true })
    now += 499
    expect(cache.get('extract:a')).toEqual({ ok: true })
    now += 1
    expect(cache.get('extract:a')).toBeUndefined()
    expect(cache.size()).toBe(0)
  })

  it('evicts the least-recently-used entry when memory is full', () => {
    const cache = new JsonCache({ filePath: null, maxMemory: 2 })
    cache.set('a', 1, 60_000)
    cache.set('b', 2, 60_000)
    cache.get('a')
    cache.set('c', 3, 60_000)
    expect(cache.get('b')).toBeUndefined()
    expect(cache.get('a')).toBe(1)
    expect(cache.get('c')).toBe(3)
  })

  it('persists to disk and reloads unexpired entries', () => {
    const filePath = tempCacheFile()
    let now = 5000
    const first = new JsonCache({ filePath, now: () => now })
    first.set('off:123', { productName: 'Test' }, 10_000)
    first.set('extract:old', 'expired', 1000)
    const raw = JSON.parse(readFileSync(filePath, 'utf8')) as { version: number }
    expect(raw.version).toBe(1)

    now += 2000
    const second = new JsonCache({ filePath, now: () => now })
    expect(second.get<{ productName: string }>('off:123')).toEqual({ productName: 'Test' })
    expect(second.get('extract:old')).toBeUndefined()
  })

  it('starts fresh when the cache file is corrupt', () => {
    const filePath = tempCacheFile()
    writeFileSync(filePath, '{not json', 'utf8')
    const cache = new JsonCache({ filePath })
    expect(cache.get('anything')).toBeUndefined()
    cache.set('k', 'v', 60_000)
    expect(cache.get('k')).toBe('v')
  })

  it('deletes and clears entries', () => {
    const cache = new JsonCache({ filePath: null })
    cache.set('a', 1, 60_000)
    cache.set('b', 2, 60_000)
    cache.delete('a')
    expect(cache.get('a')).toBeUndefined()
    expect(cache.get('b')).toBe(2)
    cache.clear()
    expect(cache.size()).toBe(0)
    expect(cache.get('b')).toBeUndefined()
  })
})
