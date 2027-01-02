// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import {
  applyFontPreference,
  DEFAULT_FONT_PREFERENCE,
  ensureFontLoaded,
  FONT_KEY,
  FONT_PRESETS,
  getExternalFontStylesheetUrl,
  loadFontPreference,
  resolveFontStack,
  sanitizeCustomFontName,
  saveFontPreference,
} from './fonts'

afterEach(() => {
  document.documentElement.style.removeProperty('--app-font-family')
  document.documentElement.style.removeProperty('--font-mono')
  document.head.querySelectorAll('link[data-terminote-font]').forEach((el) => el.remove())
})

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
      '"Victor Mono", "JetBrainsMono Nerd Font", "JetBrainsMono NF", "JetBrains Mono", monospace',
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

  it('resolves external webfont stylesheet URLs for iosevka and custom fonts while skipping bundled presets', () => {
    expect(getExternalFontStylesheetUrl({ kind: 'preset', id: 'jetbrains-mono-nerd' })).toBeNull()
    expect(getExternalFontStylesheetUrl({ kind: 'preset', id: 'ibm-plex-mono' })).toBeNull()
    expect(getExternalFontStylesheetUrl({ kind: 'preset', id: 'fira-code' })).toBeNull()
    expect(getExternalFontStylesheetUrl({ kind: 'preset', id: 'cascadia-code' })).toBeNull()
    expect(getExternalFontStylesheetUrl({ kind: 'preset', id: 'hack' })).toBeNull()
    expect(getExternalFontStylesheetUrl({ kind: 'preset', id: 'system-mono' })).toBeNull()
    expect(getExternalFontStylesheetUrl({ kind: 'preset', id: 'iosevka' })).toContain('@fontsource/iosevka')
    expect(getExternalFontStylesheetUrl({ kind: 'custom', name: 'Victor Mono' })).toBe(
      'https://fonts.googleapis.com/css2?family=Victor+Mono:wght@400;700&display=swap',
    )
    expect(getExternalFontStylesheetUrl({ kind: 'custom', name: '   ' })).toBeNull()
  })

  it('applies both --app-font-family and --font-mono and injects deduplicated external font stylesheets', () => {
    applyFontPreference({ kind: 'preset', id: 'ibm-plex-mono' }, document)
    expect(document.documentElement.style.getPropertyValue('--app-font-family')).toContain('"IBM Plex Mono"')
    expect(document.documentElement.style.getPropertyValue('--font-mono')).toContain('"IBM Plex Mono"')
    expect(document.head.querySelectorAll('link[data-terminote-font]')).toHaveLength(0)

    applyFontPreference({ kind: 'preset', id: 'iosevka' }, document)
    applyFontPreference({ kind: 'preset', id: 'iosevka' }, document)
    const iosevkaLinks = document.head.querySelectorAll('link[data-terminote-font="preset:iosevka"]')
    expect(iosevkaLinks).toHaveLength(1)
    expect(iosevkaLinks[0].getAttribute('rel')).toBe('stylesheet')

    ensureFontLoaded({ kind: 'custom', name: 'Space Mono' }, document)
    ensureFontLoaded({ kind: 'custom', name: 'Space Mono' }, document)
    const customLinks = document.head.querySelectorAll('link[data-terminote-font="custom:space mono"]')
    expect(customLinks).toHaveLength(1)
    expect(customLinks[0].getAttribute('href')).toBe(
      'https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&display=swap',
    )
  })
})
