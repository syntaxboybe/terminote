// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { THEME_LOGO_COLORS } from './brandLogoTheme'

describe('theme-aware brand logo & favicon', () => {
  beforeEach(() => {
    HTMLElement.prototype.scrollIntoView = vi.fn()
    localStorage.clear()
    document.head.innerHTML = '<link rel="icon" type="image/png" href="/terminote-logo.png" /><meta name="theme-color" content="#101a13" />'
  })

  afterEach(() => {
    cleanup()
  })

  it('renders an inline theme-aware SVG logo using CSS variables and syncs favicon & theme-color on theme switch', () => {
    render(<App />)

    const logo = document.querySelector<SVGSVGElement>('.brand svg.brand-logo')
    expect(logo).toBeTruthy()
    expect(logo?.getAttribute('aria-hidden')).toBe('true')
    expect(document.querySelector('.brand img.brand-logo')).toBeNull()

    // SVG fills/strokes reference live theme CSS variables
    const markup = logo?.innerHTML ?? ''
    expect(markup).toContain('var(--green)')
    expect(markup).toContain('var(--black)')

    // Initial Catppuccin Mocha theme updates favicon SVG data URL and theme-color meta
    const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    const themeColorMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    expect(iconLink?.type).toBe('image/svg+xml')
    expect(decodeURIComponent(iconLink?.href ?? '')).toContain(THEME_LOGO_COLORS['catppuccin-mocha'].accent)
    expect(themeColorMeta?.content).toBe(THEME_LOGO_COLORS['catppuccin-mocha'].bg)

    // Switch to Nord (6) -> favicon and theme-color update to Nord palette
    fireEvent.keyDown(document, { key: 'P', shiftKey: true })
    fireEvent.keyDown(document, { key: '6' })
    expect(decodeURIComponent(iconLink?.href ?? '')).toContain(THEME_LOGO_COLORS.nord.accent)
    expect(decodeURIComponent(iconLink?.href ?? '')).toContain(THEME_LOGO_COLORS.nord.bg)
    expect(themeColorMeta?.content).toBe(THEME_LOGO_COLORS.nord.bg)

    // Switch to Dracula (7) -> favicon and theme-color update to Dracula palette
    fireEvent.keyDown(document, { key: 'P', shiftKey: true })
    fireEvent.keyDown(document, { key: '7' })
    expect(decodeURIComponent(iconLink?.href ?? '')).toContain(THEME_LOGO_COLORS.dracula.accent)
    expect(decodeURIComponent(iconLink?.href ?? '')).toContain(THEME_LOGO_COLORS.dracula.bg)
    expect(themeColorMeta?.content).toBe(THEME_LOGO_COLORS.dracula.bg)
  })
})
