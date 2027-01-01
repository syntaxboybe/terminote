# Mobile Touch Drag & Drop Design

**Date:** 2027-01-02
**Status:** Approved for planning

## 1. Goal

Bring full, fluid, dynamic drag-and-drop reordering and organization to Terminote Mobile (Android APK WebView, mobile browsers, and narrow <= 900px viewports) so users can drag notes and folders to interchange positions, move notes between Pinned/Recent, file notes into folders, reorder cards on the mobile Kanban board, and reorder or nest/un-nest folders — while keeping normal touch scrolling 100% responsive.

## 2. Touch Interaction & Activation Model

HTML5 `draggable` is unreliable on Android/iOS touchscreens and Android WebView. All mobile drag interactions use **Pointer Events** (`pointerdown`, `pointermove`, `pointerup`, `pointercancel`) with dual activation:

1. **Instant drag via subtle `[::]` grip handle:**
   - Every draggable note card (when not in Trash or bulk-select mode) and every folder row renders a compact, flat terminal grip button `[::]` with `touch-action: none`.
   - Pressing `[::]` begins dragging **immediately** (0ms delay), preventing default scroll and capturing pointer feedback.
2. **Long-press anywhere on note card / folder row (~250ms):**
   - Holding a finger/pointer on a note card or folder row for **250ms** without moving more than **8px** activates drag mode.
   - Moving more than **8px** before 250ms cancels the hold timer immediately so native vertical touch scrolling stays 100% lag-free and unblocked.
   - On activation: triggers optional gentle haptic pulse (`navigator.vibrate?.(15)`), adds `body.is-touch-dragging` (`touch-action: none; user-select: none`), and suppresses the subsequent synthetic `click` so releasing a drag never accidentally opens a note or folder.
3. **Visual Feedback (Flat Terminal Aesthetic — Zero Shadows):**
   - **Floating ghost pill/card:** Fixed-position overlay (`pointer-events: none`, `transform: translate3d(...)`) showing the dragged note title or folder name with crisp `1px solid var(--green)` border, `background: var(--panel)`, zero `box-shadow`.
   - **Source placeholder:** Original card/row dims (`opacity: 0.35`, dashed border) while dragging.
   - **Live drop indicators:**
     - `drop-before` / `drop-after`: crisp `2px solid var(--green)` horizontal bar at top or bottom edge of the target card/row.
     - `drop-into` (folder nesting / folder chip target): `1px dashed var(--green)` highlighted fill (`color-mix(in srgb, var(--green) 14%, var(--panel))`).
4. **Edge Auto-Scroll:**
   - While dragging within `64px` of the top or bottom edge of `.m-main`, a `requestAnimationFrame` loop smoothly scrolls `.m-main` up or down (speed proportional to edge proximity, capped at `14px/frame`), allowing effortless dragging across long note or folder lists.

## 3. Capabilities & Drop Semantics

### A. Notes List (`[notes]` tab, disabled in `[trash]` and bulk-select)
- **Reorder notes dynamically:** Dragging a note over another note card targets `before` (top 50%) or `after` (bottom 50%). Releasing interchanges/moves the note into that exact visual slot.
  - Sorting `notes` by current visual order `(b.order ?? b.updatedAt) - (a.order ?? a.updatedAt)` before splicing guarantees visual order is preserved with zero jumps.
- **Cross-section PINNED ↔ RECENT:** Dropping a `RECENT` note onto a `PINNED` note automatically sets `pinned: true` at that exact slot; dropping a `PINNED` note onto a `RECENT` note sets `pinned: false` at that exact slot.
- **File note into folder (Floating Folder Drop Strip):**
  - While dragging a note in `[notes]`, a compact horizontal scrollable drop strip appears immediately above the bottom navigation bar (`[unfiled]` + all visible folders, highlighted when hovered).
  - Dropping the note onto `[unfiled]` sets `folder: ''`; dropping onto any folder chip calls `moveNoteToFolder(noteId, folder)`.

### B. Mobile Kanban Board (`MobileBoardView`)
- Each card has a `[::]` grip handle + 250ms long-press to reorder cards vertically within the active status column (`drop-before` / `drop-after`), calling `onReorderNote(sourceId, targetId, position)`.
- Dragging a card onto one of the status tabs (`[active]`, `[doing]`, `[done]`, `[archive]`) moves the note directly to that status column (`onChangeStatus(noteId, status)`).

### C. Folders Tree (`[folders]` tab)
- Every folder row has a `[::]` grip handle + 250ms long-press.
- **Dynamic zone detection on target folder rows:**
  - **Top 30% (`before`) / Bottom 30% (`after`) of a sibling folder:** reorders the folder (and its entire descendant subtree) via `reorderFolderTree(folders, source, target, position)`.
  - **Middle 40% (`into`) of another non-descendant folder:** nests/moves the dragged folder (and all descendant subfolders + notes + `hiddenFolders`) inside the target folder via a new pure `moveFolderTree(folders, notes, sourceFolder, targetParent)` helper in `src/folders.ts`.
  - **Drop onto `All notes` row at top:** promotes a nested subfolder (e.g. `Projects/Sub`) back to root level (`Sub`) via `moveFolderTree(..., '')`.
  - Self-drops, descendant drops, and name-collision drops are safely ignored without mutating state.

## 4. Architecture & File Boundaries

| File | Responsibility |
| --- | --- |
| `src/folders.ts` | Add pure immutable `moveFolderTree(folders, notes, hiddenFolders, sourceFolder, targetParent)` handling nesting inside another folder, promoting to root (`''`), collision detection, descendant path remapping, and `hiddenFolders` remapping. |
| `src/mobileDrag.ts` | Pure, testable mobile pointer drag primitives (`computeDropZone`, `computeAutoScrollStep`, `resolveMobileNoteDrop`, `resolveMobileFolderDrop`) + `useMobileDrag` React hook managing long-press timer, instant handle start, pointer tracking, ghost position, auto-scroll RAF loop, and clean cancel/cleanup. |
| `src/App.tsx` | Fix `reorderNoteById` to sort by visual order before splicing + accept optional `pinned` override; add `reorderFolderByName(source, target, pos)` and `moveFolderToParent(source, targetParent)`; pass callbacks to `MobileWorkspace`. |
| `src/MobileWorkspace.tsx` | Wire `useMobileDrag` on note cards (with `[::]` handle + folder drop strip) and folder rows (with `[::]` handle + `before`/`after`/`into` + `All notes` root drop); pass reorder/status-drop handlers to `MobileBoardView`. |
| `src/MobileBoardView.tsx` | Wire `useMobileDrag` on board cards (`[::]` handle + long-press) for vertical card reorder and status-tab drop. |
| `src/mobile.css` | Flat zero-shadow styling for `[::]` grip handles (`touch-action: none`), `.m-drag-ghost`, `.m-dragging`, `.drop-before`, `.drop-after`, `.drop-into`, and `.m-folder-drop-strip`. |

## 5. Testing Strategy (TDD)

- `src/folders.test.ts`: unit tests for `moveFolderTree` (nest root into folder, move nested subfolder to another parent, promote subfolder to root `''`, remap descendant notes & `hiddenFolders`, reject self/descendant/collision drops immutably).
- `src/mobileDrag.test.ts`: unit tests for `computeDropZone` (2-zone before/after for notes, 3-zone before/into/after for folders), `computeAutoScrollStep` (top/bottom edge acceleration & deadzone), and hit-test resolution.
- `src/MobileWorkspace.test.tsx`: pointer-event integration tests covering:
  - Dragging a note via `[::]` handle to interchange note order and cross PINNED ↔ RECENT.
  - Dragging a note onto the floating folder drop strip chip to file it into a folder (and into `unfiled`).
  - Dragging a folder via `[::]` handle to reorder sibling folders AND to nest a folder inside another folder / promote back to root.
  - Confirming normal tap (without dragging) still opens notes/folders and normal swipe (>8px before 250ms) cancels long-press cleanly.
- `e2e/mobile.spec.ts`: Playwright mobile viewport (`390×844`) end-to-end pointer drag test verifying note position interchange, folder drop strip filing, and folder reordering with zero horizontal overflow.
