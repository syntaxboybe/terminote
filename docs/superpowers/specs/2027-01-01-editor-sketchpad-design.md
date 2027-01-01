# Editor Sketchpad (`[draw]`) — Design Spec

**Date:** 2027-01-01  
**Target Version:** `0.1.0-beta.8`+  
**Repository:** `syntaxboybe/terminote`

## 1. Goal & Scope

Add a zero-dependency, touch/stylus/mouse-friendly drawing & diagramming Sketchpad directly inside Terminote's desktop (`EditorPane`) and mobile (`MobileEditorView`) editors. Drawings save into Terminote's existing `terminote-img://<id>` IndexedDB media store as high-DPI PNGs alongside re-editable vector stroke data (`sketch?: SketchDocument`), ensuring seamless offline compatibility across Preview, SlideDeck presentations, JSON backups, Markdown/ZIP exports, and the 231 KB Android APK.

### In Scope
1. **Vector Sketch Model & Operations (`src/sketch.ts`):**
   - Discriminated union `SketchElement`:
     - `pen` / `highlighter`: `{ id, type, points: Array<[number, number]>, color, width }`
     - `line` / `arrow` / `rect`: `{ id, type, x1, y1, x2, y2, color, width }`
     - `text`: `{ id, type, x, y, text, color, size }`
   - `SketchDocument`: `{ version: 1, width, height, background: 'theme' | 'transparent' | 'light' | 'dark', grid: boolean, elements: SketchElement[] }`.
   - Pure immutable helpers for adding/removing elements, stroke hit-testing (for vector eraser), bounding calculations, and undo/redo history stacks (`SketchHistory`).
2. **Canvas Renderer & High-DPI PNG Exporter (`src/sketchCanvas.ts`):**
   - Renders background (`theme` / `transparent` / `light` / `dark`), optional subtle dot grid, smooth quadratic-curve freehand ink (`pen` & translucent `highlighter`), geometric `line`/`arrow` (with crisp arrowhead)/`rect`, and monospace `text` labels.
   - Exports high-DPI PNG data URL (`data:image/png;base64,...`) ready for `StoredImage`.
3. **Re-Editable Media Integration (`src/noteImages.ts`, `src/backup.ts`, `src/markdown.tsx`):**
   - Extend `StoredImage` with optional `sketch?: SketchDocument`.
   - Preserve `sketch` metadata when validating/loading/exporting JSON backups (sanitized safely on import).
   - Add optional `onEditImage?: (imageId: string) => void` in `renderMarkdown` (`src/markdown.tsx`) so any rendered image backed by a `StoredImage` with `sketch` shows an `[edit]` button next to `[copy]` in `.md-image-bar`.
4. **Sketchpad Modal UI (`src/SketchModal.tsx`, `src/sketch.css`):**
   - Flat, shadowless terminal dialog (`role="dialog"`, `aria-modal="true"`) matching active theme & `var(--radius)`. Fullscreen (`100dvh`) with safe-area insets on mobile (`<= 900px`), large centered modal on desktop.
   - Tools (`1`–`7`): `[pen]`, `[mark]` (highlighter), `[line]`, `[arrow]`, `[rect]`, `[text]`, `[erase]`.
   - Theme-aware color swatches resolved live from CSS variables (`--green`, `--amber`, `--red`, `--text`, `--green-dim`, `#ffffff`, `#090d0b`).
   - Stroke widths (`S` = 2px, `M` = 4px, `L` = 8px), `[undo]` (`Ctrl+Z`), `[redo]` (`Ctrl+Shift+Z` / `Ctrl+Y`), `[grid]` dot-grid toggle, `[bg]` background cycle, `[clear]`, editable sketch name input, `[cancel]`, and `[save sketch]`.
   - Unified `PointerEvent` handling with `touch-action: none` on `<canvas>` for smooth finger/stylus/mouse drawing; inline text input popover when placing text; `Esc` / Android Back closes cleanly.
5. **Editor Entry Points (`src/EditorPane.tsx`, `src/MobileEditorView.tsx`, `src/App.tsx`, `src/MobileWorkspace.tsx`):**
   - Desktop `EditorPane`: `[draw]` toolbar button beside `[image]`, plus `[edit]` button on sketch cards in `.note-images-strip` and Preview `.md-image-bar`.
   - Mobile `MobileEditorView`: `[draw]` button in `.m-edit-tools` and sticky `.m-md-bar`, plus `[edit]` button on sketch cards in `.note-images-strip` and Preview `.md-image-bar`.
   - New sketch saves a `StoredImage` via `onSaveSketch` and inserts `![<name>](terminote-img://<id>)` at the cursor; editing an existing sketch updates the `StoredImage` in-place (keeping the note's `terminote-img://<id>` link intact and updating Preview/Slides live).

### Out of Scope
- Infinite pan/zoom canvas or collaborative multi-user whiteboarding.
- External canvas libraries (zero new npm dependencies so APK stays ~240 KB).

---

## 2. Error Handling & Edge Cases

- **Empty canvas save:** Disabled `[save sketch]` when `elements.length === 0` (shows clear state; prevents empty blank PNG inserts).
- **Canvas export failure (e.g. jsdom / restricted environment):** `exportSketchToPng` falls back cleanly to a minimal valid 1×1 PNG data URL only when `HTMLCanvasElement.toDataURL` is unavailable, while real browsers always render crisp 2× PNGs.
- **Invalid sketch JSON in imported backups:** `parseBackup` / `sanitizeSketchDocument` drops malformed `sketch` payloads without failing image import.
- **Text tool cancel:** Pressing `Escape` or leaving empty text closes the inline text prompt without committing an empty element.
- **Android hardware Back:** Registered via `registerAndroidBackHandler` while `SketchModal` is open so pressing Back closes the sketchpad instead of exiting the app.

---

## 3. Testing & Verification Plan

1. **Unit Tests (`vitest`):**
   - `src/sketch.test.ts`: immutable element additions/deletions, undo/redo history transitions, vector hit-testing for pen/line/arrow/rect/text eraser, and `sanitizeSketchDocument`.
   - `src/SketchModal.test.tsx`: tool selection (`1`–`7` & click), pointer stroke draw, undo/redo, clear, text placement, save payload (`dataUrl`, `name`, `sketch`), re-edit preloaded document, and `axe-core` 0 violations.
2. **Playwright E2E Tests (`e2e/sketch.spec.ts`):**
   - Desktop (`1280×800`) and Mobile (`390×844`): open `[draw]`, draw pen stroke + rect + arrow, save into note → verify `terminote-img://` inserted, switch to Preview and verify rendered `<img>` + `[edit]` button, reopen `[edit]` and verify strokes persist, zero horizontal overflow.
3. **Full Regression & APK Size Check:**
   - `oxlint`, `tsc -b`, `vite build`, `vitest run src mcp`, `playwright test`, and APK size check (`< 300 KB`).
