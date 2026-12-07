import { describe, expect, it } from 'vitest'
import {
  convertWeightInput,
  escapeCsvCell,
  formatRupees,
  indianDateToIso,
  payableFor,
  weightToKg,
} from './format'

describe('web format & financial utilities', () => {
  describe('formatRupees', () => {
    it('formats positive and negative amounts with Indian grouping', () => {
      expect(formatRupees('127750.00')).toBe('₹1,27,750')
      expect(formatRupees('30314.87')).toBe('₹30,314.87')
      expect(formatRupees('-0.50')).toBe('-₹0.50')
      expect(formatRupees('-0.00')).toBe('₹0')
      expect(formatRupees('0')).toBe('₹0')
    })

    it('does not throw on malformed input', () => {
      expect(formatRupees('')).toBe('₹')
      expect(formatRupees('invalid')).toBe('₹invalid')
    })
  })

  describe('convertWeightInput', () => {
    it('converts accurately between quintals and kg without 100x drift', () => {
      expect(convertWeightInput('12.5', 'quintal', 'kg')).toBe('1250')
      expect(convertWeightInput('1250', 'kg', 'quintal')).toBe('12.5')
      expect(convertWeightInput('12.55', 'quintal', 'kg')).toBe('1255')
      expect(convertWeightInput('1255', 'kg', 'quintal')).toBe('12.55')
      expect(convertWeightInput('125.5', 'kg', 'quintal')).toBe('1.26')
      expect(convertWeightInput('', 'quintal', 'kg')).toBe('')
    })
  })

  describe('weightToKg & payableFor', () => {
    it('computes exact kg and half-up rounded payable rupees', () => {
      expect(weightToKg('5.25', 'quintal')).toBe('525.000')
      expect(weightToKg('525.5', 'kg')).toBe('525.500')
      expect(payableFor('100.000', '250.00')).toBe('25000.00')
      expect(payableFor('1.005', '100.01')).toBe('100.51')
    })
  })

  describe('indianDateToIso', () => {
    it('validates real calendar dates and rejects invalid ones', () => {
      expect(indianDateToIso('08-12-2026')).toBe('2026-12-08')
      expect(indianDateToIso('31-02-2026')).toBeNull()
      expect(indianDateToIso('2026-12-08')).toBeNull()
    })
  })

  describe('escapeCsvCell', () => {
    it('escapes commas, quotes, newlines, and spreadsheet formula prefixes', () => {
      expect(escapeCsvCell('Hello, "world"')).toBe('"Hello, ""world"""')
      expect(escapeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)")
      expect(escapeCsvCell('+919491234567')).toBe("'+919491234567")
      expect(escapeCsvCell(null)).toBe('')
    })
  })
})
