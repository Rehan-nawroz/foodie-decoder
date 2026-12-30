import { describe, expect, it } from 'vitest'
import {
  allergenInlineLabel,
  allergenLabel,
  capitalize,
  confidenceLabel,
  confidenceLevel,
  formatCostDelta,
  formatCurrency,
  formatGrams,
  formatInt,
  formatNumber,
  formatPercent,
  initials,
  pluralize,
  sourceLabel,
} from '../src/lib/format'

describe('currency and cost delta formatting', () => {
  it('formats currency with two decimals and guards invalid values', () => {
    expect(formatCurrency(0)).toBe('$0.00')
    expect(formatCurrency(1.5)).toBe('$1.50')
    expect(formatCurrency(1234.567)).toBe('$1,234.57')
    expect(formatCurrency(null)).toBe('—')
    expect(formatCurrency(undefined)).toBe('—')
    expect(formatCurrency(Number.NaN)).toBe('—')
    expect(formatCurrency(Number.POSITIVE_INFINITY)).toBe('—')
  })

  it('formats swap cost deltas with a sign and a zero band', () => {
    expect(formatCostDelta(-0.4)).toBe('−$0.40')
    expect(formatCostDelta(0.05)).toBe('+$0.05')
    expect(formatCostDelta(0.004)).toBe('$0.00')
    expect(formatCostDelta(-0.004)).toBe('$0.00')
    expect(formatCostDelta(0)).toBe('$0.00')
    expect(formatCostDelta(null)).toBe('—')
    expect(formatCostDelta(undefined)).toBe('—')
    expect(formatCostDelta(Number.NaN)).toBe('—')
  })
})

describe('number, grams, and percent formatting', () => {
  it('formats numbers with requested digits and guards invalid values', () => {
    expect(formatNumber(3.14159, 2)).toBe('3.14')
    expect(formatNumber(1234.5, 1)).toBe('1,234.5')
    expect(formatNumber(null)).toBe('—')
    expect(formatNumber(Number.NaN)).toBe('—')
    expect(formatInt(0)).toBe('0')
    expect(formatInt(460)).toBe('460')
    expect(formatInt(undefined)).toBe('—')
  })

  it('keeps small gram weights visible and guards invalid values', () => {
    expect(formatGrams(0.4)).toBe('0.4 g')
    expect(formatGrams(9.5)).toBe('9.5 g')
    expect(formatGrams(10)).toBe('10 g')
    expect(formatGrams(120.4)).toBe('120 g')
    expect(formatGrams(null)).toBe('—')
    expect(formatGrams(Number.NaN)).toBe('—')
  })

  it('formats percentages and guards invalid values', () => {
    expect(formatPercent(36.4, 0)).toBe('36%')
    expect(formatPercent(9.25, 1)).toBe('9.3%')
    expect(formatPercent(null)).toBe('—')
    expect(formatPercent(Number.POSITIVE_INFINITY)).toBe('—')
  })
})

describe('labels and small helpers', () => {
  it('maps confidence scores to levels and labels', () => {
    expect(confidenceLevel(0.85)).toBe('high')
    expect(confidenceLevel(0.849)).toBe('medium')
    expect(confidenceLevel(0.7)).toBe('medium')
    expect(confidenceLevel(0.69)).toBe('low')
    expect(confidenceLabel(0.9)).toBe('High')
    expect(confidenceLabel(0.75)).toBe('Medium')
    expect(confidenceLabel(0.5)).toBe('Unverified')
  })

  it('labels allergens, sources, initials, and plurals', () => {
    expect(allergenLabel('treenut')).toBe('Tree nuts')
    expect(allergenLabel('milk')).toBe('Milk')
    expect(allergenInlineLabel('milk')).toBe('milk')
    expect(allergenInlineLabel('lactose')).toBe('lactose')
    expect(allergenInlineLabel('unknown-tag')).toBe('unknown-tag')
    expect(sourceLabel('barcode')).toBe('Barcode')
    expect(sourceLabel('paste')).toBe('Pasted text')
    expect(sourceLabel(undefined)).toBe('Manual entry')
    expect(initials('Alina Malik')).toBe('AM')
    expect(initials('Zara')).toBe('ZA')
    expect(initials('   ')).toBe('?')
    expect(capitalize('milk')).toBe('Milk')
    expect(capitalize('')).toBe('')
    expect(pluralize(1, 'serving')).toBe('serving')
    expect(pluralize(2, 'serving')).toBe('servings')
    expect(pluralize(2, 'ingredient', 'ingredients')).toBe('ingredients')
  })
})
