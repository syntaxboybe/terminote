# Dynamic Tables (Paste, Auto-Align, Responsive Preview & Styles) Design

**Date:** 2026-12-24
**Status:** Draft for review

## Goal

Provide first-class support for dynamic tables in Terminote so ASCII grid tables (`+---+`), Unicode box-drawing tables (`┌───┐`/`╔═══╗`/`╭───╮`), GFM pipe tables (`|---|`), and copied HTML/spreadsheet tables adapt cleanly on paste and never break layout in narrow or split panes across both Edit and Preview modes.

## Scope

### In Scope
- Pure table parsing, alignment, clipboard conversion, and serialization module (`src/markdownTables.ts`).
- Support for all four table inputs:
  - ASCII grid tables (`+---+---+` borders with `|` cell delimiters, e.g., MySQL/CLI/tree grids).
  - Unicode box-drawing tables (`┌┬┐├┼┤└┴┘─═╔╦╗╠╬╣╚╩╝╭╮╰╯` borders with `│`/`║` delimiters).
  - GFM pipe tables (`| h1 | h2 |\n| :--- | ---: |\n| v1 | v2 |`) with column alignments.
  - Clipboard HTML `<table>` (web pages, Notion, Excel, Google Sheets) and TSV (tab-separated rows) auto-converted on paste into cleanly aligned ASCII grid tables.
- Auto-realignment of uneven/mangled pasted ASCII grid, Unicode box, and GFM tables while preserving cell tree/indent whitespace (e.g., `    ├── Balance Sheet`).
- Edit mode non-breaking layout (`src/EditorPane.tsx` & `src/App.css`):
  - Auto-disables soft line wrapping (`white-space: pre; overflow-x: auto;`) on `.body-input` and `.body-highlight` whenever the note contains a table, keeping horizontal scroll synced between textarea and search highlight overlay.
  - Plain bracketed toolbar toggle `[wrap]` / `[nowrap]` (`aria-label="Toggle line wrap"`) so users can override wrapping per editor pane.
- Block-aware Preview rendering (`src/markdown.tsx` & `src/App.css`):
  - Renders detected tables as semantic HTML `<table>` (`<thead>`, `<tbody>`, `<th>`, `<td>`) inside a horizontally scrollable `.md-table-wrap` container so tables never break across narrow/split panes.
  - Preserves cell inner whitespace/tree glyphs (`white-space: pre`) and safe inline formatting (`` `code` ``, `**bold**`, `*italic*`, escaped HTML — no XSS).
  - Auto-matches default visual style to source format (`ascii-grid` → `grid`, `unicode-box` → `box`, `gfm` → `minimal`).
  - Per-table style switcher bar (`[grid]` `[box]` `[minimal]` `[striped]` + `[copy]`) using existing CSS theme tokens across all 5 Terminote themes.
- Unit, component, and `axe-core` accessibility tests.

### Out of Scope
- WYSIWYG cell-by-cell spreadsheet editing inside Preview mode (Edit mode remains plain Markdown/ASCII text).
- Merged cells (`colspan`/`rowspan`) in Markdown serialization (HTML `colspan` cells flatten cleanly across columns on paste).
- Sorting or filtering table columns in Preview.

## Architecture

### 1. Pure Table Engine (`src/markdownTables.ts`)

Zero React dependencies, pure and immutable:

```ts
export type TableSourceFormat = 'ascii-grid' | 'unicode-box' | 'gfm'
export type TableStyle = 'grid' | 'box' | 'minimal' | 'striped'
export type TableAlign = 'left' | 'center' | 'right'

export type ParsedTable = {
  sourceFormat: TableSourceFormat
  defaultStyle: TableStyle
  headers: string[]
  rows: string[][]
  alignments: TableAlign[]
  startLine: number
  endLine: number // exclusive
}
```

#### Cell Whitespace Preservation
- `extractCellText(rawCell: string): string`:
  - Trims trailing whitespace completely (`replace(/\s+$/, '')`).
  - Strips at most ONE leading border padding space (`rawCell.startsWith(' ') ? rawCell.slice(1) : rawCell`), so intentional tree/outline indentation inside a cell (such as `    ├── Balance Sheet` inside `|     ├── Balance Sheet  |`) is preserved verbatim!
  - If the cell contains only whitespace, returns `''`.

#### Block Parsers
1. **ASCII Grid (`parseAsciiGridTableAt(lines, startIndex)`)**:
   - Recognizes border lines matching `/^\s*\+[-=+]+\+\s*$/` (with at least two `+` characters) and pipe data rows matching `/^\s*\|.*\|\s*$/`.
   - Requires at least 1 data row and at least 2 border lines (or top/header-separator borders).
   - Splits rows on `|` (skipping leading/trailing outer `|`) and normalizes column count to the widest row.
   - If a border line separates the first data row from subsequent data rows, row 0 becomes `headers` and remaining data rows become `rows`; otherwise `headers` is `[]` and all data rows become `rows`.
   - `sourceFormat: 'ascii-grid'`, `defaultStyle: 'grid'`.
2. **Unicode Box (`parseUnicodeBoxTableAt(lines, startIndex)`)**:
   - Recognizes border lines made solely of box-drawing border chars (`[┌┬┐├┼┤└┴┘─═╔╦╗╠╬╣╚╩╝╭╮╰╯╞╡╪╟╢╤╧╨╥\s]`, containing at least one `─` or `═`) and data rows framed by `│` or `║`.
   - Applies the same header-separator heuristic and cell whitespace preservation.
   - `sourceFormat: 'unicode-box'`, `defaultStyle: 'box'`.
3. **GFM Pipe (`parseGfmTableAt(lines, startIndex)`)**:
   - Recognizes a pipe header row followed immediately by a delimiter row (`/^\s*\|?(\s*:?-{3,}:?\s*\|)+(\s*:?-{3,}:?\s*)?\|?\s*$/`) and zero or more pipe body rows.
   - Extracts column alignments (`:---:` → `'center'`, `---:` → `'right'`, default `'left'`).
   - `sourceFormat: 'gfm'`, `defaultStyle: 'minimal'`.
4. **Unified Entry Points**:
   - `parseTableAt(lines: string[], startIndex: number): ParsedTable | null` tries ASCII grid → Unicode box → GFM pipe.
   - `hasMarkdownTable(body: string): boolean` scans lines using `parseTableAt` and returns `true` on the first match.

#### Formatters & Serializers
- `formatAsciiGridTable(headers: string[], rows: string[][]): string`:
  - Computes column widths using codepoint length (`[...cell].length`, minimum width 1) so Unicode tree glyphs (`▼`, `▶`, `├──`, `└──`) align cleanly in monospace fonts.
  - Emits `+---+` top border, header row + `+---+` separator (when `headers.length > 0`), body rows, and `+---+` bottom border, padding each cell with 1 leading space and right-padded spaces + 1 trailing space.
- `formatUnicodeBoxTable(headers: string[], rows: string[][]): string`:
  - Emits `┌───┬───┐`, `│ ... │`, `├───┼───┤`, `└───┴───┘` with aligned column widths.
- `formatGfmTable(headers: string[], rows: string[][], alignments?: TableAlign[]): string`:
  - Emits padded `| ... |` header, alignment delimiter row, and padded body rows.
- `serializeTable(table: Pick<ParsedTable, 'sourceFormat' | 'headers' | 'rows' | 'alignments'>): string`:
  - Formats in the table's native format (`ascii-grid` → `formatAsciiGridTable`, `unicode-box` → `formatUnicodeBoxTable`, `gfm` → `formatGfmTable`).

#### Smart Clipboard Conversion (`convertClipboardToTable(html: string, plainText: string): string | null`)
1. **HTML `<table>`**:
   - When `html` contains `<table` and `typeof DOMParser !== 'undefined'`, parses via `new DOMParser().parseFromString(html, 'text/html')` (inert document, no script execution).
   - Reads the first `<table>` rows (`tr`), extracting `th`/`td` text (preserving single-line cell content, collapsing newlines inside a cell to spaces, respecting `colspan` by padding empty trailing cells).
   - If at least 1 row and ≥2 columns (or ≥2 rows), treats `<thead>` rows or a first row of `<th>` cells (or row 0 when ≥2 rows) as headers and returns `formatAsciiGridTable(headers, bodyRows)`.
2. **Text Table Re-alignment**:
   - Strips leading/trailing blank lines from `plainText`, splits lines, and checks if the entire pasted text is a single `ParsedTable` (`parseTableAt(lines, 0)` spanning all non-empty lines).
   - If so, returns `serializeTable(parsed)` so uneven or mangled column padding snaps cleanly into alignment.
3. **TSV (Spreadsheet / Tab-Separated)**:
   - Splits non-empty lines; requires ≥2 lines where every line contains `\t` and has ≥2 columns.
   - Formats row 0 as headers and remaining rows as body via `formatAsciiGridTable`.
4. Otherwise returns `null` so ordinary text paste proceeds natively without modification.

### 2. Block-Aware Markdown Preview (`src/markdown.tsx`)

- Extend `RenderMarkdownOptions` (backward-compatible):
  ```ts
  export type RenderMarkdownOptions = {
    images?: Record<string, StoredImage>
    onCopyImage?: (resolvedSrc: string, alt: string, imageKey: string) => void
    copiedImageKey?: string | null
    tableStyles?: Record<string, TableStyle>
    onChangeTableStyle?: (tableKey: string, style: TableStyle) => void
    onCopyTable?: (formattedText: string, tableKey: string) => void
    copiedTableKey?: string | null
  }
  ```
- Replace `body.split('\n').map(...)` with a `for (let i = 0; i < lines.length; )` loop:
  - At each `i`, call `parseTableAt(lines, i)`.
  - If a table matches, advance `i = table.endLine` and emit `<div key={tableKey} className="md-table-block">`:
    - Toolbar `.md-table-toolbar` (when `onChangeTableStyle` or `onCopyTable` is provided):
      - Style buttons `[grid]`, `[box]`, `[minimal]`, `[striped]` (`aria-pressed={activeStyle === style}`, `aria-label="Table style: ${style}"`).
      - Copy button `[copy]` / `[copied]` (`aria-label="Copy table"`).
    - Scroll container `<div className="md-table-wrap">`:
      - `<table className={`md-table md-table-${activeStyle}`}>`:
        - `<thead>` (when `table.headers.length > 0`) with `<th scope="col" className={`align-${align}`}>`.
        - `<tbody>` with `<td className={`align-${align}`}>`.
        - Cell contents rendered via `formatInlineHtml(cell)` (escaped HTML + `` `code` ``, `**bold**`, `*italic*`), preserving exact leading spaces via CSS `white-space: pre`.
  - If no table matches at `i`, execute the exact existing single-line rendering logic and increment `i += 1`.

### 3. Edit Mode Adaptation & Controls (`src/EditorPane.tsx`, `src/App.css`)

- **Line Wrap Control**:
  - Local state `wrapMode: 'auto' | 'wrap' | 'nowrap'` (default `'auto'`).
  - `const hasTables = useMemo(() => (note ? hasMarkdownTable(note.body) : false), [note])`.
  - `const noWrap = wrapMode === 'nowrap' || (wrapMode === 'auto' && hasTables)`.
  - Toolbar button next to `[find]` and `[image]` in `.editor-menu-wrap` (not inside `.action-menu`, keeping the 5-button editor action menu unchanged):
    - Text: `noWrap ? '[nowrap]' : '[wrap]'`
    - `aria-label="Toggle line wrap"`
    - `aria-pressed={noWrap}`
    - `data-tooltip={noWrap ? 'Line wrap off (horizontal scroll)' : 'Line wrap on'}`
    - Clicking toggles between `'wrap'` and `'nowrap'` (based on current effective `noWrap`).
  - When `noWrap` is true:
    - `.body-input` and `.body-highlight` get class `no-wrap` (`white-space: pre; overflow-x: auto; overflow-wrap: normal;`) and `<textarea wrap="off">`.
    - Existing `onScroll` handler already syncs both `scrollTop` and `scrollLeft` to `.body-highlight`.
- **Smart Paste (`handleBodyPaste`)**:
  1. Check clipboard image files first (existing behavior).
  2. Otherwise read `clipboardData.getData('text/html')` and `clipboardData.getData('text/plain')` and call `convertClipboardToTable(html, plain)`.
  3. If non-null: `event.preventDefault()`, insert converted table at current cursor/selection using `insertBlockText` (same clean newline padding as image insertion), move cursor to end of inserted table, and display brief `role="status"` notice (`Table adapted`).
  4. Otherwise fall through to native text paste untouched.
- **Per-Table Style State & Copy**:
  - `tableStyles: Record<string, TableStyle>` state in `EditorPane` keyed by `${note.id}:${tableIndex}` (or `tableKey`).
  - `copiedTableKey: string | null` auto-cleared after 1800ms via `useEffect`.
  - `handleCopyTable(text, key)` writes to `navigator.clipboard.writeText(text)` with graceful fallback notice if unavailable.
- **Dynamic Table Styles (`src/App.css`)**:
  - All 4 styles use existing CSS theme variables (`--panel`, `--panel-2`, `--line`, `--line-bright`, `--green`, `--green-dim`, `--text`, `--muted`, `--amber`) so all 5 themes adapt automatically:
    - `.md-table-grid`: full 1px solid `--line-bright` cell borders on `th` & `td`, `--panel-2` header fill with `--green` header text.
    - `.md-table-box`: crisp outer `--green-dim` frame (`border: 1px solid var(--green-dim)`), `--line` inner dividers, subtle rounded corners.
    - `.md-table-minimal`: borderless cells with strong `--green-dim` header bottom rule and subtle `--line` horizontal row rules only.
    - `.md-table-striped`: alternating `tbody tr:nth-child(even)` tinted with `--panel-2`, clean horizontal dividers, subtle row hover highlight.
  - `.md-table-wrap`: `overflow-x: auto; max-width: 100%;` so wide tables scroll cleanly without breaking layout at any viewport or split-pane width.
  - `.md-table th, .md-table td`: `white-space: pre; padding: 6px 10px;` so tree connectors (`▼`, `├──`, `└──`) and indented child nodes stay perfectly aligned.

## Error Handling

- Malformed HTML or non-table HTML on clipboard → `convertClipboardToTable` returns `null`, falling back to normal native paste.
- Uneven row column counts in ASCII/Unicode/GFM tables → normalized to max column count with empty string padding (never throws or drops cells).
- Untrusted HTML/script tags inside table cells (either in pasted HTML or typed Markdown) → HTML-escaped in Preview via `formatInlineHtml` (zero script execution).
- Missing or blocked `navigator.clipboard.writeText` → caught cleanly and reported via inline `role="status"` notice.

## Testing Plan

### Unit Tests (`src/markdownTables.test.ts`)
- Parses exact ASCII grid tree-node example (`+----+------------------------+...`), verifying headers, 8 rows, preserved leading indentation (`    ├── Balance Sheet`), and `defaultStyle: 'grid'`.
- Parses Unicode box-drawing tables (`┌───┬───┐` / `╔═══╦═══╗`) with `defaultStyle: 'box'`.
- Parses GFM pipe tables with `:---`, `:---:`, `---:` alignments and `defaultStyle: 'minimal'`.
- Re-aligns uneven ASCII grid / Unicode box / GFM tables on paste while preserving cell indentation.
- Converts clipboard HTML `<table>` (including `<thead>`, `<th>`, `colspan`, and stripping `<script>`) and TSV into cleanly aligned ASCII grid tables.
- Returns `null` for plain paragraphs/lists so normal paste is untouched.

### Markdown Preview Tests (`src/markdown.test.tsx`)
- Renders ASCII grid, Unicode box, and GFM tables as semantic `<table>` elements with default style classes (`md-table-grid`, `md-table-box`, `md-table-minimal`).
- Preserves tree indentation (`    ├── Balance Sheet`) inside `<td>`.
- Escapes `<img onerror=...>` / `<script>` inside table cells.

### Component & Accessibility Tests (`src/EditorPane.tables.test.tsx`, `src/App.accessibility.test.tsx`)
- Pasting an ASCII grid table or HTML `<table>` adapts cleanly into `<textarea>`, auto-enables `.no-wrap` (`[nowrap]`), and shows `Table adapted` notice.
- Clicking `[nowrap]` / `[wrap]` toggles `.no-wrap` class cleanly.
- Preview renders semantic `<table>`, switching `[grid]` / `[box]` / `[minimal]` / `[striped]` updates table class dynamically, `[copy]` copies formatted table and shows `[copied]`.
- `[wrap]` / `[nowrap]` button uses plain bracketed text with no icon glyphs; `axe-core` passes with zero violations in both Edit and Preview modes with tables rendered.
