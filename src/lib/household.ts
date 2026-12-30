import type { AllergenTag, BudgetPreset, Household, Member } from '../../shared/types'

export const ALLERGY_PICKER_TAGS: AllergenTag[] = [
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
]

export interface BudgetPresetOption {
  id: BudgetPreset
  label: string
  amount: number | null
  helper: string
}

export const BUDGET_PRESETS: BudgetPresetOption[] = [
  { id: 'snap_person', label: 'SNAP avg / person', amount: 44, helper: '≈ $44 per week' },
  { id: 'snap_household', label: 'SNAP avg / household', amount: 82, helper: '≈ $82 per week' },
  { id: 'thrifty_family4', label: 'Thrifty family of 4', amount: 237, helper: '≈ $237 per week' },
  { id: 'custom', label: 'Custom', amount: null, helper: 'Set your own amount' },
]

export function newMember(existing: Member[]): Member {
  let n = existing.length + 1
  let id = `member-${n}`
  while (existing.some((m) => m.id === id)) {
    n += 1
    id = `member-${n}`
  }
  return { id, name: '', allergies: [], conditions: [] }
}

export function validateHouseholdProfile(household: Household): string[] {
  const errors: string[] = []
  if (!household.members || household.members.length === 0) {
    errors.push('Add at least one household member.')
  }
  household.members.forEach((member, index) => {
    if (!member.name || !member.name.trim()) {
      errors.push(`Member ${index + 1} needs a name.`)
    }
    if (
      member.age !== undefined &&
      (!Number.isFinite(member.age) || member.age < 0 || member.age > 120)
    ) {
      errors.push(`Member ${index + 1} has an invalid age.`)
    }
  })
  if (!Number.isFinite(household.weeklyBudgetUsd) || household.weeklyBudgetUsd <= 0) {
    errors.push('Enter a weekly budget greater than $0.')
  }
  return errors
}

export function budgetPresetForAmount(amount: number): BudgetPreset {
  const preset = BUDGET_PRESETS.find((p) => p.amount !== null && p.amount === amount)
  return preset ? preset.id : 'custom'
}

export function toggleListValue<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}
