import { useCallback, useMemo, useState } from 'react'
import type { OffProduct, ResolveResult } from '../../shared/api'
import type {
  AnalysisResult,
  CatalogItem,
  Household,
  NormalizedFood,
  OverrideEntry,
  Recipe,
  RecipeIngredient,
  SwapSuggestion,
} from '../../shared/types'
import { normalizeName } from '../../shared/catalog'
import { loadDefaultData } from '../../shared/data'
import { analyzeRecipe, validateRecipe } from '../../shared/engine'
import {
  packagedProductToCatalogItem,
  packagedProductToOverride,
  packagedProductToRecipe,
  resolveResultToCatalogItem,
  resolveResultToFood,
} from './api'
import { demoHousehold } from './demo'
import { validateHouseholdProfile } from './household'
import {
  applySwap as applySwapToRecipe,
  validateDraft,
  withIngredientIds,
} from './recipe'
import { defaultHousehold, loadHouseholdState, saveHousehold } from './storage'

export type Step = 'household' | 'input' | 'review' | 'verdict' | 'swaps'

export const STEPS: Step[] = ['household', 'input', 'review', 'verdict', 'swaps']

export interface AppliedSwapRecord {
  ruleId: string
  label: string
  ingredientId: string
  before: RecipeIngredient
  after: RecipeIngredient
}

export interface AppStore {
  data: ReturnType<typeof loadDefaultData>
  step: Step
  goTo: (step: Step) => void
  canNavigate: (step: Step) => boolean
  household: Household
  updateHousehold: (household: Household) => void
  loadDemoHousehold: () => void
  storageNotice: string | null
  dismissNotice: () => void
  recipe: Recipe | null
  startRecipe: (recipe: Recipe) => void
  startPackagedProduct: (product: OffProduct) => void
  applyOnlineMatches: (results: ResolveResult[]) => number
  updateRecipe: (recipe: Recipe) => void
  analysis: AnalysisResult | null
  appliedSwaps: AppliedSwapRecord[]
  analyze: () => boolean
  applySwap: (suggestion: SwapSuggestion) => void
  undoLastSwap: () => void
  startOver: () => void
}

export function useAppStore(): AppStore {
  const data = useMemo(() => loadDefaultData(), [])
  const [initial] = useState(() => loadHouseholdState())
  const [household, setHousehold] = useState<Household>(
    () => initial.household ?? defaultHousehold(),
  )
  const [storageNotice, setStorageNotice] = useState<string | null>(() =>
    initial.status === 'corrupt' ? "Saved household couldn't be read — starting fresh." : null,
  )
  const [step, setStep] = useState<Step>('household')
  const [recipe, setRecipe] = useState<Recipe | null>(null)
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null)
  const [appliedSwaps, setAppliedSwaps] = useState<AppliedSwapRecord[]>([])
  const [extraCatalog, setExtraCatalog] = useState<CatalogItem[]>([])
  const [extraOverrides, setExtraOverrides] = useState<Record<string, OverrideEntry>>({})
  const [extraFdcCache, setExtraFdcCache] = useState<Record<string, NormalizedFood>>({})

  const engineData = useMemo(
    () => ({
      catalog: [...data.catalog, ...extraCatalog],
      fdcCache: { ...data.fdcCache, ...extraFdcCache },
      overrides: { ...data.overrides, ...extraOverrides },
      prices: data.prices,
      swaps: data.swaps,
    }),
    [data, extraCatalog, extraOverrides, extraFdcCache],
  )

  const runEngine = useCallback(
    (targetRecipe: Recipe, targetHousehold: Household): AnalysisResult =>
      analyzeRecipe({
        recipe: targetRecipe,
        household: targetHousehold,
        catalog: engineData.catalog,
        fdcCache: engineData.fdcCache,
        overrides: engineData.overrides,
        prices: engineData.prices,
        swaps: engineData.swaps,
      }),
    [engineData],
  )

  const updateHousehold = useCallback((next: Household) => {
    setHousehold(next)
    const saved = saveHousehold(next)
    setStorageNotice(
      saved ? null : "Couldn't save to this browser's storage — changes stay in this tab only.",
    )
  }, [])

  const loadDemoHousehold = useCallback(() => {
    const demo = demoHousehold()
    setHousehold(demo)
    const saved = saveHousehold(demo)
    setStorageNotice(
      saved ? null : "Couldn't save to this browser's storage — changes stay in this tab only.",
    )
  }, [])

  const dismissNotice = useCallback(() => setStorageNotice(null), [])

  const clearRuntimeData = useCallback(() => {
    setExtraCatalog([])
    setExtraOverrides({})
    setExtraFdcCache({})
  }, [])

  const startRecipe = useCallback(
    (next: Recipe) => {
      clearRuntimeData()
      setRecipe(withIngredientIds(next))
      setAnalysis(null)
      setAppliedSwaps([])
      setStep('review')
    },
    [clearRuntimeData],
  )

  const startPackagedProduct = useCallback((product: OffProduct) => {
    const catalogItem = packagedProductToCatalogItem(product)
    const override = packagedProductToOverride(product)
    setExtraCatalog((prev) => [...prev.filter((item) => item.id !== catalogItem.id), catalogItem])
    setExtraOverrides((prev) => ({ ...prev, [catalogItem.id]: override }))
    setRecipe(withIngredientIds(packagedProductToRecipe(product)))
    setAnalysis(null)
    setAppliedSwaps([])
    setStep('review')
  }, [])

  const applyOnlineMatches = useCallback((results: ResolveResult[]): number => {
    const items: CatalogItem[] = []
    const foods: Record<string, NormalizedFood> = {}
    const catalogIdByName = new Map<string, string>()
    for (const result of results) {
      const item = resolveResultToCatalogItem(result)
      const food = resolveResultToFood(result)
      if (!item || !food) continue
      items.push(item)
      foods[String(food.fdcId)] = food
      catalogIdByName.set(normalizeName(result.name), item.id)
    }
    if (items.length === 0) return 0
    setExtraCatalog((prev) => {
      const ids = new Set(items.map((item) => item.id))
      return [...prev.filter((item) => !ids.has(item.id)), ...items]
    })
    setExtraFdcCache((prev) => ({ ...prev, ...foods }))
    let updatedCount = 0
    setRecipe((prev) => {
      if (!prev) return prev
      const ingredients = prev.ingredients.map((ingredient) => {
        if (ingredient.catalogId || ingredient.unresolved === true) return ingredient
        const matchId = catalogIdByName.get(normalizeName(ingredient.name))
        if (!matchId) return ingredient
        updatedCount += 1
        return { ...ingredient, catalogId: matchId }
      })
      return updatedCount > 0 ? { ...prev, ingredients } : prev
    })
    return items.length
  }, [])

  const updateRecipe = useCallback((next: Recipe) => {
    setRecipe(withIngredientIds(next))
    setAnalysis(null)
    setAppliedSwaps([])
  }, [])

  const analyze = useCallback((): boolean => {
    if (!recipe) return false
    const errors = [
      ...new Set([
        ...validateRecipe(recipe),
        ...validateDraft(recipe).errors,
        ...validateHouseholdProfile(household),
      ]),
    ]
    if (errors.length > 0) return false
    const result = runEngine(recipe, household)
    setAnalysis(result)
    setAppliedSwaps([])
    setStep('verdict')
    return true
  }, [recipe, household, runEngine])

  const applySwap = useCallback(
    (suggestion: SwapSuggestion) => {
      if (!recipe || !analysis || !suggestion.ingredientId) return
      const before = recipe.ingredients.find((ing) => ing.id === suggestion.ingredientId)
      if (!before) return
      const updatedRecipe = applySwapToRecipe(recipe, suggestion)
      const after = updatedRecipe.ingredients.find((ing) => ing.id === before.id)
      if (!after) return
      const updatedAnalysis = runEngine(updatedRecipe, household)
      setRecipe(updatedRecipe)
      setAnalysis(updatedAnalysis)
      setAppliedSwaps((prev) => [
        ...prev,
        {
          ruleId: suggestion.ruleId,
          label: suggestion.label,
          ingredientId: before.id as string,
          before: { ...before },
          after: { ...after },
        },
      ])
    },
    [recipe, analysis, household, runEngine],
  )

  const undoLastSwap = useCallback(() => {
    if (!recipe || appliedSwaps.length === 0) return
    const last = appliedSwaps[appliedSwaps.length - 1]
    const restored: Recipe = {
      ...recipe,
      ingredients: recipe.ingredients.map((ing) =>
        ing.id === last.ingredientId ? last.before : ing,
      ),
    }
    const restoredAnalysis = runEngine(restored, household)
    setRecipe(restored)
    setAnalysis(restoredAnalysis)
    setAppliedSwaps((prev) => prev.slice(0, -1))
  }, [recipe, appliedSwaps, household, runEngine])

  const startOver = useCallback(() => {
    clearRuntimeData()
    setRecipe(null)
    setAnalysis(null)
    setAppliedSwaps([])
    setStep('input')
  }, [clearRuntimeData])

  const canNavigate = useCallback(
    (target: Step): boolean => {
      if (target === 'household') return true
      if (validateHouseholdProfile(household).length > 0) return false
      if (target === 'input') return true
      if (!recipe) return false
      if (target === 'review') return true
      return analysis !== null
    },
    [household, recipe, analysis],
  )

  const goTo = useCallback(
    (target: Step) => {
      if (canNavigate(target)) setStep(target)
    },
    [canNavigate],
  )

  return {
    data: engineData,
    step,
    goTo,
    canNavigate,
    household,
    updateHousehold,
    loadDemoHousehold,
    storageNotice,
    dismissNotice,
    recipe,
    startRecipe,
    startPackagedProduct,
    applyOnlineMatches,
    updateRecipe,
    analysis,
    appliedSwaps,
    analyze,
    applySwap,
    undoLastSwap,
    startOver,
  }
}
