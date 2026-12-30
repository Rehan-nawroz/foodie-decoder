import { describe, expect, it } from 'vitest'
import { JsonCache } from '../server/services/cache'
import {
  OffError,
  fetchOffProduct,
  isValidBarcode,
  mapOffAllergenTags,
  mapOffTraceTags,
  normalizeOffProduct,
} from '../server/services/off'

const SAMPLE_PRODUCT = {
  code: '3017620422003',
  product: {
    code: '3017620422003',
    product_name: 'Nutella',
    brands: 'Ferrero',
    allergens_tags: ['en:milk', 'en:nuts', 'en:soybeans'],
    traces_tags: ['en:peanuts'],
    ingredients_text_en: 'Sugar, palm oil, hazelnuts, milk powder',
    nutriscore_grade: 'E',
    nova_group: 4,
    serving_size: '15 g',
    quantity: '350 g',
    nutriments: {
      'energy-kcal_100g': 539,
      proteins_100g: 6.3,
      fat_100g: 30.9,
      'saturated-fat_100g': 10.6,
      carbohydrates_100g: 57.5,
      fiber_100g: 0,
      sugars_100g: 56.3,
      'added-sugars_100g': 52.13,
      sodium_100g: 0.0428,
    },
  },
}

function mockFetch(handler: (call: number, url: string, init?: RequestInit) => Promise<Response>) {
  const calls: { url: string; init?: RequestInit }[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, init })
    return handler(calls.length, url, init)
  }) as typeof fetch
  return { fetchImpl, calls }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('OFF barcode and tag mapping', () => {
  it('validates barcode formats', () => {
    expect(isValidBarcode('3017620422003')).toBe(true)
    expect(isValidBarcode('009800800124')).toBe(true)
    expect(isValidBarcode('12345678')).toBe(true)
    expect(isValidBarcode('1234567')).toBe(false)
    expect(isValidBarcode('123456789012345')).toBe(false)
    expect(isValidBarcode('abc12345678')).toBe(false)
  })

  it('maps OFF allergen tags and marks missing tags as unknown', () => {
    expect(mapOffAllergenTags(['en:milk', 'en:nuts', 'en:soybeans'])).toEqual({
      allergens: ['milk', 'treenut', 'soy'],
      allergensUnknown: false,
    })
    expect(mapOffAllergenTags(['en:gluten'])).toEqual({
      allergens: ['gluten', 'wheat'],
      allergensUnknown: false,
    })
    expect(mapOffAllergenTags(['en:sesame-seeds', 'en:celery'])).toEqual({
      allergens: ['sesame', 'other'],
      allergensUnknown: false,
    })
    expect(mapOffAllergenTags([])).toEqual({ allergens: [], allergensUnknown: true })
    expect(mapOffAllergenTags(undefined)).toEqual({ allergens: [], allergensUnknown: true })
    expect(mapOffTraceTags(['en:peanuts', 'en:milk'])).toEqual(['peanut', 'milk'])
    expect(mapOffTraceTags(null)).toEqual([])
  })
})

describe('normalizeOffProduct', () => {
  it('normalizes a v3 product with sodium converted from grams to mg', () => {
    const product = normalizeOffProduct(SAMPLE_PRODUCT)
    expect(product).not.toBeNull()
    expect(product?.barcode).toBe('3017620422003')
    expect(product?.productName).toBe('Nutella')
    expect(product?.brands).toBe('Ferrero')
    expect(product?.allergens).toEqual(['milk', 'treenut', 'soy'])
    expect(product?.traces).toEqual(['peanut'])
    expect(product?.allergensUnknown).toBe(false)
    expect(product?.per100g).toEqual({
      energyKcal: 539,
      proteinG: 6.3,
      fatG: 30.9,
      saturatedFatG: 10.6,
      carbsG: 57.5,
      fiberG: 0,
      sodiumMg: 42.8,
      totalSugarsG: 56.3,
      addedSugarsG: 52.13,
    })
    expect(product?.nutriscore).toBe('e')
    expect(product?.nova).toBe(4)
    expect(product?.servingSizeText).toBe('15 g')
    expect(product?.quantityText).toBe('350 g')
    expect(Number.isNaN(Date.parse(product?.fetchedAt ?? ''))).toBe(false)
  })

  it('falls back to kJ energy, string numbers, and marks missing allergens unknown', () => {
    const product = normalizeOffProduct({
      code: '12345678',
      product: {
        code: '12345678',
        product_name_en: 'Oat drink',
        nutriments: {
          'energy-kj_100g': '418.4',
          proteins_100g: '1.2',
          sodium_100g: '0.05',
        },
      },
    })
    expect(product?.productName).toBe('Oat drink')
    expect(product?.per100g.energyKcal).toBeCloseTo(100, 3)
    expect(product?.per100g.proteinG).toBe(1.2)
    expect(product?.per100g.sodiumMg).toBe(50)
    expect(product?.per100g.addedSugarsG).toBeNull()
    expect(product?.allergensUnknown).toBe(true)
    expect(product?.allergens).toEqual([])
  })

  it('returns null when no product data exists', () => {
    expect(normalizeOffProduct(null)).toBeNull()
    expect(normalizeOffProduct({ status: 'failure' })).toBeNull()
  })
})

describe('fetchOffProduct', () => {
  it('fetches from the configured base URL, sends UA + staging Basic auth, and caches hits', async () => {
    const cache = new JsonCache({ filePath: null })
    const { fetchImpl, calls } = mockFetch(async () => jsonResponse(SAMPLE_PRODUCT))
    const first = await fetchOffProduct('3017620422003', {
      fetchImpl,
      cache,
      baseUrl: 'https://world.openfoodfacts.net',
      userAgent: 'FoodieDecoder/1.0 (test@example.com)',
    })
    expect(first.found).toBe(true)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toContain('/api/v3/product/3017620422003?fields=')
    expect(calls[0].url).toContain('allergens_tags')
    const headers = calls[0].init?.headers as Record<string, string>
    expect(headers['User-Agent']).toBe('FoodieDecoder/1.0 (test@example.com)')
    expect(headers.Authorization).toBe(`Basic ${Buffer.from('off:off').toString('base64')}`)

    const second = await fetchOffProduct('3017620422003', {
      fetchImpl,
      cache,
      baseUrl: 'https://world.openfoodfacts.net',
    })
    expect(second.found).toBe(true)
    expect(calls).toHaveLength(1)
  })

  it('does not send staging auth for the production host', async () => {
    const cache = new JsonCache({ filePath: null })
    const { fetchImpl, calls } = mockFetch(async () => jsonResponse(SAMPLE_PRODUCT))
    await fetchOffProduct('3017620422003', {
      fetchImpl,
      cache,
      baseUrl: 'https://world.openfoodfacts.org',
    })
    const headers = calls[0].init?.headers as Record<string, string>
    expect(headers.Authorization).toBeUndefined()
  })

  it('returns not found for 404 and v3 failure payloads', async () => {
    const cache = new JsonCache({ filePath: null })
    const notFound404 = mockFetch(async () => jsonResponse({}, 404))
    expect(
      await fetchOffProduct('9999999999999', { fetchImpl: notFound404.fetchImpl, cache }),
    ).toEqual({ found: false, reason: 'not_found' })

    const failurePayload = mockFetch(async () =>
      jsonResponse({ status: 'failure', errors: [{ code: 'product_not_found' }] }),
    )
    expect(
      await fetchOffProduct('9999999999999', { fetchImpl: failurePayload.fetchImpl, cache }),
    ).toEqual({ found: false, reason: 'not_found' })
  })

  it('retries 429/5xx once and succeeds, or throws OffError after repeated failures', async () => {
    const cache = new JsonCache({ filePath: null })
    const retryThenOk = mockFetch(async (call) =>
      call === 1 ? jsonResponse({}, 429) : jsonResponse(SAMPLE_PRODUCT),
    )
    const success = await fetchOffProduct('3017620422003', {
      fetchImpl: retryThenOk.fetchImpl,
      cache,
      retryDelayMs: 0,
    })
    expect(success.found).toBe(true)
    expect(retryThenOk.calls).toHaveLength(2)

    const alwaysFail = mockFetch(async () => jsonResponse({}, 503))
    await expect(
      fetchOffProduct('3017620422003', {
        fetchImpl: alwaysFail.fetchImpl,
        cache: new JsonCache({ filePath: null }),
        retryDelayMs: 0,
      }),
    ).rejects.toMatchObject({ code: 'OFF_UNAVAILABLE' })
    expect(alwaysFail.calls).toHaveLength(2)
  })

  it('maps network errors and timeouts to OffError and rejects invalid barcodes', async () => {
    const cache = new JsonCache({ filePath: null })
    const networkFail = (async () => {
      throw new Error('offline')
    }) as typeof fetch
    await expect(
      fetchOffProduct('3017620422003', { fetchImpl: networkFail, cache, retryDelayMs: 0 }),
    ).rejects.toMatchObject({ code: 'OFF_UNAVAILABLE' })

    const timeoutFail = (async () => {
      const error = new Error('aborted')
      error.name = 'AbortError'
      throw error
    }) as typeof fetch
    await expect(
      fetchOffProduct('3017620422003', { fetchImpl: timeoutFail, cache, retryDelayMs: 0 }),
    ).rejects.toMatchObject({ code: 'OFF_TIMEOUT' })

    await expect(fetchOffProduct('abc', { cache })).rejects.toMatchObject({
      code: 'OFF_INVALID_BARCODE',
    })
    await expect(fetchOffProduct('abc', { cache })).rejects.toBeInstanceOf(OffError)
  })
})
