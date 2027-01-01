# Terminote Mobile Shell Redesign (Approach A)

**Date:** 2027-01-01
**Status:** Approved for planning
**Scope:** Mobile viewport (`<= 900px`) architecture, dedicated single-pane master-detail navigation, bottom tab bar, fullscreen mobile editor with Markdown quick-insert toolbar, interactive Preview checkboxes & code `[copy]`, note pinning (`pinned?: boolean`), tabbed mobile Kanban board, and workspace bottom sheet. Desktop (`> 900px`) recursive split-pane layout remains untouched.

---

## 1. Goals & Design Principles

1. **Thumb-first single-pane mobile UX (`<= 900px`):** Replace stacked `[notes]` + `[editor]` panes with a true mobile navigation stack (`Notes` / `Folders` / `Tags` / `Trash` <-> full-screen `Editor`) and a fixed bottom navigation bar.
2. **Faithful to Terminote's identity (not generic rounded UI):**
   - Respect `var(--radius)` globally (default squared `0px`, adapts dynamically to user corner-radius preference).
   - Flat, shadowless surfaces (`box-shadow: none`) across all 7 themes (`Terminal`, `Catppuccin Mocha`, `Catppuccin Latte`, `Rosé Pine Dark`, `Rosé Pine Dawn`, `Nord`, `Dracula`).
   - Bracketed lowercase labels strictly for interactive controls (`[notes]`, `[edit]`, `[preview]`, `[pin]`, `[copy]`); plain unbracketed typography for content (note titles, folder names, excerpts) so content and controls remain visually distinct.
   - No decorative pixel-art hero banner; maximize above-the-fold list density on `360x800` and `390x844` phones.
3. **Accessibility & zero hidden-DOM leaks:**
   - Conditionally render only the active mobile screen (no off-screen `height: 0` screens remaining in the accessibility tree).
   - `>= 44px` comfortable touch targets on primary navigation & toolbar controls (`>= 36px` minimum on compact inline buttons), `>= 16px` input font sizes to prevent iOS Safari zoom, `viewport-fit=cover` + `interactive-widget=resizes-content`, and `0` `axe-core` violations.
4. **Zero desktop regressions:** Desktop (`> 900px`) continues rendering the recursive split-pane `PaneNode` workspace unchanged, while still benefiting from shared additive upgrades (`pinned?: boolean`, interactive Preview checkboxes, and fenced code `[copy]`).

---

## 2. Architecture & Component Boundaries

### Responsive Mode Hook (`src/useIsMobile.ts`)
- Pure React hook wrapping `window.matchMedia('(max-width: 900px)')` with `change` listener (safe fallback to `false` when `matchMedia` is unavailable in jsdom, unless explicitly mocked or viewport <= 900px).
- `App.tsx` renders `<MobileWorkspace ... />` when `isMobile` is `true` (and no full-screen `SlideDeck` / `Changelog` overlay is covering it — or `MobileWorkspace` hosts `Changelog` cleanly with a `[← back]` header).
- All existing modals (`confirmation`, `renameTarget`, `newFolderOpen`, `keybindHelp`, `SyncModal`, `SlideDeck`) remain shared at `App.tsx` level so desktop and mobile share identical state, sync, backup, and accessibility focus-trapping.

### Mobile Navigation State
```ts
export type MobileTab = 'notes' | 'folders' | 'tags' | 'trash'
export type MobileScreen =
  | { kind: 'tab'; tab: MobileTab }
  | { kind: 'editor'; noteId: string; returnTab: MobileTab; initialMode: 'edit' | 'preview' }
```
- Selecting a folder in `Folders` sets `folderFilter = folder` and navigates to `{ kind: 'tab', tab: 'notes' }`.
- Selecting a tag in `Tags` sets `tagFilter = tag` (or filters by `#tag`) and navigates to `{ kind: 'tab', tab: 'notes' }`.
- Tapping `[new]` in the bottom bar creates a new note in the active folder (or unfiled if in `All notes`/`Trash`) and navigates directly into `{ kind: 'editor', noteId, returnTab: 'notes', initialMode: 'edit' }`.
- Tapping `[← <backLabel>]` in the Editor returns to `{ kind: 'tab', tab: returnTab }`.

### Component Structure (Focused Units)

| File | Responsibility |
| :--- | :--- |
| `src/useIsMobile.ts` | Media-query hook (`<= 900px`) with clean SSR/jsdom fallback |
| `src/MobileWorkspace.tsx` | Mobile topbar, conditional view router (`Notes`/`Board`/`Folders`/`Tags`/`Trash`/`Changelog`), bottom tab bar, `[more]` & folder action sheets, and `MobileSettingsSheet` |
| `src/MobileEditorView.tsx` | Fullscreen mobile note view: `[← back]` + `[pin]`/`[unpin]` + `[present]` + `[more]`, `[edit] \| [preview]` tabs, inline status stepper, tags input, `[find]`/`[wrap]`/`[image]`, auto-sized body textarea + sticky bottom Markdown quick-insert bar (`[h2] [bold] [list] [task] [code] [done]`), and interactive Preview |
| `src/MobileBoardView.tsx` | Tabbed horizontal-peek Kanban board (`[active] [in-progress] [done] [archived]`) with touch-friendly status move action per card |
| `src/mobileMarkdownTools.ts` | Pure textarea text-insertion helpers for `[h2]`, `[bold]`, `[list]`, `[task]`, `[code]` + `toggleTaskLineAt(body, lineIndex)` + `extractNoteExcerpt(body)` |
| `src/mobile.css` | Dedicated flat, `var(--radius)`-aware mobile stylesheet imported alongside `App.css` |

---

## 3. Shared Data Model & Markdown Upgrades

### 3.1 Note Pinning (`pinned?: boolean`)
- **`src/backup.ts`:** Add optional `pinned?: boolean` to `Note` and validate `typeof note.pinned === 'boolean'` when present in `validateBackup`.
- **`src/markdownFiles.ts`:** Serialize `pinned: true` in Terminote frontmatter (`noteToMarkdown`) when truthy and parse `metadata.pinned === true` in `markdownToNote`.
- **`mcp/vault.mjs` & `mcp/server.mjs`:**
  - Preserve `pinned` in `noteToVaultMarkdown`, `vaultMarkdownToNote`, and `syncVaultState`.
  - Allow `update_note` and `create_note` MCP tools to accept optional `pinned?: boolean`.
  - Re-sync `packages/terminote-mcp/lib/` via `node packages/terminote-mcp/scripts/sync-mcp.mjs`.
- **Desktop parity:** Add `[pin note]` / `[unpin note]` inside `EditorPane`'s `[menu]` dropdown (or keep existing menu count check intact — verify `.editor-menu-wrap .action-menu` test assertions before modifying desktop editor menu; if desktop tests assert exact count, keep pinning in mobile Editor topbar & `App.tsx` handler without breaking desktop menu counts).

### 3.2 Interactive Preview Checkboxes & Fenced Code `[copy]` (`src/markdown.tsx`)
- Extend `RenderMarkdownOptions` with:
  - `onToggleTaskLine?: (lineIndex: number) => void`
  - `onCopyCode?: (code: string, codeKey: string) => void`
  - `copiedCodeKey?: string | null`
- **Task list items:** Track each parsed line's 0-based source `lineIndex` during Markdown parsing. When `onToggleTaskLine` is provided, render the checkbox box as an accessible `<button type="button" role="checkbox" aria-checked={checked} aria-label={...}>` that toggles `- [ ]` <-> `- [x]` directly on that exact source line (works on both mobile and desktop Preview!). Checked tasks show subtle strikethrough styling on the task text.
- **Fenced code blocks:** Render a compact header bar with language label (e.g. `bash`, `text`) and a `[copy]` / `[copied]` button when `onCopyCode` is provided.

### 3.3 Mobile Card 1-Line Excerpt (`extractNoteExcerpt`)
- Pure helper in `src/mobileMarkdownTools.ts` that strips leading Markdown syntax (`#`, `- [x]`, `-`, `>`, code fences, image links `![...](...)`, inline formatting) and returns the first meaningful non-empty line truncated cleanly via CSS `text-overflow: ellipsis`.

---

## 4. Screen-by-Screen Specification (`<= 900px`)

### 4.1 Mobile Topbar (on tab screens)
- Single compact row (`min-height: 52px`, `padding-top: env(safe-area-inset-top)`):
  - Left: `<BrandLogo />` + `terminote` wordmark.
  - Right: `[palette]` (opens theme & corner-radius picker sheet/menu) and `[settings]` (opens `MobileSettingsSheet`).
- No duplicated `[board]` or cluttered desktop buttons in the topbar.

### 4.2 Bottom Navigation Bar (`MobileBottomNav`)
- Fixed bottom bar (`min-height: 56px`, `padding-bottom: env(safe-area-inset-bottom)`), `border-top: 1px solid var(--line)`, flat `background: var(--panel)`:
  - 5 evenly spaced `>= 44px` buttons: `[notes]`, `[folders]`, `[new]` (highlighted accent button), `[tags]`, `[trash]`.
  - Active tab indicated by top `2px` `--green` accent bar and `--green` bold text (`aria-current="page"`).
  - Unmounted/hidden while in `MobileEditorView` so the editor and Markdown quick-insert bar get full screen height.

### 4.3 Notes & Trash View (`tab === 'notes' | 'trash'`)
- **Header row:** Active scope title (`All notes`, active folder name, `#tag`, or `Trash`) + note count (`N notes`), with `[board]` / `[list]` toggle (hidden in Trash) and `[more]` (opens flat action sheet: `[select notes]`, `[present folder]` when notes exist, or `[empty trash]` in Trash).
- **Search bar:** Full-width `16px` input (`Search notes`) with `[clear]` button when non-empty. If filtering by `#tag`, displays removable active filter chip `[#tag x]`.
- **Sections (List mode, non-Trash):**
  - `PINNED` section (rendered only when at least 1 filtered note has `pinned === true`).
  - `RECENT` section (remaining filtered notes).
- **Note cards (flat `var(--radius)`):**
  - Top row: plain unbracketed note title (bold, truncated cleanly) + timestamp (`formatDate`).
  - Middle row: 1-line body excerpt (`extractNoteExcerpt`, muted).
  - Bottom row: folder label (muted/accent, if filed) + non-overlapping status indicator (`• active` / `in-progress` / `done` / `archived`).
  - Tapping a note card opens `MobileEditorView` in `preview` mode when the note has existing body content (avoiding unexpected mobile keyboard pop-up while reading) and in `edit` mode when the note is empty or newly created, with 1-tap `[edit] | [preview]` tabs right at the top.
  - In `Trash` tab: cards show `[restore]` and `[delete]` actions directly (with confirmation modal for permanent delete) and `[empty trash]` in header/more.
  - Bulk selection mode: reuses existing `bulkSelecting` state (`[select all]`, `[trash]`/`[restore]`/`[delete]`, `[done]`).

### 4.4 Tabbed Mobile Kanban Board (`MobileBoardView`)
- Status tab strip across top: `[active]`, `[in-progress]`, `[done]`, `[archived]` with counts.
- Horizontal snap container (`scroll-snap-type: x mandatory; overflow-x: auto`) showing the active column at ~`88%` viewport width so the adjacent column peeks on the right edge (clear swipe affordance), synchronized with tapping the status tabs.
- Each Kanban card includes a quick `[move status]` / status cycle control (so users can move cards between columns on touchscreens without fragile HTML5 drag-and-drop).

### 4.5 Folders View (`tab === 'folders'`)
- Header: `Folders` + `[new]` (`addFolder()`) + `[unhide]` toggle (`showHidden`).
- Full-width `[all notes]` button with total count.
- Nested folder tree with tree connector lines, `[fold]`/`[open]` toggle for parent folders, note count, and `[more]` button opening a flat bottom action sheet (`[create sub-folder]`, `[create note here]`, `[present folder]`, `[hide/show]`, `[rename folder]`, `[delete folder]`).
- Empty state preserves `[add new folder]` CTA.

### 4.6 Tags View (`tab === 'tags'`)
- Aggregates all unique tags across non-trashed (and visible) notes with active note counts, sorted by count descending then alphabetically.
- Tapping any `#tag` row sets `query` / `tagFilter` to that tag and switches to `Notes` view showing matching notes.
- Clean empty state when no notes have tags yet.

### 4.7 Fullscreen Mobile Editor (`MobileEditorView`)
- **Header bar:**
  - Left: `[← <returnLabel>]` (explicit `←` arrow + `notes` / folder name / `trash`).
  - Right: `[pin]` / `[unpin]`, `[present]` (launches `SlideDeck`), `[more]` (bottom sheet: `[export markdown]`, `[hide/show note]`, `[move to trash]`, or `[restore]`/`[delete permanently]` in Trash).
- **Title & Metadata:**
  - Editable title input (`font-size: 20px`, full width) in Edit mode / clean `<h1>` heading in Preview mode.
  - Compact tags row (`tags:` input in Edit; tappable `#tag` chips in Preview) + status stepper (`[prev] Status [next]`).
- **Mode tabs:** Full-width 2-column segmented bar `[edit] | [preview]` with active `--green` bottom underline.
- **Edit mode:**
  - Compact inline tool strip: `[find]`, `[wrap]`/`[nowrap]`, `[image]` (file upload).
  - Optional find-in-note bar when `[find]` is open.
  - Full-height auto-growing `<textarea>` (`font-size: 16px`, never cropped to 2 rows) + attached images strip when present.
  - Status footer (`Autosaved · <time>`).
  - **Sticky bottom Markdown accessory toolbar:** `[h2]`, `[bold]`, `[list]`, `[task]`, `[code]`, `[done]` (inserts Markdown at cursor/selection via `mobileMarkdownTools.ts`; `[done]` blurs keyboard / switches to `[preview]`).
- **Preview mode:**
  - Renders `renderMarkdown` with `onToggleTaskLine` (tappable `[x]`/`[ ]` checkboxes updating note body live) and `onCopyCode` (`[copy]` button on code blocks) + existing table style switcher & image copy.
  - Status footer (`Autosaved · <time>`).

### 4.8 Mobile Settings Bottom Sheet (`MobileSettingsSheet`)
- Flat, shadowless bottom sheet (`border-top: 1px solid var(--line-bright)`, `background: var(--panel)`, backdrop click + `Escape` dismissible, `role="dialog"`, `aria-modal="true"`, focus-trapped):
  - `[sync & agent bridge]` (shows live status badge `folder` / `live` / `browser`, opens `SyncModal`)
  - `[import & export]` (expands or opens `[export markdown zip]`, `[import markdown files]`, `[export json backup]`, `[import json backup]`)
  - `[palette]` (shows active theme name, opens theme & corner-radius picker)
  - `[font]` (shows active font name, opens font picker)
  - `[show hidden items]` / `[hide hidden items]`
  - `[release notes]` (`v{APP_VERSION}`)
  - `[github]` (`contribute`)

---

## 5. HTML & Viewport Updates

- **`index.html`:** Update `<meta name="viewport">` to:
  `width=device-width, initial-scale=1.0, interactive-widget=resizes-content, viewport-fit=cover`
  so Chromium/Android virtual keyboards resize the visual layout cleanly and keep the sticky Markdown quick-insert toolbar visible right above the keyboard.

---

## 6. Testing & Verification Plan

1. **Unit tests (`Vitest`):**
   - `src/mobileMarkdownTools.test.ts`: `[h2]`, `[bold]`, `[list]`, `[task]`, `[code]` cursor/selection insertion, `toggleTaskLineAt` on nested/checked/unchecked task lines, `extractNoteExcerpt` stripping Markdown syntax.
   - `src/markdown.test.tsx`: interactive checkbox button rendering & `onToggleTaskLine` callback, fenced code `[copy]` button & `onCopyCode` callback.
   - `src/markdownFiles.test.ts` & `mcp/vault.test.ts`: `pinned: true` round-trip in frontmatter & vault sync.
   - `src/MobileWorkspace.test.tsx` (jsdom + `axe-core`): tab switching (`notes`, `folders`, `tags`, `trash`), opening fullscreen Editor (`[← back]` returns), `[pin]`/`[unpin]` into `PINNED` section, `[edit]`/`[preview]` toggle + Markdown quick-insert toolbar + Preview checkbox toggle, `[settings]` bottom sheet opening `SyncModal` & `[releases]`, and `0` `axe-core` violations across all views.
2. **Playwright E2E tests (`e2e/mobile.spec.ts`):**
   - Update & expand `390x844` and `360x800` mobile tests to verify:
     - Bottom nav (`[notes] [folders] [new] [tags] [trash]`), zero horizontal overflow (`scrollWidth <= innerWidth`), `>= 44px` bottom-nav touch targets, `>= 16px` inputs.
     - Single-pane master-detail flow: Notes list (with `PINNED` + 1-line excerpt) -> tap note -> fullscreen Editor (`[← notes]`, `[edit]`/`[preview]`, long note uncropped, Markdown toolbar inserts `- [ ] `, Preview checkbox toggles live).
     - Tabbed Kanban board horizontal peek & status move.
     - Folders & Tags views + `[settings]` bottom sheet -> `[sync & agent bridge]`.
3. **Desktop regression protection:**
   - All existing 38 Vitest files and all desktop `e2e/app.spec.ts` tests must continue passing 100% unchanged.
