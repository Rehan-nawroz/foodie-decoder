import type {
  AllergenTag,
  EnergySource,
  NormalizedFood,
  NutrientValues,
  Unit,
} from './types'

export const EXTRACT_TYPES = ['url', 'text', 'dish', 'image'] as const

export type ExtractType = (typeof EXTRACT_TYPES)[number]

export interface ExtractRequest {
  type: ExtractType
  url?: string
  text?: string
  dishName?: string
  imageBase64?: string
  imageMime?: string
}

export interface ExtractedIngredient {
  raw: string
  name: string
  qty: number | null
  unit: Unit
  confidence: number
  note?: string
}

export interface ExtractedRecipe {
  dish_name: string
  servings: number
  ingredients: ExtractedIngredient[]
  uncertainties: string[]
  estimated?: boolean
}

export type ExtractMethod = 'llm' | 'parser' | 'ocr' | 'ocr+llm' | 'ocr+parser' | 'demo-cache'

export interface ExtractMeta {
  source: ExtractType
  extractedBy: ExtractMethod
  confidenceAvg: number
  warnings: string[]
  platform?: string
  title?: string
  ocrConfidence?: number
  cached?: boolean
}

export interface ExtractSuccess {
  recipe: ExtractedRecipe
  meta: ExtractMeta
}

export interface ExtractLabelResponse {
  labelText: string
  suggested: 'barcode'
  meta: ExtractMeta
}

export interface ApiErrorDetail {
  code: string
  message: string
  fallback?: 'paste' | 'manual'
  partialText?: string
}

export interface ApiErrorBody {
  error: ApiErrorDetail
}

export interface OffProduct {
  barcode: string
  productName: string
  brands?: string
  allergens: AllergenTag[]
  traces: AllergenTag[]
  allergensUnknown: boolean
  per100g: NutrientValues
  nutriscore?: string | null
  nova?: number | null
  servingSizeText?: string | null
  quantityText?: string | null
  ingredientsText?: string | null
  fetchedAt: string
}

export interface ProductFoundResponse {
  found: true
  product: OffProduct
}

export interface ProductNotFoundResponse {
  found: false
  reason: 'not_found'
}

export type ProductResponse = ProductFoundResponse | ProductNotFoundResponse

export interface ResolveMatchDetail {
  fdcId: number
  description: string
  dataType: NormalizedFood['dataType']
  per100g: NutrientValues
  energySource: EnergySource
}

export interface ResolveResult {
  name: string
  match: ResolveMatchDetail | null
  confidence: number
  cached: boolean
}

export interface ResolveResponse {
  results: ResolveResult[]
}

export interface ResolveRequest {
  names: string[]
}
