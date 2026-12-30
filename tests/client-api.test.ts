import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ExtractSuccess, OffProduct, ResolveResult } from '../shared/api'
import {
  ApiError,
  extractRecipeApi,
  isLabelResponse,
  lookupProductApi,
  mapExtractedRecipeToRecipe,
  packagedCatalogId,
  packagedProductToCatalogItem,
  packagedProductToOverride,
  packagedProductToRecipe,
  resolveNamesApi,
  resolveResultToCatalogItem,
  resolveResultToFood,
} from '../src/lib/api'

const PRODUCT: OffProduct = {
  barcode: '3017620422003',
  productName: 'Nutella',
  brands: 'Ferrero',
  allergens: ['milk', 'treenut', 'soy'],
  traces: ['peanut'],
  allergensUnknown: false,
  per100g: {
    energyKcal: 539,
    proteinG: 6.3,
    fatG: 30.9,
    saturatedFatG: 10.6,
    carbsG: 57.5,
    fiberG: 0,
    sodiumMg: 42.8,
    totalSugarsG: 56.3,
    addedSugarsG: 52.13,
  },
  nutriscore: 'e',
  nova: 4,
  servingSizeText: '15 g',
  quantityText: '350 g',
  ingredientsText: 'Sugar, palm oil, hazelnuts, milk powder',
  fetchedAt: '2026-12-30T12:00:00.000Z',
}

const RESOLVE_RESULT: ResolveResult = {
  name: 'Chicken Breast',
  match: {
    fdcId: 171077,
    description: 'Chicken, broiler or fryers, breast, skinless, boneless, meat only, raw',
    dataType: 'SR Legacy',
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
    energySource: '1008',
  },
  confidence: 0.92,
  cached: false,
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('mapExtractedRecipeToRecipe', () => {
  it('maps extracted ingredients, assigns ids, and copies uncertainties', () => {
    const uncertainties = ['check quantities']
    const recipe = mapExtractedRecipeToRecipe(
      {
        dish_name: 'Butter Chicken',
        servings: 4,
        ingredients: [
          { raw: '2 tbsp butter', name: 'butter', qty: 2, unit: 'tbsp', confidence: 0.9, note: 'unsalted' },
          { raw: '1 cup cream', name: 'cream', qty: 1, unit: 'cup', confidence: 0.7 },
        ],
        uncertainties,
        estimated: true,
      },
      'dish',
    )
    expect(recipe).toEqual({
      dishName: 'Butter Chicken',
      servings: 4,
      estimated: true,
      source: 'dish',
      uncertainties: ['check quantities'],
      ingredients: [
        { id: 'ing-1', raw: '2 tbsp butter', name: 'butter', qty: 2, unit: 'tbsp', confidence: 0.9, note: 'unsalted' },
        { id: 'ing-2', raw: '1 cup cream', name: 'cream', qty: 1, unit: 'cup', confidence: 0.7 },
      ],
    })
    expect(recipe.uncertainties).not.toBe(uncertainties)
  })

  it('falls back to the fallback dish name and servings of 1', () => {
    const recipe = mapExtractedRecipeToRecipe(
      { dish_name: '  ', servings: 0, ingredients: [], uncertainties: [] },
      'image',
      'Recipe from image',
    )
    expect(recipe.dishName).toBe('Recipe from image')
    expect(recipe.servings).toBe(1)
    expect(recipe.estimated).toBe(false)
    expect(recipe.ingredients).toEqual([])
  })
})

describe('packaged product mappers', () => {
  it('builds a synthetic OFF catalog item', () => {
    const item = packagedProductToCatalogItem(PRODUCT)
    expect(item).toEqual({
      id: 'off-3017620422003',
      name: 'Nutella',
      synonyms: [],
      allergens: ['milk', 'treenut', 'soy'],
      mayContain: ['peanut'],
      allergensUnknown: false,
      origin: 'off',
      notes: 'Open Food Facts barcode 3017620422003 · Ferrero',
    })
    expect(packagedCatalogId('123')).toBe('off-123')
  })

  it('omits mayContain when there are no traces and keeps allergensUnknown', () => {
    const item = packagedProductToCatalogItem({
      ...PRODUCT,
      traces: [],
      allergens: [],
      allergensUnknown: true,
      brands: undefined,
    })
    expect(item.mayContain).toBeUndefined()
    expect(item.allergensUnknown).toBe(true)
    expect(item.notes).toBe('Open Food Facts barcode 3017620422003')
  })

  it('builds an override with the per-100g values', () => {
    const override = packagedProductToOverride(PRODUCT)
    expect(override.per100g).toEqual(PRODUCT.per100g)
    expect(override.per100g).not.toBe(PRODUCT.per100g)
    expect(override.source).toBe('Open Food Facts contributors')
    expect(override.note).toContain('3017620422003')
    expect(override.note).toContain('Ferrero')
  })

  it('builds a single-ingredient packaged recipe', () => {
    const recipe = packagedProductToRecipe(PRODUCT)
    expect(recipe.dishName).toBe('Nutella')
    expect(recipe.servings).toBe(1)
    expect(recipe.source).toBe('barcode')
    expect(recipe.estimated).toBe(false)
    expect(recipe.ingredients).toEqual([
      {
        id: 'ing-1',
        raw: '100 g Nutella',
        name: 'Nutella',
        qty: 100,
        unit: 'g',
        confidence: 1,
        catalogId: 'off-3017620422003',
        source: 'packaged',
        note: 'Open Food Facts barcode 3017620422003',
      },
    ])
    expect(recipe.uncertainties).toEqual(['Packaged product from Open Food Facts — check the label.'])
  })

  it('adds a missing-allergen uncertainty and name fallback when needed', () => {
    const recipe = packagedProductToRecipe({
      ...PRODUCT,
      productName: '',
      allergens: [],
      allergensUnknown: true,
    })
    expect(recipe.dishName).toBe('Packaged product')
    expect(recipe.ingredients[0].raw).toBe('100 g Packaged product')
    expect(recipe.uncertainties).toHaveLength(2)
    expect(recipe.uncertainties[1]).toContain('no allergen tags')
  })
})

describe('resolve result mappers', () => {
  it('maps an FDC match to a synthetic catalog item and food', () => {
    const item = resolveResultToCatalogItem(RESOLVE_RESULT)
    expect(item).toEqual({
      id: 'fdc-171077',
      name: 'Chicken Breast',
      synonyms: ['Chicken Breast', RESOLVE_RESULT.match!.description],
      allergens: [],
      allergensUnknown: true,
      origin: 'fdc',
      fdcId: 171077,
      notes: `USDA FoodData Central: ${RESOLVE_RESULT.match!.description}`,
    })

    const food = resolveResultToFood(RESOLVE_RESULT)
    expect(food).toMatchObject({
      fdcId: 171077,
      description: RESOLVE_RESULT.match!.description,
      dataType: 'SR Legacy',
      energySource: '1008',
      per100g: RESOLVE_RESULT.match!.per100g,
      portions: [],
    })
    expect(food?.per100g).not.toBe(RESOLVE_RESULT.match!.per100g)
    expect(Number.isNaN(Date.parse(food?.fetchedAt ?? ''))).toBe(false)
  })

  it('returns null when there is no match or the name is blank', () => {
    const unmatched: ResolveResult = { name: 'mystery', match: null, confidence: 0, cached: false }
    expect(resolveResultToCatalogItem(unmatched)).toBeNull()
    expect(resolveResultToFood(unmatched)).toBeNull()
    expect(resolveResultToCatalogItem({ ...RESOLVE_RESULT, name: '   ' })).toBeNull()
  })
})

describe('isLabelResponse', () => {
  it('distinguishes label responses from recipe responses', () => {
    expect(
      isLabelResponse({
        labelText: 'Nutrition Facts',
        suggested: 'barcode',
        meta: { source: 'image', extractedBy: 'ocr', confidenceAvg: 0.85, warnings: [] },
      }),
    ).toBe(true)
    const success: ExtractSuccess = {
      recipe: { dish_name: 'x', servings: 1, ingredients: [], uncertainties: [] },
      meta: { source: 'text', extractedBy: 'parser', confidenceAvg: 0, warnings: [] },
    }
    expect(isLabelResponse(success)).toBe(false)
  })
})

describe('client API calls', () => {
  it('posts JSON to /api/extract and returns the parsed response', async () => {
    const success: ExtractSuccess = {
      recipe: {
        dish_name: 'Soup',
        servings: 2,
        ingredients: [{ raw: '1 cup milk', name: 'milk', qty: 1, unit: 'cup', confidence: 0.9 }],
        uncertainties: [],
      },
      meta: { source: 'text', extractedBy: 'parser', confidenceAvg: 0.9, warnings: [] },
    }
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(success), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await extractRecipeApi({ type: 'text', text: '1 cup milk' })
    expect(result).toEqual(success)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/extract')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json')
    expect(JSON.parse(String(init.body))).toEqual({ type: 'text', text: '1 cup milk' })
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('posts barcode and names payloads to their routes', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ found: false, reason: 'not_found' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ results: [] }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    expect(await lookupProductApi('12345678')).toEqual({ found: false, reason: 'not_found' })
    expect(await resolveNamesApi(['milk', 'butter'])).toEqual({ results: [] })

    const first = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const second = fetchMock.mock.calls[1] as unknown as [string, RequestInit]
    expect(first[0]).toBe('/api/product')
    expect(JSON.parse(String(first[1].body))).toEqual({ barcode: '12345678' })
    expect(second[0]).toBe('/api/resolve')
    expect(JSON.parse(String(second[1].body))).toEqual({ names: ['milk', 'butter'] })
  })

  it('turns API error envelopes into ApiError with fallback and partialText', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 'EXTRACTION_FAILED',
              message: "Couldn't find a recipe in that link. Paste the recipe text instead.",
              fallback: 'paste',
              partialText: 'partial description',
            },
          }),
          { status: 422 },
        ),
      ),
    )
    const error = await extractRecipeApi({ type: 'url', url: 'https://youtu.be/x' }).catch(
      (caught: unknown) => caught,
    )
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      code: 'EXTRACTION_FAILED',
      status: 422,
      fallback: 'paste',
      partialText: 'partial description',
    })
    expect((error as ApiError).message).toContain('Paste the recipe text instead')
  })

  it('handles non-JSON error bodies and network failures', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>bad gateway</html>', { status: 502 })),
    )
    const badGateway = await lookupProductApi('12345678').catch((caught: unknown) => caught)
    expect(badGateway).toMatchObject({ code: 'REQUEST_FAILED', status: 502, fallback: 'paste' })

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    const offline = await resolveNamesApi(['milk']).catch((caught: unknown) => caught)
    expect(offline).toMatchObject({ code: 'NETWORK_ERROR', status: 0, fallback: 'paste' })
    expect((offline as ApiError).message).toContain('Paste the recipe text instead')
  })

  it('aborts slow requests and reports REQUEST_TIMEOUT', async () => {
    const fetchImpl = ((_url: RequestInfo | URL, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('aborted')
          error.name = 'AbortError'
          reject(error)
        })
      })) as typeof fetch
    vi.stubGlobal('fetch', fetchImpl)
    const error = await extractRecipeApi({ type: 'url', url: 'https://youtu.be/x' }, 10).catch(
      (caught: unknown) => caught,
    )
    expect(error).toMatchObject({ code: 'REQUEST_TIMEOUT', status: 0, fallback: 'paste' })
  })
})
