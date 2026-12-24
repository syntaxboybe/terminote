import { describe, expect, it } from 'vitest'
import {
  DEFAULT_FONT_PREFERENCE,
  FONT_KEY,
  FONT_PRESETS,
  loadFontPreference,
  resolveFontStack,
  sanitizeCustomFontName,
  saveFontPreference,
} from './fonts'

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial))
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
  }
}

describe('fonts module', () => {
  it('defaults to JetBrainsMono Nerd Font preset', () => {
    expect(DEFAULT_FONT_PREFERENCE).toEqual({ kind: 'preset', id: 'jetbrains-mono-nerd' })
    expect(FONT_PRESETS).toHaveLength(7)
    expect(FONT_PRESETS[0].id).toBe('jetbrains-mono-nerd')
    expect(resolveFontStack(DEFAULT_FONT_PREFERENCE)).toContain('"JetBrainsMono Nerd Font"')
    expect(resolveFontStack(DEFAULT_FONT_PREFERENCE)).toContain('"JetBrainsMono NF"')
  })

  it('resolves every curated preset to its configured stack', () => {
    for (const preset of FONT_PRESETS) {
      expect(resolveFontStack({ kind: 'preset', id: preset.id })).toBe(preset.stack)
    }
  })

  it('sanitizes custom font names against CSS injection and whitespace noise', () => {
    expect(sanitizeCustomFontName('  Victor   Mono  ')).toBe('Victor Mono')
    expect(sanitizeCustomFontName('Fira"; } body { color: red; /*')).toBe('Fira body color: red /*')
    expect(sanitizeCustomFontName("  'Monaspace\\Neon'\n\t ")).toBe('MonaspaceNeon')
    expect(sanitizeCustomFontName('   "" ; {}   ')).toBe('')
    expect(sanitizeCustomFontName('A'.repeat(120)).length).toBe(80)
  })

  it('resolves custom font names quoted with monospace fallback, falling back to default when blank', () => {
    expect(resolveFontStack({ kind: 'custom', name: 'Victor Mono' })).toBe(
      '"Victor Mono", "JetBrainsMono Nerd Font", "JetBrainsMono NF", monospace',
    )
    expect(resolveFontStack({ kind: 'custom', name: '   ";{}  ' })).toBe(
      resolveFontStack(DEFAULT_FONT_PREFERENCE),
    )
  })

  it('persists and loads preset and custom preferences cleanly', () => {
    const storage = createMemoryStorage()

    saveFontPreference({ kind: 'preset', id: 'fira-code' }, storage)
    expect(loadFontPreference(storage)).toEqual({ kind: 'preset', id: 'fira-code' })

    saveFontPreference({ kind: 'custom', name: '  Berkeley Mono  ' }, storage)
    expect(loadFontPreference(storage)).toEqual({ kind: 'custom', name: 'Berkeley Mono' })
  })

  it('falls back to default preference on missing, corrupt, unknown, or blank storage values', () => {
    expect(loadFontPreference(createMemoryStorage())).toEqual(DEFAULT_FONT_PREFERENCE)
    expect(loadFontPreference(createMemoryStorage({ [FONT_KEY]: '{not-json' }))).toEqual(DEFAULT_FONT_PREFERENCE)
    expect(loadFontPreference(createMemoryStorage({ [FONT_KEY]: JSON.stringify({ kind: 'preset', id: 'unknown' }) }))).toEqual(DEFAULT_FONT_PREFERENCE)
    expect(loadFontPreference(createMemoryStorage({ [FONT_KEY]: JSON.stringify({ kind: 'custom', name: '   ' }) }))).toEqual(DEFAULT_FONT_PREFERENCE)
    expect(loadFontPreference(createMemoryStorage({ [FONT_KEY]: JSON.stringify('plain-string') }))).toEqual(DEFAULT_FONT_PREFERENCE)
  })

  it('does not throw if storage.setItem fails', () => {
    const throwingStorage = {
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }
    expect(() => saveFontPreference({ kind: 'preset', id: 'hack' }, throwingStorage)).not.toThrow()
  })
})
