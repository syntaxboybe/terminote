# Font Picker Design

**Date:** 2026-12-24
**Status:** Draft for review

## Goal

Allow users to select their preferred monospace font in Terminote from curated local presets or a custom font family name, persisted in `localStorage`, while keeping **JetBrainsMono Nerd Font** as the default font across the entire workspace.

## Scope

### In Scope
- Pure font preference module (`src/fonts.ts`) defining curated local monospace presets, `JetBrainsMono Nerd Font` default, custom font name sanitization/quoting, CSS stack resolution, and `localStorage` persistence (`terminote.font.v1`).
- Whole-app CSS custom property (`--app-font-family`) wired to `:root` in `src/index.css` and synchronized from `App` on mount and selection change.
- Dedicated `[font]` topbar dropdown next to `[palette]` with `Shift+O` mnemonic (`o` highlighted in `[font]`).
- Dropdown popover containing:
  - `role="menu"` list of 7 curated monospace presets (each previewed in its own font family) with `1`–`7` number shortcuts and arrow/`j`/`k`/`Home`/`End`/`Enter`/`Space` keyboard navigation.
  - Inline custom font form below a separator (`<input>` + `[apply]` button) for typing any locally installed font family name.
- Mutual exclusion with `[workspace]`, `[palette]`, `[io]`, and pane context menus, plus outside-click and `Escape` dismissal.
- Keyboard shortcuts modal update (`O` added to `Shift + highlighted letter` list).
- Unit tests (`src/fonts.test.ts`) and component/accessibility tests (`src/App.accessibility.test.tsx`).

### Out of Scope
- Bundling or fetching remote webfonts / CDN stylesheets (Terminote stays local-first and offline-safe).
- Per-pane or editor-only font overrides (font applies uniformly across `:root`).
- Font size, line-height, or ligature toggles (separate future preference if ever needed).

## Architecture

### 1. Font Preference Module (`src/fonts.ts`)

Pure, immutable helpers with zero React dependencies:

```ts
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
```

#### Curated Presets (`FONT_PRESETS`)
Ordered `1`–`7`, defaulting to `DEFAULT_FONT_PREFERENCE = { kind: 'preset', id: 'jetbrains-mono-nerd' }`:

1. `jetbrains-mono-nerd` — **JetBrainsMono Nerd Font**
   `"JetBrainsMono Nerd Font", "JetBrainsMono NF", "JetBrains Mono", "IBM Plex Mono", "Cascadia Code", "SFMono-Regular", Consolas, monospace`
2. `ibm-plex-mono` — **IBM Plex Mono**
   `"IBM Plex Mono", "Cascadia Code", "SFMono-Regular", Consolas, monospace`
3. `fira-code` — **Fira Code**
   `"FiraCode Nerd Font", "Fira Code", "IBM Plex Mono", monospace`
4. `cascadia-code` — **Cascadia Code**
   `"CaskaydiaCove Nerd Font", "Cascadia Code", "SFMono-Regular", Consolas, monospace`
5. `hack` — **Hack**
   `"Hack Nerd Font", "Hack", monospace`
6. `iosevka` — **Iosevka**
   `"Iosevka Nerd Font", "Iosevka", monospace`
7. `system-mono` — **System Mono**
   `ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace`

#### Custom Font Sanitization & Resolution
- `sanitizeCustomFontName(raw: string): string`:
  - Strips control characters (`[\u0000-\u001f\u007f]`), quotes (`"`, `'`), backslashes (`\`), semicolons (`;`), braces (`{`, `}`), and collapses surrounding/internal excess whitespace.
  - Truncates to a safe maximum length (80 chars).
  - Returns `''` if nothing usable remains.
- `resolveFontStack(pref: FontPreference): string`:
  - For `{ kind: 'preset', id }`: looks up the preset stack (falling back to `jetbrains-mono-nerd` if unknown).
  - For `{ kind: 'custom', name }`: sanitizes `name`; if non-empty, returns `"${safeName}", "JetBrainsMono Nerd Font", "JetBrainsMono NF", monospace`; if empty, falls back to the default `jetbrains-mono-nerd` stack.

#### Persistence
- `loadFontPreference(storage: Pick<Storage, 'getItem'> = localStorage): FontPreference`:
  - Parses JSON from `storage.getItem(FONT_KEY)`.
  - Validates `{ kind: 'preset', id }` against `FONT_PRESETS`, or `{ kind: 'custom', name }` with non-empty `sanitizeCustomFontName(name)`.
  - On missing, invalid JSON, or unknown shape, returns `DEFAULT_FONT_PREFERENCE`.
- `saveFontPreference(pref: FontPreference, storage: Pick<Storage, 'setItem'> = localStorage): void`:
  - Serializes and writes to `FONT_KEY` inside a `try/catch` so storage quota / private-mode errors never crash the app.

### 2. Root Styling (`src/index.css` & `src/theme-picker-overrides.css`)

- `src/index.css`:
  ```css
  :root {
    font-family: var(--app-font-family, "JetBrainsMono Nerd Font", "JetBrainsMono NF", "JetBrains Mono", "IBM Plex Mono", "Cascadia Code", "SFMono-Regular", Consolas, monospace);
  }
  ```
- In `App.tsx`, a `useEffect` applies the resolved stack on mount and whenever `fontPref` changes:
  ```ts
  useEffect(() => {
    saveFontPreference(fontPref)
    document.documentElement.style.setProperty('--app-font-family', resolveFontStack(fontPref))
  }, [fontPref])
  ```
- `src/App.css` and `src/theme-picker-overrides.css`:
  - Add `.top-actions > .font-picker` alongside `.top-actions > .theme-picker`, and `.top-actions .font-trigger` in the `max-width: 400px` compact rule.
  - Reuse `.theme-trigger` / `.theme-menu` visual language for `.font-picker`, `.font-trigger`, `.font-menu`, `.font-menu-list`, and `.font-custom-form` (input + `[apply]` button matching existing `.panel` / `--line-bright` / `--green` tokens and `max-width: 560px` responsive rules).

### 3. Topbar UI & Mnemonic (`src/App.tsx`)

- Update `renderMnemonicLabel(label: string, mnemonicIndex = 0)`:
  - Highlights the character at `mnemonicIndex` with `<span className="mnemonic-key">`, keeping existing `mnemonicIndex = 0` calls unchanged.
  - Font button renders `renderMnemonicLabel('font', 1)` → `[f` **`o`** `nt]`.
- Placement in `.top-actions`: immediately after `[palette]` and before `[io]`.
- Trigger attributes:
  - `className="font-trigger"`
  - `data-tooltip="Choose font (Shift+O)"`
  - `aria-label="Choose font"`
  - `aria-expanded={fontMenuOpen}`
  - Clicking closes `workspaceMenuOpen`, `themeMenuOpen`, `backupMenuOpen`, and `paneContextMenu`, then toggles `fontMenuOpen`.
- Popover structure (`.font-menu`) for valid ARIA semantics (`axe-core` clean):
  - Outer container `<div className="font-menu">` (not `role="menu"`, so the sibling form does not violate `aria-required-children`).
  - Inner preset menu `<div className="font-menu-list" role="menu" aria-label="Choose font">`:
    - 7 buttons with `role="menuitem"`, `aria-label={preset.label}`, `className={isSelected ? 'selected' : ''}`, `style={{ fontFamily: preset.stack }}`.
    - Label text formatted as `[${preset.label.toLowerCase()}]` + `<kbd>{index + 1}</kbd>` (no icon glyphs, matching existing bracketed UI convention).
  - `<div className="menu-separator" role="separator" />`
  - `<form className="font-custom-form" onSubmit={...}>`:
    - `<input type="text" aria-label="Custom font family" placeholder="Custom font..." value={customFontInput} onChange={...} />`
    - `<button type="submit" aria-label="Apply custom font" className={fontPref.kind === 'custom' ? 'selected' : ''}>[apply]</button>`
    - When `fontPref.kind === 'custom'`, opening the menu pre-populates `customFontInput` with `fontPref.name`; when a preset is active, `customFontInput` clears or holds draft text cleanly without mutating active state until submitted.
    - Submitting a sanitized non-empty name sets `{ kind: 'custom', name }`, closes the menu, and returns focus to `.font-trigger`. Submitting a blank or empty-after-sanitization input is a no-op and keeps focus in the input so an accidental Enter never overwrites the current font.

### 4. Keyboard & Focus Behavior

- **Global toggle**: `Shift+O` closes `workspaceMenuOpen`, `themeMenuOpen`, `backupMenuOpen`, `paneContextMenu`, and toggles `fontMenuOpen`.
- **Mutual exclusion**:
  - Opening `[workspace]` (`Shift+W`), `[palette]` (`Shift+P`), or `[io]` (`Shift+I`) closes `fontMenuOpen` (and vice versa in keyboard handler guards).
  - Outside pointerdown (`.font-picker`) closes `fontMenuOpen`.
  - Global `Escape` closes `fontMenuOpen` and returns focus to `.font-trigger`.
- **Auto-focus on open**:
  - Focuses the `.font-menu [role="menuitem"].selected` item if a preset is active, otherwise focuses the custom font `<input>` if a custom font is active (falling back to the first menuitem).
- **In-menu keyboard handling** (when `fontMenuOpen` is true):
  - Because `shouldHandleGlobalShortcut` returns `false` when target is `INPUT` (except `Escape` and `Ctrl/Cmd+F/K`), typing letters/numbers/spaces/arrows inside the custom font `<input>` works natively with zero shortcut interference.
  - Pressing `Escape` inside the `<input>` closes the menu and restores focus to `.font-trigger`.
  - Pressing `Enter` inside the `<input>` submits `.font-custom-form`.
  - When focus is NOT on the `<input>` (i.e. on preset menuitems or menu container):
    - `Escape`, `ArrowLeft`, `h`, or `Shift+O`: close menu and focus `.font-trigger`.
    - `ArrowDown`/`j`, `ArrowUp`/`k`, `Home`, `End`: cycle focus across preset `[role="menuitem"]` items via `stepMenuFocus`.
    - `Enter` / `Space`: activate focused menuitem.
    - `1`–`7` (without Shift): select corresponding preset immediately, close menu, and focus `.font-trigger`.
- **Help modal**: Update `Shift + highlighted letter` hint in `keybind-modal` to include `O`: `(F/M/W/H/P/O/I/N/A/T/U/D/R/E/C/L/B)`.

## Error Handling

- Invalid or corrupted `terminote.font.v1` JSON in `localStorage` → silently falls back to `DEFAULT_FONT_PREFERENCE` (`jetbrains-mono-nerd`).
- `localStorage.setItem` failure (quota exceeded / restricted storage) → caught cleanly without throwing.
- Malicious or malformed custom font names (CSS injection characters like `;`, `}`, `"`, `\`, control chars) → stripped by `sanitizeCustomFontName`, always quoted inside CSS `font-family` string, with monospace fallback stack appended.
- Uninstalled font name → browser naturally falls back to `"JetBrainsMono Nerd Font", "JetBrainsMono NF", monospace`.

## Testing Plan

### Unit Tests (`src/fonts.test.ts`)
- Default preference is `jetbrains-mono-nerd` and resolves to the `JetBrainsMono Nerd Font` stack.
- Every curated preset resolves to its expected stack.
- `sanitizeCustomFontName` strips quotes, semicolons, braces, backslashes, control chars, trims whitespace, and caps length.
- `resolveFontStack` quotes custom font names and appends monospace fallback; blank/invalid custom names fall back to default stack.
- `loadFontPreference` / `saveFontPreference` round-trip presets and custom fonts, and gracefully fall back on corrupt JSON, unknown preset IDs, or empty custom names.

### Component & Accessibility Tests (`src/App.accessibility.test.tsx`)
- Topbar renders `[font]` button with `aria-label="Choose font"` and `.mnemonic-key` equal to `'o'`, with no icon glyphs.
- Default mount sets `--app-font-family` on `document.documentElement` to the `JetBrainsMono Nerd Font` stack.
- `Shift+O` toggles `.font-menu` open/closed and closes `[palette]` / `[io]` / `[workspace]`.
- Arrow navigation, `Enter`, and direct number shortcut (`2` → IBM Plex Mono) update `--app-font-family`, persist to `terminote.font.v1`, close menu, and restore focus to `.font-trigger`.
- Custom font input allows typing letters/numbers (including `j`, `k`, `1`, `h`) without triggering shortcuts, applies on submit, updates `--app-font-family`, and survives remount.
- `axe-core` audit reports zero violations with the `[font]` menu open.
