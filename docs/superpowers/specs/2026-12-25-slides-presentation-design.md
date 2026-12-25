# Markdown-to-Slides Presentation Mode Design

**Date:** 2026-12-25
**Status:** Approved

## Goal

Let Terminote users turn any Markdown note into a clean, keyboard-first terminal slide deck and present it fullscreen—reusing the active theme, selected monospace font, local IndexedDB images, and dynamic tables with zero external dependencies.

## Scope

### In Scope (v1)
- Smart Markdown-to-slides parser (`src/slides.ts`) supporting explicit `---` separators and automatic `#` / `##` heading splits with a note-title cover slide.
- Safe fenced code block (` ``` ` / `~~~`) rendering in `src/markdown.tsx` (benefits both Preview and Slides) and code-fence awareness in slide splitting.
- Fullscreen accessible presentation overlay (`src/SlideDeck.tsx`) with scaled presentation typography, bottom HUD bar, progress bar, overview grid (`o`), browser Fullscreen API toggle (`f`), and full keyboard navigation (`←`/`→`/`↑`/`↓`/`Space`/`PageUp`/`PageDown`/`Backspace`/`h`/`j`/`k`/`l`/`Home`/`End`/`Esc`).
- Entry points: `[present]` button in `EditorPane` toolbar and global `Shift+V` shortcut (plus help modal documentation).
- Full TDD unit, component, and `axe-core` accessibility tests.

### Out of Scope (v1)
- Speaker notes drawer and presentation timer.
- Standalone HTML/PDF deck export.
- Multi-note deck merging or custom slide transition animations.

## Architecture & Data Flow

### 1. Slide Parser (`src/slides.ts`)

```ts
export type SlideKind = 'cover' | 'content'

export type SlideMeta = {
  tags?: string[]
  status?: string
}

export type Slide = {
  index: number
  kind: SlideKind
  title: string
  markdown: string
  meta?: SlideMeta
}

export function parseNoteToSlides(title: string, body: string, meta?: SlideMeta): Slide[]
```

**Splitting Rules:**
1. Normalize `\r\n` to `\n` and resolve `displayTitle = title.trim() || 'Untitled note'`.
2. Scan lines while tracking fenced code blocks (opening/closing lines matching `` ^\s*(```+|~~~+) ``). Lines inside fences are never treated as slide separators or headings.
3. **Explicit `---` mode:** If at least one standalone `---` line (`^\s*---\s*$`) exists outside code fences:
   - Split `body` at each standalone `---` line outside code fences.
   - Trim each chunk and drop empty chunks.
   - If the remaining chunks are empty, return a single cover slide (`displayTitle`, `markdown: ''`, `meta`).
   - If chunk 0 does not begin with `# ` (a level-1 heading) and `title.trim()` is non-empty, prepend a `cover` slide (`title: displayTitle`, `markdown: ''`, `meta`).
   - Otherwise, mark chunk 0 as `cover` if it starts with `# ` and contains no body tables/code blocks/more than 3 non-empty lines, else `content`.
   - Derive each slide's `title` from its first `# ` / `## ` / `### ` heading (stripped of `#` prefix), falling back to the first non-empty plain text line (trimmed to 60 chars) or `Slide N`.
4. **Smart heading fallback (no standalone `---`):**
   - Identify all lines outside code fences starting with `# ` or `## `.
   - If headings exist:
     - Collect any non-empty preamble lines before the first heading.
     - If there is no preamble and the first heading is `# <same as displayTitle (case-insensitive)>`, use that first section directly as slide 0 (`kind: 'cover'`, `meta`) to avoid duplicating the title slide.
     - Otherwise, create slide 0 (`kind: 'cover'`, `title: displayTitle`, `markdown: preamble`, `meta`), and turn each `# ` / `## ` heading section into a `content` slide.
   - If no headings exist:
     - If `body.trim()` is empty, return 1 `cover` slide (`title: displayTitle`, `markdown: ''`, `meta`).
     - Otherwise, return 1 `content` slide (`title: displayTitle`, `markdown: `# ${displayTitle}\n\n${body.trim()}``, `meta`).
5. Re-index all slides sequentially (`0..n-1`) and guarantee `slides.length >= 1`.

### 2. Fenced Code Block Rendering (`src/markdown.tsx`)

- Detect opening fence lines (`^\s*(```+|~~~+)\s*([a-zA-Z0-9_-]*)\s*$`) inside `renderMarkdown()` before line-by-line parsing.
- Collect lines until matching closing fence (same fence character, length >= opening length) or EOF.
- Render `<pre key={...} className="md-code-block"><code>{rawCodeText}</code></pre>` using React text children (inherently HTML-escaped, zero XSS risk).
- Keep `renderMarkdown()` read-only friendly: when `onChangeTableStyle`, `onCopyTable`, and `onCopyImage` are omitted (as in `SlideDeck`), tables render cleanly with `tableStyles` applied and zero interactive toolbar clutter, and images render cleanly without `[copy]` buttons.

### 3. Presentation Overlay (`src/SlideDeck.tsx`)

**Props:**
```ts
type SlideDeckProps = {
  noteTitle: string
  noteBody: string
  noteTags: string[]
  noteStatusLabel: string
  images: Record<string, StoredImage>
  tableStyles: Record<string, TableStyle>
  onClose: () => void
}
```

**Behavior:**
- Renders as `<section className="slide-deck" role="dialog" aria-modal="true" aria-label={`Presenting: ${displayTitle}`} tabIndex={-1}>` inside `.app-shell` so all 5 themes (`--black`, `--panel`, `--green`, `--text`, `--amber`, `--muted`, `--line`) and `--editor-font` cascade automatically.
- Computes `slides = useMemo(() => parseNoteToSlides(...), [...])` and clamps `activeIndex` to `[0, slides.length - 1]`.
- **Keyboard handling** (on `window` keydown, calling `preventDefault()` + `stopPropagation()` so background shortcuts never fire):
  - Next: `ArrowRight`, `ArrowDown`, `PageDown`, `Space`, `j`, `l` (when not in overview grid).
  - Previous: `ArrowLeft`, `ArrowUp`, `PageUp`, `Backspace`, `k`, `h` (when not in overview grid).
  - First / Last: `Home` / `End`.
  - Overview grid toggle: `o` / `O`.
  - Fullscreen toggle: `f` / `F` (calls `deckRef.current?.requestFullscreen?.()` or `document.exitFullscreen?.()`, swallowing rejections safely).
  - `Escape`: if overview grid is open, close overview grid; else exit browser fullscreen if active and call `onClose()`.
  - Focus trap: cycles `Tab` / `Shift+Tab` within focusable elements inside `.slide-deck`.
- **Slide Stage:**
  - `cover` slide: vertically centered stage with large `.slide-cover-title`, optional `.slide-cover-meta` (status + tags), and optional preamble markdown.
  - `content` slide: spacious centered container (`max-width: min(1040px, 92vw)`) rendering `renderMarkdown(slide.markdown, { images, tableStyles })` with scaled presentation typography (`clamp()` font sizes), contained images (`max-height: 58vh`), and scrollable dynamic tables.
- **Overview Grid (`gridOpen`):**
  - Displays a responsive grid of numbered slide buttons (`01`, `02`, ...) with slide title and kind indicator (`cover` / `slide`), highlighting the active slide (`aria-current="true"`).
  - Clicking any card jumps to that slide and closes the grid.
- **Bottom HUD & Progress Bar:**
  - Left: truncated note title + `02 / 08` counter (`aria-live="polite"`).
  - Right: `[prev]` (disabled on first slide), `[next]` (disabled on last slide), `[grid]` (`aria-pressed={gridOpen}`), `[fullscreen]` (`aria-pressed={isFullscreen}`), `[exit]`.
  - Bottom edge: `2px` progress bar (`width: ${((activeIndex + 1) / slides.length) * 100}%`).

### 4. Editor & App Integration (`src/EditorPane.tsx`, `src/App.tsx`, `src/App.css`)

- `EditorPaneProps` receives `onPresentNote: (noteId: string, tableStyles: Record<string, TableStyle>) => void`.
- `EditorPane` toolbar renders `[present]` (`className="editor-present-button"`, `data-tooltip="Present as slides (Shift+V)"`, `aria-label="Present as slides"`) beside `[image]` and `[menu]`—leaving the 5-item `.editor-menu-wrap .action-menu` unchanged.
- `App.tsx`:
  - Adds `presentingState: { noteId: string; tableStyles: Record<string, TableStyle> } | null`.
  - Includes `Boolean(presentingState)` in `anyModalOpen` and `isSafeToAutoUpdate` (so PWA auto-update never reloads mid-presentation!).
  - Adds `Shift+V` shortcut in global key handler to open slides for the active/selected note (when not in Trash/empty).
  - Saves `document.activeElement` before opening and restores focus on close (consistent with existing modal focus restore).
  - Adds `Shift V` → `Present current note as slides` to the Keyboard Shortcuts modal.

## Error Handling & Edge Cases

- Empty note or whitespace-only body: always produces 1 valid cover slide; `[prev]` and `[next]` are safely disabled.
- Missing/unavailable `terminote-img://` asset: handled gracefully by `renderMarkdown()` (`[image unavailable: ...]`).
- Browser without Fullscreen API or fullscreen permission rejection (e.g. jsdom / iframe): wrapped in feature checks + `.catch(() => {})`.
- Active note deleted or missing while presenting: `SlideDeck` closes automatically if `presentingNote` is undefined.
- Unsaved edits: `SlideDeck` reads the live `note` from `App` state so edits appear immediately without requiring manual save; PWA auto-update pauses while `presentingState` is open.

## Testing Strategy

1. **`src/slides.test.ts` (Unit):**
   - Explicit `---` splits, leading/trailing `---` ignored, cover slide prepended when slide 1 has no `# `, cover dedup when slide 1 starts with `# `.
   - Smart `#` / `##` heading splits when no `---`, cover slide with preamble, plain note single slide, empty note single cover slide.
   - Code fences (` ``` ` and `~~~`) protect embedded `---` and `#` comments from splitting slides.
2. **`src/markdown.test.tsx` (Unit):**
   - Fenced code blocks render inside `<pre><code>` with raw HTML escaped (`<script>` stays literal text).
3. **`src/SlideDeck.test.tsx` (Component + A11y):**
   - Renders cover & content slides, navigates with keyboard (`ArrowRight`, `ArrowLeft`, `Space`, `j`, `k`, `Home`, `End`) and HUD buttons (`[next]`, `[prev]`).
   - Toggles overview grid (`o` / `[grid]`), jumps to clicked slide, `Escape` closes grid before exiting deck.
   - Toggles fullscreen (`f` / `[fullscreen]`) with mocked Fullscreen API.
   - Renders local images and styled tables without table edit/copy toolbar buttons.
   - Passes `axe-core` with zero violations in both slide view and overview grid.
4. **`src/App.accessibility.test.tsx` (Integration):**
   - Clicking `[present]` and pressing `Shift+V` opens `SlideDeck`, blocks background shortcuts, and restores focus on `Escape`.
