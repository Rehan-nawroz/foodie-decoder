import { describe, expect, it } from 'vitest'
import {
  STORAGE_KEYS,
  clearHousehold,
  defaultHousehold,
  loadHousehold,
  loadHouseholdState,
  saveHousehold,
  type StorageLike,
} from '../src/lib/storage'
import { DEMO_HOUSEHOLD } from '../src/lib/demo'

function memoryStorage(initial: Record<string, string> = {}): StorageLike & {
  data: Map<string, string>
} {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
  }
}

describe('household localStorage persistence', () => {
  it('uses the versioned key foodiedecoder.v1.household', () => {
    expect(STORAGE_KEYS.household).toBe('foodiedecoder.v1.household')
  })

  it('builds a default household with one blank member and the per-person preset', () => {
    const household = defaultHousehold()
    expect(household.members).toHaveLength(1)
    expect(household.members[0].name).toBe('')
    expect(household.members[0].allergies).toEqual([])
    expect(household.members[0].conditions).toEqual([])
    expect(household.weeklyBudgetUsd).toBe(44)
    expect(household.budgetPreset).toBe('snap_person')
  })

  it('reports empty when nothing is stored', () => {
    const storage = memoryStorage()
    expect(loadHouseholdState(storage)).toEqual({ household: null, status: 'empty' })
    expect(loadHousehold(storage)).toBeNull()
  })

  it('saves and loads the demo household round-trip', () => {
    const storage = memoryStorage()
    expect(saveHousehold(DEMO_HOUSEHOLD, storage)).toBe(true)
    expect(storage.data.has(STORAGE_KEYS.household)).toBe(true)

    const state = loadHouseholdState(storage)
    expect(state.status).toBe('loaded')
    expect(state.household).toEqual(DEMO_HOUSEHOLD)
  })

  it('treats corrupt JSON as corrupt, clears it, and starts fresh', () => {
    const storage = memoryStorage({ [STORAGE_KEYS.household]: '{not valid json' })
    expect(loadHouseholdState(storage)).toEqual({ household: null, status: 'corrupt' })
    expect(storage.data.has(STORAGE_KEYS.household)).toBe(false)
  })

  it('treats schema-invalid data as corrupt and removes it', () => {
    const badAllergy = JSON.stringify({
      members: [{ id: 'm1', name: 'Ayesha', allergies: ['not-a-tag'], conditions: [] }],
      weeklyBudgetUsd: 44,
    })
    const storage = memoryStorage({ [STORAGE_KEYS.household]: badAllergy })
    expect(loadHouseholdState(storage).status).toBe('corrupt')
    expect(storage.data.has(STORAGE_KEYS.household)).toBe(false)

    const missingBudget = JSON.stringify({
      members: [{ id: 'm1', name: 'Ayesha', allergies: [], conditions: [] }],
    })
    const storage2 = memoryStorage({ [STORAGE_KEYS.household]: missingBudget })
    expect(loadHouseholdState(storage2).status).toBe('corrupt')
  })

  it('returns false from saveHousehold when storage is missing or throws', () => {
    expect(saveHousehold(DEMO_HOUSEHOLD, null)).toBe(false)
    const throwing: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota exceeded')
      },
      removeItem: () => undefined,
    }
    expect(saveHousehold(DEMO_HOUSEHOLD, throwing)).toBe(false)
  })

  it('returns empty when reading storage throws', () => {
    const throwing: StorageLike = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => undefined,
      removeItem: () => undefined,
    }
    expect(loadHouseholdState(throwing)).toEqual({ household: null, status: 'empty' })
  })

  it('clears the saved household', () => {
    const storage = memoryStorage()
    saveHousehold(DEMO_HOUSEHOLD, storage)
    clearHousehold(storage)
    expect(storage.data.has(STORAGE_KEYS.household)).toBe(false)
    expect(loadHouseholdState(storage).status).toBe('empty')
  })
})
