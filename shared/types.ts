export const ALLERGEN_TAGS = [
  'milk',
  'egg',
  'peanut',
  'treenut',
  'wheat',
  'gluten',
  'soy',
  'fish',
  'crustacean',
  'mollusc',
  'sesame',
  'other',
] as const

export type AllergenTag = (typeof ALLERGEN_TAGS)[number]

export const CONDITIONS = ['diabetes', 'hypertension', 'lactose_intolerance'] as const

export type Condition = (typeof CONDITIONS)[number]

export const STATUSES = ['DANGER', 'CAUTION', 'UNKNOWN', 'OK'] as const

export type Status = (typeof STATUSES)[number]

export const UNITS = [
  'g',
  'kg',
  'ml',
  'l',
  'cup',
  'tbsp',
  'tsp',
  'piece',
  'clove',
  'slice',
  'can',
  'pinch',
  'splash',
  'to_taste',
  'unknown',
] as const

export type Unit = (typeof UNITS)[number]

export type LactoseTier = 'high' | 'low' | 'none'

export type EnergySource = '1008' | '2047' | '2048' | 'computed' | 'missing'

export type ResolutionSource = 'catalog' | 'override' | 'unresolved'

export type UnresolvedReason =
  | 'unmatched'
  | 'low_confidence'
  | 'missing_nutrition'
  | 'unconvertible_unit'
  | 'user_marked'

export type BudgetPreset = 'snap_person' | 'snap_household' | 'thrifty_family4' | 'custom'

export type RecipeSource = 'url' | 'image' | 'dish' | 'paste' | 'manual' | 'demo' | 'barcode'

export interface Member {
  id: string
  name: string
  age?: number
  allergies: AllergenTag[]
  conditions: Condition[]
}

export interface Household {
  members: Member[]
  weeklyBudgetUsd: number
  budgetPreset?: BudgetPreset
}

export interface CatalogItem {
  id: string
  name: string
  synonyms: string[]
  allergens: AllergenTag[]
  mayContain?: AllergenTag[]
  allergensUnknown?: boolean
  origin?: 'catalog' | 'off' | 'fdc'
  lactose?: LactoseTier
  lactose_g_per_100g?: number
  fdcId?: number
  fdcQuery?: string
  density?: Partial<Record<Unit, number>>
  priceKey?: string
  pantryStaple?: boolean
  notes?: string
}

export interface NutrientValues {
  energyKcal: number | null
  proteinG: number | null
  fatG: number | null
  saturatedFatG: number | null
  carbsG: number | null
  fiberG: number | null
  sodiumMg: number | null
  totalSugarsG: number | null
  addedSugarsG: number | null
}

export interface NormalizedFood {
  fdcId: number
  description: string
  dataType: 'Foundation' | 'SR Legacy' | 'Survey (FNDDS)' | 'Branded'
  per100g: NutrientValues
  energySource: EnergySource
  portions: { label: string; gramWeight: number }[]
  fetchedAt: string
  publishedDate?: string
}

export interface OverrideEntry {
  per100g: Partial<NutrientValues>
  source: string
  note?: string
}

export interface PriceEntry {
  key: string
  label: string
  unit: 'g' | 'ml' | 'each'
  priceUsd: number
  packageLabel?: string
  source: 'BLS-AP' | 'ERS' | 'estimate'
  asOf: string
  note?: string
}

export interface RecipeIngredient {
  id?: string
  raw: string
  name: string
  qty: number | null
  unit: Unit
  confidence: number
  catalogId?: string
  unresolved?: boolean
  confirmed?: boolean
  note?: string
  source?: 'recipe' | 'packaged'
}

export interface Recipe {
  dishName: string
  servings: number
  ingredients: RecipeIngredient[]
  uncertainties: string[]
  estimated?: boolean
  source?: RecipeSource
}

export interface ParsedIngredient {
  raw: string
  name: string
  qty: number | null
  unit: Unit
  confidence: number
  note?: string
  uncertainty?: string
}

export interface ResolvedIngredient extends RecipeIngredient {
  item: CatalogItem | null
  grams: number | null
  per100g: NutrientValues | null
  nutrients: NutrientValues | null
  allergens: AllergenTag[]
  traces: AllergenTag[]
  lactoseGPer100g: number | null
  lactoseG: number | null
  resolution: ResolutionSource
  resolutionNote?: string
  unresolved: boolean
  unresolvedReasons: UnresolvedReason[]
}

export interface PerServingNutrients {
  energyKcal: number
  proteinG: number
  fatG: number
  saturatedFatG: number
  carbsG: number
  fiberG: number
  sodiumMg: number
  totalSugarsG: number
  addedSugarsG: number
  addedSugarsEstimated: boolean
  carbChoices: number
  pctDv: {
    fat: number
    saturatedFat: number
    carbs: number
    fiber: number
    protein: number
    sodium: number
    addedSugars: number
  }
}

export type FlagKind =
  | 'allergy'
  | 'traces'
  | 'lactose'
  | 'diabetes'
  | 'hypertension'
  | 'unknown'

export interface Flag {
  ingredientId?: string
  ingredientName?: string
  allergen?: AllergenTag
  status: Status
  kind: FlagKind
  reason: string
  metric?: { label: string; value: number; unit: string; pctDv?: number }
}

export interface MemberVerdict {
  memberId: string
  memberName: string
  status: Status
  summary: string
  flags: Flag[]
}

export interface CostLineItem {
  ingredientId?: string
  name: string
  costUsd: number | null
  priced: boolean
  pantryStaple: boolean
  note?: string
}

export interface CostBreakdown {
  recipeUsd: number
  perServingUsd: number
  householdMealUsd: number
  pctWeeklyBudgetForHouseholdMeal: number
  mealsAffordablePerWeek: number
  pricedIngredientCount: number
  unpricedCount: number
  pantryStapleCount: number
  lineItems: CostLineItem[]
}

export interface SwapRule {
  id: string
  fromCatalogIds: string[]
  toCatalogId: string
  qtyFactor: number
  removes: string[]
  adds: AllergenTag[]
  suitableFor?: Condition[]
  notSuitableFor?: AllergenTag[]
  label: string
  note: string
  priority: number
}

export interface SwapSuggestion {
  ruleId: string
  ingredientId?: string
  ingredientName: string
  label: string
  note: string
  qtyFactor: number
  fromCatalogId: string
  toCatalogId: string
  toName: string
  removes: string[]
  adds: AllergenTag[]
  oldCostUsd: number | null
  newCostUsd: number | null
  costDeltaUsd: number | null
  status: 'recommended' | 'blocked'
  blockedReason?: string
}

export interface AnalysisResult {
  resolved: ResolvedIngredient[]
  perServing: PerServingNutrients
  recipeNutrients: {
    energyKcal: number
    proteinG: number
    fatG: number
    saturatedFatG: number
    carbsG: number
    fiberG: number
    sodiumMg: number
    totalSugarsG: number
    addedSugarsG: number
  }
  perMember: MemberVerdict[]
  unresolvedCount: number
  unresolvedNames: string[]
  cost: CostBreakdown
  swaps: SwapSuggestion[]
}

export interface AnalyzeInput {
  recipe: Recipe
  household: Household
  catalog: CatalogItem[]
  fdcCache: Record<string, NormalizedFood>
  overrides: Record<string, OverrideEntry>
  prices: PriceEntry[]
  swaps: SwapRule[]
}
