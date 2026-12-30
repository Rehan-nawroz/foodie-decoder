import type {
  AllergenTag,
  AnalysisResult,
  AnalyzeInput,
  Flag,
  Household,
  Member,
  MemberVerdict,
  NutrientValues,
  PerServingNutrients,
  Recipe,
  ResolvedIngredient,
  Status,
} from './types'
import { NEVER_SAFE_OK_COPY } from './constants'
import {
  EPSILON,
  HIGH_ADDED_SUGARS_G,
  HIGH_CARBS_G,
  HIGH_SODIUM_MG,
  THRESHOLDS,
} from './thresholds'
import { resolveRecipe } from './catalog'
import { computeCost } from './cost'
import { suggestSwaps } from './swaps'

const ALLERGEN_LABELS: Record<AllergenTag, string> = {
  milk: 'milk',
  egg: 'egg',
  peanut: 'peanut',
  treenut: 'tree nut',
  wheat: 'wheat',
  gluten: 'gluten',
  soy: 'soy',
  fish: 'fish',
  crustacean: 'crustacean shellfish',
  mollusc: 'mollusc shellfish',
  sesame: 'sesame',
  other: 'other allergen',
}

const STATUS_PRIORITY: Record<Status, number> = {
  DANGER: 3,
  UNKNOWN: 2,
  CAUTION: 1,
  OK: 0,
}

function article(label: string): string {
  return /^[aeiou]/i.test(label) ? 'an' : 'a'
}

function fmt(value: number, digits = 1): string {
  const rounded = Number(value.toFixed(digits))
  return rounded.toLocaleString('en-US', { maximumFractionDigits: digits })
}

function unique<T>(items: T[]): T[] {
  return Array.from(new Set(items))
}

export function validateRecipe(recipe: Recipe): string[] {
  const errors: string[] = []
  if (!recipe || typeof recipe !== 'object') return ['Recipe is missing.']
  if (!Number.isFinite(recipe.servings) || recipe.servings <= 0) {
    errors.push('Servings must be a number greater than 0.')
  }
  if (!Array.isArray(recipe.ingredients) || recipe.ingredients.length === 0) {
    errors.push('Add at least one ingredient.')
  } else {
    recipe.ingredients.forEach((ing, index) => {
      if (!ing.name || !ing.name.trim()) {
        errors.push(`Ingredient ${index + 1} needs a name.`)
      }
      if (ing.qty !== null && (!Number.isFinite(ing.qty) || ing.qty < 0)) {
        errors.push(`Ingredient ${index + 1} has an invalid quantity.`)
      }
    })
  }
  return errors
}

export function validateHousehold(household: Household): string[] {
  const errors: string[] = []
  if (!household || !Array.isArray(household.members) || household.members.length === 0) {
    errors.push('Add at least one household member.')
  }
  if (
    !household ||
    !Number.isFinite(household.weeklyBudgetUsd) ||
    household.weeklyBudgetUsd < 0
  ) {
    errors.push('Weekly budget must be a number of 0 or more.')
  }
  return errors
}

interface NutritionTotals {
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

function sumNutrients(resolved: ResolvedIngredient[]): {
  totals: NutritionTotals
  addedSugarsEstimated: boolean
} {
  const totals: NutritionTotals = {
    energyKcal: 0,
    proteinG: 0,
    fatG: 0,
    saturatedFatG: 0,
    carbsG: 0,
    fiberG: 0,
    sodiumMg: 0,
    totalSugarsG: 0,
    addedSugarsG: 0,
  }
  let addedSugarsEstimated = false

  for (const r of resolved) {
    const n: NutrientValues | null = r.nutrients
    if (!n) continue
    totals.energyKcal += n.energyKcal ?? 0
    totals.proteinG += n.proteinG ?? 0
    totals.fatG += n.fatG ?? 0
    totals.saturatedFatG += n.saturatedFatG ?? 0
    totals.carbsG += n.carbsG ?? 0
    totals.fiberG += n.fiberG ?? 0
    totals.sodiumMg += n.sodiumMg ?? 0
    totals.totalSugarsG += n.totalSugarsG ?? 0
    if (n.addedSugarsG !== null) {
      totals.addedSugarsG += n.addedSugarsG
    } else if (n.totalSugarsG !== null && n.totalSugarsG > 0) {
      totals.addedSugarsG += n.totalSugarsG
      addedSugarsEstimated = true
    }
  }

  return { totals, addedSugarsEstimated }
}

function computePerServing(
  resolved: ResolvedIngredient[],
  servings: number,
): { perServing: PerServingNutrients; recipeNutrients: NutritionTotals } {
  const { totals, addedSugarsEstimated } = sumNutrients(resolved)
  const safeServings = servings > 0 ? servings : 1
  const per = (value: number) => value / safeServings
  const dvs = THRESHOLDS.dvs

  const energyKcal = per(totals.energyKcal)
  const proteinG = per(totals.proteinG)
  const fatG = per(totals.fatG)
  const saturatedFatG = per(totals.saturatedFatG)
  const carbsG = per(totals.carbsG)
  const fiberG = per(totals.fiberG)
  const sodiumMg = per(totals.sodiumMg)
  const totalSugarsG = per(totals.totalSugarsG)
  const addedSugarsG = per(totals.addedSugarsG)

  const perServing: PerServingNutrients = {
    energyKcal,
    proteinG,
    fatG,
    saturatedFatG,
    carbsG,
    fiberG,
    sodiumMg,
    totalSugarsG,
    addedSugarsG,
    addedSugarsEstimated,
    carbChoices: carbsG / THRESHOLDS.carbChoiceG,
    pctDv: {
      fat: (fatG / dvs.fatG) * 100,
      saturatedFat: (saturatedFatG / dvs.saturatedFatG) * 100,
      carbs: (carbsG / dvs.carbsG) * 100,
      fiber: (fiberG / dvs.fiberG) * 100,
      protein: (proteinG / dvs.proteinG) * 100,
      sodium: (sodiumMg / dvs.sodiumMg) * 100,
      addedSugars: (addedSugarsG / dvs.addedSugarsG) * 100,
    },
  }

  return { perServing, recipeNutrients: totals }
}

function evaluateMember(
  member: Member,
  resolved: ResolvedIngredient[],
  perServing: PerServingNutrients,
  servings: number,
): MemberVerdict {
  const flags: Flag[] = []

  for (const r of resolved) {
    for (const allergy of member.allergies) {
      const label = ALLERGEN_LABELS[allergy]
      if (r.allergens.includes(allergy)) {
        flags.push({
          ingredientId: r.id,
          ingredientName: r.name,
          allergen: allergy,
          status: 'DANGER',
          kind: 'allergy',
          reason: `Contains ${label} (from ${r.name}). ${member.name} has ${article(label)} ${label} allergy.`,
        })
      } else if (r.traces.includes(allergy)) {
        flags.push({
          ingredientId: r.id,
          ingredientName: r.name,
          allergen: allergy,
          status: 'CAUTION',
          kind: 'traces',
          reason: `May contain ${label} (from ${r.name}). ${member.name} has ${article(label)} ${label} allergy — check the label or avoid.`,
        })
      }
    }
  }

  for (const r of resolved) {
    if (!r.unresolved) continue
    flags.push({
      ingredientId: r.id,
      ingredientName: r.name,
      status: 'UNKNOWN',
      kind: 'unknown',
      reason: `Could not verify "${r.name}" — treat as may contain; check the label.`,
    })
  }

  if (member.allergies.length > 0) {
    for (const r of resolved) {
      if (r.unresolved || r.item?.allergensUnknown !== true) continue
      flags.push({
        ingredientId: r.id,
        ingredientName: r.name,
        status: 'UNKNOWN',
        kind: 'unknown',
        reason: `Allergen data is missing for "${r.name}" — could not verify; treat as may contain; check the label.`,
      })
    }
  }

  if (member.conditions.includes('lactose_intolerance')) {
    let lactoseTotal = 0
    const lactoseSources: string[] = []

    for (const r of resolved) {
      if (!r.item) continue
      const isDairy = r.item.allergens.includes('milk') || r.item.lactose !== undefined
      if (!isDairy) continue

      if (r.lactoseGPer100g === null) {
        if (!r.unresolved) {
          flags.push({
            ingredientId: r.id,
            ingredientName: r.name,
            status: 'UNKNOWN',
            kind: 'lactose',
            reason: `Could not verify lactose amount in ${r.name} — check the label.`,
          })
        }
        continue
      }

      if (r.lactoseG !== null && r.lactoseG > 0) {
        lactoseTotal += r.lactoseG
        lactoseSources.push(r.name)
      }
    }

    const lactosePerServing = lactoseTotal / (servings > 0 ? servings : 1)
    if (lactosePerServing >= THRESHOLDS.lactoseToleratedG - EPSILON) {
      flags.push({
        status: 'DANGER',
        kind: 'lactose',
        reason: `About ${fmt(lactosePerServing)} g lactose per serving (from ${lactoseSources.join(', ')}). Most people with lactose intolerance tolerate up to ~12 g per sitting — this exceeds that.`,
        metric: { label: 'Lactose', value: lactosePerServing, unit: 'g' },
      })
    } else if (lactosePerServing >= THRESHOLDS.lactoseNegligibleG - EPSILON) {
      flags.push({
        status: 'CAUTION',
        kind: 'lactose',
        reason: `About ${fmt(lactosePerServing)} g lactose per serving (from ${lactoseSources.join(', ')}). Many people with lactose intolerance tolerate up to ~12 g per sitting; smaller portions may be okay.`,
        metric: { label: 'Lactose', value: lactosePerServing, unit: 'g' },
      })
    }
  }

  if (member.conditions.includes('diabetes')) {
    const sugars = perServing.addedSugarsG
    if (sugars >= HIGH_ADDED_SUGARS_G - EPSILON) {
      const pct = (sugars / THRESHOLDS.addedSugarsDvG) * 100
      const sugarLabel = perServing.addedSugarsEstimated
        ? 'total sugars (added sugars not reported)'
        : 'added sugars'
      flags.push({
        status: 'CAUTION',
        kind: 'diabetes',
        reason: `~${fmt(sugars)} g ${sugarLabel} per serving (${fmt(pct)}% DV; 20% DV = 10 g). ${member.name} has diabetes.`,
        metric: {
          label: perServing.addedSugarsEstimated
            ? 'Total sugars (added sugars not reported)'
            : 'Added sugars',
          value: sugars,
          unit: 'g',
          pctDv: pct,
        },
      })
    }

    const carbs = perServing.carbsG
    if (carbs >= HIGH_CARBS_G - EPSILON) {
      flags.push({
        status: 'CAUTION',
        kind: 'diabetes',
        reason: `~${fmt(carbs)} g carbs per serving (${fmt(perServing.carbChoices)} carb choices; 1 choice = 15 g). ${member.name} has diabetes.`,
        metric: { label: 'Carbohydrates', value: carbs, unit: 'g' },
      })
    }
  }

  if (member.conditions.includes('hypertension')) {
    const sodium = perServing.sodiumMg
    if (sodium >= HIGH_SODIUM_MG - EPSILON) {
      const pct = (sodium / THRESHOLDS.sodiumDvMg) * 100
      flags.push({
        status: 'CAUTION',
        kind: 'hypertension',
        reason: `~${fmt(sodium, 0)} mg sodium per serving (${fmt(pct, 0)}% DV; 20% DV = 460 mg). ${member.name} has hypertension.`,
        metric: { label: 'Sodium', value: sodium, unit: 'mg', pctDv: pct },
      })
    }
  }

  const status = flags.reduce<Status>(
    (worst, flag) => (STATUS_PRIORITY[flag.status] > STATUS_PRIORITY[worst] ? flag.status : worst),
    'OK',
  )

  return {
    memberId: member.id,
    memberName: member.name,
    status,
    summary: buildSummary(member, status, flags),
    flags,
  }
}

function buildSummary(member: Member, status: Status, flags: Flag[]): string {
  if (status === 'OK') return NEVER_SAFE_OK_COPY

  if (status === 'DANGER') {
    const allergyFlags = flags.filter((f) => f.status === 'DANGER' && f.kind === 'allergy')
    const lactoseDanger = flags.some((f) => f.status === 'DANGER' && f.kind === 'lactose')
    const parts: string[] = []

    if (allergyFlags.length > 0) {
      const labels = unique(
        allergyFlags.map((f) => ALLERGEN_LABELS[f.allergen ?? 'other']),
      )
      const ingredientCount = unique(
        allergyFlags.map((f) => f.ingredientId ?? f.ingredientName ?? ''),
      ).length
      parts.push(
        `contains ${labels.join(' and ')} (${ingredientCount} ingredient${ingredientCount === 1 ? '' : 's'})`,
      )
    }
    if (lactoseDanger) parts.push('lactose per serving exceeds ~12 g')

    return `DANGER — ${parts.join('; ')}.`
  }

  if (status === 'UNKNOWN') {
    const unknownFlags = flags.filter((f) => f.status === 'UNKNOWN')
    const names = unique(
      unknownFlags.map((f) => f.ingredientName ?? f.ingredientId ?? 'item'),
    )
    return `UNKNOWN — ${names.length} ingredient${names.length === 1 ? '' : 's'} could not be verified for ${member.name}.`
  }

  const kindLabels: Record<string, string> = {
    traces: 'may contain traces',
    lactose: 'lactose',
    diabetes: 'added sugars/carbs',
    hypertension: 'sodium',
  }
  const kinds = unique(
    flags
      .filter((f) => f.status === 'CAUTION')
      .map((f) => kindLabels[f.kind] ?? f.kind),
  )
  return `CAUTION — check ${kinds.join(', ')}.`
}

export function analyzeRecipe(input: AnalyzeInput): AnalysisResult {
  const errors = [...validateRecipe(input.recipe), ...validateHousehold(input.household)]
  if (errors.length > 0) throw new Error(errors.join(' '))

  const resolved = resolveRecipe(
    input.recipe,
    input.catalog,
    input.fdcCache,
    input.overrides,
  )
  const { perServing, recipeNutrients } = computePerServing(resolved, input.recipe.servings)
  const perMember = input.household.members.map((member) =>
    evaluateMember(member, resolved, perServing, input.recipe.servings),
  )
  const unresolved = resolved.filter((r) => r.unresolved)
  const cost = computeCost(resolved, input.household, input.prices, input.recipe.servings)
  const swaps = suggestSwaps(
    resolved,
    input.household,
    input.catalog,
    input.prices,
    input.swaps,
  )

  return {
    resolved,
    perServing,
    recipeNutrients,
    perMember,
    unresolvedCount: unresolved.length,
    unresolvedNames: unresolved.map((r) => r.name),
    cost,
    swaps,
  }
}
