export const RADIUS_STORAGE_KEY = 'terminote.radius.v1'
export const DEFAULT_RADIUS = 0
export const MIN_RADIUS = 0
export const MAX_RADIUS = 16

export type RadiusPreset = {
  id: 'square' | 'subtle' | 'soft' | 'round'
  label: string
  px: number
}

export const RADIUS_PRESETS: readonly RadiusPreset[] = [
  { id: 'square', label: 'square', px: 0 },
  { id: 'subtle', label: 'subtle', px: 2 },
  { id: 'soft', label: 'soft', px: 4 },
  { id: 'round', label: 'round', px: 8 },
]

export function clampRadius(value: unknown): number {
  if (value === null || value === undefined || value === '') return DEFAULT_RADIUS
  const numeric = typeof value === 'number' ? value : Number(String(value).trim())
  if (!Number.isFinite(numeric)) return DEFAULT_RADIUS
  return Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, Math.round(numeric)))
}

export function loadRadius(storage?: Storage): number {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined)
    if (!store) return DEFAULT_RADIUS
    const raw = store.getItem(RADIUS_STORAGE_KEY)
    if (raw === null) return DEFAULT_RADIUS
    return clampRadius(raw)
  } catch {
    return DEFAULT_RADIUS
  }
}

export function saveRadius(px: number, storage?: Storage): void {
  const clamped = clampRadius(px)
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined)
    store?.setItem(RADIUS_STORAGE_KEY, String(clamped))
  } catch {
    /* Storage unavailable or full; preference still applies for this session. */
  }
}

export function applyRadius(px: number, root?: HTMLElement): void {
  const clamped = clampRadius(px)
  const target = root ?? (typeof document !== 'undefined' ? document.documentElement : undefined)
  if (!target) return
  target.style.setProperty('--radius', `${clamped}px`)
  target.style.setProperty('--radius-sm', `${Math.max(0, Math.round(clamped * 0.5))}px`)
  target.style.setProperty('--radius-lg', `${Math.min(20, Math.round(clamped * 1.5))}px`)
}
