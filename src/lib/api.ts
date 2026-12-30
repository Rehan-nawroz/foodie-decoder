import type {
  ApiErrorBody,
  ExtractLabelResponse,
  ExtractRequest,
  ExtractSuccess,
  ExtractedRecipe,
  OffProduct,
  ProductResponse,
  ResolveResponse,
  ResolveResult,
} from '../../shared/api'
import type {
  CatalogItem,
  NormalizedFood,
  OverrideEntry,
  Recipe,
  RecipeIngredient,
} from '../../shared/types'

export class ApiError extends Error {
  code: string
  status: number
  fallback?: 'paste' | 'manual'
  partialText?: string

  constructor(
    code: string,
    message: string,
    status: number,
    fallback?: 'paste' | 'manual',
    partialText?: string,
  ) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.fallback = fallback
    this.partialText = partialText
  }
}

async function postJson<T>(path: string, body: unknown, timeoutMs: number): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  let response: Response
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
  } catch (error) {
    const aborted = error instanceof Error && error.name === 'AbortError'
    throw new ApiError(
      aborted ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR',
      aborted
        ? 'That took too long. Paste the recipe text instead.'
        : "Couldn't reach the local server. Paste the recipe text instead.",
      0,
      'paste',
    )
  } finally {
    clearTimeout(timer)
  }

  let data: unknown = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    const detail = (data as ApiErrorBody | null)?.error
    throw new ApiError(
      detail?.code ?? 'REQUEST_FAILED',
      detail?.message ?? "That didn't work. Paste the recipe text instead.",
      response.status,
      detail?.fallback ?? 'paste',
      detail?.partialText,
    )
  }
  return data as T
}

export async function extractRecipeApi(
  request: ExtractRequest,
  timeoutMs = request.type === 'url' ? 60_000 : 45_000,
): Promise<ExtractSuccess | ExtractLabelResponse> {
  return postJson('/api/extract', request, timeoutMs)
}

export function isLabelResponse(
  result: ExtractSuccess | ExtractLabelResponse,
): result is ExtractLabelResponse {
  return 'labelText' in result
}

export async function lookupProductApi(barcode: string): Promise<ProductResponse> {
  return postJson('/api/product', { barcode }, 20_000)
}

export async function resolveNamesApi(names: string[]): Promise<ResolveResponse> {
  return postJson('/api/resolve', { names }, 30_000)
}

export function mapExtractedRecipeToRecipe(
  recipe: ExtractedRecipe,
  source: Recipe['source'],
  fallbackDish = 'Untitled recipe',
): Recipe {
  const ingredients: RecipeIngredient[] = recipe.ingredients.map((item, index) => ({
    id: `ing-${index + 1}`,
    raw: item.raw || item.name,
    name: item.name,
    qty: item.qty,
    unit: item.unit,
    confidence: item.confidence,
    ...(item.note ? { note: item.note } : {}),
  }))
  return {
    dishName: recipe.dish_name.trim() || fallbackDish,
    servings: Number.isFinite(recipe.servings) && recipe.servings >= 1 ? recipe.servings : 1,
    ingredients,
    uncertainties: [...recipe.uncertainties],
    estimated: recipe.estimated === true,
    source,
  }
}

export const OFF_CATALOG_PREFIX = 'off-'
export const FDC_CATALOG_PREFIX = 'fdc-'

export function packagedCatalogId(barcode: string): string {
  return `${OFF_CATALOG_PREFIX}${barcode}`
}

export function packagedProductToCatalogItem(product: OffProduct): CatalogItem {
  return {
    id: packagedCatalogId(product.barcode),
    name: product.productName,
    synonyms: [],
    allergens: [...product.allergens],
    ...(product.traces.length > 0 ? { mayContain: [...product.traces] } : {}),
    allergensUnknown: product.allergensUnknown,
    origin: 'off',
    notes: `Open Food Facts barcode ${product.barcode}${product.brands ? ` · ${product.brands}` : ''}`,
  }
}

export function packagedProductToOverride(product: OffProduct): OverrideEntry {
  return {
    per100g: { ...product.per100g },
    source: 'Open Food Facts contributors',
    note: `Packaged product barcode ${product.barcode}${product.brands ? ` (${product.brands})` : ''} — check the label.`,
  }
}

export function packagedProductToRecipe(product: OffProduct): Recipe {
  const name = product.productName || 'Packaged product'
  const ingredients: RecipeIngredient[] = [
    {
      id: 'ing-1',
      raw: `100 g ${name}`,
      name,
      qty: 100,
      unit: 'g',
      confidence: 1,
      catalogId: packagedCatalogId(product.barcode),
      source: 'packaged',
      note: `Open Food Facts barcode ${product.barcode}`,
    },
  ]
  const uncertainties = ['Packaged product from Open Food Facts — check the label.']
  if (product.allergensUnknown) {
    uncertainties.push(
      'Open Food Facts has no allergen tags for this product — treat as may contain; check the label.',
    )
  }
  return {
    dishName: name,
    servings: 1,
    ingredients,
    uncertainties,
    estimated: false,
    source: 'barcode',
  }
}

export function resolveResultToCatalogItem(result: ResolveResult): CatalogItem | null {
  if (!result.match) return null
  const name = result.name.trim()
  if (!name) return null
  return {
    id: `${FDC_CATALOG_PREFIX}${result.match.fdcId}`,
    name,
    synonyms: [name, result.match.description],
    allergens: [],
    allergensUnknown: true,
    origin: 'fdc',
    fdcId: result.match.fdcId,
    notes: `USDA FoodData Central: ${result.match.description}`,
  }
}

export function resolveResultToFood(result: ResolveResult): NormalizedFood | null {
  if (!result.match) return null
  return {
    fdcId: result.match.fdcId,
    description: result.match.description,
    dataType: result.match.dataType,
    per100g: { ...result.match.per100g },
    energySource: result.match.energySource,
    portions: [],
    fetchedAt: new Date().toISOString(),
  }
}
