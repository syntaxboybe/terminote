# Folder Name & Note Title Duplication Guard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enforce case-insensitive per-parent folder uniqueness and per-folder active note title uniqueness with live inline validation and blur/move/restore auto-deduplication on desktop and mobile.

**Architecture:** Create pure `src/uniqueness.ts`, upgrade `src/folders.ts` collision checks to case-insensitive, wire live modal validation and move/restore auto-dedupe in `src/App.tsx`, and add live duplicate title warnings + quick-fix + blur auto-dedupe to `src/EditorPane.tsx` and `src/MobileEditorView.tsx`.

**Tech Stack:** TypeScript, React 19, Vitest + Testing Library, Playwright.

## Global Constraints

- Zero new dependencies.
- Flat terminal UI aesthetic: zero drop shadows (`box-shadow: none`), bracketed lowercase action labels (`[use "Title (2)"]`).
- Never block typing mid-keystroke in note titles.
- Never run `npm`; use `./node_modules/.bin/oxlint`, `./node_modules/.bin/tsc`, `./node_modules/.bin/vite`, `./node_modules/.bin/vitest`, and `XDG_CONFIG_HOME=/tmp XDG_CACHE_HOME=/tmp ./node_modules/.bin/playwright test`.

---

### Task 1: Create `src/uniqueness.ts` and upgrade `src/folders.ts` to case-insensitive collision checks

**Files:**
- Create: `src/uniqueness.ts`
- Modify: `src/folders.ts`
- Test: `src/uniqueness.test.ts`
- Test: `src/folders.test.ts`

**Interfaces:**
- Produces in `src/uniqueness.ts`:
  - `export function normalizeNameKey(value: string): string`
  - `export function normalizeFolderPathKey(path: string): string`
  - `export function findDuplicateFolder(folders: readonly string[], candidatePath: string, excludeSubtreeRoot?: string): string | null`
  - `export function findDuplicateNoteTitle(notes: readonly Note[], candidateTitle: string, folder: string, excludeNoteId?: string): Note | null`
  - `export function makeUniqueNoteTitle(notes: readonly Note[], title: string, folder: string, excludeNoteId?: string): string`

- [ ] **Step 1: Write failing tests in `src/uniqueness.test.ts` and `src/folders.test.ts`**
  - Verify `normalizeNameKey` & `normalizeFolderPathKey` trim, collapse whitespace, and lowercase.
  - Verify `findDuplicateFolder` catches `Work` vs `work` at same parent, allows `Work/Notes` vs `Personal/Notes`, and allows casing-only rename of self (`work` → `Work`).
  - Verify `findDuplicateNoteTitle` catches same-folder case-insensitive duplicates, ignores blank titles, trashed notes, and other folders.
  - Verify `makeUniqueNoteTitle` increments `(2)`, `(3)`, ... cleanly.
  - Verify `renameFolderTree` and `moveFolderTree` reject case-insensitive collisions (`Work` vs `work`) while allowing casing-only self-rename.
- [ ] **Step 2: Run tests to verify RED**
  - Run: `./node_modules/.bin/vitest run src/uniqueness.test.ts src/folders.test.ts`
- [ ] **Step 3: Implement `src/uniqueness.ts` and update `src/folders.ts`**
- [ ] **Step 4: Run tests to verify GREEN**
  - Run: `./node_modules/.bin/vitest run src/uniqueness.test.ts src/folders.test.ts`

---

### Task 2: Wire folder inline validation, move/restore title deduplication, and editor title guards

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/EditorPane.tsx`
- Modify: `src/MobileWorkspace.tsx`
- Modify: `src/MobileEditorView.tsx`
- Modify: `src/App.css`
- Modify: `src/mobile.css`
- Test: `src/App.accessibility.test.tsx`
- Test: `src/MobileWorkspace.test.tsx`

- [ ] **Step 1: Add failing integration tests in `src/App.accessibility.test.tsx` and `src/MobileWorkspace.test.tsx`**
  - Creating duplicate folder (`work` when `Work` exists) displays inline error and disables `[create folder]`.
  - Renaming folder to existing sibling (`Personal` → `work`) displays inline error and disables `[rename folder]`; casing-only rename (`Work` → `WORK`) succeeds.
  - Editing a note title to match another active note in the same folder displays `Duplicate title in this folder` warning + `[use "... (2)"]` quick-fix and auto-dedupes on blur.
  - Moving a note into a folder that already has that title auto-dedupes to `Title (2)`.
- [ ] **Step 2: Run tests to verify RED**
  - Run: `./node_modules/.bin/vitest run src/App.accessibility.test.tsx src/MobileWorkspace.test.tsx`
- [ ] **Step 3: Implement UI & state wiring**
  - `App.tsx`: live `newFolderError` & `renameFolderError` in modals; auto-dedupe titles in `moveNoteToFolder`, `restoreFromTrash`, and `bulkRestoreFromTrash`; pass `notes` (or `getDuplicateTitleInfo` callback) to `EditorPane` and `MobileWorkspace`.
  - `EditorPane.tsx` & `MobileEditorView.tsx`: render inline `.title-dup-banner` with `[use "... (2)"]` button when duplicate, and auto-apply `suggestedTitle` in `onBlur`.
  - `App.css` & `mobile.css`: flat terminal styling for `.field-error` and `.title-dup-banner`.
- [ ] **Step 4: Run full verification suite**
  - Run: `./node_modules/.bin/oxlint && ./node_modules/.bin/tsc -b && ./node_modules/.bin/vite build && ./node_modules/.bin/vitest run src mcp && XDG_CONFIG_HOME=/tmp XDG_CACHE_HOME=/tmp ./node_modules/.bin/playwright test`
  - Confirm 0 errors and 100% pass.
