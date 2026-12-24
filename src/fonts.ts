export const FONT_KEY = 'terminote.font.v1'

export type FontPresetId =
  | 'jetbrains-mono-nerd'
  | 'ibm-plex-mono'
  | 'fira-code'
  | 'cascadia-code'
  | 'hack'
  | 'iosevka'
  | 'system-mono'

export type FontPreset = {
  id: FontPresetId
  label: string
  stack: string
}

export type FontPreference =
  | { kind: 'preset'; id: FontPresetId }
  | { kind: 'custom'; name: string }

export const FONT_PRESETS: readonly FontPreset[] = [
  {
    id: 'jetbrains-mono-nerd',
    label: 'JetBrainsMono Nerd Font',
    stack: '"JetBrainsMono Nerd Font", "JetBrainsMono NF", "JetBrains Mono", "IBM Plex Mono", "Cascadia Code", "SFMono-Regular", Consolas, monospace',
  },
  {
    id: 'ibm-plex-mono',
    label: 'IBM Plex Mono',
    stack: '"IBM Plex Mono", "Cascadia Code", "SFMono-Regular", Consolas, monospace',
  },
  {
    id: 'fira-code',
    label: 'Fira Code',
    stack: '"FiraCode Nerd Font", "Fira Code", "IBM Plex Mono", monospace',
  },
  {
    id: 'cascadia-code',
    label: 'Cascadia Code',
    stack: '"CaskaydiaCove Nerd Font", "Cascadia Code", "SFMono-Regular", Consolas, monospace',
  },
  {
    id: 'hack',
    label: 'Hack',
    stack: '"Hack Nerd Font", "Hack", monospace',
  },
  {
    id: 'iosevka',
    label: 'Iosevka',
    stack: '"Iosevka Nerd Font", "Iosevka", monospace',
  },
  {
    id: 'system-mono',
    label: 'System Mono',
    stack: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace',
  },
] as const

export const DEFAULT_FONT_PREFERENCE: FontPreference = {
  kind: 'preset',
  id: 'jetbrains-mono-nerd',
}

const DEFAULT_STACK = FONT_PRESETS[0].stack
const CUSTOM_FALLBACK_STACK = '"JetBrainsMono Nerd Font", "JetBrainsMono NF", monospace'
const MAX_CUSTOM_FONT_LENGTH = 80

export function sanitizeCustomFontName(raw: string): string {
  const withoutControls = Array.from(raw)
    .filter((char) => {
      const code = char.charCodeAt(0)
      return code >= 32 && code !== 127
    })
    .join('')
  return withoutControls
    .replace(/["'\\;{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CUSTOM_FONT_LENGTH)
}

export function resolveFontStack(pref: FontPreference): string {
  if (pref.kind === 'custom') {
    const safeName = sanitizeCustomFontName(pref.name)
    return safeName ? `"${safeName}", ${CUSTOM_FALLBACK_STACK}` : DEFAULT_STACK
  }
  const preset = FONT_PRESETS.find((item) => item.id === pref.id)
  return preset ? preset.stack : DEFAULT_STACK
}

export function loadFontPreference(storage: Pick<Storage, 'getItem'> = localStorage): FontPreference {
  try {
    const saved = storage.getItem(FONT_KEY)
    if (!saved) return DEFAULT_FONT_PREFERENCE
    const parsed: unknown = JSON.parse(saved)
    if (!parsed || typeof parsed !== 'object') return DEFAULT_FONT_PREFERENCE
    const candidate = parsed as { kind?: unknown; id?: unknown; name?: unknown }
    if (candidate.kind === 'preset' && typeof candidate.id === 'string') {
      const matched = FONT_PRESETS.find((preset) => preset.id === candidate.id)
      return matched ? { kind: 'preset', id: matched.id } : DEFAULT_FONT_PREFERENCE
    }
    if (candidate.kind === 'custom' && typeof candidate.name === 'string') {
      const safeName = sanitizeCustomFontName(candidate.name)
      return safeName ? { kind: 'custom', name: safeName } : DEFAULT_FONT_PREFERENCE
    }
    return DEFAULT_FONT_PREFERENCE
  } catch {
    return DEFAULT_FONT_PREFERENCE
  }
}

export function saveFontPreference(
  pref: FontPreference,
  storage: Pick<Storage, 'setItem'> = localStorage,
): void {
  try {
    const normalized: FontPreference =
      pref.kind === 'custom'
        ? (() => {
            const safeName = sanitizeCustomFontName(pref.name)
            return safeName ? { kind: 'custom', name: safeName } : DEFAULT_FONT_PREFERENCE
          })()
        : pref
    storage.setItem(FONT_KEY, JSON.stringify(normalized))
  } catch {
    // Ignore storage quota or restricted-storage errors.
  }
}
