import type { ResolveMatchDetail, ResolveResult } from '../../shared/api'
import type { CatalogItem, NormalizedFood } from '../../shared/types'
import { findCatalogItem, normalizeName } from '../../shared/catalog'
import { loadDefaultData } from '../../shared/data'
import { getFdcFood, normalizeFoodDetail, searchFdcFoods, tokenize } from './fdc'
import { CACHE_TTL_MS, cacheKeys, getCache, type JsonCache } from './cache'

export interface ResolveDeps {
  catalog?: CatalogItem[]
  fdcCache?: Record<string, NormalizedFood>
  cache?: JsonCache
  apiKey?: string | null
  searchFdc?: typeof searchFdcFoods
  getFdcFood?: typeof getFdcFood
}

interface CachedMatch {
  match: ResolveMatchDetail
  confidence: number
}

const DATA_TYPE_BONUS: Record<string, number> = {
  Foundation: 0.25,
  'SR Legacy': 0.2,
  'Survey (FNDDS)': 0.05,
  Branded: 0,
}

function emptyMatchDetail(food: NormalizedFood): ResolveMatchDetail {
  return {
    fdcId: food.fdcId,
    description: food.description,
    dataType: food.dataType,
    per100g: food.per100g,
    energySource: food.energySource,
  }
}

function scoreCandidate(query: string, description: string, dataType: string): number {
  const queryTokens = Array.from(new Set(tokenize(query)))
  const descTokens = Array.from(new Set(tokenize(description)))
  if (queryTokens.length === 0 || descTokens.length === 0) return 0
  const overlap = descTokens.filter((token) => queryTokens.includes(token)).length
  if (overlap === 0) return 0
  const precision = overlap / descTokens.length
  const recall = overlap / queryTokens.length
  const bonus = DATA_TYPE_BONUS[dataType] ?? 0
  return overlap + precision * 1.5 + recall * 1.5 + bonus
}

function pickBestCandidate<T extends { description: string; dataType: string }>(
  query: string,
  candidates: T[],
): { candidate: T; score: number } | null {
  let best: { candidate: T; score: number } | null = null
  for (const candidate of candidates) {
    const score = scoreCandidate(query, candidate.description, candidate.dataType)
    if (score <= 0) continue
    if (!best || score > best.score + 1e-9) best = { candidate, score }
  }
  return best
}

function confidenceFor(query: string, description: string): number {
  const queryTokens = Array.from(new Set(tokenize(query)))
  const descTokens = new Set(tokenize(description))
  if (queryTokens.length === 0) return 0.55
  const overlap = queryTokens.filter((token) => descTokens.has(token)).length
  const ratio = overlap / queryTokens.length
  return Math.round((0.55 + 0.35 * ratio) * 100) / 100
}

export async function resolveNames(
  names: string[],
  deps: ResolveDeps = {},
): Promise<ResolveResult[]> {
  const data = deps.catalog && deps.fdcCache ? null : loadDefaultData()
  const catalog = deps.catalog ?? data!.catalog
  const fdcCache = deps.fdcCache ?? data!.fdcCache
  const cache = deps.cache ?? getCache()
  const apiKey = deps.apiKey === undefined ? (process.env.FDC_API_KEY ?? '') : (deps.apiKey ?? '')
  const searchFdc = deps.searchFdc ?? searchFdcFoods
  const getFdc = deps.getFdcFood ?? getFdcFood

  const results: ResolveResult[] = []

  for (const rawName of names) {
    const name = rawName.trim()
    if (!name) {
      results.push({ name: rawName, match: null, confidence: 0, cached: false })
      continue
    }

    const cachedSearch = cache.get<CachedMatch>(cacheKeys.search(name))
    if (cachedSearch) {
      results.push({
        name,
        match: cachedSearch.match,
        confidence: cachedSearch.confidence,
        cached: true,
      })
      continue
    }

    const catalogItem = findCatalogItem(name, catalog)
    if (catalogItem?.fdcId !== undefined) {
      const cachedFood = fdcCache[String(catalogItem.fdcId)]
      if (cachedFood) {
        results.push({
          name,
          match: emptyMatchDetail(cachedFood),
          confidence: 0.95,
          cached: true,
        })
        continue
      }
    }

    if (!apiKey) {
      results.push({ name, match: null, confidence: 0, cached: false })
      continue
    }

    try {
      const candidates = await searchFdc(name, apiKey, { pageSize: 5, retries: 1 })
      const picked = pickBestCandidate(name, candidates)
      if (!picked) {
        results.push({ name, match: null, confidence: 0, cached: false })
        continue
      }
      const fdcId = picked.candidate.fdcId
      let food: NormalizedFood | undefined
      const cachedFood = cache.get<NormalizedFood>(cacheKeys.fdc(fdcId)) ?? fdcCache[String(fdcId)]
      if (cachedFood) {
        food = cachedFood
      } else {
        const detail = await getFdc(fdcId, apiKey, { retries: 1 })
        food = normalizeFoodDetail(detail)
        cache.set(cacheKeys.fdc(fdcId), food, CACHE_TTL_MS.fdc)
      }
      const match = emptyMatchDetail(food)
      const confidence = confidenceFor(name, food.description)
      cache.set<CachedMatch>(cacheKeys.search(name), { match, confidence }, CACHE_TTL_MS.search)
      results.push({ name, match, confidence, cached: false })
    } catch {
      results.push({ name, match: null, confidence: 0, cached: false })
    }
  }

  return results
}

export function normalizeResolveNames(names: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of names) {
    const name = raw.trim().replace(/\s+/g, ' ')
    const key = normalizeName(name)
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(name)
  }
  return out
}
