# Mobile Shell Redesign (Approach A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a dedicated thumb-first mobile shell (`<= 900px`) for Terminote with bottom tab navigation (`[notes] [folders] [new] [tags] [trash]`), fullscreen mobile editor with Markdown quick-insert toolbar, interactive Preview checkboxes & fenced code `[copy]`, note pinning (`pinned?: boolean`), tabbed horizontal-peek Kanban board, and flat workspace bottom sheet—while keeping desktop (`> 900px`) split panes untouched.

**Architecture:** A responsive `useIsMobile(900)` hook mounts `<MobileWorkspace />` when `matchMedia('(max-width: 900px)')` matches, conditionally rendering only the active mobile screen (zero hidden DOM views). Shared additive upgrades (`pinned?: boolean` and interactive Preview checkboxes + code `[copy]`) land first in core modules (`backup.ts`, `markdownFiles.ts`, `mcp/vault.mjs`, `markdown.tsx`) so mobile, desktop, and MCP sync stay unified.

**Tech Stack:** React 19, TypeScript 7, Vite 8, CSS custom properties (`var(--radius)` squared default, 7 themes, zero drop shadows), Vitest + Testing Library + `axe-core`, Playwright Chromium E2E.

## Global Constraints

- Mobile breakpoint: `<= 900px` (`matchMedia('(max-width: 900px)')`). Desktop (`> 900px`) layout and tests must remain 100% intact.
- Visual tokens: respect `var(--radius)` globally (squared `0px` default), `box-shadow: none` on all sheets/modals/menus, lowercase `[brackets]` strictly on interactive buttons/pills (plain text for note titles, folder names, excerpts), no decorative hero banner, compatible with all 7 themes.
- Accessibility: conditionally mount only the active screen, `>= 44px` bottom-nav touch targets, `>= 16px` inputs (no iOS zoom), `0` `axe-core` violations.
- Direct binaries for commands: `./node_modules/.bin/vitest`, `./node_modules/.bin/oxlint`, `./node_modules/.bin/tsc`, `./node_modules/.bin/vite`, `XDG_CONFIG_HOME=/tmp XDG_CACHE_HOME=/tmp ./node_modules/.bin/playwright test`.
- Keep `packages/terminote-mcp/lib/` in sync via `node packages/terminote-mcp/scripts/sync-mcp.mjs` after touching `mcp/`.

---

### Task 1: Shared `pinned?: boolean` Support Across Backup, Frontmatter & MCP Vault

**Files:**
- Modify: `src/backup.ts`
- Modify: `src/markdownFiles.ts`
- Modify: `mcp/vault.mjs`
- Modify: `mcp/server.mjs`
- Sync: `packages/terminote-mcp/lib/` (via `node packages/terminote-mcp/scripts/sync-mcp.mjs`)
- Test: `src/markdownFiles.test.ts`, `mcp/vault.test.ts`

**Interfaces:**
- Produces: `Note.pinned?: boolean`; frontmatter `pinned: true` round-trip in `noteToMarkdown`/`markdownToNote` & `mcp/vault.mjs`; MCP `create_note` & `update_note` optional `pinned` boolean param.

- [ ] **Step 1: Add failing tests for `pinned: true` round-trip** in `src/markdownFiles.test.ts` and `mcp/vault.test.ts`.
- [ ] **Step 2: Run Vitest on those two files and verify failure.**
  Run: `./node_modules/.bin/vitest run src/markdownFiles.test.ts mcp/vault.test.ts`
- [ ] **Step 3: Implement `pinned?: boolean`** in `src/backup.ts` (type + `validateBackup`), `src/markdownFiles.ts`, `mcp/vault.mjs`, `mcp/server.mjs`, and run `node packages/terminote-mcp/scripts/sync-mcp.mjs`.
- [ ] **Step 4: Re-run Vitest and verify pass.**
  Run: `./node_modules/.bin/vitest run src/markdownFiles.test.ts mcp/vault.test.ts mcp/server.test.ts`

---

### Task 2: Pure Mobile Markdown Helpers & Interactive Preview Checkboxes / Code `[copy]`

**Files:**
- Create: `src/mobileMarkdownTools.ts`
- Create: `src/mobileMarkdownTools.test.ts`
- Modify: `src/markdown.tsx`
- Modify: `src/markdown.test.tsx` (or add tests to existing markdown test file)
- Modify: `src/EditorPane.tsx` (wire `onToggleTaskLine` & `onCopyCode` on desktop Preview too for unified behavior)
- Modify: `src/App.css` (style interactive `.md-task-box` button, `.md-task-item.is-checked .md-task-text` subtle strikethrough, and `.md-code-head` with `[copy]`)

**Interfaces:**
- Produces in `src/mobileMarkdownTools.ts`:
  - `export type MarkdownToolAction = 'h2' | 'bold' | 'list' | 'task' | 'code'`
  - `export function applyMarkdownTool(body: string, selStart: number, selEnd: number, action: MarkdownToolAction): { body: string; selectionStart: number; selectionEnd: number }`
  - `export function toggleTaskLineAt(body: string, lineIndex: number): string`
  - `export function extractNoteExcerpt(body: string): string`
- Produces in `src/markdown.tsx`:
  - `RenderMarkdownOptions.onToggleTaskLine?: (lineIndex: number) => void`
  - `RenderMarkdownOptions.onCopyCode?: (code: string, codeKey: string) => void`
  - `RenderMarkdownOptions.copiedCodeKey?: string | null`

- [ ] **Step 1: Write failing unit tests** in `src/mobileMarkdownTools.test.ts` (all 5 tools with/without selection, `toggleTaskLineAt`, `extractNoteExcerpt`) and interactive Preview checkbox + code `[copy]` tests in `src/markdown.test.tsx`.
- [ ] **Step 2: Run Vitest and verify failure.**
  Run: `./node_modules/.bin/vitest run src/mobileMarkdownTools.test.ts src/markdown.test.tsx`
- [ ] **Step 3: Implement `src/mobileMarkdownTools.ts` and extend `src/markdown.tsx` + `src/EditorPane.tsx` + `src/App.css`.**
- [ ] **Step 4: Re-run Vitest and verify pass.**
  Run: `./node_modules/.bin/vitest run src/mobileMarkdownTools.test.ts src/markdown.test.tsx`

---

### Task 3: Responsive Hook (`useIsMobile`) & Viewport Update (`index.html`)

**Files:**
- Create: `src/useIsMobile.ts`
- Modify: `index.html` (add `interactive-widget=resizes-content` to viewport meta)

**Interfaces:**
- Produces: `export function useIsMobile(maxWidthPx = 900): boolean`

- [ ] **Step 1: Create `src/useIsMobile.ts`** wrapping `window.matchMedia('(max-width: 900px)')` with safe fallback (`false` if `matchMedia` missing) and `change` event listener cleanup.
- [ ] **Step 2: Update `index.html`** viewport meta tag to `width=device-width, initial-scale=1.0, interactive-widget=resizes-content, viewport-fit=cover`.

---

### Task 4: Fullscreen Mobile Editor (`MobileEditorView`) & Tabbed Mobile Kanban (`MobileBoardView`)

**Files:**
- Create: `src/MobileEditorView.tsx`
- Create: `src/MobileBoardView.tsx`

**Interfaces:**
- `MobileEditorView`: receives active `note`, `returnLabel`, `initialMode: 'edit' | 'preview'`, `images`, `saveState`, `onBack`, `onUpdateNote`, `onTogglePin`, `onToggleHidden`, `onPresentNote`, `onExportMarkdown`, `onDeleteNote`, `onRestoreNote`, `onPermanentDeleteNote`, `onAddImages`, `onRemoveImageFromNote`, `onSelectTag`, `formatDate`, `formatStatusLabel`.
  - Renders `[← <returnLabel>]`, `[pin]`/`[unpin]`, `[present]`, `[more]` sheet; editable title / preview heading; tags + inline status stepper; `[edit] | [preview]` tabs; Edit mode (`[find]`, `[wrap]`, `[image]`, auto-growing `16px` textarea, image strip, sticky bottom `[h2] [bold] [list] [task] [code] [done]`); Preview mode (tappable `[x]`/`[ ]` checkboxes, fenced code `[copy]`, dynamic tables).
- `MobileBoardView`: receives `notes`, `onOpenNote`, `onChangeStatus`, `formatDate`, `formatStatusLabel`.
  - Renders status tabs (`[active]`, `[in-progress]`, `[done]`, `[archived]`) with counts + horizontal snap columns (`88%` width so next column peeks) + touch-friendly status move button per card.

- [ ] **Step 1: Implement `src/MobileEditorView.tsx` and `src/MobileBoardView.tsx`.**

---

### Task 5: Mobile Workspace Shell (`MobileWorkspace`), Styles (`mobile.css`) & `App.tsx` Wiring

**Files:**
- Create: `src/MobileWorkspace.tsx`
- Create: `src/mobile.css`
- Modify: `src/App.tsx` (wire `useIsMobile(900)`, `toggleNotePinned`, render `<MobileWorkspace />` on mobile `<= 900px` while keeping shared modals `confirmation`, `renameTarget`, `newFolderOpen`, `keybindHelp`, `SyncModal`, `SlideDeck` mounted at root)
- Create: `src/MobileWorkspace.test.tsx` (jsdom + `axe-core` tests)

**Interfaces:**
- `MobileWorkspace` hosts:
  - Compact topbar (`<BrandLogo /> terminote`, `[palette]`, `[settings]`)
  - Conditional single-screen router (`Notes` / `Board` / `Folders` / `Tags` / `Trash` / `Changelog` / fullscreen `MobileEditorView`)
  - Fixed bottom nav (`[notes] [folders] [new] [tags] [trash]`, `>= 44px` height, `safe-area-inset-bottom`, hidden in Editor)
  - Flat shadowless bottom sheets: `MobileSettingsSheet` (`[sync & agent bridge]`, `[import & export]`, `[palette]`, `[font]`, `[show hidden]`, `[release notes]`, `[github]`), `[palette]` theme & radius sheet, `[font]` sheet, folder `[more]` sheet, notes `[more]` sheet.
  - Note list cards: `PINNED` + `RECENT` sections, plain title, 1-line `extractNoteExcerpt`, folder label, status pill, timestamp, bulk select & Trash controls.

- [ ] **Step 1: Implement `src/MobileWorkspace.tsx` and `src/mobile.css`.**
- [ ] **Step 2: Wire `useIsMobile` & `MobileWorkspace` into `src/App.tsx`.**
- [ ] **Step 3: Write `src/MobileWorkspace.test.tsx`** covering all 5 tabs, master-detail Editor navigation, pinning into `PINNED`, `[edit]`/`[preview]` + Markdown toolbar + Preview checkbox toggle, `[settings]` bottom sheet -> `SyncModal`, and `axe-core` `0` violations across views.
- [ ] **Step 4: Run Vitest on `src/MobileWorkspace.test.tsx` and verify pass.**
  Run: `./node_modules/.bin/vitest run src/MobileWorkspace.test.tsx`

---

### Task 6: Playwright Mobile E2E Update & Full Verification Suite

**Files:**
- Modify: `e2e/mobile.spec.ts` (update to test the new mobile shell at `390x844` and `360x800`: bottom nav, Notes `PINNED` + excerpt, fullscreen Editor `[← notes]`, `[edit]`/`[preview]`, long note uncropped, Markdown toolbar insertion, Preview checkbox toggle, tabbed Kanban board, Folders, Tags, `[settings]` sheet -> `[sync & agent bridge]`, `0` horizontal overflow, `>= 44px` nav targets, `>= 16px` inputs)

- [ ] **Step 1: Update `e2e/mobile.spec.ts` for the new mobile shell.**
- [ ] **Step 2: Run full verification suite:**
  - `./node_modules/.bin/oxlint` (0 errors, 0 new warnings)
  - `./node_modules/.bin/tsc -b`
  - `./node_modules/.bin/vite build`
  - `./node_modules/.bin/vitest run src mcp` (all files pass)
  - `XDG_CONFIG_HOME=/tmp XDG_CACHE_HOME=/tmp ./node_modules/.bin/playwright test` (all desktop + mobile E2E pass)
- [ ] **Step 3: Commit all changes cleanly.**
