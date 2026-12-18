# Split Panes Workspace Design

**Date:** 2026-12-18
**Status:** Draft for review

## Goal

Replace Terminote's unused `vertical` and `scroll` workspace modes with a full-workspace, herdr-style recursive binary split-pane tiling system where Folders (`sidebar`), Note list (`list`), and multiple Note editors (`editor`) can be split right/down, resized, swapped, zoomed, and closed.

## Scope

### In Scope
- Remove `workspaceMode` (`horizontal` / `vertical` / `scroll`), `WORKSPACE_MODE_KEY`, `cycleWorkspaceMode`, and `workspace-vertical` / `workspace-scroll` CSS.
- Immutable binary split-tree data model and persistence (`src/paneTree.ts`).
- Multi-editor isolation via extracted `EditorPane` component (`src/EditorPane.tsx`).
- `[workspace]` (`Shift+W`) dropdown menu with arrow/number keyboard navigation.
- Herdr-style right-click pane context menu (skipping `<input>` / `<textarea>` so native paste and spellcheck still work).
- Normal-mode keyboard shortcuts (`|`/`\`, `-`, `z`, `q`, `Shift+F`, `h`/`l`/`←`/`→`, `[`/`]`/`Shift+←`/`Shift+→`, `=`).
- 1px draggable and keyboard-resizable dividers on every horizontal and vertical split.
- Unit, component, accessibility, and E2E test coverage.

### Out of Scope
- Custom user-typed pane titles (not needed for note/folder/list panes; note titles already identify editors).
- Drag-and-drop pane reordering (swap covers reordering cleanly).
- Mobile tiling splits (`<= 900px` retains stacked responsive view + slide-out sidebar drawer).

## Architecture

### 1. Pane Tree Module (`src/paneTree.ts`)

Pure, immutable tree operations with zero React dependencies:

```ts
export type PaneKind = 'sidebar' | 'list' | 'editor'
export type SplitDirection = 'row' | 'column'

export type PaneLeaf = {
  type: 'leaf'
  id: string
  kind: PaneKind
  noteId?: string
}

export type PaneSplit = {
  type: 'split'
  id: string
  direction: SplitDirection
  ratio: number // clamped to [0.15, 0.85]
  first: PaneNode
  second: PaneNode
}

export type PaneNode = PaneLeaf | PaneSplit
```

#### Default Layout
`createDefaultPaneTree(initialNoteId: string): PaneNode`:
- Root `split` (`row`, `ratio: 0.18`):
  - `first`: `leaf` (`id: 'pane-sidebar'`, `kind: 'sidebar'`)
  - `second`: `split` (`row`, `ratio: 0.34`):
    - `first`: `leaf` (`id: 'pane-list'`, `kind: 'list'`)
    - `second`: `leaf` (`id: 'pane-editor'`, `kind: 'editor'`, `noteId: initialNoteId`)

This reproduces the existing 3-column desktop proportions (`sidebar | list | editor`) out of the box.

#### Pure Operations
- `splitPane(tree, targetId, direction, newLeaf)`: replaces target leaf with a `split` (`ratio: 0.5`, `first: targetLeaf`, `second: newLeaf`). Returns unchanged tree if `targetId` is missing.
- `closePane(tree, targetId)`: removes target leaf and promotes its sibling into the parent slot. Refuses to close when `tree` has only 1 leaf (returns unchanged tree).
- `swapPanes(tree, idA, idB)`: swaps `{ kind, noteId }` payloads between two leaves while keeping their IDs and tree positions.
- `resizeSplit(tree, splitId, ratio)`: updates target split's `ratio`, clamped to `[0.15, 0.85]`.
- `resizePane(tree, paneId, deltaRatio)`: finds the nearest ancestor split containing `paneId` and adjusts its ratio (`+deltaRatio` if `paneId` is in `first`, `-deltaRatio` if `paneId` is in `second`), clamped to `[0.15, 0.85]`.
- `setPaneNote(tree, paneId, noteId)`: sets `noteId` on an editor leaf.
- `setPaneKind(tree, paneId, kind, noteId?)`: switches a leaf's `kind` (clearing `noteId` when switching away from `editor`, attaching `noteId` when switching to `editor`).
- `listLeaves(tree)`: returns leaves in deterministic depth-first left-to-right order.
- `findLeaf(tree, paneId)` / `findFirstLeafByKind(tree, kind)` / `hasPaneKind(tree, kind)`: lookup helpers.
- `isValidPaneTree(value)` / `loadPaneTree(storage, key, fallbackNoteId)`: validates loaded JSON structure (finite ratios, valid kinds, unique IDs, non-empty leaves); falls back to `createDefaultPaneTree` on corrupt or missing data.

Persistence key: `terminote.panes.v1`.

### 2. Multi-Editor Isolation (`src/EditorPane.tsx`)

Extracting `EditorPane` prevents state collisions when two or more editor panes are open simultaneously:

- **Props**:
  - `paneId: string`, `note: Note | undefined`, `isFocused: boolean`, `isZoomed: boolean`
  - `saveState: 'saved' | 'saving' | 'error'`
  - Imperative handle (`EditorPaneHandle` registered into a `Map<string, EditorPaneHandle>` ref in `App.tsx`) exposing `focusEditor()`, `openFind()`, `focusStatus()`, `togglePreview()` so global shortcuts (`Ctrl+F`, `Shift+S`, `i`, `e`, `p`) target the focused editor pane directly.
  - Callbacks: `onFocus()`, `onUpdateNote(noteId, patch)`, `onDeleteNote(noteId)`, `onToggleHidden(noteId)`, `onExportMarkdown(note)`, `onCreateNote()`, `onRetrySave()`, `onEnterInsertMode()`, `onOpenContextMenu(event, paneId)`.
- **Local per-pane state**:
  - `showPreview`, `contentSearchOpen`, `contentQuery`, `contentMatchIndex`, `tagsDraft`, `editorMenuOpen`.
  - `tagsDraft` re-syncs when `note?.id` changes or when `note.tags` changes externally (e.g. edited from a second editor pane showing the same note) while the tags input is not actively focused.
- **Note selection sync**:
  - `App.tsx` tracks `focusedPaneId` and `lastEditorPaneId`.
  - Opening/selecting a note in the Note list sets `selectedId` and updates `lastEditorPaneId`'s `noteId` (if no editor pane exists in the tree, splits right on the focused pane to create an editor pane holding that note).
  - Clicking/focusing an editor pane updates `focusedPaneId`, `lastEditorPaneId`, and syncs `selectedId` to that pane's `noteId`.
  - When a note is permanently deleted or trashed, any editor pane pointing to it switches to the next available note in `filteredNotes` (or `undefined` → `.empty-editor`).

### 3. Recursive Renderer & Split Dividers

A recursive `renderPaneNode(node: PaneNode)` renders the workspace:
- When `zoomedPaneId` is set (and still exists in the tree), only the zoomed leaf renders at `100%` width/height, with a subtle `[zoomed]` indicator/unzoom button in the topbar `[workspace]` tooltip/label.
- Otherwise:
  - `PaneSplit`: flex container (`flex-direction: row | column`, `min-width: 0; min-height: 0; width: 100%; height: 100%`) containing:
    1. First branch wrapper (`flex: ${node.ratio} 1 0; min-width: 0; min-height: 0`)
    2. `1px` `.resize-handle` (`resize-handle-row` with `col-resize` cursor or `resize-handle-column` with `row-resize` cursor, `7px` `::before` hit area, `role="separator"`, `aria-orientation="vertical" | "horizontal"`, keyboard arrow resize)
    3. Second branch wrapper (`flex: ${1 - node.ratio} 1 0; min-width: 0; min-height: 0`)
  - `PaneLeaf`: renders `<aside className="sidebar" data-pane="sidebar" data-pane-id={leaf.id}>`, `<section className="note-list" data-pane="list" data-pane-id={leaf.id}>`, or `<EditorPane data-pane="editor" data-pane-id={leaf.id}>`, applying `.pane-focused` when `leaf.id === focusedPaneId`.

### 4. Menus & Keyboard Workflows

#### `[workspace]` (`Shift+W`) Dropdown Menu
Replaces old `horizontal`/`vertical`/`scroll` cycling button with an accessible dropdown menu matching `[palette]` and `[io]` (`↑`/`↓`/`j`/`k`/`Home`/`End`, `Enter`/`Space`, `Esc`/`←`/`h`, dynamic number keys `1`–`N` matching displayed `<kbd>` indices, outside-click close):
1. `[split right]` — splits `focusedPaneId` with `direction: 'row'`, creates new `editor` pane (holding current `selectedId`), focuses new pane.
2. `[split down]` — splits `focusedPaneId` with `direction: 'column'`, creates new `editor` pane, focuses new pane.
3. `[zoom pane]` / `[unzoom pane]` — toggles `zoomedPaneId` for `focusedPaneId`.
4. `[swap pane]` — swaps `focusedPaneId` with the next leaf in `listLeaves(tree)` (disabled if only 1 pane).
5. `[close pane]` — closes `focusedPaneId`, moves focus to remaining leaf, clears zoom if zoomed (disabled if only 1 pane).
6. Conditional reopen items (only shown when missing from tree): `[open folders]` / `[open notes]` — splits right to restore missing singleton pane.
7. `[reset layout]` — resets tree to `createDefaultPaneTree(selectedId)` and clears zoom.

#### Right-Click Pane Context Menu
- Triggered on `onContextMenu` on any pane leaf unless `event.target` is inside `input, textarea, [contenteditable="true"]` (preserves native browser copy/paste/spellcheck in text fields).
- Positioned at `(clientX, clientY)`, clamped inside viewport bounds.
- Actions for clicked `targetPaneId`:
  - `[split right]`
  - `[split down]`
  - `[swap with focused]` (shown when `targetPaneId !== focusedPaneId`)
  - `[zoom pane]` / `[unzoom pane]`
  - `[switch to folders]` (if `target.kind !== 'sidebar'` and no sidebar exists)
  - `[switch to notes]` (if `target.kind !== 'list'` and no list exists)
  - `[switch to editor]` (if `target.kind !== 'editor'`)
  - `[close pane]` (disabled if only 1 pane)
- Keyboard navigable (`↑`/`↓`/`j`/`k`, `Enter`, `Esc`) and closes on outside click or scroll.

#### Normal-Mode Shortcuts
- `|` or `\`: Split focused pane right (new Editor pane)
- `-`: Split focused pane down (new Editor pane)
- `z`: Toggle zoom on focused pane
- `q`: Close focused pane (only when `listLeaves(tree).length > 1` and no modal/changelog/menu is open)
- `Shift+F`: Cycle focus through `listLeaves(tree)`
- `h` / `l` / `ArrowLeft` / `ArrowRight`: Move focus to previous / next leaf in `listLeaves(tree)` (preserving existing sidebar tree expand/collapse behavior when sidebar is focused)
- `[` / `]` or `Shift+ArrowLeft` / `Shift+ArrowRight`: Shrink / grow focused pane's nearest split by `0.04`
- `=`: Reset workspace to default 3-pane layout
- `Shift+W`: Open/close `[workspace]` menu

#### Keyboard Shortcuts Help Modal
Updated to document `|`/`\` (split right), `-` (split down), `z` (zoom), `q` (close pane), `Shift+W` (workspace menu), and updated resize/reset descriptions.

### 5. Responsive Behavior (`<= 900px`)
- Mobile (`<= 900px`) forces `.pane-split` containers to stack vertically (`flex-direction: column; height: auto`), hides `.resize-handle`, and keeps the existing fixed slide-out `.sidebar` drawer (`mobileNav` + `[menu]` nav toggle) so narrow screens stay usable even when splits exist.
- Changelog view continues replacing the workspace cleanly when `changelogOpen` is true.

### 6. Error Handling & Edge Cases
- Closing the focused pane moves focus to the nearest remaining leaf and updates `lastEditorPaneId` if needed.
- Closing the zoomed pane automatically clears `zoomedPaneId`.
- Splitting while zoomed automatically clears `zoomedPaneId` so the newly created split is immediately visible.
- Corrupt or stale `terminote.panes.v1` JSON in `localStorage` falls back silently to `createDefaultPaneTree`.
- Duplicate singleton guard: `sidebar` and `list` are kept single-instance via menu actions (`[open folders]` / `[open notes]` / `[switch to ...]`), while `editor` panes can be split indefinitely.

## Testing Strategy

1. **`src/paneTree.test.ts` (Unit)**:
   - Default tree shape and leaf ordering.
   - `splitPane` right (`row`) and down (`column`), including nested splits (herdr 3-pane L-shape).
   - `closePane` sibling promotion and refusal on single-leaf tree.
   - `swapPanes` payload swap without corrupting tree IDs.
   - `resizeSplit` and `resizePane` clamping at `[0.15, 0.85]`.
   - `setPaneNote`, `setPaneKind`, `loadPaneTree` validation & corrupt JSON fallback.
2. **`src/splitPanes.test.tsx` (Component / Integration)**:
   - `[workspace]` (`Shift+W`) menu opens, arrow/number navigation splits right & down, zooms, swaps, closes, reopens missing Folders/Notes, resets layout.
   - Right-click context menu on pane opens menu, executes `swap with focused` / `split down` / `close`, and does NOT hijack right-click inside `<textarea>` or `<input>`.
   - Normal-mode `|`, `-`, `z`, `q`, `[`, `]`, `=` shortcuts work and respect Insert mode / modals.
   - Two open editor panes edit different notes with independent preview toggles, and live-sync when viewing the same note.
3. **Existing Suites**:
   - Update `src/App.accessibility.test.tsx` (`Shift+W` opens `.workspace-menu` instead of `Workspace layout: vertical`).
   - Run full `vitest run src`, `playwright test`, `oxlint`, `tsc -b`, `vite build`.
