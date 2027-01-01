# Mobile Touch Drag & Drop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable full, dynamic pointer-based drag-and-drop on mobile for reordering notes (list & board), crossing PINNED ↔ RECENT, filing notes into folders via a live drop strip, and reordering/nesting/promoting folders.

**Architecture:** Add pure immutable `moveFolderTree` to `src/folders.ts`, create pure hit-test + pointer drag hook `src/mobileDrag.ts` supporting instant `[::]` grip handles and 250ms long-press with edge auto-scroll, update `src/App.tsx` reorder/move handlers so visual order is always preserved, and wire `src/MobileWorkspace.tsx`, `src/MobileBoardView.tsx`, and `src/mobile.css`.

**Tech Stack:** TypeScript, React 19, Pointer Events, Vitest + Testing Library, Playwright.

## Global Constraints

- Zero new dependencies.
- Flat terminal UI aesthetic: zero drop shadows (`box-shadow: none`), crisp `1px`/`2px` borders using CSS theme tokens (`--green`, `--panel`, `--line`).
- Touch scroll must remain 100% responsive: `[::]` grip handles use `touch-action: none` for instant drag; card/row body uses 250ms hold cancelled if pointer moves > 8px.
- Never run `npm`; use `./node_modules/.bin/oxlint`, `./node_modules/.bin/tsc`, `./node_modules/.bin/vite`, `./node_modules/.bin/vitest`, and `XDG_CONFIG_HOME=/tmp XDG_CACHE_HOME=/tmp ./node_modules/.bin/playwright test`.

---

### Task 1: Add pure immutable `moveFolderTree` to `src/folders.ts`

**Files:**
- Modify: `src/folders.ts`
- Test: `src/folders.test.ts`

**Interfaces:**
- Produces:
  - `export function moveFolderTree(folders: string[], notes: Note[], hiddenFolders: string[], sourceFolder: string, targetParent: string): { ok: true; destination: string; folders: string[]; notes: Note[]; hiddenFolders: string[] } | { ok: false; reason: 'invalid' | 'same-parent' | 'descendant' | 'collision' }`

- [ ] **Step 1: Write failing tests in `src/folders.test.ts`**
  - Nesting a root folder (`Work` + `Work/Sub` + note in `Work/Sub`) inside `Projects` -> `Projects/Work`, `Projects/Work/Sub`, note remapped to `Projects/Work/Sub`, hidden folder remapped.
  - Promoting `Projects/Work` back to root (`targetParent = ''`) -> `Work`, `Work/Sub`, notes remapped.
  - Rejects self-drop, dropping into own descendant (`Work` -> `Work/Sub`), same-parent no-op, and name collisions without mutating inputs.
- [ ] **Step 2: Run test to verify RED**
  - Run: `./node_modules/.bin/vitest run src/folders.test.ts`
- [ ] **Step 3: Implement `moveFolderTree` in `src/folders.ts`**
  - Pure, immutable transformation reusing `folderParent`, `folderSubtree`, `isFolderOrDescendant`, `normalizeFolderTree`.
- [ ] **Step 4: Run test to verify GREEN**
  - Run: `./node_modules/.bin/vitest run src/folders.test.ts`

---

### Task 2: Create `src/mobileDrag.ts` pure hit-test, auto-scroll, and pointer drag hook

**Files:**
- Create: `src/mobileDrag.ts`
- Test: `src/mobileDrag.test.ts`

**Interfaces:**
- Produces:
  - `export type MobileDragKind = 'note' | 'folder' | 'board-note'`
  - `export type MobileDropTarget = { kind: 'note'; id: string; position: 'before' | 'after'; pinned: boolean } | { kind: 'note-folder'; folder: string } | { kind: 'board-note'; id: string; position: 'before' | 'after' } | { kind: 'board-status'; status: NoteStatus } | { kind: 'folder'; folder: string; mode: 'before' | 'after' | 'into' } | { kind: 'folder-root' }`
  - `export function computeBinaryDropPosition(clientY: number, rect: Pick<DOMRect, 'top' | 'height'>): 'before' | 'after'`
  - `export function computeFolderDropMode(clientY: number, rect: Pick<DOMRect, 'top' | 'height'>, allowSiblingOrder: boolean): 'before' | 'after' | 'into'`
  - `export function computeAutoScrollStep(clientY: number, containerRect: Pick<DOMRect, 'top' | 'bottom'>, edgePx?: number, maxStep?: number): number`
  - `export function useMobileDrag(...)` managing instant handle start, 250ms long-press (8px cancel threshold), floating ghost coords, `document.elementsFromPoint` hit-testing, edge auto-scroll RAF loop, click suppression, and haptic feedback.

- [ ] **Step 1: Write failing tests in `src/mobileDrag.test.ts`**
  - Verify `computeBinaryDropPosition` splits top/bottom halves accurately.
  - Verify `computeFolderDropMode` returns `'before'` (<30%), `'into'` (30%–70%), `'after'` (>70%) for siblings, and `'into'` for non-siblings.
  - Verify `computeAutoScrollStep` returns negative near top edge, 0 in center, positive near bottom edge.
- [ ] **Step 2: Run test to verify RED**
  - Run: `./node_modules/.bin/vitest run src/mobileDrag.test.ts`
- [ ] **Step 3: Implement `src/mobileDrag.ts`**
- [ ] **Step 4: Run test to verify GREEN**
  - Run: `./node_modules/.bin/vitest run src/mobileDrag.test.ts`

---

### Task 3: Wire reorder/move callbacks in `src/App.tsx` and mobile drag UI in `MobileWorkspace.tsx`, `MobileBoardView.tsx`, and `mobile.css`

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/MobileWorkspace.tsx`
- Modify: `src/MobileBoardView.tsx`
- Modify: `src/mobile.css`
- Test: `src/MobileWorkspace.test.tsx`

**Interfaces:**
- `App.tsx`:
  - `reorderNoteById(sourceId, targetId, position, pinnedOverride?)` — sorts by `(b.order ?? b.updatedAt) - (a.order ?? a.updatedAt)` before splicing, optionally updates `pinned` when crossing PINNED ↔ RECENT.
  - `reorderFolderByName(sourceFolder, targetFolder, position)`
  - `moveFolderToParent(sourceFolder, targetParent)` — calls `moveFolderTree`, updates `folders`, `notes`, `hiddenFolders`, `expandedFolders`, and `folderFilter` if active folder moved.
  - Passes `onReorderNote`, `onMoveNoteToFolder`, `onReorderFolder`, `onMoveFolderToParent` to `MobileWorkspace`.
- `MobileWorkspace.tsx`:
  - Note cards get `[::]` grip handle + 250ms long-press; live `.m-drag-ghost`, `.drop-before`/`.drop-after`, and floating `.m-folder-drop-strip` (`[unfiled]` + visible folders) during note drag.
  - Folder rows get `[::]` grip handle + 250ms long-press; live `.m-drag-ghost`, `.drop-before`/`.drop-after`/`.drop-into`, plus `All notes` row accepts `folder-root` drops to promote nested folders to root.
- `MobileBoardView.tsx`:
  - Board cards get `[::]` grip handle + 250ms long-press for vertical reorder inside active status column + dropping onto status tab chips (`[active]`, `[doing]`, `[done]`, `[archive]`) to change status.

- [ ] **Step 1: Add pointer drag integration tests to `src/MobileWorkspace.test.tsx`**
  - Reorder two notes via `[::]` handle pointer drag -> DOM order & persisted `order` interchange.
  - Drag a note onto a folder chip in `.m-folder-drop-strip` -> note's folder updates immediately.
  - Reorder sibling folders via `[::]` handle pointer drag -> folder order interchanges.
  - Nest a folder into another folder via middle-zone drop -> path updates and notes remap.
- [ ] **Step 2: Run test to verify RED**
  - Run: `./node_modules/.bin/vitest run src/MobileWorkspace.test.tsx`
- [ ] **Step 3: Implement wiring in `App.tsx`, `MobileWorkspace.tsx`, `MobileBoardView.tsx`, and flat styles in `mobile.css`**
- [ ] **Step 4: Run tests to verify GREEN**
  - Run: `./node_modules/.bin/vitest run src/MobileWorkspace.test.tsx`

---

### Task 4: Add Playwright mobile E2E drag test and run full verification suite

**Files:**
- Modify: `e2e/mobile.spec.ts`

- [ ] **Step 1: Add Playwright E2E test in `e2e/mobile.spec.ts` (`390×844`)**
  - Drag note card via `[::]` handle over another note -> verify order interchanged & zero horizontal overflow.
  - Drag folder row via `[::]` handle over sibling folder -> verify folder order interchanged.
- [ ] **Step 2: Run full verification suite**
  - Run: `./node_modules/.bin/oxlint && ./node_modules/.bin/tsc -b && ./node_modules/.bin/vite build && ./node_modules/.bin/vitest run src mcp && XDG_CONFIG_HOME=/tmp XDG_CACHE_HOME=/tmp ./node_modules/.bin/playwright test`
  - Confirm 0 errors and 100% pass across all unit & Playwright E2E tests.
