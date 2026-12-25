// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import {
  applyRadius,
  clampRadius,
  DEFAULT_RADIUS,
  loadRadius,
  RADIUS_PRESETS,
  RADIUS_STORAGE_KEY,
  saveRadius,
} from './radius'

afterEach(() => {
  localStorage.clear()
  document.documentElement.style.removeProperty('--radius')
  document.documentElement.style.removeProperty('--radius-sm')
  document.documentElement.style.removeProperty('--radius-lg')
})

describe('corner radius preferences', () => {
  it('defaults globally to 0px squared and exposes square/subtle/soft/round presets', () => {
    expect(DEFAULT_RADIUS).toBe(0)
    expect(loadRadius()).toBe(0)
    expect(RADIUS_PRESETS.map((p) => p.px)).toEqual([0, 2, 4, 8])
  })

  it('clamps numeric and string inputs cleanly to integer [0, 16]', () => {
    expect(clampRadius(-5)).toBe(0)
    expect(clampRadius(0)).toBe(0)
    expect(clampRadius(3.6)).toBe(4)
    expect(clampRadius('8')).toBe(8)
    expect(clampRadius('99')).toBe(16)
    expect(clampRadius('abc')).toBe(0)
    expect(clampRadius(null)).toBe(0)
    expect(clampRadius(Number.NaN)).toBe(0)
  })

  it('persists and restores radius in localStorage safely', () => {
    saveRadius(6)
    expect(localStorage.getItem(RADIUS_STORAGE_KEY)).toBe('6')
    expect(loadRadius()).toBe(6)

    saveRadius(40)
    expect(localStorage.getItem(RADIUS_STORAGE_KEY)).toBe('16')
    expect(loadRadius()).toBe(16)

    localStorage.setItem(RADIUS_STORAGE_KEY, 'corrupt')
    expect(loadRadius()).toBe(0)
  })

  it('applies --radius, --radius-sm, and --radius-lg CSS custom properties', () => {
    applyRadius(0)
    expect(document.documentElement.style.getPropertyValue('--radius')).toBe('0px')
    expect(document.documentElement.style.getPropertyValue('--radius-sm')).toBe('0px')
    expect(document.documentElement.style.getPropertyValue('--radius-lg')).toBe('0px')

    applyRadius(8)
    expect(document.documentElement.style.getPropertyValue('--radius')).toBe('8px')
    expect(document.documentElement.style.getPropertyValue('--radius-sm')).toBe('4px')
    expect(document.documentElement.style.getPropertyValue('--radius-lg')).toBe('12px')
  })
})
