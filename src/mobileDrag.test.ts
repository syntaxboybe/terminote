import { describe, expect, it } from 'vitest'
import {
  computeAutoScrollStep,
  computeBinaryDropPosition,
  computeFolderDropMode,
} from './mobileDrag'

describe('mobileDrag pure helpers', () => {
  it('computes before/after split around midpoint for binary drop zones', () => {
    const rect = { top: 100, height: 60 }
    expect(computeBinaryDropPosition(100, rect)).toBe('before')
    expect(computeBinaryDropPosition(129, rect)).toBe('before')
    expect(computeBinaryDropPosition(130, rect)).toBe('after')
    expect(computeBinaryDropPosition(160, rect)).toBe('after')
  })

  it('computes 3-zone before/into/after for sibling folders and into for non-siblings', () => {
    const rect = { top: 100, height: 100 }
    expect(computeFolderDropMode(115, rect, true)).toBe('before')
    expect(computeFolderDropMode(150, rect, true)).toBe('into')
    expect(computeFolderDropMode(185, rect, true)).toBe('after')

    // Non-siblings only allow nesting into target folder
    expect(computeFolderDropMode(115, rect, false)).toBe('into')
    expect(computeFolderDropMode(185, rect, false)).toBe('into')
  })

  it('computes smooth auto-scroll delta near top and bottom edges only', () => {
    const container = { top: 50, bottom: 750 }
    expect(computeAutoScrollStep(400, container)).toBe(0)
    expect(computeAutoScrollStep(60, container)).toBeLessThan(0)
    expect(computeAutoScrollStep(740, container)).toBeGreaterThan(0)
    expect(Math.abs(computeAutoScrollStep(50, container))).toBeLessThanOrEqual(14)
    expect(computeAutoScrollStep(750, container)).toBeLessThanOrEqual(14)
  })
})
