# Global Case-Insensitive Search & Find Design

**Date:** 2027-01-02
**Status:** Approved for planning

## 1. Goal

Make global Search and in-note Find across Desktop Web, Mobile Web/PWA, and the Android APK fully case-insensitive, diacritic/accent-insensitive, multi-word aware, fast, and globally reachable — working uniformly across Notes, Folders, Tags, and both Edit & Preview editor modes.

## 2. Shared Search & Find Engine (`src/search.ts`)

### Normalization & Tokenization
- `normalizeSearchText(text: string): string`:
  - Applies Unicode `NFD` decomposition, strips combining diacritical marks (`[\u0300-\u036f]`), and lowercases with `.toLocaleLowerCase()`.
  - Example: `"Café Résumé"` and `"CAFE resume"` normalize to `"cafe resume"`.
- `tokenizeSearchQuery(query: string): string[]`:
  - Splits normalized query on whitespace, removes empty/duplicate tokens.
  - Multi-word queries use **AND** semantics across any order (e.g., `"ROADMAP work"` matches a note titled `"Mobile Roadmap"` inside folder `"Work"`).

### Global Note Search & Relevance Ranking
- `matchesNoteSearch(note: Note, query: string): boolean`:
  - Builds a normalized searchable haystack across `note.title`, `note.body`, `note.folder`, `note.tags.join(' ')`, and status aliases (`active`, `in-progress`, `doing`, `done`, `archived`).
  - Returns `true` when every query token appears in the haystack (or when query has no tokens).
- `scoreNoteSearch(note: Note, query: string): number`:
  - Fast relevance score used ONLY while a search query is active:
    - Exact/prefix title match (+100 / +60)
    - Every token in title (+40)
    - Folder or tag token match (+25)
    - Body match (+10)
    - Ties preserve normal note sort order `(b.order ?? b.updatedAt) - (a.order ?? a.updatedAt)`.
- **Global Scope:**
  - When `query.trim()` is non-empty and the user is NOT in `Trash`, global search searches across **all active folders** (ignoring `folderFilter` restriction) so notes anywhere in the workspace are found immediately without manually clearing the active folder filter first.
  - In `Trash`, search filters trashed notes case-insensitively.

### Exact Index-Preserving In-Note Find & Highlighting
- `findTextMatches(text: string, query: string): TextMatchRange[]` (`{ start: number; end: number }`):
  - Builds a lightweight character-to-original-UTF16-index map while normalizing (`NFD` strip + `.toLocaleLowerCase()`), so every match returns exact `{ start, end }` indices in the original `text` even when accented or composed Unicode characters are present.
  - Supports whole-query substring matching for in-note Find (`findTextMatches`) AND multi-term non-overlapping range matching for `<mark>` highlights (`findHighlightRanges`).
- `highlightSearchNodes(text: string, query: string): ReactNode`:
  - Uses `findHighlightRanges` to wrap matching spans in `<mark>` (case- & accent-insensitive) across Desktop & Mobile note cards, folders, tags, and editor find overlays.
- `highlightPreviewDom(container: HTMLElement, query: string, activeIndex: number): number`:
  - Cleanly wraps text-node matches inside `.markdown-preview` / `.m-preview` with `<mark class="find-mark">` (and `find-mark-active` on the current match), scrolls the active match into view, and restores clean DOM text nodes when query changes or Find closes.

## 3. UI Integration (Web & Mobile)

### Desktop (`App.tsx`, `EditorPane.tsx`)
- Global topbar search uses `matchesNoteSearch` + `scoreNoteSearch` + `matchesFolderSearch` (multi-word, case- & accent-insensitive, global across all folders when active).
- `EditorPane` in-note Find (`Ctrl+F` / `[find]`):
  - Uses `findTextMatches` (case- & accent-insensitive).
  - Works in **both Edit and Preview** modes: highlights matches with `<mark>` in Edit overlay AND inside `.markdown-preview`, updates `current/total` match counter accurately, and jumps/scrolls on `[prev]` / `[next]` / `Enter` / `Shift+Enter`.

### Mobile (`MobileWorkspace.tsx`, `MobileEditorView.tsx`)
- **Notes tab:** Global search input searches across all folders case/accent-insensitively and highlights matches in note titles, excerpts, and folder badges.
- **Folders tab:** Adds a compact case-insensitive search bar (`Search folders`) that filters folders (expanding matching ancestor paths) with live `<mark>` highlighting.
- **Tags tab:** Adds a compact case-insensitive search bar (`Search tags`) that filters `#tags` live with `<mark>` highlighting.
- **Mobile Editor (`MobileEditorView`):**
  - `[find]` button & find bar work in **both Edit and Preview** modes (not hidden in Preview!).
  - Supports `Enter` / `Shift+Enter` to jump matches, exact `current/total` count, live `<mark>` highlights inside Preview DOM (scrolling active match into view), and selection jump in Edit mode.

## 4. Architecture & File Boundaries

| File | Responsibility |
| --- | --- |
| `src/search.ts` | Pure search/find engine (`normalizeSearchText`, `tokenizeSearchQuery`, `matchesNoteSearch`, `scoreNoteSearch`, `matchesFolderSearch`, `findTextMatches`, `findHighlightRanges`, `highlightSearchText`, `applyPreviewFindHighlights`). |
| `src/App.tsx` | Wire global multi-word case/accent-insensitive note & folder search + relevance ranking + `highlightSearchText`. |
| `src/EditorPane.tsx` | Upgrade in-note Find to `findTextMatches` + Preview DOM highlight & scroll navigation. |
| `src/MobileWorkspace.tsx` | Highlight search matches on mobile note cards; add case-insensitive search inputs to Folders & Tags tabs. |
| `src/MobileEditorView.tsx` | Upgrade in-note Find to `findTextMatches`, expose `[find]` in both Edit & Preview modes, add Preview DOM highlights + `Enter`/`Shift+Enter` navigation. |
| `src/App.css` & `src/mobile.css` | Flat styling for `.find-mark`, `.find-mark-active`, and compact mobile Folders/Tags search bar. |

## 5. Testing Strategy (TDD)

- `src/search.test.ts`: unit tests for `normalizeSearchText` (accents + case), `tokenizeSearchQuery`, `matchesNoteSearch` (multi-word, tags, folder, status, accents), `scoreNoteSearch` (title > folder/tag > body), `findTextMatches` (exact UTF-16 indices with accented/uppercase text), `findHighlightRanges` (multi-term merging), and `applyPreviewFindHighlights`.
- `src/App.accessibility.test.tsx` & `src/MobileWorkspace.test.tsx`:
  - Global search finds notes across folders with mixed-case / multi-word / accented queries and highlights matches.
  - Desktop & mobile in-note Find matches case-insensitively in both Edit and Preview modes and steps `[next]`/`[prev]`.
  - Mobile Folders & Tags tabs filter case-insensitively.
