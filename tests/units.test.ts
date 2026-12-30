import { describe, expect, it } from 'vitest'
import { convertToGrams, convertToMl, countOf } from '../shared/units'
import { item } from './helpers'

const milk = item({
  id: 'milk',
  name: 'Milk',
  density: { cup: 240, tbsp: 15.2, tsp: 5, ml: 1 },
})
const oil = item({
  id: 'oil',
  name: 'Oil',
  density: { cup: 218, tbsp: 13.6, tsp: 4.5, ml: 0.92 },
})
const garlic = item({ id: 'garlic', name: 'Garlic', density: { clove: 3 } })
const bread = item({ id: 'bread', name: 'Bread', density: { slice: 28 } })
const tomatoes = item({ id: 'tomatoes', name: 'Canned tomatoes', density: { can: 400 } })
const egg = item({ id: 'egg', name: 'Egg', density: { piece: 50 } })
const leafy = item({ id: 'leafy', name: 'Leafy', density: {} })
const spice = item({ id: 'spice', name: 'Spice', density: { pinch: 0.6 } })

describe('convertToGrams', () => {
  it('passes through grams and converts kilograms', () => {
    expect(convertToGrams(500, 'g', milk)).toBe(500)
    expect(convertToGrams(1.5, 'kg', milk)).toBe(1500)
  })

  it('converts millilitres and litres using catalog density.ml', () => {
    expect(convertToGrams(250, 'ml', milk)).toBe(250)
    expect(convertToGrams(100, 'ml', oil)).toBeCloseTo(92, 5)
    expect(convertToGrams(1, 'l', oil)).toBeCloseTo(920, 5)
  })

  it('uses catalog density for cup, tbsp, and tsp', () => {
    expect(convertToGrams(1, 'cup', milk)).toBe(240)
    expect(convertToGrams(2, 'tbsp', milk)).toBeCloseTo(30.4, 5)
    expect(convertToGrams(1, 'tsp', milk)).toBe(5)
    expect(convertToGrams(1, 'cup', oil)).toBe(218)
  })

  it('uses catalog density for piece, clove, slice, and can', () => {
    expect(convertToGrams(2, 'piece', egg)).toBe(100)
    expect(convertToGrams(3, 'clove', garlic)).toBe(9)
    expect(convertToGrams(2, 'slice', bread)).toBe(56)
    expect(convertToGrams(1, 'can', tomatoes)).toBe(400)
  })

  it('returns null when the catalog item has no density for that unit', () => {
    expect(convertToGrams(1, 'cup', leafy)).toBeNull()
    expect(convertToGrams(1, 'piece', milk)).toBeNull()
    expect(convertToGrams(1, 'unknown', milk)).toBeNull()
  })

  it('returns null for a null quantity on a countable unit', () => {
    expect(convertToGrams(null, 'piece', egg)).toBeNull()
    expect(convertToGrams(null, 'cup', milk)).toBeNull()
  })

  it('estimates vague units: pinch defaults to 0.4 g, splash to 15 ml, to_taste to 0', () => {
    expect(convertToGrams(null, 'pinch', leafy)).toBeCloseTo(0.4, 5)
    expect(convertToGrams(2, 'pinch', leafy)).toBeCloseTo(0.8, 5)
    expect(convertToGrams(null, 'pinch', spice)).toBeCloseTo(0.6, 5)
    expect(convertToGrams(null, 'splash', milk)).toBe(15)
    expect(convertToGrams(null, 'splash', oil)).toBeCloseTo(13.8, 5)
    expect(convertToGrams(null, 'to_taste', milk)).toBe(0)
  })
})

describe('convertToMl', () => {
  it('converts volume units directly', () => {
    expect(convertToMl(1, 'cup', milk)).toBe(240)
    expect(convertToMl(1, 'tbsp', milk)).toBe(15)
    expect(convertToMl(1, 'tsp', milk)).toBe(5)
    expect(convertToMl(250, 'ml', milk)).toBe(250)
    expect(convertToMl(1, 'l', milk)).toBe(1000)
    expect(convertToMl(null, 'splash', milk)).toBe(15)
  })

  it('converts weight units through density.ml', () => {
    expect(convertToMl(240, 'g', milk)).toBeCloseTo(240, 5)
    expect(convertToMl(92, 'g', oil)).toBeCloseTo(100, 5)
    expect(convertToMl(1, 'piece', egg)).toBe(50)
  })

  it('returns null when conversion is impossible', () => {
    expect(convertToMl(null, 'piece', egg)).toBeNull()
    expect(convertToMl(1, 'unknown', milk)).toBeNull()
  })
})

describe('countOf', () => {
  it('returns direct counts for piece, clove, slice, and can', () => {
    expect(countOf(2, 'piece', egg)).toBe(2)
    expect(countOf(3, 'clove', garlic)).toBe(3)
    expect(countOf(2, 'slice', bread)).toBe(2)
    expect(countOf(1, 'can', tomatoes)).toBe(1)
  })

  it('derives a count from weight or volume using density.piece', () => {
    expect(countOf(100, 'g', egg)).toBe(2)
    const pourable = item({ id: 'pourable', name: 'Pourable', density: { cup: 240, piece: 50, ml: 1 } })
    expect(countOf(1, 'cup', pourable)).toBeCloseTo(4.8, 5)
  })

  it('returns null when there is no piece density or no quantity', () => {
    expect(countOf(100, 'g', leafy)).toBeNull()
    expect(countOf(null, 'piece', egg)).toBeNull()
    expect(countOf(null, 'g', egg)).toBeNull()
  })
})
