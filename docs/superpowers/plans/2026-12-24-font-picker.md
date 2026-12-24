# Font Picker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a persistent `[font]` (`Shift+O`) picker to Terminote with 7 curated local monospace presets plus an inline custom font input, defaulting to JetBrainsMono Nerd Font.

**Architecture:** Extract pure font preset definitions, custom font name sanitization, CSS `font-family` stack resolution, and `localStorage` persistence into `src/fonts.ts`. Wire `App.tsx` to sync `--app-font-family` on `document.documentElement` (consumed by `:root` in `src/index.css`) and render a `.font-picker` dropdown next to `[palette]` with ARIA-clean preset `role="menu"` plus a sibling inline custom form.

**Tech Stack:** React 19, TypeScript 7, Vite 8, Vitest 5, Testing Library, axe-core, oxlint.

## Global Constraints

- Default font preference is `jetbrains-mono-nerd` (`"JetBrainsMono Nerd Font", "JetBrainsMono NF", "JetBrains Mono", "IBM Plex Mono", "Cascadia Code", "SFMono-Regular", Consolas, monospace`).
- No remote webfonts or CDN stylesheets; local fonts only.
- Storage key is `terminote.font.v1`.
- Topbar trigger label is `[font]` with `o` highlighted as mnemonic (`Shift+O`), `aria-label="Choose font"`, no icon glyphs.
- Valid ARIA semantics: preset items live inside `role="menu"`, custom `<form>` is a sibling inside `.font-menu` so `axe-core` passes with zero violations.

---

### Task 1: Font Preference Module (`src/fonts.ts`)

**Files:**
- Create: `src/fonts.ts`
- Test: `src/fonts.test.ts`

**Interfaces:**
- Produces:
  - `FONT_KEY: 'terminote.font.v1'`
  - `FontPresetId`, `FontPreset`, `FontPreference`
  - `FONT_PRESETS: readonly FontPreset[]`
  - `DEFAULT_FONT_PREFERENCE: FontPreference`
  - `sanitizeCustomFontName(raw: string): string`
  - `resolveFontStack(pref: FontPreference): string`
  - `loadFontPreference(storage?: Pick<Storage, 'getItem'>): FontPreference`
  - `saveFontPreference(pref: FontPreference, storage?: Pick<Storage, 'setItem'>): void`

- [ ] **Step 1: Write failing unit tests in `src/fonts.test.ts`**
  Cover default preference, all 7 presets, custom name sanitization (quotes/semicolons/braces/backslashes/control chars/whitespace/80-char cap), `resolveFontStack` quoting and fallback, and `loadFontPreference` / `saveFontPreference` round-trip and malformed input fallbacks.
- [ ] **Step 2: Run `./node_modules/.bin/vitest run src/fonts.test.ts`**
  Expected: FAIL (module `./fonts` does not exist yet).
- [ ] **Step 3: Implement `src/fonts.ts`**
  Write minimal, pure, immutable implementation matching all interfaces above.
- [ ] **Step 4: Run `./node_modules/.bin/vitest run src/fonts.test.ts`**
  Expected: PASS.

---

### Task 2: Root CSS, Topbar `[font]` Picker, Keyboard Navigation, and Accessibility

**Files:**
- Modify: `src/index.css:1-10`
- Modify: `src/App.css:36,91,93`
- Modify: `src/theme-picker-overrides.css:1-2`
- Modify: `src/App.tsx` (imports, `renderMnemonicLabel`, state/effects, keyboard handlers, topbar JSX, help modal)
- Test: `src/App.accessibility.test.tsx`

**Interfaces:**
- Consumes: `FONT_KEY`, `FONT_PRESETS`, `FontPreference`, `loadFontPreference`, `resolveFontStack`, `sanitizeCustomFontName`, `saveFontPreference` from `./fonts`.

- [ ] **Step 1: Add failing component & accessibility tests to `src/App.accessibility.test.tsx`**
  - Verify `[font]` button text, `aria-label="Choose font"`, `.mnemonic-key` is `'o'`, no icon glyphs.
  - Verify default `--app-font-family` on `document.documentElement` includes `JetBrainsMono Nerd Font`.
  - Verify `Shift+O` toggles `.font-menu` and mutually excludes `[palette]`, `[io]`, `[workspace]`.
  - Verify arrow navigation, `Enter`, and number shortcut (`2` → IBM Plex Mono) update `--app-font-family`, persist to `terminote.font.v1`, close menu, and restore focus to `.font-trigger`.
  - Verify custom font input accepts keys like `j`, `k`, `1`, `h` without triggering menu shortcuts, applies on submit, persists across remount, ignores blank submit, and closes on `Escape`.
  - Verify `axe` reports zero violations with `.font-menu` open.
- [ ] **Step 2: Run `./node_modules/.bin/vitest run src/App.accessibility.test.tsx`**
  Expected: FAIL (no `[font]` button / `--app-font-family` yet).
- [ ] **Step 3: Update `src/index.css`, `src/App.css`, `src/theme-picker-overrides.css`, and `src/App.tsx`**
  - Wire `--app-font-family` in `src/index.css`.
  - Style `.font-picker`, `.font-trigger`, `.font-menu`, `.font-menu-list`, `.font-custom-form` in `src/theme-picker-overrides.css` and `.top-actions` selectors in `src/App.css`.
  - Add `fontPref`, `fontMenuOpen`, `customFontInput` state, outside-click/auto-focus effect, `--app-font-family` sync effect, `Shift+O` and in-menu keyboard handling, topbar `.font-picker`, and `O` in help modal.
- [ ] **Step 4: Run full verification**
  - `./node_modules/.bin/vitest run src`
  - `./node_modules/.bin/oxlint`
  - `./node_modules/.bin/tsc -b`
  - `./node_modules/.bin/vite build`
  Expected: All pass cleanly with zero warnings/errors.
- [ ] **Step 5: Commit implementation**
  Stage plan + source + tests and commit with conventional commit message.
