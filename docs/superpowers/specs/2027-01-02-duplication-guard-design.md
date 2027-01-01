# Folder Name & Note Title Duplication Guard Design

**Date:** 2027-01-02
**Status:** Approved for planning

## 1. Goal

Prevent accidental duplicate folder names (within the same parent folder) and duplicate note titles (within the same folder) across Desktop Web, Mobile Web/PWA, and the Android APK — using case-insensitive, whitespace-normalized checks with crisp inline feedback and zero typing friction.

## 2. Uniqueness Rules

### Normalization (`normalizeNameKey`)
- Trim leading/trailing whitespace, collapse internal runs of whitespace to a single space, and lowercase via `.toLocaleLowerCase()`.
- Examples: `"  Work  "` and `"work"` have the same key `"work"`; `"Q1   Plan"` and `"q1 plan"` have the same key `"q1 plan"`.

### Folder Names (Per-Parent Case-Insensitive)
- Two folders cannot share the same normalized path (`segment1/segment2` compared segment-by-segment case-insensitively).
- Different parent folders MAY contain subfolders with the same leaf name (e.g., `Work/Notes` and `Personal/Notes` are both allowed).
- Casing-only renames of the **same** folder (`work` → `Work`) ARE allowed (excluding the renamed folder's own subtree from collision checks).
- Applies uniformly to:
  - Creating a folder or nested folder path (`submitNewFolder`)
  - Renaming a folder (`submitRename` / `renameFolderTree`)
  - Moving/nesting/promoting a folder via drag & drop (`moveFolderTree`)

### Note Titles (Per-Folder Case-Insensitive, Active Notes Only)
- Two **active** (`deletedAt === undefined`) notes inside the same `folder` (`''` for unfiled) cannot persist the same non-empty normalized title.
- Empty/blank titles (`""` or whitespace-only) are excluded from the guard so newly created untitled notes can be composed freely.
- Trashed notes (`deletedAt !== undefined`) do not block active note titles; if a trashed note is later restored into a folder that already contains that title, it is automatically deduplicated (`Title (2)`).
- Applies uniformly to:
  - Editing a note title in Desktop `EditorPane` and Mobile `MobileEditorView`
  - Moving a note into another folder (`moveNoteToFolder`, desktop or mobile drag & drop)
  - Restoring a note from Trash (`restoreFromTrash` / `bulkRestoreFromTrash`)

## 3. User Experience (Flat Terminal Aesthetic)

### Folder Create & Rename Modals (Desktop & Mobile)
- Compute live validation error as the user types in the Create Folder or Rename Folder modal:
  - Duplicate path/sibling → inline red message directly under the input (`Folder “Work” already exists here.`), `aria-invalid="true"`, and submit button (`[create folder]` / `[rename folder]`) disabled.
  - Invalid slash in Rename (`/` in folder name) → inline red error (`Folder name cannot contain “/”.`), submit disabled.
- Replaces the silent no-op in `submitNewFolder` and the jarring `window.alert` in `submitRename`.

### Note Title Input (Desktop `EditorPane` & Mobile `MobileEditorView`)
- **Never blocks keystrokes while typing** so users can type `"Plan B"` even when `"Plan"` exists.
- When the current title matches another active note in the same folder:
  - Applies `.is-duplicate` (`border-color: var(--red)`) and `aria-invalid="true"` to the title input.
  - Displays a crisp inline flat banner right under the title input:
    - Message: `Duplicate title in this folder.`
    - One-tap quick-fix button: `[use "Plan (2)"]`
  - On input `onBlur`: if the title is still a duplicate, automatically resolves to the unique suggestion (`makeUniqueNoteTitle`, e.g. `Plan (2)`) so no duplicate title persists when leaving the field.

### Non-Interactive Moves & Restores
- `moveNoteToFolder(noteId, targetFolder)`: if `targetFolder` already has an active note with the same title, updates the moved note's title via `makeUniqueNoteTitle` so neither note is overwritten and uniqueness holds.
- `restoreFromTrash` / `bulkRestoreFromTrash`: deduplicates restored note titles against existing active notes (and against each other during bulk restore) in the restored folder.

## 4. Architecture & File Boundaries

| File | Responsibility |
| --- | --- |
| `src/uniqueness.ts` | Pure, zero-dependency helpers: `normalizeNameKey`, `normalizeFolderPathKey`, `findDuplicateFolder`, `findDuplicateNoteTitle`, `makeUniqueNoteTitle`. |
| `src/folders.ts` | Upgrade `renameFolderTree` and `moveFolderTree` collision checks to case-insensitive path comparison (`normalizeFolderPathKey`). |
| `src/App.tsx` | Wire live folder modal inline validation (Create + Rename), deduplicate titles on `moveNoteToFolder` & Trash restore, pass duplicate title check / unique suggestion props into `EditorPane` and `MobileWorkspace`. |
| `src/EditorPane.tsx` | Render live duplicate title inline warning + `[use "Title (2)"]` quick-fix + `onBlur` auto-dedupe on desktop title input. |
| `src/MobileWorkspace.tsx` & `src/MobileEditorView.tsx` | Pass active notes list / duplicate check into `MobileEditorView`; render live duplicate title inline warning + `[use "Title (2)"]` quick-fix + `onBlur` auto-dedupe on mobile title input. |
| `src/App.css` & `src/mobile.css` | Flat terminal `.field-error` & `.title-dup-banner` styling (zero shadows, `--red` border/text, `--green` quick-fix button). |

## 5. Testing Strategy (TDD)

- `src/uniqueness.test.ts`: unit tests for `normalizeNameKey`, `normalizeFolderPathKey`, `findDuplicateFolder` (case-insensitive, sibling vs different parent, exclude own subtree), `findDuplicateNoteTitle` (same folder, case-insensitive, ignores blank & trashed & self), and `makeUniqueNoteTitle` (`Title (2)`, `Title (3)`, strips existing `(2)` cleanly when re-deduping).
- `src/folders.test.ts`: case-insensitive collision tests for `renameFolderTree` & `moveFolderTree`, plus casing-only self-rename (`work` → `Work`) allowed.
- `src/App.accessibility.test.tsx` & `src/MobileWorkspace.test.tsx`:
  - Folder create & rename modals show inline error and disable submit on case-insensitive duplicate.
  - Desktop & mobile editors show live duplicate title warning while typing, support `[use "... (2)"]` quick-fix, and auto-dedupe on blur.
  - Moving a note into a folder with a conflicting title auto-dedupes to `Title (2)`.
