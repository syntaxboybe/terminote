import { BRAND_LOGO_CHEVRON_PATH, BRAND_LOGO_PAGE_PATH } from './brandLogoTheme'

export default function BrandLogo() {
  return (
    <svg
      className="brand-logo"
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
    >
      <path d={BRAND_LOGO_PAGE_PATH} fill="var(--green)" />
      <path
        d={BRAND_LOGO_CHEVRON_PATH}
        fill="none"
        stroke="var(--black)"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="32" y="40" width="18" height="7" rx="2.5" fill="var(--black)" />
    </svg>
  )
}
