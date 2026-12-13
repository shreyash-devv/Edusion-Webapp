import { describe, expect, it } from 'vitest'
import { preferencesInput } from '../src/validation/schemas'

describe('accessibility preferences schema', () => {
  it('accepts known keys with small values, and an empty object', () => {
    const ok = preferencesInput.safeParse({ text: 2, lh: 1, font: true, contrast: 2, guide: 1, motion: false, rate: 1.25, voice: 'Microsoft Aria', t: 1759500000000 })
    expect(ok.success).toBe(true)
    expect(preferencesInput.safeParse({}).success).toBe(true)
    expect(preferencesInput.safeParse({ prof: ['reading', 'focus'] }).success).toBe(true)
  })
  it('rejects unknown keys, wrong types and out-of-range levels', () => {
    expect(preferencesInput.safeParse({ text: 2, evil: '<script>' }).success).toBe(false)
    expect(preferencesInput.safeParse({ text: 9 }).success).toBe(false)
    expect(preferencesInput.safeParse({ text: 1.5 }).success).toBe(false)
    expect(preferencesInput.safeParse({ font: 'yes' }).success).toBe(false)
    expect(preferencesInput.safeParse({ rate: 10 }).success).toBe(false)
    expect(preferencesInput.safeParse({ prof: ['admin'] }).success).toBe(false)
    expect(preferencesInput.safeParse([]).success).toBe(false)
    expect(preferencesInput.safeParse(null).success).toBe(false)
  })
  it('caps the size of free text', () => {
    expect(preferencesInput.safeParse({ voice: 'x'.repeat(121) }).success).toBe(false)
  })
})
