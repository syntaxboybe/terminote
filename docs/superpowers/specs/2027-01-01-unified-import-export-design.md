# Unified Cross-Device Import & Export Design

**Date:** 2027-01-01
**Status:** Approved for planning

## 1. Goal

Provide a single, lossless, cross-device **Import & Export** workflow across Desktop Web, Mobile Web/PWA, and the Android APK so users can export **all** workspace data on one device and import it cleanly on another — with complete support for empty folders, nested subfolders, folder order, hidden folders, notes (active + trashed), images & re-editable Sketchpad drawings, and portable visual preferences.

## 2. User-Facing Behavior

### Unified Menu Surfaces
- **Desktop `[io]` menu (`Shift+I`) & Mobile `[settings]` → `Import & Export` sheet:**
  1. `[export all data]` — downloads one unified `.zip` archive (`terminote-workspace-YYYY-MM-DD.zip`) containing both the human-readable Markdown folder tree and a 100% lossless workspace manifest (`terminote-workspace.json`).
  2. `[import data]` — single file picker accepting `.zip`, `.json`, and `.md` (multi-file). Auto-detects format and opens the in-app Import Modal before mutating any state.
  3. `[import folder]` — shown only when the runtime supports `webkitdirectory` (desktop web browsers; omitted in Android APK WebView where `ACTION_OPEN_DOCUMENT` does not pick directories). Imports an entire local folder hierarchy (nested subfolders, empty-folder preservation where files exist, `.md` notes, and relative images).
- **Per-Folder Export (`[export folder]`):**
  - Desktop folder `[menu]` (`e` shortcut) and Mobile folder actions sheet include `[export folder]`.
  - Enabled even for empty folders.
  - Exports that folder subtree (the folder, all descendant subfolders including empty ones, hidden folder states within the subtree, notes inside the subtree, and their referenced images/sketches) as a portable `.zip` (`terminote-folder-<safe-name>-YYYY-MM-DD.zip`).
- **Single-Note Markdown Export (unchanged):**
  - Editor `[more]` menu retains `[export markdown]` for sharing one self-contained `.md` file.

### Unified In-App Import Modal (`ImportModal`)
Replaces `window.prompt` / `window.confirm` across desktop, mobile web, and Android APK with a flat, terminal-styled, keyboard-accessible dialog:
- Displays detected source type (e.g. `Terminote workspace archive`, `Terminote folder archive`, `JSON backup`, `Markdown files / folder`).
- Displays a clear pre-import summary:
  - Note count (including trashed note count when > 0)
  - Folder count (including empty folder count when > 0)
  - Image/sketch count when > 0
  - Portable preferences badge (`theme · font · corner radius`) when present
- Import mode choice:
  - **`[merge]`** (default): merges incoming notes (preserving unique IDs; generating fresh IDs for Markdown/folder imports that collide, deduplicating identical IDs for workspace/JSON backups), unions folders & hidden folders while preserving order and ancestors, merges images/sketches.
  - **`[replace all]`** (shown for full workspace `.zip` and JSON backups): automatically downloads a safety backup `.zip` of the current device's data before replacing notes, folders, hidden folders, and images, and resets `folderFilter` to `'All notes'` if the previously selected folder no longer exists.
- Preferences toggle (shown when incoming archive includes `preferences`):
  - Checkbox `[apply theme, font & corner radius]` — defaults **unchecked** in `merge` mode and **checked** in `replace` mode so merging a partial folder or single transfer does not unexpectedly overwrite the target device's theme.
- Allows importing archives that contain **only folders** (0 notes, ≥ 1 folder) without raising an error.

## 3. Unified Archive Format (`terminote-workspace-YYYY-MM-DD.zip`)

A single standard ZIP archive that works both as a lossless Terminote transfer bundle and as an ordinary Markdown folder tree in Obsidian, VS Code, Finder, Explorer, or Android Files:

```text
terminote-workspace-2027-01-01.zip
├── terminote-workspace.json       # Lossless full workspace manifest (version 2)
├── EmptyFolder/                   # Explicit ZIP directory entry (0 bytes)
├── Projects/
│   ├── Research/
│   │   ├── Deep/                  # Explicit empty nested subfolder
│   │   └── Spec.md                # Standard Markdown with Terminote frontmatter
│   └── Roadmap.md
├── Quick Note.md                  # Unfiled note at root
└── assets/
    └── img-abc123.png             # Stored once (shared by Markdown & manifest)
```

### `terminote-workspace.json` Schema (v2)
```ts
export type WorkspacePreferences = {
  theme?: string
  font?: FontPreference
  radiusPx?: number
}

export type WorkspaceImageEntry = {
  id: string
  name: string
  mimeType: AllowedImageMimeType
  size: number
  createdAt: number
  assetPath: string // e.g. "assets/img-abc123.png"
  sketch?: SketchDocument
}

export type WorkspaceManifest = {
  version: 2
  scope: 'workspace' | 'folder'
  rootFolder?: string
  exportedAt: string
  notes: Note[]                 // active + trashed notes
  folders: string[]             // normalized tree preserving empty folders & sibling order
  hiddenFolders: string[]
  images: Record<string, WorkspaceImageEntry>
  preferences?: WorkspacePreferences
}
```

### Why Store Image Bytes Once in `assets/`?
- Avoids base64-duplicating every image/sketch inside `terminote-workspace.json` (keeps ZIP archives compact and fast on mobile/Android).
- Preserves full `StoredImage` fidelity including `sketch?: SketchDocument` vector strokes by pairing manifest metadata (`WorkspaceImageEntry`) with binary bytes at `assetPath`.
- Legacy `Backup` v1 JSON files (`images` with inline `dataUrl`) remain 100% supported via `validateBackup`, now also accepting optional `hiddenFolders?: string[]` and `preferences?: WorkspacePreferences`, and normalizing/expanding nested folder ancestors.

## 4. External ZIP & Local Folder Parsing Rules

When importing a `.zip` without `terminote-workspace.json` (external Markdown ZIP, Obsidian vault ZIP, older Terminote Markdown ZIP) or local files via `[import folder]`:
- Ignore OS/tool junk segments anywhere in path: `__MACOSX`, `.DS_Store`, `Thumbs.db`, `desktop.ini`, and dot-prefixed metadata files (e.g. `._note.md`).
- Extract explicit folder paths from both ZIP directory entries (`foo/bar/` ending in `/`) and parent directories of `.md` files, ignoring top-level `assets/` image folders as note folders.
- Expand all ancestor paths via `expandFolderAncestors` and normalize order via `normalizeFolderTree`.
- Resolve relative image links (`rewriteZipAssetLinks`) and inline data-URI images (`extractInlineDataImages`).
- Reject archives/selections only when **both** `notes.length === 0` AND `folders.length === 0`.

## 5. Android APK File Picker Fix (`MainActivity.java`)

In `MainActivity.java`'s `WebChromeClient.onShowFileChooser`:
- Chromium passes `accept` attribute entries verbatim in `fileChooserParams.getAcceptTypes()`, including dot-extensions like `.md`, `.zip`, `.json`.
- Passing dot-extensions in `Intent.EXTRA_MIME_TYPES` causes Android's `ACTION_OPEN_DOCUMENT` DocumentsUI (notably MIUI/HyperOS) to grey out valid `.md` / `.zip` / `.json` files.
- Fix: filter `acceptTypes` to strict MIME types containing `/` (excluding `*/*`). If any non-MIME extension entry (e.g. `.md`) is present, omit `EXTRA_MIME_TYPES` and keep `intent.setType("*/*")` so users can select any `.zip`, `.json`, or `.md` file reliably. Keep strict `image/*` filtering for image pickers.

## 6. Architecture & File Boundaries

| File | Responsibility |
| --- | --- |
| `src/backup.ts` | Extend `Backup` v1 validation with optional `hiddenFolders` + `preferences`, ancestor folder expansion & `normalizeFolderTree`, and `sanitizeWorkspacePreferences` helper. |
| `src/workspaceTransfer.ts` | Pure, DOM-free module: `buildWorkspaceZip`, `parseImportFiles`, `summarizeImportPayload`, `isSupportedFolderImportRuntime`. Handles unified ZIP, per-folder ZIP, legacy JSON, external Markdown ZIP, `.md` files, and `webkitRelativePath` folder trees. |
| `src/ImportModal.tsx` | Shared flat modal (desktop & mobile) displaying import summary, `[merge]` / `[replace all]` mode choice, optional preferences toggle, and Escape/focus-trap accessibility. |
| `src/App.tsx` | Wire unified `exportWorkspaceArchive`, `exportFolderArchive`, `handleUnifiedImportInput`, `applyPendingImport`, desktop `[io]` menu, and desktop folder `[export folder]` action. |
| `src/MobileWorkspace.tsx` | Wire mobile `Import & Export` sheet (`[export all data]`, `[import data]`, conditional `[import folder]`) and folder actions sheet `[export folder]`. |
| `src/App.css` & `src/mobile.css` | Flat terminal styling for `ImportModal` (zero shadows, theme variables, mobile touch targets). |
| `android/app/src/main/java/com/syntaxboybe/terminote/MainActivity.java` | Fix `onShowFileChooser` MIME filter handling so `.zip`/`.json`/`.md` files are always selectable on Android. |

## 7. Testing Strategy (TDD)

- `src/backup.test.ts`: validate optional `hiddenFolders`, `preferences`, missing ancestor expansion, and invalid `hiddenFolders`/`preferences` handling.
- `src/workspaceTransfer.test.ts`:
  - Full workspace `.zip` round-trip (active + trashed notes, empty folders, nested empty subfolders, folder sibling order, `hiddenFolders`, images + re-editable `sketch` vector strokes, `theme`/`font`/`radiusPx`, single asset storage with no duplication).
  - Per-folder `.zip` export & re-import (includes empty subfolders, excludes notes/folders outside subtree, preserves subtree `hiddenFolders`).
  - Legacy v1 JSON backup import (with & without `hiddenFolders`/`preferences`).
  - External Markdown `.zip` import (explicit empty directory entries, skips `__MACOSX/` & `.DS_Store`, extracts relative assets, succeeds with 0 notes & ≥ 1 empty folder).
  - Local folder import via `webkitRelativePath` (nested folders + relative images).
  - Error cases (corrupt JSON, empty ZIP with 0 notes & 0 folders).
- `src/App.accessibility.test.tsx` & `src/MobileWorkspace.test.tsx`:
  - Unified `[io]` menu keyboard navigation (`[export all data]`, `[import data]`, `[import folder]`).
  - Folder `[export folder]` enabled on empty folders.
  - `ImportModal` preview, merge vs replace (with auto-safety-backup), preferences checkbox behavior, and mobile sheet integration.
