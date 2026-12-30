import type { OffProduct, ProductFoundResponse, ProductNotFoundResponse } from '../../shared/api'
import type { AllergenTag, NutrientValues } from '../../shared/types'
import { CACHE_TTL_MS, cacheKeys, getCache, type JsonCache } from './cache'

export const OFF_FIELDS = [
  'code',
  'product_name',
  'product_name_en',
  'generic_name',
  'brands',
  'allergens_tags',
  'traces_tags',
  'ingredients_text_en',
  'nutriments',
  'nutriscore_grade',
  'nova_group',
  'serving_size',
  'quantity',
].join(',')

export const DEFAULT_OFF_BASE_URL = 'https://world.openfoodfacts.org'
export const DEFAULT_OFF_USER_AGENT = 'FoodieDecoder/1.0'
export const OFF_TIMEOUT_MS = 10_000

const OFF_TAG_MAP: Record<string, AllergenTag[]> = {
  'en:milk': ['milk'],
  'en:eggs': ['egg'],
  'en:egg': ['egg'],
  'en:peanuts': ['peanut'],
  'en:peanut': ['peanut'],
  'en:nuts': ['treenut'],
  'en:tree-nuts': ['treenut'],
  'en:gluten': ['gluten', 'wheat'],
  'en:wheat': ['wheat'],
  'en:soybeans': ['soy'],
  'en:soy': ['soy'],
  'en:fish': ['fish'],
  'en:crustaceans': ['crustacean'],
  'en:crustacean': ['crustacean'],
  'en:molluscs': ['mollusc'],
  'en:mollusc': ['mollusc'],
  'en:sesame-seeds': ['sesame'],
  'en:sesame': ['sesame'],
}

export type OffErrorCode =
  | 'OFF_INVALID_BARCODE'
  | 'OFF_INVALID_RESPONSE'
  | 'OFF_UNAVAILABLE'
  | 'OFF_TIMEOUT'

export class OffError extends Error {
  code: OffErrorCode
  status?: number

  constructor(code: OffErrorCode, message: string, status?: number) {
    super(message)
    this.name = 'OffError'
    this.code = code
    this.status = status
  }
}

export function isValidBarcode(raw: string): boolean {
  return /^\d{8,14}$/.test(raw.trim())
}

export function mapOffAllergenTags(rawTags: unknown): {
  allergens: AllergenTag[]
  allergensUnknown: boolean
} {
  if (!Array.isArray(rawTags) || rawTags.length === 0) {
    return { allergens: [], allergensUnknown: true }
  }
  const mapped: AllergenTag[] = []
  for (const raw of rawTags) {
    if (typeof raw !== 'string') continue
    const key = raw.trim().toLowerCase()
    if (!key) continue
    const tags = OFF_TAG_MAP[key] ?? ['other']
    for (const tag of tags) {
      if (!mapped.includes(tag)) mapped.push(tag)
    }
  }
  return { allergens: mapped, allergensUnknown: false }
}

export function mapOffTraceTags(rawTags: unknown): AllergenTag[] {
  if (!Array.isArray(rawTags)) return []
  const mapped: AllergenTag[] = []
  for (const raw of rawTags) {
    if (typeof raw !== 'string') continue
    const key = raw.trim().toLowerCase()
    if (!key) continue
    const tags = OFF_TAG_MAP[key] ?? ['other']
    for (const tag of tags) {
      if (!mapped.includes(tag)) mapped.push(tag)
    }
  }
  return mapped
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return null
    const parsed = Number(trimmed)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

export function normalizeOffProduct(raw: unknown): OffProduct | null {
  const envelope = asRecord(raw)
  if (!envelope) return null
  const product = asRecord(envelope.product) ?? envelope
  const code = asString(product.code) ?? asString(envelope.code)
  if (!product || (!code && !asString(product.product_name) && !asString(product.product_name_en))) {
    return null
  }

  const nutriments = asRecord(product.nutriments) ?? {}
  const energyKcalDirect = toNumber(nutriments['energy-kcal_100g'])
  const energyKj = toNumber(nutriments['energy-kj_100g'])
  const energyKcal =
    energyKcalDirect !== null
      ? round3(energyKcalDirect)
      : energyKj !== null
        ? round3(energyKj / 4.184)
        : null
  const sodiumG = toNumber(nutriments.sodium_100g)
  const per100g: NutrientValues = {
    energyKcal,
    proteinG: toNumber(nutriments.proteins_100g),
    fatG: toNumber(nutriments.fat_100g),
    saturatedFatG: toNumber(nutriments['saturated-fat_100g']),
    carbsG: toNumber(nutriments.carbohydrates_100g),
    fiberG: toNumber(nutriments.fiber_100g),
    sodiumMg: sodiumG === null ? null : round3(sodiumG * 1000),
    totalSugarsG: toNumber(nutriments.sugars_100g),
    addedSugarsG: toNumber(nutriments['added-sugars_100g']),
  }

  const { allergens, allergensUnknown } = mapOffAllergenTags(product.allergens_tags)
  const traces = mapOffTraceTags(product.traces_tags)
  const productName =
    asString(product.product_name) ??
    asString(product.product_name_en) ??
    asString(product.generic_name) ??
    'Packaged product'
  const brands = asString(product.brands) ?? undefined
  const nutriscoreRaw = asString(product.nutriscore_grade)
  const novaRaw = toNumber(product.nova_group)

  return {
    barcode: code ?? '',
    productName,
    ...(brands ? { brands } : {}),
    allergens,
    traces,
    allergensUnknown,
    per100g,
    nutriscore: nutriscoreRaw ? nutriscoreRaw.toLowerCase() : null,
    nova: novaRaw === null ? null : Math.round(novaRaw),
    servingSizeText: asString(product.serving_size),
    quantityText: asString(product.quantity),
    ingredientsText: asString(product.ingredients_text_en),
    fetchedAt: new Date().toISOString(),
  }
}

export interface OffDeps {
  fetchImpl?: typeof fetch
  cache?: JsonCache
  baseUrl?: string
  userAgent?: string
  timeoutMs?: number
  retryDelayMs?: number
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function fetchOffProduct(
  rawBarcode: string,
  deps: OffDeps = {},
): Promise<ProductFoundResponse | ProductNotFoundResponse> {
  const barcode = rawBarcode.trim()
  if (!isValidBarcode(barcode)) {
    throw new OffError('OFF_INVALID_BARCODE', 'Barcode must be 8 to 14 digits')
  }

  const cache = deps.cache ?? getCache()
  const cacheKey = cacheKeys.off(barcode)
  const cached = cache.get<OffProduct>(cacheKey)
  if (cached) return { found: true, product: cached }

  const fetchImpl = deps.fetchImpl ?? fetch
  const baseUrl = (deps.baseUrl ?? process.env.OFF_BASE_URL ?? DEFAULT_OFF_BASE_URL).replace(
    /\/+$/,
    '',
  )
  const userAgent = deps.userAgent ?? process.env.OFF_USER_AGENT ?? DEFAULT_OFF_USER_AGENT
  const timeoutMs = deps.timeoutMs ?? OFF_TIMEOUT_MS
  const retryDelayMs = deps.retryDelayMs ?? 800
  const fields = OFF_FIELDS.split(',').map(encodeURIComponent).join(',')
  const url = `${baseUrl}/api/v3/product/${encodeURIComponent(barcode)}?fields=${fields}`
  const headers: Record<string, string> = {
    'User-Agent': userAgent,
    Accept: 'application/json',
  }
  if (/\.openfoodfacts\.net$/i.test(new URL(baseUrl).hostname)) {
    headers.Authorization = `Basic ${Buffer.from('off:off').toString('base64')}`
  }

  let lastError: OffError | null = null
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetchImpl(url, { headers, signal: controller.signal })
      if (response.status === 404) return { found: false, reason: 'not_found' }
      if (!response.ok) {
        if (response.status === 429 || response.status >= 500) {
          lastError = new OffError(
            'OFF_UNAVAILABLE',
            'Open Food Facts is unavailable right now',
            response.status,
          )
          if (attempt === 0) {
            await sleep(retryDelayMs)
            continue
          }
        }
        throw new OffError(
          'OFF_UNAVAILABLE',
          `Open Food Facts request failed with HTTP ${response.status}`,
          response.status,
        )
      }
      const data = (await response.json()) as Record<string, unknown>
      const status = typeof data.status === 'string' ? data.status : ''
      const errors = Array.isArray(data.errors) ? data.errors : []
      const notFound =
        status === 'failure' ||
        errors.some((error) => String(error).toLowerCase().includes('not_found')) ||
        data.product === null ||
        data.product === undefined
      if (notFound) return { found: false, reason: 'not_found' }

      const product = normalizeOffProduct(data)
      if (!product) return { found: false, reason: 'not_found' }
      const normalized: OffProduct = { ...product, barcode: product.barcode || barcode }
      cache.set(cacheKey, normalized, CACHE_TTL_MS.off)
      return { found: true, product: normalized }
    } catch (error) {
      if (error instanceof OffError) {
        if (
          error.code === 'OFF_UNAVAILABLE' &&
          error.status !== undefined &&
          (error.status === 429 || error.status >= 500)
        ) {
          lastError = error
          if (attempt === 0) {
            await sleep(retryDelayMs)
            continue
          }
        }
        throw error
      }
      const aborted = error instanceof Error && error.name === 'AbortError'
      lastError = aborted
        ? new OffError('OFF_TIMEOUT', 'Open Food Facts request timed out')
        : new OffError('OFF_UNAVAILABLE', 'Open Food Facts is unavailable right now')
      if (attempt === 0) {
        await sleep(retryDelayMs)
        continue
      }
      throw lastError
    } finally {
      clearTimeout(timer)
    }
  }
  throw lastError ?? new OffError('OFF_UNAVAILABLE', 'Open Food Facts is unavailable right now')
}
