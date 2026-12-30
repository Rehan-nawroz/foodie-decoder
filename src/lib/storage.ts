import { z } from 'zod'
import { ALLERGEN_TAGS, CONDITIONS, type Household } from '../../shared/types'
import { newMember } from './household'

export const STORAGE_KEYS = {
  household: 'foodiedecoder.v1.household',
} as const

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

const memberSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  age: z.number().int().min(0).max(120).optional(),
  allergies: z.array(z.enum(ALLERGEN_TAGS)),
  conditions: z.array(z.enum(CONDITIONS)),
})

const householdSchema = z.object({
  members: z.array(memberSchema),
  weeklyBudgetUsd: z.number().min(0),
  budgetPreset: z.enum(['snap_person', 'snap_household', 'thrifty_family4', 'custom']).optional(),
})

export interface HouseholdLoadState {
  household: Household | null
  status: 'loaded' | 'empty' | 'corrupt'
}

function defaultStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined') return null
    if ('localStorage' in window) return window.localStorage as StorageLike
  } catch {
    return null
  }
  return null
}

export function defaultHousehold(): Household {
  return {
    members: [newMember([])],
    weeklyBudgetUsd: 44,
    budgetPreset: 'snap_person',
  }
}

export function loadHouseholdState(
  storage: StorageLike | null = defaultStorage(),
): HouseholdLoadState {
  if (!storage) return { household: null, status: 'empty' }
  let raw: string | null
  try {
    raw = storage.getItem(STORAGE_KEYS.household)
  } catch {
    return { household: null, status: 'empty' }
  }
  if (!raw) return { household: null, status: 'empty' }

  try {
    const parsed = householdSchema.safeParse(JSON.parse(raw))
    if (!parsed.success) {
      try {
        storage.removeItem(STORAGE_KEYS.household)
      } catch {
        // ignore storage removal failures
      }
      return { household: null, status: 'corrupt' }
    }
    return { household: parsed.data as Household, status: 'loaded' }
  } catch {
    try {
      storage.removeItem(STORAGE_KEYS.household)
    } catch {
      // ignore storage removal failures
    }
    return { household: null, status: 'corrupt' }
  }
}

export function loadHousehold(storage: StorageLike | null = defaultStorage()): Household | null {
  return loadHouseholdState(storage).household
}

export function saveHousehold(
  household: Household,
  storage: StorageLike | null = defaultStorage(),
): boolean {
  if (!storage) return false
  try {
    storage.setItem(STORAGE_KEYS.household, JSON.stringify(household))
    return true
  } catch {
    return false
  }
}

export function clearHousehold(storage: StorageLike | null = defaultStorage()): void {
  if (!storage) return
  try {
    storage.removeItem(STORAGE_KEYS.household)
  } catch {
    // ignore storage removal failures
  }
}
