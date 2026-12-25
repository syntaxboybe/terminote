# Markdown-to-Slides Presentation Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn any Terminote Markdown note into a fullscreen, keyboard-driven terminal slide deck (`SlideDeck`) with smart slide splitting (`---` or `#`/`##` fallback), overview grid, browser fullscreen, and full theme/font/image/table support.

**Architecture:** A pure fence-aware parser (`src/slides.ts`) transforms note title + Markdown body into `Slide[]`, reusing `renderMarkdown()` (extended with safe fenced `<pre><code>` blocks in `src/markdown.tsx`). A self-contained accessible overlay (`src/SlideDeck.tsx`) renders the slide stage, overview grid, bottom HUD, and progress bar while owning its own focus trap and keyboard navigation, triggered from `EditorPane` (`[present]`) or global `Shift+V` in `App.tsx`.

**Tech Stack:** React 19, TypeScript, Vite, CSS custom properties (5 themes), Vitest + Testing Library + `axe-core`, Playwright.

## Global Constraints

- Zero external npm dependencies added.
- Plain bracketed text labels on all action buttons (`[present]`, `[prev]`, `[next]`, `[grid]`, `[fullscreen]`, `[exit]`); no icon glyphs.
- Preserve `.editor-menu-wrap .action-menu button` count at 5 (`[present]` lives directly in the editor toolbar).
- Escape all untrusted HTML in Markdown preview/slides; zero raw HTML or SVG execution.
- Zero `axe-core` accessibility violations across slide view, overview grid, and main workspace.
- Zero `oxlint` errors and no new `oxlint` warnings (never assign `ref.current` during render).
- Direct project binary invocation for verification: `./node_modules/.bin/vitest run src`, `./node_modules/.bin/oxlint`, `./node_modules/.bin/tsc -b`, `./node_modules/.bin/vite build`, `XDG_CONFIG_HOME=/tmp XDG_CACHE_HOME=/tmp ./node_modules/.bin/playwright test e2e/app.spec.ts`.

---

## File Map

- **Create:** `src/slides.ts` — Pure fence-aware note-to-slides parser (`parseNoteToSlides`, `Slide`, `SlideKind`, `SlideMeta`).
- **Create:** `src/slides.test.ts` — Unit tests for explicit `---` splits, `#`/`##` fallback splits, cover dedup, code fences, and empty notes.
- **Modify:** `src/markdown.tsx` — Add safe fenced code block (` ``` ` / `~~~`) `<pre><code>` rendering.
- **Create:** `src/markdown.test.tsx` — Unit tests for fenced code block rendering & HTML escaping.
- **Create:** `src/SlideDeck.tsx` — Accessible fullscreen presentation overlay (stage, cover/content layouts, overview grid, keyboard nav, Fullscreen API toggle, focus trap + restore).
- **Create:** `src/SlideDeck.test.tsx` — Component & `axe-core` accessibility tests for `SlideDeck`.
- **Modify:** `src/EditorPane.tsx` — Add `[present]` toolbar button and `onPresentNote` prop.
- **Modify:** `src/App.tsx` — Add `presentingState`, `Shift+V` shortcut, `anyModalOpen` / `isSafeToAutoUpdate` guards, help modal entry, and `<SlideDeck />` render.
- **Modify:** `src/App.css` — Add `.md-code-block`, `.editor-present-button`, and `.slide-deck` presentation styles (using CSS variables for all 5 themes).
- **Modify:** `src/App.accessibility.test.tsx` — Integration test for `[present]` click, `Shift+V`, shortcut isolation, and focus restoration.

---

### Task 1: Markdown-to-Slides Parser (`src/slides.ts`)

**Files:**
- Create: `src/slides.ts`
- Create: `src/slides.test.ts`

**Interfaces:**
- Consumes: none (pure TypeScript).
- Produces: `export type SlideKind = 'cover' | 'content'`, `export type SlideMeta = { tags?: string[]; status?: string }`, `export type Slide = { index: number; kind: SlideKind; title: string; markdown: string; meta?: SlideMeta }`, `export function parseNoteToSlides(title: string, body: string, meta?: SlideMeta): Slide[]`.

- [ ] **Step 1: Write failing unit tests in `src/slides.test.ts`**

Cover:
1. Explicit `---` separators split slides, trimming empty leading/trailing chunks and prepending a cover slide when slide 1 does not start with `# `.
2. Explicit `---` where slide 1 starts with `# My Talk` does not duplicate a cover slide and marks slide 1 as `cover`.
3. Smart heading fallback (no `---`): creates a cover slide (with note title + meta + any preamble before first heading) and splits every `# ` / `## ` into content slides.
4. Smart heading fallback where line 1 is `# <same as note title>` deduplicates cover slide.
5. Code fences (` ``` ` and `~~~`) protect `---` and `# comment` inside code blocks from splitting slides.
6. Plain note without `---` or headings produces 1 content slide; empty note produces 1 cover slide.

- [ ] **Step 2: Run test to verify RED**

Run: `./node_modules/.bin/vitest run src/slides.test.ts`
Expected: FAIL with `Cannot find module './slides'`.

- [ ] **Step 3: Implement `src/slides.ts`**

Write clean, immutable helpers (`isFenceLine`, `splitByHorizontalRule`, `splitByHeadings`, `extractSlideTitle`, `parseNoteToSlides`). Keep functions focused (<50 lines each).

- [ ] **Step 4: Run test to verify GREEN**

Run: `./node_modules/.bin/vitest run src/slides.test.ts`
Expected: PASS (all tests pass).

- [ ] **Step 5: Commit**

Commit `src/slides.ts` and `src/slides.test.ts` with `feat: add fence-aware Markdown-to-slides parser`.

---

### Task 2: Safe Fenced Code Blocks in `src/markdown.tsx`

**Files:**
- Modify: `src/markdown.tsx`
- Modify: `src/App.css`
- Create: `src/markdown.test.tsx`

**Interfaces:**
- Consumes: existing `renderMarkdown(body, options)` in `src/markdown.tsx`.
- Produces: `<pre className="md-code-block"><code>...</code></pre>` nodes for fenced ` ``` ` / `~~~` blocks in both Preview and Slides.

- [ ] **Step 1: Write failing unit tests in `src/markdown.test.tsx`**

Test:
1. Fenced ` ```ts ` and `~~~` blocks render inside `<pre class="md-code-block"><code>` preserving line breaks and indentation.
2. HTML tags (`<script>alert(1)</script>`) inside fenced blocks render as escaped text, never as DOM elements.
3. Unclosed fences safely render remaining lines as code block without throwing.

- [ ] **Step 2: Run test to verify RED**

Run: `./node_modules/.bin/vitest run src/markdown.test.tsx`
Expected: FAIL (no `.md-code-block` rendered).

- [ ] **Step 3: Implement fenced code block parsing in `src/markdown.tsx` and style `.md-code-block` in `src/App.css`**

Parse opening fence `^\s*(```+|~~~+)\s*([a-zA-Z0-9_-]*)\s*$`, collect until matching closing fence or EOF, render `<pre key={...} className="md-code-block" data-lang={lang || undefined}><code>{code}</code></pre>`. Add clean terminal theme styles for `.md-code-block` in `src/App.css`.

- [ ] **Step 4: Run tests to verify GREEN**

Run: `./node_modules/.bin/vitest run src/markdown.test.tsx src/EditorPane.tables.test.tsx src/EditorPane.images.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

Commit `src/markdown.tsx`, `src/markdown.test.tsx`, and `src/App.css` with `feat: render fenced code blocks safely in Markdown preview and slides`.

---

### Task 3: Fullscreen Slide Presentation Component (`src/SlideDeck.tsx`)

**Files:**
- Create: `src/SlideDeck.tsx`
- Create: `src/SlideDeck.test.tsx`
- Modify: `src/App.css`

**Interfaces:**
- Consumes: `parseNoteToSlides` (`src/slides.ts`), `renderMarkdown` (`src/markdown.tsx`), `StoredImage` (`src/noteImages.ts`), `TableStyle` (`src/markdownTables.ts`).
- Produces: `export default function SlideDeck(props: SlideDeckProps)` with full keyboard nav, overview grid (`o`), fullscreen toggle (`f`), progress bar, HUD controls, inert background handling, focus trap + restore, and zero `axe-core` violations.

- [ ] **Step 1: Write failing component & accessibility tests in `src/SlideDeck.test.tsx`**

Test:
1. Renders cover slide (`01 / 03`) and advances/retreats via `ArrowRight`, `Space`, `j`, `ArrowLeft`, `k`, `End`, `Home`, and `[next]` / `[prev]` buttons.
2. Toggles overview grid via `o` / `[grid]`, jumps to clicked slide card, and `Escape` closes grid first before second `Escape` calls `onClose`.
3. Calls `requestFullscreen` / `exitFullscreen` safely on `f` / `[fullscreen]`.
4. Renders local `terminote-img://` images and styled dynamic tables without interactive table toolbar buttons.
5. Passes `axe.run(document.body)` with zero violations in both slide view and overview grid.

- [ ] **Step 2: Run test to verify RED**

Run: `./node_modules/.bin/vitest run src/SlideDeck.test.tsx`
Expected: FAIL with `Cannot find module './SlideDeck'`.

- [ ] **Step 3: Implement `src/SlideDeck.tsx` and `.slide-deck` CSS in `src/App.css`**

Implement:
- `role="dialog"`, `aria-modal="true"`, `aria-label={`Presenting: ${displayTitle}`}`.
- Effect setting `.topbar` / `.workspace` `inert = true` while mounted and restoring `previousFocus` on unmount.
- Window capture `keydown` handler for slide nav, grid toggle, fullscreen toggle, `Escape` (two-step if grid open), and `Tab` focus trap.
- Clean touch swipe (left/right horizontal threshold `>= 50px`) for mobile/tablet presenting.
- Responsive presentation typography (`clamp()`) using Terminote theme tokens (`--black`, `--panel`, `--panel-2`, `--line`, `--line-bright`, `--text`, `--muted`, `--green`, `--green-dim`, `--amber`) and `--editor-font`.

- [ ] **Step 4: Run tests to verify GREEN**

Run: `./node_modules/.bin/vitest run src/SlideDeck.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

Commit `src/SlideDeck.tsx`, `src/SlideDeck.test.tsx`, and `src/App.css` with `feat: add fullscreen terminal SlideDeck presentation overlay`.

---

### Task 4: Wire `[present]` Button & `Shift+V` Shortcut in `EditorPane` and `App`

**Files:**
- Modify: `src/EditorPane.tsx`
- Modify: `src/App.tsx`
- Modify: `src/App.css`
- Modify: `src/App.accessibility.test.tsx`

**Interfaces:**
- Consumes: `SlideDeck` (`src/SlideDeck.tsx`), `TableStyle` (`src/markdownTables.ts`).
- Produces: `[present]` editor toolbar button, `Shift+V` global shortcut, `presentingState` modal/auto-update guard, and Keyboard Shortcuts modal entry.

- [ ] **Step 1: Write failing integration test in `src/App.accessibility.test.tsx`**

Test:
1. Clicking `[present]` in editor toolbar opens the slide presentation dialog for the open note, blocks background shortcuts while open, and restores focus to `[present]` on `Escape`.
2. Pressing `Shift+V` opens slide presentation mode for the active note.
3. Existing `.editor-menu-wrap .action-menu button` count remains 5 and `axe.run(document.body)` passes with zero violations.

- [ ] **Step 2: Run test to verify RED**

Run: `./node_modules/.bin/vitest run src/App.accessibility.test.tsx`
Expected: FAIL (no `Present as slides` button / `Shift+V` handler).

- [ ] **Step 3: Wire `EditorPane.tsx`, `App.tsx`, and `App.css`**

- Add `onPresentNote: (noteId: string, tableStyles: Record<string, TableStyle>) => void` to `EditorPaneProps` and add `[present]` button in toolbar (`className="editor-present-button"`, `data-tooltip="Present as slides (Shift+V)"`, `aria-label="Present as slides"`).
- Add `presentingState` to `App.tsx`, guard `anyModalOpen` & `isSafeToAutoUpdate`, wire `Shift+V`, document `Shift V` in Keyboard Shortcuts modal, and render `<SlideDeck />` when active note exists.
- Style `.editor-present-button` alongside `.editor-find-button, .editor-wrap-button, .editor-image-button` in `src/App.css`.

- [ ] **Step 4: Run full verification suite**

Run:
- `./node_modules/.bin/oxlint`
- `./node_modules/.bin/tsc -b && ./node_modules/.bin/vite build`
- `./node_modules/.bin/vitest run src`
- `XDG_CONFIG_HOME=/tmp XDG_CACHE_HOME=/tmp ./node_modules/.bin/playwright test e2e/app.spec.ts`

Expected: All pass with 0 errors and 0 new lint warnings.

- [ ] **Step 5: Commit**

Commit `src/EditorPane.tsx`, `src/App.tsx`, `src/App.css`, and `src/App.accessibility.test.tsx` with `feat: wire [present] button and Shift+V shortcut for slide presentations`.
