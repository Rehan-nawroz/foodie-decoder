export interface RateLimitOptions {
  limit?: number
  windowMs?: number
  now?: () => number
}

export interface RateLimitResult {
  allowed: boolean
  remaining: number
  retryAfterSec: number
}

export interface RateLimiter {
  check: (key: string) => RateLimitResult
  reset: () => void
  limit: number
  windowMs: number
}

export const DEFAULT_RATE_LIMIT = 20
export const DEFAULT_RATE_WINDOW_MS = 10 * 60 * 1000

export function createRateLimiter(options: RateLimitOptions = {}): RateLimiter {
  const limit = options.limit ?? DEFAULT_RATE_LIMIT
  const windowMs = options.windowMs ?? DEFAULT_RATE_WINDOW_MS
  const now = options.now ?? (() => Date.now())
  const hits = new Map<string, number[]>()

  return {
    limit,
    windowMs,
    check(key: string): RateLimitResult {
      const current = now()
      const cutoff = current - windowMs
      const list = (hits.get(key) ?? []).filter((timestamp) => timestamp > cutoff)
      if (list.length >= limit) {
        hits.set(key, list)
        const retryAfterMs = Math.max(0, (list[0] ?? current) + windowMs - current)
        return { allowed: false, remaining: 0, retryAfterSec: Math.ceil(retryAfterMs / 1000) }
      }
      list.push(current)
      hits.set(key, list)
      if (hits.size > 5000) {
        for (const [storedKey, timestamps] of hits) {
          if (timestamps.every((timestamp) => timestamp <= cutoff)) hits.delete(storedKey)
        }
      }
      return { allowed: true, remaining: Math.max(0, limit - list.length), retryAfterSec: 0 }
    },
    reset(): void {
      hits.clear()
    },
  }
}
