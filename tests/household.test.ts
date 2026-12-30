import { describe, expect, it } from 'vitest'
import type { Household, Member } from '../shared/types'
import {
  ALLERGY_PICKER_TAGS,
  BUDGET_PRESETS,
  budgetPresetForAmount,
  newMember,
  toggleListValue,
  validateHouseholdProfile,
} from '../src/lib/household'
import { DEMO_HOUSEHOLD } from '../src/lib/demo'

const baseMember = (overrides: Partial<Member> = {}): Member => ({
  id: 'm1',
  name: 'Alina',
  allergies: [],
  conditions: [],
  ...overrides,
})

const baseHousehold = (overrides: Partial<Household> = {}): Household => ({
  members: [baseMember()],
  weeklyBudgetUsd: 44,
  budgetPreset: 'snap_person',
  ...overrides,
})

describe('household profile helpers', () => {
  it('offers the 11 named allergens in the picker (excluding the generic other tag)', () => {
    expect(ALLERGY_PICKER_TAGS).toEqual([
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
    ])
    expect(ALLERGY_PICKER_TAGS).not.toContain('other')
  })

  it('exposes the documented budget presets', () => {
    expect(BUDGET_PRESETS.map((preset) => [preset.id, preset.amount])).toEqual([
      ['snap_person', 44],
      ['snap_household', 82],
      ['thrifty_family4', 237],
      ['custom', null],
    ])
  })

  it('maps preset amounts back to preset ids and anything else to custom', () => {
    expect(budgetPresetForAmount(44)).toBe('snap_person')
    expect(budgetPresetForAmount(82)).toBe('snap_household')
    expect(budgetPresetForAmount(237)).toBe('thrifty_family4')
    expect(budgetPresetForAmount(60)).toBe('custom')
  })

  it('creates unique member ids that avoid existing ones', () => {
    expect(newMember([]).id).toBe('member-1')
    const existing: Member[] = [baseMember({ id: 'member-2' })]
    const created = newMember(existing)
    expect(created.id).toBe('member-3')
    expect(created.name).toBe('')
    expect(created.allergies).toEqual([])
    expect(created.conditions).toEqual([])
  })

  it('toggles list values without mutating the original array', () => {
    const original = ['milk']
    const added = toggleListValue(original, 'peanut')
    expect(added).toEqual(['milk', 'peanut'])
    expect(original).toEqual(['milk'])
    expect(toggleListValue(added, 'milk')).toEqual(['peanut'])
  })

  it('accepts the demo household as valid', () => {
    expect(validateHouseholdProfile(DEMO_HOUSEHOLD)).toEqual([])
  })

  it('rejects a household with no members', () => {
    expect(validateHouseholdProfile(baseHousehold({ members: [] }))).toContain(
      'Add at least one household member.',
    )
  })

  it('requires each member to have a non-empty name', () => {
    expect(validateHouseholdProfile(baseHousehold({ members: [baseMember({ name: '' })] }))).toContain(
      'Member 1 needs a name.',
    )
    expect(
      validateHouseholdProfile(baseHousehold({ members: [baseMember({ name: '   ' })] })),
    ).toContain('Member 1 needs a name.')
  })

  it('validates optional ages between 0 and 120', () => {
    expect(validateHouseholdProfile(baseHousehold({ members: [baseMember({ age: 0 })] }))).toEqual([])
    expect(
      validateHouseholdProfile(baseHousehold({ members: [baseMember({ age: 120 })] })),
    ).toEqual([])
    expect(
      validateHouseholdProfile(baseHousehold({ members: [baseMember({ age: -1 })] })),
    ).toContain('Member 1 has an invalid age.')
    expect(
      validateHouseholdProfile(baseHousehold({ members: [baseMember({ age: 121 })] })),
    ).toContain('Member 1 has an invalid age.')
    expect(
      validateHouseholdProfile(baseHousehold({ members: [baseMember({ age: Number.NaN })] })),
    ).toContain('Member 1 has an invalid age.')
  })

  it('requires a weekly budget greater than zero', () => {
    for (const budget of [0, -5, Number.NaN]) {
      expect(validateHouseholdProfile(baseHousehold({ weeklyBudgetUsd: budget }))).toContain(
        'Enter a weekly budget greater than $0.',
      )
    }
    expect(validateHouseholdProfile(baseHousehold({ weeklyBudgetUsd: 0.5 }))).toEqual([])
  })
})
