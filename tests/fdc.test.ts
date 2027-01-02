import { afterEach, describe, expect, it } from 'vitest'
import {
  FdcError,
  fetchNormalizedFood,
  getFdcFood,
  normalizeFoodDetail,
  pickBestMatch,
  searchFdcFoods,
  tokenize,
  WHOLE_FOOD_DATA_TYPES,
  type FdcFoodDetail,
  type FdcSearchFood,
} from '../server/services/fdc'
import { item } from './helpers'

function detailNutrients(values: Record<number, number>) {
  return Object.entries(values).map(([id, amount]) => ({
    nutrient: { id: Number(id), name: `nutrient-${id}`, unitName: 'x' },
    amount,
  }))
}

describe('normalizeFoodDetail', () => {
  it('normalizes detail-shaped nutrients, portions, and metadata', () => {
    const detail: FdcFoodDetail = {
      fdcId: 170903,
      description: 'Yogurt, Greek, plain, lowfat',
      dataType: 'SR Legacy',
      publishedDate: '2020-01-01',
      foodPortions: [
        { gramWeight: 200, amount: 1, modifier: 'container (7 oz)', measureUnit: { name: 'undetermined' } },
        { gramWeight: 0, modifier: 'zero weight' },
      ],
      foodNutrients: detailNutrients({
        1008: 73,
        1003: 9.95,
        1004: 1.92,
        1258: 1.2,
        1005: 3.94,
        1079: 0,
        1093: 34,
        2000: 3.94,
        1235: 0,
      }),
    }

    const normalized = normalizeFoodDetail(detail)
    expect(normalized.fdcId).toBe(170903)
    expect(normalized.description).toBe('Yogurt, Greek, plain, lowfat')
    expect(normalized.dataType).toBe('SR Legacy')
    expect(normalized.energySource).toBe('1008')
    expect(normalized.per100g).toEqual({
      energyKcal: 73,
      proteinG: 9.95,
      fatG: 1.92,
      saturatedFatG: 1.2,
      carbsG: 3.94,
      fiberG: 0,
      sodiumMg: 34,
      totalSugarsG: 3.94,
      addedSugarsG: 0,
    })
    expect(normalized.portions).toEqual([{ label: 'container (7 oz)', gramWeight: 200 }])
    expect(normalized.publishedDate).toBe('2020-01-01')
    expect(Number.isNaN(Date.parse(normalized.fetchedAt))).toBe(false)
  })

  it('normalizes search-shaped nutrients (nutrientId + value)', () => {
    const detail: FdcFoodDetail = {
      fdcId: 1,
      description: 'Milk, whole',
      dataType: 'Foundation',
      foodNutrients: [
        { nutrientId: 1008, nutrientName: 'Energy', unitName: 'KCAL', value: 61 },
        { nutrientId: 1003, nutrientName: 'Protein', unitName: 'G', value: 3.15 },
        { nutrientId: 1004, nutrientName: 'Total lipid', unitName: 'G', value: 3.25 },
        { nutrientId: 1005, nutrientName: 'Carbohydrate', unitName: 'G', value: 4.8 },
        { nutrientId: 1093, nutrientName: 'Sodium', unitName: 'MG', value: 43 },
        { nutrientId: 1063, nutrientName: 'Sugars, total', unitName: 'G', value: 5.05 },
      ],
    }
    const normalized = normalizeFoodDetail(detail)
    expect(normalized.per100g.energyKcal).toBe(61)
    expect(normalized.per100g.sodiumMg).toBe(43)
    expect(normalized.per100g.totalSugarsG).toBe(5.05)
    expect(normalized.per100g.addedSugarsG).toBeNull()
    expect(normalized.per100g.saturatedFatG).toBeNull()
    expect(normalized.portions).toEqual([])
  })

  it('resolves energy from 2047, then 2048, then 4/4/9, then missing', () => {
    const base = {
      fdcId: 1,
      description: 'Test',
      dataType: 'Foundation',
    }
    const from2047 = normalizeFoodDetail({
      ...base,
      foodNutrients: detailNutrients({ 2047: 336.262, 1003: 7, 1004: 9, 1005: 54, 1093: 100 }),
    })
    expect(from2047.energySource).toBe('2047')
    expect(from2047.per100g.energyKcal).toBeCloseTo(336.262, 3)

    const from2048 = normalizeFoodDetail({
      ...base,
      foodNutrients: detailNutrients({ 2048: 100 }),
    })
    expect(from2048.energySource).toBe('2048')
    expect(from2048.per100g.energyKcal).toBe(100)

    const computed = normalizeFoodDetail({
      ...base,
      foodNutrients: detailNutrients({ 1003: 10, 1005: 20, 1004: 5 }),
    })
    expect(computed.energySource).toBe('computed')
    expect(computed.per100g.energyKcal).toBe(4 * 10 + 4 * 20 + 9 * 5)

    const missing = normalizeFoodDetail({
      ...base,
      foodNutrients: detailNutrients({ 1003: 10 }),
    })
    expect(missing.energySource).toBe('missing')
    expect(missing.per100g.energyKcal).toBeNull()
  })

  it('prefers total sugars 2000 over 1063 and keeps added sugars 1235 separate', () => {
    const normalized = normalizeFoodDetail({
      fdcId: 2,
      description: 'Test',
      dataType: 'SR Legacy',
      foodNutrients: detailNutrients({ 2000: 4.8, 1063: 5.5, 1235: 1.2 }),
    })
    expect(normalized.per100g.totalSugarsG).toBe(4.8)
    expect(normalized.per100g.addedSugarsG).toBe(1.2)
  })

  it('derives portion labels from measureUnit or falls back to "portion"', () => {
    const normalized = normalizeFoodDetail({
      fdcId: 3,
      description: 'Test',
      dataType: 'Survey (FNDDS)',
      foodPortions: [
        { gramWeight: 15, measureUnit: { name: 'tbsp' } },
        { gramWeight: 30 },
        { gramWeight: -1, modifier: 'bad' },
      ],
    })
    expect(normalized.portions).toEqual([
      { label: 'tbsp', gramWeight: 15 },
      { label: 'portion', gramWeight: 30 },
    ])
    expect(normalized.dataType).toBe('Survey (FNDDS)')
  })
})

describe('tokenize', () => {
  it('lowercases and strips punctuation and percent signs', () => {
    expect(tokenize('Beef, ground, 85% lean meat / 15% fat, raw')).toEqual([
      'beef',
      'ground',
      '85',
      'lean',
      'meat',
      '15',
      'fat',
      'raw',
    ])
  })
})

describe('pickBestMatch', () => {
  const milk = item({
    id: 'milk_whole',
    name: 'Whole milk',
    synonyms: ['milk', 'whole milk'],
    fdcQuery: 'milk whole 3.25% milkfat',
  })
  const candidates: FdcSearchFood[] = [
    { fdcId: 1, description: 'Crackers, milk', dataType: 'SR Legacy' },
    { fdcId: 2, description: 'Milk, whole, 3.25% milkfat, with added vitamin D', dataType: 'Foundation' },
    { fdcId: 3, description: 'Milk, lowfat, fluid, 1% milkfat, with added vitamin A', dataType: 'SR Legacy' },
  ]

  it('picks the best token-overlap candidate and rejects wrong head nouns', () => {
    const match = pickBestMatch(milk, candidates)
    expect(match?.fdcId).toBe(2)
  })

  it('returns null when no candidate starts with an expected token', () => {
    const match = pickBestMatch(milk, [{ fdcId: 1, description: 'Crackers, milk', dataType: 'SR Legacy' }])
    expect(match).toBeNull()
  })

  it('returns null for empty candidates', () => {
    expect(pickBestMatch(milk, [])).toBeNull()
  })

  it('prefers Foundation over SR Legacy when overlap and precision are equal', () => {
    const match = pickBestMatch(milk, [
      { fdcId: 10, description: 'Milk, whole, 3.25% milkfat', dataType: 'SR Legacy' },
      { fdcId: 11, description: 'Milk, whole, 3.25% milkfat', dataType: 'Foundation' },
    ])
    expect(match?.fdcId).toBe(11)
  })

  it('uses fdcQuery tokens to disambiguate similar descriptions', () => {
    const cream = item({ id: 'heavy_cream', name: 'Heavy cream', synonyms: [], fdcQuery: 'cream fluid heavy whipping' })
    const match = pickBestMatch(cream, [
      { fdcId: 20, description: 'Cream, sour, cultured', dataType: 'SR Legacy' },
      { fdcId: 21, description: 'Cream, fluid, heavy whipping', dataType: 'SR Legacy' },
    ])
    expect(match?.fdcId).toBe(21)
  })
})

describe('FDC HTTP client', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('searchFdcFoods posts JSON with whole-food dataTypes and returns foods', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init })
      return new Response(
        JSON.stringify({ foods: [{ fdcId: 1, description: 'Milk, whole', dataType: 'Foundation' }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }) as typeof fetch

    const foods = await searchFdcFoods('milk whole', 'TEST_KEY', { pageSize: 3 })
    expect(foods).toHaveLength(1)
    expect(foods[0].fdcId).toBe(1)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toContain('/foods/search?api_key=TEST_KEY')
    expect(calls[0].init?.method).toBe('POST')
    const body = JSON.parse(String(calls[0].init?.body))
    expect(body).toEqual({
      query: 'milk whole',
      dataType: [...WHOLE_FOOD_DATA_TYPES],
      pageSize: 3,
    })
  })

  it('getFdcFood fetches detail by id and fetchNormalizedFood normalizes it', async () => {
    const calls: string[] = []
    globalThis.fetch = (async (input: string | URL | Request) => {
      calls.push(String(input))
      return new Response(
        JSON.stringify({
          fdcId: 170903,
          description: 'Yogurt, Greek, plain, lowfat',
          dataType: 'SR Legacy',
          foodNutrients: detailNutrients({ 1008: 73, 1003: 9.95, 1004: 1.92, 1005: 3.94, 1093: 34, 2000: 3.94 }),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }) as typeof fetch

    const detail = await getFdcFood(170903, 'TEST_KEY')
    expect(detail.description).toBe('Yogurt, Greek, plain, lowfat')
    expect(calls[0]).toContain('/food/170903?api_key=TEST_KEY')

    const normalized = await fetchNormalizedFood(170903, 'TEST_KEY')
    expect(normalized.per100g.energyKcal).toBe(73)
    expect(normalized.per100g.sodiumMg).toBe(34)
    expect(normalized.energySource).toBe('1008')
  })

  it('throws FdcError on HTTP errors without leaking the API key', async () => {
    globalThis.fetch = (async () =>
      new Response('invalid query', { status: 400 })) as typeof fetch

    await expect(searchFdcFoods('bad', 'SUPER_SECRET_KEY', { retries: 0 })).rejects.toMatchObject({
      name: 'FdcError',
      status: 400,
    })
    try {
      await searchFdcFoods('bad', 'SUPER_SECRET_KEY', { retries: 0 })
    } catch (error) {
      expect(error).toBeInstanceOf(FdcError)
      expect((error as Error).message).not.toContain('SUPER_SECRET_KEY')
      expect((error as Error).message).toContain('HTTP 400')
    }
  })

  it('does not retry non-retryable client errors', async () => {
    let calls = 0
    globalThis.fetch = (async () => {
      calls += 1
      return new Response('not found', { status: 404 })
    }) as typeof fetch

    await expect(getFdcFood(999, 'TEST_KEY')).rejects.toMatchObject({ status: 404 })
    expect(calls).toBe(1)
  })

  it('surfaces 429 rate limits without leaking the API key when retries are exhausted', async () => {
    let calls = 0
    globalThis.fetch = (async () => {
      calls += 1
      return new Response('rate limited', { status: 429 })
    }) as typeof fetch

    await expect(
      searchFdcFoods('milk', 'SUPER_SECRET_KEY', { retries: 0 }),
    ).rejects.toMatchObject({ name: 'FdcError', status: 429 })
    expect(calls).toBe(1)
    try {
      await searchFdcFoods('milk', 'SUPER_SECRET_KEY', { retries: 0 })
    } catch (error) {
      expect((error as Error).message).not.toContain('SUPER_SECRET_KEY')
    }
  })
})
