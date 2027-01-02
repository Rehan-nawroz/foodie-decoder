import { describe, expect, it } from 'vitest'
import { createApp, type AppOptions } from '../server/app'
import { JsonCache } from '../server/services/cache'
import type { ExtractDeps } from '../server/services/extract'
import type { OffDeps } from '../server/services/off'
import type { ResolveDeps } from '../server/services/resolve'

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

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function mockFetch(handler: (call: number, url: string) => Promise<Response>) {
  const calls: string[] = []
  const fetchImpl = (async (input: RequestInfo | URL) => {
    const url = String(input)
    calls.push(url)
    return handler(calls.length, url)
  }) as typeof fetch
  return { fetchImpl, calls }
}

function extractDeps(overrides: ExtractDeps = {}): ExtractDeps {
  return {
    cache: new JsonCache({ filePath: null }),
    llmConfig: null,
    llmRetryDelayMs: 0,
    ...overrides,
  }
}

function offDeps(overrides: OffDeps = {}): OffDeps {
  return {
    cache: new JsonCache({ filePath: null }),
    baseUrl: 'https://world.openfoodfacts.org',
    userAgent: 'FoodieDecoder/1.0 (test@example.com)',
    retryDelayMs: 0,
    ...overrides,
  }
}

function makeApp(options: AppOptions = {}) {
  return createApp({
    extractDeps: extractDeps(),
    rateLimit: false,
    ...options,
  })
}

async function post(
  app: ReturnType<typeof createApp>,
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
) {
  return app.request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

describe('API basics', () => {
  it('keeps health, meta, and JSON 404 responses intact', async () => {
    const app = makeApp()
    const health = await app.request('/api/health')
    expect(health.status).toBe(200)
    expect((await health.json()) as { ok: boolean }).toMatchObject({ ok: true })

    const meta = await app.request('/api/meta')
    const metaBody = (await meta.json()) as {
      disclaimer: string
      attribution: { fdc: string; off: string }
    }
    expect(metaBody.attribution.fdc).toContain('FoodData Central')
    expect(metaBody.attribution.off).toContain('Open Food Facts')

    const missing = await app.request('/api/nope')
    expect(missing.status).toBe(404)
    expect(((await missing.json()) as { error: { code: string } }).error.code).toBe('NOT_FOUND')
  })
})

describe('POST /api/extract', () => {
  it('extracts pasted recipe text with the deterministic parser', async () => {
    const app = makeApp()
    const res = await post(app, '/api/extract', {
      type: 'text',
      text: 'Chicken Tikka Masala\nServes 4\n2 tbsp butter\n1 cup milk\n1 tsp salt',
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      recipe: { dish_name: string; servings: number; ingredients: unknown[] }
      meta: { source: string; extractedBy: string; confidenceAvg: number; warnings: string[] }
    }
    expect(body.recipe.dish_name).toBe('Chicken Tikka Masala')
    expect(body.recipe.servings).toBe(4)
    expect(body.recipe.ingredients).toHaveLength(3)
    expect(body.meta.source).toBe('text')
    expect(body.meta.extractedBy).toBe('parser')
    expect(body.meta.warnings).toEqual([])
  })

  it('rejects malformed JSON and invalid request bodies with the error envelope', async () => {
    const app = makeApp()

    const badJson = await post(app, '/api/extract', '{not json')
    expect(badJson.status).toBe(400)
    expect(await badJson.json()).toMatchObject({
      error: { code: 'INVALID_INPUT', fallback: 'paste' },
    })

    const emptyBody = await post(app, '/api/extract', '')
    expect(emptyBody.status).toBe(400)
    expect(((await emptyBody.json()) as { error: { code: string } }).error.code).toBe(
      'INVALID_INPUT',
    )

    const badType = await post(app, '/api/extract', { type: 'video' })
    expect(badType.status).toBe(400)
    expect(await badType.json()).toMatchObject({
      error: { code: 'INVALID_INPUT', fallback: 'paste' },
    })
  })

  it('maps extraction errors to their status and fallback details', async () => {
    const app = makeApp({
      extractDeps: extractDeps({
        llmConfig: null,
        findDemoFn: () => null,
      }),
    })
    const res = await post(app, '/api/extract', { type: 'dish', dishName: 'Unknown Dish' })
    expect(res.status).toBe(422)
    const body = (await res.json()) as {
      error: { code: string; message: string; fallback: string; partialText?: string }
    }
    expect(body.error.code).toBe('EXTRACTION_FAILED')
    expect(body.error.fallback).toBe('paste')
    expect(body.error.message).toContain('Paste the recipe text instead')
    expect(body.error.partialText).toBeUndefined()

    const badUrl = await post(app, '/api/extract', {
      type: 'url',
      url: 'https://example.com/not-allowed',
    })
    expect(badUrl.status).toBe(400)
    expect(((await badUrl.json()) as { error: { code: string } }).error.code).toBe('INVALID_URL')
  })

  it('never leaks internal error details in a 500 response', async () => {
    const app = makeApp({
      extractDeps: extractDeps({
        llmConfig: null,
        findDemoFn: () => {
          throw new Error('secret internal stack detail')
        },
      }),
    })
    const res = await post(app, '/api/extract', { type: 'dish', dishName: 'Explode' })
    expect(res.status).toBe(500)
    const raw = await res.text()
    expect(raw).not.toContain('secret internal stack detail')
    const body = JSON.parse(raw) as { error: { code: string; fallback: string } }
    expect(body.error.code).toBe('INTERNAL_ERROR')
    expect(body.error.fallback).toBe('paste')
  })
})

describe('POST /api/product and GET /api/product/:barcode', () => {
  it('returns a normalized packaged product and caches repeat lookups', async () => {
    const fetchMock = mockFetch(async () => jsonResponse(SAMPLE_PRODUCT))
    const deps = offDeps({ fetchImpl: fetchMock.fetchImpl })
    const app = makeApp({ offDeps: deps })

    const res = await post(app, '/api/product', { barcode: '3017620422003' })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      found: boolean
      product: {
        productName: string
        allergens: string[]
        traces: string[]
        allergensUnknown: boolean
        per100g: { sodiumMg: number; energyKcal: number }
      }
    }
    expect(body.found).toBe(true)
    expect(body.product.productName).toBe('Nutella')
    expect(body.product.allergens).toEqual(['milk', 'treenut', 'soy'])
    expect(body.product.traces).toEqual(['peanut'])
    expect(body.product.allergensUnknown).toBe(false)
    expect(body.product.per100g.sodiumMg).toBeCloseTo(42.8, 3)
    expect(body.product.per100g.energyKcal).toBe(539)
    expect(fetchMock.calls[0]).toContain('https://world.openfoodfacts.org/api/v3/product/3017620422003')

    const again = await app.request('/api/product/3017620422003')
    expect(again.status).toBe(200)
    expect(((await again.json()) as { found: boolean }).found).toBe(true)
    expect(fetchMock.calls).toHaveLength(1)
  })

  it('returns found:false for unknown barcodes', async () => {
    const fetchMock = mockFetch(async () => jsonResponse({}, 404))
    const app = makeApp({ offDeps: offDeps({ fetchImpl: fetchMock.fetchImpl }) })
    const res = await post(app, '/api/product', { barcode: '9999999999999' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ found: false, reason: 'not_found' })
  })

  it('validates barcodes on both routes', async () => {
    const app = makeApp()
    for (const res of [
      await post(app, '/api/product', { barcode: 'abc' }),
      await post(app, '/api/product', {}),
      await post(app, '/api/product', { barcode: '1234' }),
      await app.request('/api/product/abc'),
    ]) {
      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({
        error: { code: 'INVALID_BARCODE', fallback: 'manual' },
      })
    }
  })

  it('maps OFF outages and timeouts to 502 with a manual fallback', async () => {
    const down = mockFetch(async () => jsonResponse({}, 503))
    const appDown = makeApp({ offDeps: offDeps({ fetchImpl: down.fetchImpl }) })
    const unavailable = await post(appDown, '/api/product', { barcode: '3017620422003' })
    expect(unavailable.status).toBe(502)
    expect(await unavailable.json()).toMatchObject({
      error: { code: 'OFF_UNAVAILABLE', fallback: 'manual' },
    })

    const timeoutFetch = (async () => {
      const error = new Error('aborted')
      error.name = 'AbortError'
      throw error
    }) as typeof fetch
    const appTimeout = makeApp({ offDeps: offDeps({ fetchImpl: timeoutFetch }) })
    const timedOut = await post(appTimeout, '/api/product', { barcode: '3017620422003' })
    expect(timedOut.status).toBe(502)
    expect(await timedOut.json()).toMatchObject({
      error: { code: 'OFF_TIMEOUT', fallback: 'manual' },
    })
  })
})

describe('POST /api/resolve', () => {
  const catalog = [
    {
      id: 'chicken-breast',
      name: 'Chicken Breast',
      synonyms: ['chicken breast'],
      allergens: [],
      fdcId: 171077,
    },
  ]
  const fdcCache = {
    '171077': {
      fdcId: 171077,
      description: 'Chicken, broiler or fryers, breast, skinless, boneless, meat only, raw',
      dataType: 'SR Legacy' as const,
      per100g: {
        energyKcal: 120,
        proteinG: 22.5,
        fatG: 2.6,
        saturatedFatG: 0.6,
        carbsG: 0,
        fiberG: 0,
        sodiumMg: 45,
        totalSugarsG: 0,
        addedSugarsG: 0,
      },
      energySource: '1008' as const,
      portions: [],
      fetchedAt: '2026-12-30T00:00:00.000Z',
    },
  }

  function resolveApp() {
    const deps: ResolveDeps = {
      catalog,
      fdcCache,
      cache: new JsonCache({ filePath: null }),
      apiKey: '',
    }
    return makeApp({ resolveDeps: deps })
  }

  it('matches catalog items with cached FDC data and dedupes names', async () => {
    const app = resolveApp()
    const res = await post(app, '/api/resolve', {
      names: ['  Chicken   Breast  ', 'chicken breast', 'Chicken Breast'],
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      results: {
        name: string
        confidence: number
        cached: boolean
        match: { fdcId: number; description: string } | null
      }[]
    }
    expect(body.results).toHaveLength(1)
    expect(body.results[0].name).toBe('Chicken Breast')
    expect(body.results[0].match?.fdcId).toBe(171077)
    expect(body.results[0].cached).toBe(true)
    expect(body.results[0].confidence).toBe(0.95)
  })

  it('returns a null match for unknown names without an FDC key', async () => {
    const app = resolveApp()
    const res = await post(app, '/api/resolve', { names: ['mystery spice blend xyz'] })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      results: [{ name: 'mystery spice blend xyz', match: null, confidence: 0, cached: false }],
    })
  })

  it('returns a null match (UNKNOWN) when FDC rate-limits or errors', async () => {
    const deps: ResolveDeps = {
      catalog,
      fdcCache,
      cache: new JsonCache({ filePath: null }),
      apiKey: 'test-key',
      searchFdc: async () => {
        throw Object.assign(new Error('FDC request failed with HTTP 429'), { status: 429 })
      },
    }
    const app = makeApp({ resolveDeps: deps })
    const res = await post(app, '/api/resolve', { names: ['mystery ingredient'] })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      results: [{ name: 'mystery ingredient', match: null, confidence: 0, cached: false }],
    })
  })

  it('validates the names payload', async () => {
    const app = resolveApp()
    for (const body of [
      { names: [] },
      { names: 'chicken' },
      { names: ['x'.repeat(201)] },
      { names: Array.from({ length: 31 }, (_, index) => `item ${index}`) },
      {},
    ]) {
      const res = await post(app, '/api/resolve', body)
      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({
        error: { code: 'INVALID_INPUT', fallback: 'manual' },
      })
    }
  })
})

describe('rate limiting', () => {
  it('returns 429 with Retry-After after the per-IP limit and isolates IPs', async () => {
    const app = createApp({
      extractDeps: extractDeps(),
      rateLimit: { limit: 2, windowMs: 600_000 },
    })
    const body = { type: 'text', text: '2 tbsp butter\n1 cup milk' }
    const ipA = { 'x-forwarded-for': '203.0.113.5' }

    expect((await post(app, '/api/extract', body, ipA)).status).toBe(200)
    expect((await post(app, '/api/extract', body, ipA)).status).toBe(200)

    const limited = await post(app, '/api/extract', body, ipA)
    expect(limited.status).toBe(429)
    const retryAfter = limited.headers.get('Retry-After')
    expect(retryAfter).toBeTruthy()
    expect(Number(retryAfter)).toBeGreaterThan(0)
    expect(await limited.json()).toMatchObject({
      error: { code: 'RATE_LIMITED', fallback: 'paste' },
    })

    const otherIp = await post(app, '/api/extract', body, { 'x-forwarded-for': '203.0.113.6' })
    expect(otherIp.status).toBe(200)

    expect((await app.request('/api/health')).status).toBe(200)
    expect((await app.request('/api/meta')).status).toBe(200)
  })

  it('uses the first x-forwarded-for hop, falls back to x-real-ip, and shares the limit across routes', async () => {
    const app = createApp({
      extractDeps: extractDeps(),
      rateLimit: { limit: 1, windowMs: 600_000 },
    })
    const body = { type: 'text', text: '2 tbsp butter\n1 cup milk' }

    expect(
      (await post(app, '/api/extract', body, { 'x-forwarded-for': '198.51.100.1, 10.0.0.1' })).status,
    ).toBe(200)
    expect(
      (await post(app, '/api/extract', body, { 'x-forwarded-for': '198.51.100.2, 10.0.0.1' })).status,
    ).toBe(200)

    expect(
      (await post(app, '/api/extract', body, { 'x-real-ip': '198.51.100.3' })).status,
    ).toBe(200)
    const shared = await post(app, '/api/product', { barcode: '12345678' }, { 'x-real-ip': '198.51.100.3' })
    expect(shared.status).toBe(429)
    expect(((await shared.json()) as { error: { code: string } }).error.code).toBe('RATE_LIMITED')

    const resolveLimited = await post(
      app,
      '/api/resolve',
      { names: ['chicken'] },
      { 'x-forwarded-for': '198.51.100.1, 10.0.0.1' },
    )
    expect(resolveLimited.status).toBe(429)
  })
})
