import { syncNativeThemeColors } from './nativeBridge'

export type ThemeLogoPalette = {
  bg: string
  accent: string
  border: string
}

export const THEME_LOGO_COLORS = {
  terminal: { bg: '#090d0b', accent: '#9be28f', border: '#5b9b5d' },
  'catppuccin-mocha': { bg: '#11111b', accent: '#a6e3a1', border: '#74c7ec' },
  'catppuccin-latte': { bg: '#eff1f5', accent: '#40a02b', border: '#1e66f5' },
  'rose-pine': { bg: '#191724', accent: '#9ccfd8', border: '#c4a7e7' },
  'rose-pine-dawn': { bg: '#faf4ed', accent: '#286983', border: '#907aa9' },
  nord: { bg: '#242933', accent: '#88c0d0', border: '#81a1c1' },
  dracula: { bg: '#1e1f29', accent: '#50fa7b', border: '#bd93f9' },
} as const satisfies Record<string, ThemeLogoPalette>

export type ThemeId = keyof typeof THEME_LOGO_COLORS

export const BRAND_LOGO_PAGE_PATH = 'M16 6 H39 V18 Q39 23 44 23 H58 V48 Q58 58 48 58 H16 Q6 58 6 48 V16 Q6 6 16 6 Z'
export const BRAND_LOGO_CHEVRON_PATH = 'M18 22 L30 32 L18 42'

export function buildThemeFaviconUrl(theme: ThemeId): string {
  const { bg, accent, border } = THEME_LOGO_COLORS[theme] ?? THEME_LOGO_COLORS.terminal
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">',
    `<rect x="1" y="1" width="62" height="62" rx="10" fill="${bg}" stroke="${border}" stroke-width="2"/>`,
    '<g transform="translate(6 6) scale(0.8125)">',
    `<path d="${BRAND_LOGO_PAGE_PATH}" fill="${accent}"/>`,
    `<path d="${BRAND_LOGO_CHEVRON_PATH}" fill="none" stroke="${bg}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<rect x="32" y="40" width="18" height="7" rx="2.5" fill="${bg}"/>`,
    '</g>',
    '</svg>',
  ].join('')
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

export function syncThemeFavicon(theme: ThemeId): void {
  if (typeof document === 'undefined') return
  const palette = THEME_LOGO_COLORS[theme] ?? THEME_LOGO_COLORS.terminal
  let iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  if (!iconLink) {
    iconLink = document.createElement('link')
    iconLink.rel = 'icon'
    document.head.appendChild(iconLink)
  }
  iconLink.type = 'image/svg+xml'
  iconLink.href = buildThemeFaviconUrl(theme)

  const themeColorMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (themeColorMeta) themeColorMeta.content = palette.bg

  const isLight = theme === 'catppuccin-latte' || theme === 'rose-pine-dawn'
  syncNativeThemeColors(palette.bg, isLight)
}
