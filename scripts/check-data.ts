import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type {
  CatalogItem,
  NormalizedFood,
  OverrideEntry,
  PriceEntry,
  SwapRule,
} from '../shared/types'
import { ALLERGEN_TAGS, CONDITIONS } from '../shared/types'
import { NEVER_SAFE_OK_COPY } from '../shared/constants'
import { hasCompleteNutrition } from '../shared/catalog'

const DATA_DIR = resolve('data')
const readJson = <T>(name: string): T =>
  JSON.parse(readFileSync(resolve(DATA_DIR, name), 'utf8')) as T

const catalog = readJson<CatalogItem[]>('ingredients.json')
const cache = readJson<Record<string, NormalizedFood>>('fdc-cache.json')
const overrides = readJson<Record<string, OverrideEntry>>('overrides.json')
const prices = readJson<PriceEntry[]>('prices.json')
const swaps = readJson<SwapRule[]>('swaps.json')

const errors: string[] = []
const warnings: string[] = []
const fail = (message: string) => errors.push(message)

const allergenSet = new Set<string>(ALLERGEN_TAGS)
const conditionSet = new Set<string>(CONDITIONS)
const REQUIRED_FIELDS = ['energyKcal', 'proteinG', 'fatG', 'carbsG', 'sodiumMg'] as const

const FORBIDDEN_PATTERNS: { label: string; regex: RegExp }[] = [
  { label: 'safe', regex: /\bsafe\b/i },
  { label: 'safety', regex: /\bsafety\b/i },
  { label: 'allergy-free', regex: /allergy[\s-]?free/i },
  { label: 'guaranteed', regex: /\bguaranteed\b/i },
  { label: 'risk-free', regex: /\brisk[\s-]?free\b/i },
  { label: '100%', regex: /100\s?%/ },
  { label: 'cure', regex: /\bcure\b/i },
  { label: 'diagnose/diagnosis', regex: /\bdiagnos(e|is|ed)\b/i },
]

function scanCopy(label: string, text: string): void {
  for (const { label: word, regex } of FORBIDDEN_PATTERNS) {
    if (regex.test(text)) fail(`Forbidden copy "${word}" in ${label}: "${text}"`)
  }
}

// --- Catalog ---
const ids = new Set<string>()
if (catalog.length < 120) fail(`Catalog has ${catalog.length} items; target is ~120+`)

for (const item of catalog) {
  const where = `catalog[${item.id}]`
  if (!item.id || !/^[a-z0-9_]+$/.test(item.id)) fail(`${where}: id must be snake_case`)
  if (ids.has(item.id)) fail(`${where}: duplicate id`)
  ids.add(item.id)
  if (!item.name || !item.name.trim()) fail(`${where}: missing name`)
  if (!Array.isArray(item.synonyms) || item.synonyms.length === 0) fail(`${where}: missing synonyms`)
  if (!Array.isArray(item.allergens)) {
    fail(`${where}: allergens must be an array`)
  } else {
    for (const tag of item.allergens) {
      if (!allergenSet.has(tag)) fail(`${where}: invalid allergen tag "${tag}"`)
    }
  }
  if (item.mayContain) {
    for (const tag of item.mayContain) {
      if (!allergenSet.has(tag)) fail(`${where}: invalid mayContain tag "${tag}"`)
      if (item.allergens.includes(tag)) {
        fail(`${where}: "${tag}" is in both allergens and mayContain`)
      }
    }
  }

  const isDairy = item.allergens.includes('milk') || item.lactose !== undefined
  if (isDairy) {
    if (item.lactose === undefined) fail(`${where}: dairy item missing lactose tier`)
    if (typeof item.lactose_g_per_100g !== 'number') {
      fail(`${where}: dairy item missing lactose_g_per_100g`)
    }
    if (item.lactose !== undefined && !['high', 'low', 'none'].includes(item.lactose)) {
      fail(`${where}: invalid lactose tier "${item.lactose}"`)
    }
  }

  if (item.density) {
    for (const [unit, value] of Object.entries(item.density)) {
      if (typeof value !== 'number' || !(value > 0)) {
        fail(`${where}: density.${unit} must be a positive number`)
      }
    }
  }

  const hasOverride = overrides[item.id] !== undefined
  if (!item.fdcId && !item.fdcQuery && !hasOverride) {
    fail(`${where}: needs fdcId, fdcQuery, or an override entry`)
  }
  if (hasOverride) {
    const override = overrides[item.id]
    if (!override.source || !override.source.trim()) fail(`overrides[${item.id}]: missing source`)
    for (const field of REQUIRED_FIELDS) {
      if (typeof override.per100g[field] !== 'number') {
        fail(`overrides[${item.id}]: missing required nutrient ${field}`)
      }
    }
    if (override.per100g.totalSugarsG == null && override.per100g.addedSugarsG == null) {
      fail(`overrides[${item.id}]: needs totalSugarsG or addedSugarsG`)
    }
    scanCopy(`overrides[${item.id}].source`, override.source)
    if (override.note) scanCopy(`overrides[${item.id}].note`, override.note)
  } else if (item.fdcId !== undefined) {
    const food = cache[String(item.fdcId)]
    if (!food) {
      fail(`${where}: fdcId ${item.fdcId} missing from fdc-cache.json`)
    } else if (!hasCompleteNutrition(food.per100g)) {
      fail(`${where}: fdc cache entry ${item.fdcId} ("${food.description}") has incomplete nutrition`)
    }
  }

  if (item.pantryStaple) {
    if (item.priceKey) warnings.push(`${where}: pantry staple also has priceKey "${item.priceKey}"`)
  } else if (!item.priceKey) {
    fail(`${where}: non-pantry item missing priceKey`)
  } else if (!prices.some((p) => p.key === item.priceKey)) {
    fail(`${where}: priceKey "${item.priceKey}" not found in prices.json`)
  }

  if (item.notes) scanCopy(`${where}.notes`, item.notes)
  scanCopy(`${where}.name`, item.name)
}

// --- FDC cache ---
for (const [key, food] of Object.entries(cache)) {
  if (String(food.fdcId) !== key) fail(`fdc-cache[${key}]: fdcId mismatch (${food.fdcId})`)
  if (!food.description) fail(`fdc-cache[${key}]: missing description`)
  if (!['Foundation', 'SR Legacy', 'Survey (FNDDS)', 'Branded'].includes(food.dataType)) {
    fail(`fdc-cache[${key}]: invalid dataType "${food.dataType}"`)
  }
  if (!['1008', '2047', '2048', 'computed', 'missing'].includes(food.energySource)) {
    fail(`fdc-cache[${key}]: invalid energySource "${food.energySource}"`)
  }
  if (food.per100g.energyKcal === null) fail(`fdc-cache[${key}]: missing energyKcal`)
  if (!food.fetchedAt) fail(`fdc-cache[${key}]: missing fetchedAt`)
}

// --- Overrides referencing unknown items ---
for (const id of Object.keys(overrides)) {
  if (!ids.has(id)) fail(`overrides[${id}]: not present in ingredients.json`)
}

// --- Prices ---
const priceKeys = new Set<string>()
if (prices.length < 50) fail(`prices.json has ${prices.length} entries; target is ~50+`)
for (const price of prices) {
  const where = `prices[${price.key}]`
  if (!price.key) fail(`${where}: missing key`)
  if (priceKeys.has(price.key)) fail(`${where}: duplicate key`)
  priceKeys.add(price.key)
  if (!price.label) fail(`${where}: missing label`)
  if (!['g', 'ml', 'each'].includes(price.unit)) fail(`${where}: invalid unit "${price.unit}"`)
  if (!(typeof price.priceUsd === 'number' && price.priceUsd > 0)) {
    fail(`${where}: priceUsd must be positive`)
  }
  if (!['BLS-AP', 'ERS', 'estimate'].includes(price.source)) {
    fail(`${where}: invalid source "${price.source}"`)
  }
  if (!price.asOf) fail(`${where}: missing asOf`)
  if (price.note) scanCopy(`${where}.note`, price.note)
  scanCopy(`${where}.label`, price.label)
}

// --- Swaps ---
const swapIds = new Set<string>()
if (swaps.length < 20) fail(`swaps.json has ${swaps.length} rules; target is 20+`)
for (const rule of swaps) {
  const where = `swaps[${rule.id}]`
  if (!rule.id) fail(`${where}: missing id`)
  if (swapIds.has(rule.id)) fail(`${where}: duplicate id`)
  swapIds.add(rule.id)
  if (!Array.isArray(rule.fromCatalogIds) || rule.fromCatalogIds.length === 0) {
    fail(`${where}: fromCatalogIds must not be empty`)
  } else {
    for (const id of rule.fromCatalogIds) {
      if (!ids.has(id)) fail(`${where}: unknown fromCatalogId "${id}"`)
    }
  }
  if (!ids.has(rule.toCatalogId)) fail(`${where}: unknown toCatalogId "${rule.toCatalogId}"`)
  if (!(typeof rule.qtyFactor === 'number' && rule.qtyFactor > 0)) {
    fail(`${where}: qtyFactor must be positive`)
  }
  for (const tag of rule.adds) {
    if (!allergenSet.has(tag)) fail(`${where}: invalid adds tag "${tag}"`)
  }
  for (const tag of rule.notSuitableFor ?? []) {
    if (!allergenSet.has(tag)) fail(`${where}: invalid notSuitableFor tag "${tag}"`)
  }
  for (const condition of rule.suitableFor ?? []) {
    if (!conditionSet.has(condition)) fail(`${where}: invalid suitableFor condition "${condition}"`)
  }
  const fromAllergens = new Set<string>()
  for (const id of rule.fromCatalogIds) {
    const item = catalog.find((c) => c.id === id)
    for (const tag of item?.allergens ?? []) fromAllergens.add(tag)
  }
  for (const removed of rule.removes) {
    if (removed === 'lactose') continue
    if (!allergenSet.has(removed)) fail(`${where}: invalid removes tag "${removed}"`)
    else if (!fromAllergens.has(removed)) {
      fail(`${where}: removes "${removed}" but no from item contains it`)
    }
  }
  const toItem = catalog.find((c) => c.id === rule.toCatalogId)
  if (toItem) {
    for (const tag of rule.adds) {
      if (!toItem.allergens.includes(tag)) {
        fail(`${where}: adds "${tag}" but target "${toItem.id}" does not contain it`)
      }
    }
    for (const tag of toItem.allergens) {
      if (!rule.adds.includes(tag) && !(rule.notSuitableFor ?? []).includes(tag)) {
        fail(`${where}: target "${toItem.id}" contains "${tag}" but rule neither adds nor blocks it`)
      }
    }
    for (const tag of rule.notSuitableFor ?? []) {
      if (!toItem.allergens.includes(tag)) {
        fail(`${where}: notSuitableFor "${tag}" but target "${toItem.id}" does not contain it`)
      }
    }
    for (const tag of toItem.mayContain ?? []) {
      const word = tag === 'treenut' ? /tree\s?nuts?/i : new RegExp(`\\b${tag}\\b`, 'i')
      if (!word.test(rule.note)) {
        fail(`${where}: target "${toItem.id}" may contain "${tag}" but rule.note does not mention it`)
      }
    }
  }
  if (!rule.label || !rule.note) fail(`${where}: label and note are required`)
  scanCopy(`${where}.label`, rule.label ?? '')
  scanCopy(`${where}.note`, rule.note ?? '')
  if (typeof rule.priority !== 'number') fail(`${where}: priority must be a number`)
}

// --- Copy guardrails ---
scanCopy('NEVER_SAFE_OK_COPY', NEVER_SAFE_OK_COPY)
if (!NEVER_SAFE_OK_COPY.includes('No known conflict') || !NEVER_SAFE_OK_COPY.includes('still check the label')) {
  fail('NEVER_SAFE_OK_COPY must contain "No known conflict" and "still check the label"')
}

const report = {
  catalogItems: catalog.length,
  fdcCacheEntries: Object.keys(cache).length,
  overrides: Object.keys(overrides).length,
  prices: prices.length,
  swaps: swaps.length,
  errors: errors.length,
  warnings: warnings.length,
}

console.log(JSON.stringify(report, null, 2))
if (warnings.length > 0) {
  console.log('\nWarnings:')
  for (const w of warnings) console.log(`  - ${w}`)
}
if (errors.length > 0) {
  console.error('\nErrors:')
  for (const e of errors) console.error(`  - ${e}`)
  process.exit(1)
}
console.log('\nData checks passed.')
