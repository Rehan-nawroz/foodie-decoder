import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { CatalogItem, NormalizedFood, OverrideEntry } from '../shared/types'
import {
  fetchNormalizedFood,
  pickBestMatch,
  searchFdcFoods,
  WHOLE_FOOD_DATA_TYPES,
} from '../server/services/fdc'
import { hasCompleteNutrition } from '../shared/catalog'

const DATA_DIR = resolve('data')
const INGREDIENTS_PATH = resolve(DATA_DIR, 'ingredients.json')
const CACHE_PATH = resolve(DATA_DIR, 'fdc-cache.json')
const OVERRIDES_PATH = resolve(DATA_DIR, 'overrides.json')
const ENV_PATH = resolve('.env')

function loadEnvFile(path: string): void {
  if (!existsSync(path)) return
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    const key = trimmed.slice(0, eq).trim()
    let value = trimmed.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (process.env[key] === undefined) process.env[key] = value
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms))
}

function missingFields(food: NormalizedFood): string[] {
  const missing: string[] = []
  for (const [key, value] of Object.entries(food.per100g)) {
    if (value === null) missing.push(key)
  }
  if (!hasCompleteNutrition(food.per100g)) missing.push('INCOMPLETE')
  return missing
}

async function main(): Promise<void> {
  loadEnvFile(ENV_PATH)
  const apiKey = process.env.FDC_API_KEY
  if (!apiKey) {
    console.error('FDC_API_KEY is missing. Add it to .env (server-side only) and re-run.')
    process.exit(1)
  }

  const args = process.argv.slice(2)
  const force = args.includes('--force')
  const onlyArg = args.find((a) => a.startsWith('--only='))
  const only = onlyArg ? new Set(onlyArg.slice('--only='.length).split(',').map((s) => s.trim())) : null

  const catalog = JSON.parse(readFileSync(INGREDIENTS_PATH, 'utf8')) as CatalogItem[]
  const overrides = JSON.parse(readFileSync(OVERRIDES_PATH, 'utf8')) as Record<string, OverrideEntry>
  const cache = existsSync(CACHE_PATH)
    ? (JSON.parse(readFileSync(CACHE_PATH, 'utf8')) as Record<string, NormalizedFood>)
    : {}

  let fetched = 0
  let fromCache = 0
  let skippedOverride = 0
  const unmatched: string[] = []
  const errors: string[] = []
  const rows: string[] = []

  const persist = () => {
    const sortedCache: Record<string, NormalizedFood> = {}
    for (const key of Object.keys(cache).sort((a, b) => Number(a) - Number(b))) {
      sortedCache[key] = cache[key]
    }
    writeFileSync(CACHE_PATH, JSON.stringify(sortedCache, null, 2) + '\n')
    writeFileSync(INGREDIENTS_PATH, JSON.stringify(catalog, null, 2) + '\n')
    return sortedCache
  }

  for (const item of catalog) {
    if (only && !only.has(item.id)) continue
    if (overrides[item.id]) {
      skippedOverride += 1
      console.log(`${item.id.padEnd(26)} OVERRIDE  ${overrides[item.id].source}`)
      continue
    }

    try {
      let fdcId = item.fdcId
      if (fdcId === undefined) {
        const query = item.fdcQuery ?? item.name
        const results = await searchFdcFoods(query, apiKey, {
          dataType: [...WHOLE_FOOD_DATA_TYPES],
          pageSize: 5,
        })
        await sleep(130)
        const match = pickBestMatch(item, results)
        if (!match) {
          unmatched.push(item.id)
          console.log(`${item.id.padEnd(26)} NO MATCH  (${results.length} candidates for "${query}")`)
          persist()
          continue
        }
        fdcId = match.fdcId
        item.fdcId = fdcId
        item.fdcQuery = query
      }

      const cachedFood = cache[String(fdcId)]
      let food: NormalizedFood
      if (cachedFood && !force) {
        food = cachedFood
        fromCache += 1
      } else {
        food = await fetchNormalizedFood(fdcId, apiKey)
        await sleep(130)
        cache[String(fdcId)] = food
        fetched += 1
      }

      const missing = missingFields(food)
      const row = `${item.id.padEnd(26)} ${String(fdcId).padEnd(9)} ${food.description} (${food.dataType}, energy ${food.energySource})${missing.length ? ` [missing: ${missing.join(', ')}]` : ''}`
      rows.push(row)
      console.log(row)
      persist()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      errors.push(`${item.id}: ${message}`)
      console.log(`${item.id.padEnd(26)} ERROR     ${message}`)
    }
  }

  const sortedCache = persist()

  console.log('\n=== Summary ===')
  console.log(
    JSON.stringify(
      {
        catalog: catalog.length,
        fetched,
        fromCache,
        skippedOverride,
        unmatched,
        errors,
        cacheEntries: Object.keys(sortedCache).length,
      },
      null,
      2,
    ),
  )

  if (errors.length > 0) process.exitCode = 1
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
