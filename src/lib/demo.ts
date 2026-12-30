import type { Household, Recipe } from '../../shared/types'
import { normalizeName } from '../../shared/catalog'
import tikkaJson from '../../data/recipes/chicken-tikka-masala.json'
import noodlesJson from '../../data/recipes/peanut-sesame-noodles.json'
import stirFryJson from '../../data/recipes/soy-glazed-stir-fry.json'
import { withIngredientIds } from './recipe'

export const DEMO_HOUSEHOLD: Household = {
  weeklyBudgetUsd: 82,
  budgetPreset: 'snap_household',
  members: [
    { id: 'demo-alina', name: 'Alina', age: 38, allergies: [], conditions: [] },
    { id: 'demo-ayesha', name: 'Ayesha', age: 12, allergies: ['milk'], conditions: ['diabetes'] },
    { id: 'demo-bilal', name: 'Bilal', age: 45, allergies: [], conditions: ['hypertension'] },
    {
      id: 'demo-zara',
      name: 'Zara',
      age: 9,
      allergies: ['peanut', 'sesame'],
      conditions: ['lactose_intolerance'],
    },
  ],
}

export function demoHousehold(): Household {
  return {
    ...DEMO_HOUSEHOLD,
    members: DEMO_HOUSEHOLD.members.map((member) => ({
      ...member,
      allergies: [...member.allergies],
      conditions: [...member.conditions],
    })),
  }
}

const RAW_DEMO_RECIPES = [tikkaJson, noodlesJson, stirFryJson] as unknown as Recipe[]

export function demoRecipes(): Recipe[] {
  return RAW_DEMO_RECIPES.map((raw) =>
    withIngredientIds({
      ...raw,
      source: 'demo',
      uncertainties: [...(raw.uncertainties ?? [])],
      ingredients: raw.ingredients.map((ing) => ({ ...ing })),
    }),
  )
}

export function findDemoRecipeByName(query: string): Recipe | null {
  const q = normalizeName(query)
  if (!q) return null
  const queryTokens = q.split(' ')

  for (const recipe of demoRecipes()) {
    const name = normalizeName(recipe.dishName)
    if (name === q || name.includes(q) || q.includes(name)) {
      return { ...recipe, source: 'dish' }
    }
    const tokens = new Set(name.split(' '))
    if (queryTokens.every((token) => tokens.has(token))) {
      return { ...recipe, source: 'dish' }
    }
  }
  return null
}
