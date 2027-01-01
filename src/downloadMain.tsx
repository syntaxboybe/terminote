import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './App.css'
import './theme-overrides.css'
import './download.css'
import DownloadPage from './DownloadPage'
import { syncThemeFavicon, THEME_LOGO_COLORS } from './brandLogoTheme'
import type { ThemeId } from './brandLogoTheme'
import { loadFontPreference, resolveFontStack } from './fonts'
import { applyRadius, loadRadius } from './radius'

const THEME_KEY = 'terminote.theme.v1'

function hydrateVisualPreferences() {
  try {
    const savedTheme = localStorage.getItem(THEME_KEY) || 'catppuccin-mocha'
    const themeId: ThemeId = savedTheme in THEME_LOGO_COLORS ? (savedTheme as ThemeId) : 'catppuccin-mocha'
    document.documentElement.classList.add(`theme-${themeId}`)
    document.documentElement.dataset.theme = themeId
    syncThemeFavicon(themeId)

    const fontPref = loadFontPreference(localStorage)
    document.documentElement.style.setProperty('--font-mono', resolveFontStack(fontPref))

    applyRadius(loadRadius(localStorage))
  } catch {
    document.documentElement.classList.add('theme-catppuccin-mocha')
    document.documentElement.dataset.theme = 'catppuccin-mocha'
    syncThemeFavicon('catppuccin-mocha')
  }
}

hydrateVisualPreferences()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DownloadPage />
  </StrictMode>,
)
