# Unified Cross-Device Import & Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace fragmented Markdown/JSON import & export with a single unified cross-device workspace archive (`.zip`) and auto-detecting import flow with complete folder, image/sketch, trash, and preference fidelity across desktop web, mobile web/PWA, and Android APK.

**Architecture:** Extract pure archive/import logic into `src/workspaceTransfer.ts`, extend `src/backup.ts` for backwards-compatible `hiddenFolders` + portable `preferences`, build a shared flat `src/ImportModal.tsx` (eliminating `window.prompt`/`window.confirm`), wire desktop `src/App.tsx` and `src/MobileWorkspace.tsx` (including per-folder `[export folder]` and desktop `[import folder]`), and fix Android `MainActivity.java` `onShowFileChooser` MIME filtering.

**Tech Stack:** TypeScript, React 19, Vite, `fflate` (ZIP encode/decode), Vitest + Testing Library, Android Java (`MainActivity.java`).

## Global Constraints

- Zero new npm dependencies (`fflate` is already installed).
- Flat terminal UI aesthetic: zero drop shadows (`box-shadow: none`), bracketed lowercase labels (`[export all data]`, `[import data]`, `[export folder]`, `[import folder]`), theme CSS variables (`--panel`, `--line`, `--green`, etc.).
- Backwards-compatible with all existing Terminote v1 JSON backups and external Markdown `.zip` / `.md` files.
- Never run `npm`; run direct binaries (`./node_modules/.bin/oxlint`, `./node_modules/.bin/tsc`, `./node_modules/.bin/vite`, `./node_modules/.bin/vitest`).
- Every new behavior follows RED-GREEN-REFACTOR TDD.

---

### Task 1: Extend `src/backup.ts` for `hiddenFolders`, `preferences`, and ancestor folder normalization

**Files:**
- Modify: `src/backup.ts`
- Test: `src/backup.test.ts`

**Interfaces:**
- Produces:
  - `export type WorkspacePreferences = { theme?: string; font?: FontPreference; radiusPx?: number }`
  - `export function sanitizeWorkspacePreferences(value: unknown): WorkspacePreferences | undefined`
  - Extended `Backup` type with `hiddenFolders?: string[]` and `preferences?: WorkspacePreferences`
  - Extended `validateBackup(value: unknown)` returning `{ ok: true; notes: Note[]; folders: string[]; hiddenFolders: string[]; images: Record<string, StoredImage>; preferences?: WorkspacePreferences } | { ok: false; error: string }`

- [ ] **Step 1: Write failing tests in `src/backup.test.ts`**
  - Verify `validateBackup` preserves `hiddenFolders` (filtered to valid folders) and `preferences` (`theme`, `font`, clamped `radiusPx`).
  - Verify `validateBackup` expands missing ancestor folders (e.g. `['Projects/Deep']` -> `['Projects', 'Projects/Deep']`) and normalizes folder tree order.
  - Verify invalid `hiddenFolders` (non-array) fails validation cleanly and invalid `preferences` fields are safely sanitized.
- [ ] **Step 2: Run test to verify RED**
  - Run: `./node_modules/.bin/vitest run src/backup.test.ts`
- [ ] **Step 3: Implement changes in `src/backup.ts`**
  - Import `expandFolderAncestors`, `normalizeFolderTree` from `./folders`, `FONT_PRESETS`, `sanitizeCustomFontName`, `type FontPreference` from `./fonts`, `clampRadius` from `./radius`.
  - Implement `sanitizeWorkspacePreferences` validating theme string, font preset/custom object, and clamped radius `0..16`.
  - Update `validateBackup` to validate optional `hiddenFolders`, expand ancestors for all folders + note folders, normalize tree, and return `hiddenFolders` + optional `preferences`.
- [ ] **Step 4: Run test to verify GREEN**
  - Run: `./node_modules/.bin/vitest run src/backup.test.ts`

---

### Task 2: Create pure `src/workspaceTransfer.ts` for unified ZIP export, per-folder export, and multi-format auto-import

**Files:**
- Create: `src/workspaceTransfer.ts`
- Test: `src/workspaceTransfer.test.ts`

**Interfaces:**
- Consumes: `Backup`, `Note`, `WorkspacePreferences`, `validateBackup`, `sanitizeWorkspacePreferences` from `./backup`; `expandFolderAncestors`, `isFolderOrDescendant`, `normalizeFolderTree` from `./folders`; `markdownToNote`, `noteToMarkdown`, `safeFileSegment`, `uniqueArchivePath` from `./markdownFiles`; `bytesToDataUrl`, `dataUrlToBytes`, `extensionFromMimeType`, `extractInlineDataImages`, `isAllowedImageMimeType`, `MAX_IMAGE_BYTES`, `rewriteImagesForZip`, `rewriteZipAssetLinks`, `type StoredImage` from `./noteImages`; `sanitizeSketchDocument` from `./sketch`; `strFromU8`, `strToU8`, `unzipSync`, `zipSync` from `fflate`.
- Produces:
  - `WORKSPACE_MANIFEST_FILE = 'terminote-workspace.json'`
  - `export type ParsedImportSource = 'workspace-zip' | 'folder-zip' | 'json-backup' | 'markdown-zip' | 'markdown-files' | 'local-folder'`
  - `export type ParsedImportPayload = { source: ParsedImportSource; label: string; allowReplace: boolean; notes: Note[]; folders: string[]; hiddenFolders: string[]; images: Record<string, StoredImage>; preferences?: WorkspacePreferences }`
  - `export type ImportSummary = { totalNotes: number; activeNotes: number; trashedNotes: number; totalFolders: number; emptyFolders: number; imageCount: number; sketchCount: number; hasPreferences: boolean }`
  - `export function buildWorkspaceZip(input: { notes: Note[]; folders: string[]; hiddenFolders: string[]; images: Record<string, StoredImage>; preferences?: WorkspacePreferences; scopeFolder?: string; exportedAt?: string }): Uint8Array`
  - `export function parseWorkspaceZipBytes(bytes: Uint8Array, options?: { defaultFolder?: string; createId?: () => string; now?: number }): ParsedImportPayload`
  - `export function parseImportInputs(files: Array<{ name: string; relativePath?: string; bytes: Uint8Array }>, options?: { defaultFolder?: string; createId?: () => string; now?: number }): ParsedImportPayload`
  - `export function summarizeImportPayload(payload: ParsedImportPayload): ImportSummary`
  - `export function supportsFolderDirectoryInput(): boolean`

- [ ] **Step 1: Write failing tests in `src/workspaceTransfer.test.ts`**
  - Round-trip `buildWorkspaceZip` -> `parseWorkspaceZipBytes`: preserves active + trashed notes, empty root folders, empty nested subfolders, sibling folder order, `hiddenFolders`, images stored once in `assets/<id>.<ext>`, re-editable `sketch` vector document, and `preferences`.
  - Verify exported ZIP contains explicit directory entries (`EmptyFolder/`, `Projects/Deep/`) and readable `.md` files for active notes.
  - Per-folder export (`scopeFolder: 'Projects'`): includes `Projects` + empty `Projects/EmptySub`, notes in subtree, subtree `hiddenFolders`, only referenced images; excludes `Personal` folder & notes; sets `source: 'folder-zip'` and `allowReplace: false`.
  - Legacy v1 `.json` backup via `parseImportInputs` returns `source: 'json-backup'`, `allowReplace: true`, all notes/folders/hiddenFolders/images/preferences.
  - External Markdown `.zip` (no manifest): extracts explicit empty directory entries, skips `__MACOSX/` & `.DS_Store`, imports relative images, succeeds when archive has 0 notes & ≥ 1 empty folder.
  - Local folder import (`relativePath: 'MyVault/Work/Spec.md'` + `'MyVault/Work/assets/pic.png'`): strips common outer root or preserves subfolder tree cleanly, links relative image.
  - Rejects empty/invalid selections (0 notes & 0 folders).
- [ ] **Step 2: Run test to verify RED**
  - Run: `./node_modules/.bin/vitest run src/workspaceTransfer.test.ts`
- [ ] **Step 3: Implement `src/workspaceTransfer.ts`**
  - Emit explicit `Uint8Array(0)` directory entries for every folder in normalized tree.
  - Store referenced image bytes once in `assets/<id>.<ext>` and reference `assetPath` inside `terminote-workspace.json` (version 2).
  - Parse `terminote-workspace.json` when present (validating notes/folders/hiddenFolders/images/preferences and hydrating `dataUrl` from `assets/` bytes).
  - Fall back to external Markdown ZIP parser with junk filtering (`__MACOSX`, `.DS_Store`, `Thumbs.db`, `._*`), directory entry extraction, and asset linking.
  - Support `.json` and `.md` + local folder (`relativePath`) inputs via `parseImportInputs`.
- [ ] **Step 4: Run test to verify GREEN**
  - Run: `./node_modules/.bin/vitest run src/workspaceTransfer.test.ts`

---

### Task 3: Create shared flat `src/ImportModal.tsx` and styles

**Files:**
- Create: `src/ImportModal.tsx`
- Modify: `src/App.css`
- Modify: `src/mobile.css`
- Test: `src/ImportModal.test.tsx`

**Interfaces:**
- Consumes: `ParsedImportPayload`, `summarizeImportPayload` from `./workspaceTransfer`
- Produces: `export default function ImportModal(props: { payload: ParsedImportPayload; onCancel: () => void; onConfirm: (options: { mode: 'merge' | 'replace'; applyPreferences: boolean }) => void })`

- [ ] **Step 1: Write failing tests in `src/ImportModal.test.tsx`**
  - Renders pre-import summary counts (notes, trashed notes, folders, empty folders, images/sketches, preferences).
  - Defaults to `merge` mode with preferences toggle unchecked; switching to `replace` mode checks preferences toggle automatically and warns that a safety backup will download first.
  - Hides `replace` option when `payload.allowReplace === false` (e.g. single folder ZIP or `.md` files).
  - Calls `onConfirm({ mode, applyPreferences })` on submit and `onCancel` on Cancel/Escape.
- [ ] **Step 2: Run test to verify RED**
  - Run: `./node_modules/.bin/vitest run src/ImportModal.test.tsx`
- [ ] **Step 3: Implement `src/ImportModal.tsx` and add flat styles in `src/App.css` & `src/mobile.css`**
  - Reuse `.modal-backdrop` + `.modal` flat terminal styling (no shadows), accessible `role="dialog"`, `aria-modal="true"`, Escape close, crisp summary stat grid, mode buttons (`[merge]` / `[replace all]`), and preferences checkbox.
- [ ] **Step 4: Run test to verify GREEN**
  - Run: `./node_modules/.bin/vitest run src/ImportModal.test.tsx`

---

### Task 4: Wire unified Export/Import & per-folder Export into `src/App.tsx` and `src/MobileWorkspace.tsx`

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/MobileWorkspace.tsx`
- Modify: `src/App.accessibility.test.tsx`
- Modify: `src/MobileWorkspace.test.tsx`

**Interfaces:**
- Consumes: `buildWorkspaceZip`, `parseImportInputs`, `supportsFolderDirectoryInput`, `type ParsedImportPayload` from `./workspaceTransfer`; `ImportModal` from `./ImportModal`.
- Produces:
  - Desktop `[io]` menu: `[export all data]` (`1`), `[import data]` (`2`), conditional `[import folder]` (`3`).
  - Desktop folder `[menu]`: `[export folder]` (`e`) enabled even when folder is empty.
  - Mobile `Import & Export` sheet: `[export all data]`, `[import data]`, conditional `[import folder]`.
  - Mobile folder actions sheet: `[export folder]` enabled even when folder is empty.
  - `pendingImport` state driving `<ImportModal />` for both desktop and mobile (blocking background shortcuts when open).

- [ ] **Step 1: Add/update tests in `src/App.accessibility.test.tsx` and `src/MobileWorkspace.test.tsx`**
  - Assert desktop `[io]` menu exposes `[export all data]` and `[import data]` with keyboard nav.
  - Assert folder `[export folder]` is available and enabled on empty folders on desktop & mobile.
  - Assert importing a workspace ZIP opens `ImportModal` with summary and merges/replaces notes, empty folders, hidden folders, and preferences cleanly.
- [ ] **Step 2: Run tests to verify RED**
  - Run: `./node_modules/.bin/vitest run src/App.accessibility.test.tsx src/MobileWorkspace.test.tsx`
- [ ] **Step 3: Implement wiring in `src/App.tsx` and `src/MobileWorkspace.tsx`**
  - Replace `exportNotes` + `exportMarkdownZip` with `exportWorkspaceArchive` (unified `.zip`) and add `exportFolderArchive(folder)`.
  - Replace `importMarkdownFiles` + `importNotes` with `handleUnifiedImportFiles(event)` parsing selected files into `pendingImport` state and opening `<ImportModal />`.
  - Implement `confirmPendingImport({ mode, applyPreferences })`:
    - `replace`: downloads safety backup `.zip` of current workspace first, replaces notes, folders, hiddenFolders, images, resets stale `folderFilter`, selects first active note if any.
    - `merge`: merges notes (deduping IDs cleanly for backups, re-IDing collisions for Markdown/folder imports), merges normalized folders + hiddenFolders + images, selects first imported note or first imported folder.
    - Applies `theme`, `font`, `radiusPx` when `applyPreferences` is true.
  - Wire Android back button handler to close `ImportModal` when open.
- [ ] **Step 4: Run tests to verify GREEN**
  - Run: `./node_modules/.bin/vitest run src/App.accessibility.test.tsx src/MobileWorkspace.test.tsx`

---

### Task 5: Fix Android APK `onShowFileChooser` MIME handling for `.zip`, `.json`, and `.md`

**Files:**
- Modify: `android/app/src/main/java/com/syntaxboybe/terminote/MainActivity.java`

- [ ] **Step 1: Update `onShowFileChooser` in `MainActivity.java`**
  - Filter `acceptTypes` to strict MIME types containing `/`.
  - If any extension-based entry (e.g. `.md`, `.zip`, `.json`) or wildcard `*/*` is present, omit `Intent.EXTRA_MIME_TYPES` and keep `intent.setType("*/*")` so Android DocumentsUI / MIUI never greys out backup `.zip`, `.json`, or `.md` files.
  - When all entries are strict MIME types (e.g. `image/*`), pass `Intent.EXTRA_MIME_TYPES` so image pickers stay focused on images.
- [ ] **Step 2: Run full verification suite**
  - Run: `./node_modules/.bin/oxlint && ./node_modules/.bin/tsc -b && ./node_modules/.bin/vite build && ./node_modules/.bin/vitest run src mcp`
  - Run: `XDG_CONFIG_HOME=/tmp XDG_CACHE_HOME=/tmp ./node_modules/.bin/playwright test`
  - Confirm 0 errors and all tests pass.
