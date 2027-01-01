# Global Case-Insensitive Search & Find Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade global Search and in-note Find across desktop web and mobile to be fully case-insensitive, accent-insensitive, multi-word, global across folders, and active in both Edit & Preview modes.

**Architecture:** Extract pure search/find/highlight logic into `src/search.ts`, wire global note & folder search in `src/App.tsx`, upgrade in-note Find for Edit & Preview in `src/EditorPane.tsx` and `src/MobileEditorView.tsx`, and add match highlighting + Folders/Tags search bars to `src/MobileWorkspace.tsx`.

**Tech Stack:** TypeScript, React 19, Vitest + Testing Library, Playwright.

## Global Constraints

- Zero new dependencies.
- Flat terminal UI aesthetic (zero drop shadows, crisp `<mark>` styling with theme colors).
- Never run `npm`; use `./node_modules/.bin/oxlint`, `./node_modules/.bin/tsc`, `./node_modules/.bin/vite`, `./node_modules/.bin/vitest`, and `XDG_CONFIG_HOME=/tmp XDG_CACHE_HOME=/tmp ./node_modules/.bin/playwright test`.

---

### Task 1: Create `src/search.ts` pure search, ranking, exact-offset find, and Preview highlight helpers

**Files:**
- Create: `src/search.ts`
- Test: `src/search.test.ts`

**Interfaces:**
- Produces:
  - `export type TextMatchRange = { start: number; end: number }`
  - `export function normalizeSearchText(text: string): string`
  - `export function tokenizeSearchQuery(query: string): string[]`
  - `export function matchesFolderSearch(folderPath: string, query: string): boolean`
  - `export function matchesNoteSearch(note: Note, query: string): boolean`
  - `export function scoreNoteSearch(note: Note, query: string): number`
  - `export function findTextMatches(text: string, query: string): TextMatchRange[]`
  - `export function findHighlightRanges(text: string, query: string): TextMatchRange[]`
  - `export function applyPreviewFindHighlights(container: HTMLElement | null, query: string, activeIndex: number): number`

- [ ] **Step 1: Write failing tests in `src/search.test.ts`**
  - Accent/case normalization (`Café` matches `cafe` / `CAFE`).
  - Multi-word global note matching across title, body, folder, tags, and status (`doing` / `in-progress`).
  - Relevance scoring ranks title match above body match.
  - Exact UTF-16 offset preservation in `findTextMatches` with accented & mixed-case strings.
  - `applyPreviewFindHighlights` highlights matches in DOM, marks active index, and cleans up cleanly when query clears.
- [ ] **Step 2: Run test to verify RED**
  - Run: `./node_modules/.bin/vitest run src/search.test.ts`
- [ ] **Step 3: Implement `src/search.ts`**
- [ ] **Step 4: Run test to verify GREEN**
  - Run: `./node_modules/.bin/vitest run src/search.test.ts`

---

### Task 2: Wire global search & Edit/Preview Find across `App.tsx`, `EditorPane.tsx`, `MobileWorkspace.tsx`, and `MobileEditorView.tsx`

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/EditorPane.tsx`
- Modify: `src/MobileWorkspace.tsx`
- Modify: `src/MobileEditorView.tsx`
- Modify: `src/App.css`
- Modify: `src/mobile.css`
- Test: `src/App.accessibility.test.tsx`
- Test: `src/MobileWorkspace.test.tsx`

- [ ] **Step 1: Wire `src/search.ts` into `src/App.tsx`, `src/EditorPane.tsx`, `src/MobileWorkspace.tsx`, `src/MobileEditorView.tsx`, and CSS**
  - `App.tsx`: `highlightMatches` delegates to `findHighlightRanges`; `visibleFolders` uses `matchesFolderSearch`; `filteredNotes` searches globally across all active folders when `query.trim()` is non-empty using `matchesNoteSearch` + `scoreNoteSearch`.
  - `EditorPane.tsx`: in-note Find uses `findTextMatches` + `applyPreviewFindHighlights` when in Preview mode; `[find]` works seamlessly in both Edit and Preview modes.
  - `MobileWorkspace.tsx`: highlights matches in mobile note cards (title, excerpt, folder); adds case-insensitive search inputs to Folders tab & Tags tab.
  - `MobileEditorView.tsx`: `[find]` button & bar available in both Edit and Preview modes, using `findTextMatches` + `applyPreviewFindHighlights` in Preview + `Enter`/`Shift+Enter` navigation.
- [ ] **Step 2: Add desktop & mobile search/find integration tests**
  - `App.accessibility.test.tsx`: global mixed-case/multi-word search across folders + Preview Find highlighting.
  - `MobileWorkspace.test.tsx`: mobile global case-insensitive search across folders, mobile Folders & Tags search filtering, and mobile Preview `[find]` case-insensitive match count & highlight.
- [ ] **Step 3: Run full verification suite**
  - Run: `./node_modules/.bin/oxlint && ./node_modules/.bin/tsc -b && ./node_modules/.bin/vite build && ./node_modules/.bin/vitest run src mcp && XDG_CONFIG_HOME=/tmp XDG_CACHE_HOME=/tmp ./node_modules/.bin/playwright test`
  - Confirm 0 errors and 100% pass.
