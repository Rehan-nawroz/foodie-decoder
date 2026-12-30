import type {
  CatalogItem,
  EnergySource,
  NormalizedFood,
  NutrientValues,
} from '../../shared/types'

export const FDC_BASE_URL = 'https://api.nal.usda.gov/fdc/v1'
export const WHOLE_FOOD_DATA_TYPES = ['Foundation', 'SR Legacy', 'Survey (FNDDS)'] as const

export interface FdcSearchFood {
  fdcId: number
  description: string
  dataType: string
  publishedDate?: string
  foodNutrients?: unknown[]
  foodPortions?: unknown[]
}

export interface FdcFoodDetail extends FdcSearchFood {
  servingSize?: number
  servingSizeUnit?: string
}

export class FdcError extends Error {
  status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'FdcError'
    this.status = status
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function buildNutrientMap(foodNutrients: unknown): Map<number, number> {
  const map = new Map<number, number>()
  if (!Array.isArray(foodNutrients)) return map
  for (const raw of foodNutrients) {
    if (!isRecord(raw)) continue
    let id: number | undefined
    if (typeof raw.nutrientId === 'number') {
      id = raw.nutrientId
    } else if (isRecord(raw.nutrient) && typeof raw.nutrient.id === 'number') {
      id = raw.nutrient.id
    }
    let value: number | undefined
    if (typeof raw.value === 'number') value = raw.value
    else if (typeof raw.amount === 'number') value = raw.amount
    if (id === undefined || value === undefined || !Number.isFinite(value)) continue
    if (!map.has(id)) map.set(id, value)
  }
  return map
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000
}

function pick(map: Map<number, number>, ids: number[]): number | null {
  for (const id of ids) {
    const value = map.get(id)
    if (value !== undefined && Number.isFinite(value)) return round3(value)
  }
  return null
}

export function normalizeFoodDetail(detail: FdcFoodDetail): NormalizedFood {
  const map = buildNutrientMap(detail.foodNutrients)

  const proteinG = pick(map, [1003])
  const fatG = pick(map, [1004])
  const saturatedFatG = pick(map, [1258])
  const carbsG = pick(map, [1005])
  const fiberG = pick(map, [1079])
  const sodiumMg = pick(map, [1093])
  const totalSugarsG = pick(map, [2000, 1063])
  const addedSugarsG = pick(map, [1235])

  let energyKcal: number | null = null
  let energySource: EnergySource = 'missing'
  const direct = pick(map, [1008])
  const atwaterGeneral = pick(map, [2047])
  const atwaterSpecific = pick(map, [2048])
  if (direct !== null) {
    energyKcal = direct
    energySource = '1008'
  } else if (atwaterGeneral !== null) {
    energyKcal = atwaterGeneral
    energySource = '2047'
  } else if (atwaterSpecific !== null) {
    energyKcal = atwaterSpecific
    energySource = '2048'
  } else if (proteinG !== null && carbsG !== null && fatG !== null) {
    energyKcal = round3(4 * proteinG + 4 * carbsG + 9 * fatG)
    energySource = 'computed'
  }

  const per100g: NutrientValues = {
    energyKcal,
    proteinG,
    fatG,
    saturatedFatG,
    carbsG,
    fiberG,
    sodiumMg,
    totalSugarsG,
    addedSugarsG,
  }

  const portions: NormalizedFood['portions'] = []
  if (Array.isArray(detail.foodPortions)) {
    for (const raw of detail.foodPortions) {
      if (!isRecord(raw)) continue
      const gramWeight = typeof raw.gramWeight === 'number' ? raw.gramWeight : undefined
      if (gramWeight === undefined || !(gramWeight > 0)) continue
      const modifier = typeof raw.modifier === 'string' ? raw.modifier.trim() : ''
      const measureName =
        isRecord(raw.measureUnit) && typeof raw.measureUnit.name === 'string'
          ? raw.measureUnit.name.trim()
          : ''
      const label = modifier || measureName || 'portion'
      portions.push({ label, gramWeight })
    }
  }

  const dataType = normalizeDataType(detail.dataType)

  return {
    fdcId: detail.fdcId,
    description: detail.description,
    dataType,
    per100g,
    energySource,
    portions,
    fetchedAt: new Date().toISOString(),
    publishedDate: detail.publishedDate,
  }
}

function normalizeDataType(value: string): NormalizedFood['dataType'] {
  if (value === 'Foundation' || value === 'SR Legacy' || value === 'Survey (FNDDS)' || value === 'Branded') {
    return value
  }
  if (value.includes('Foundation')) return 'Foundation'
  if (value.includes('SR Legacy')) return 'SR Legacy'
  if (value.includes('Survey') || value.includes('FNDDS')) return 'Survey (FNDDS)'
  return 'Branded'
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, ' ')
    .replace(/%/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 0)
}

const DATA_TYPE_BONUS: Record<string, number> = {
  Foundation: 0.6,
  'SR Legacy': 0.4,
  'Survey (FNDDS)': 0.1,
}

export function pickBestMatch(item: CatalogItem, candidates: FdcSearchFood[]): FdcSearchFood | null {
  const expected = new Set(
    tokenize([item.name, ...item.synonyms, item.fdcQuery ?? ''].join(' ')),
  )
  if (expected.size === 0) return null

  let best: FdcSearchFood | null = null
  let bestScore = -Infinity

  for (const candidate of candidates) {
    const descTokens = tokenize(candidate.description)
    if (descTokens.length === 0) continue
    if (!expected.has(descTokens[0])) continue

    const uniqueDesc = Array.from(new Set(descTokens))
    const overlap = uniqueDesc.filter((token) => expected.has(token)).length
    if (overlap === 0) continue

    const precision = overlap / uniqueDesc.length
    const bonus = DATA_TYPE_BONUS[candidate.dataType] ?? 0
    const score = overlap + precision * 2 + bonus

    if (score > bestScore + 1e-9) {
      bestScore = score
      best = candidate
    }
  }

  return best
}

async function fetchJson(url: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(url, init)
  if (!response.ok) {
    const body = await response.text().catch(() => '')
    throw new FdcError(
      `FDC request failed with HTTP ${response.status}${body ? `: ${body.slice(0, 200)}` : ''}`,
      response.status,
    )
  }
  return response.json()
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function searchFdcFoods(
  query: string,
  apiKey: string,
  options: { dataType?: string[]; pageSize?: number; retries?: number } = {},
): Promise<FdcSearchFood[]> {
  const url = `${FDC_BASE_URL}/foods/search?api_key=${encodeURIComponent(apiKey)}`
  const body = JSON.stringify({
    query,
    dataType: options.dataType ?? [...WHOLE_FOOD_DATA_TYPES],
    pageSize: options.pageSize ?? 5,
  })
  const retries = options.retries ?? 3
  let lastError: unknown

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const data = await fetchJson(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      })
      if (!isRecord(data) || !Array.isArray(data.foods)) return []
      return data.foods as FdcSearchFood[]
    } catch (error) {
      lastError = error
      const status = error instanceof FdcError ? error.status : undefined
      if ((status === 429 || (status !== undefined && status >= 500)) && attempt < retries) {
        await sleep(2000 * (attempt + 1))
        continue
      }
      throw error
    }
  }

  throw lastError instanceof Error ? lastError : new FdcError('FDC search failed')
}

export async function getFdcFood(
  fdcId: number,
  apiKey: string,
  options: { retries?: number } = {},
): Promise<FdcFoodDetail> {
  const url = `${FDC_BASE_URL}/food/${fdcId}?api_key=${encodeURIComponent(apiKey)}`
  const retries = options.retries ?? 3
  let lastError: unknown

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const data = await fetchJson(url)
      if (!isRecord(data)) throw new FdcError('FDC detail response was not an object')
      return data as unknown as FdcFoodDetail
    } catch (error) {
      lastError = error
      const status = error instanceof FdcError ? error.status : undefined
      if ((status === 429 || (status !== undefined && status >= 500)) && attempt < retries) {
        await sleep(2000 * (attempt + 1))
        continue
      }
      throw error
    }
  }

  throw lastError instanceof Error ? lastError : new FdcError('FDC detail request failed')
}

export async function fetchNormalizedFood(fdcId: number, apiKey: string): Promise<NormalizedFood> {
  const detail = await getFdcFood(fdcId, apiKey)
  return normalizeFoodDetail(detail)
}
