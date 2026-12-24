export type TableSourceFormat = 'ascii-grid' | 'unicode-box' | 'gfm'
export type TableStyle = 'grid' | 'box' | 'minimal' | 'striped'
export type TableAlign = 'left' | 'center' | 'right'

export const TABLE_STYLES: readonly TableStyle[] = ['grid', 'box', 'minimal', 'striped'] as const

export type ParsedTable = {
  sourceFormat: TableSourceFormat
  defaultStyle: TableStyle
  headers: string[]
  rows: string[][]
  alignments: TableAlign[]
  startLine: number
  endLine: number
}

const ASCII_BORDER_PATTERN = /^\s*\+[-=+]+\+\s*$/
const ASCII_ROW_PATTERN = /^\s*\|.*\|\s*$/
const UNICODE_BORDER_PATTERN = /^\s*[┌┬┐├┼┤└┴┘─═╔╦╗╠╬╣╚╩╝╭╮╰╯╞╡╪╟╢╤╧╨╥\s]+\s*$/
const UNICODE_HORIZONTAL_PATTERN = /[─═]/
const UNICODE_ROW_PATTERN = /^\s*[│║].*[│║]\s*$/
const GFM_DELIMITER_CELL_PATTERN = /^:?-{3,}:?$/

function cellWidth(text: string): number {
  return [...text].length
}

function padRight(text: string, width: number): string {
  const missing = Math.max(0, width - cellWidth(text))
  return `${text}${' '.repeat(missing)}`
}

function extractCellText(rawCell: string): string {
  const withoutTrailing = rawCell.replace(/\s+$/, '')
  if (!withoutTrailing.trim()) return ''
  return withoutTrailing.startsWith(' ') ? withoutTrailing.slice(1) : withoutTrailing
}

function splitDelimitedRow(line: string, delimiter: '|' | '│' | '║'): string[] {
  const trimmed = line.trim()
  const inner =
    trimmed.startsWith(delimiter) && trimmed.endsWith(delimiter)
      ? trimmed.slice(1, -1)
      : trimmed.replace(new RegExp(`^\\${delimiter}|\\${delimiter}$`, 'g'), '')
  return inner.split(delimiter).map(extractCellText)
}

function splitUnicodeRow(line: string): string[] {
  const trimmed = line.trim()
  const inner = trimmed.slice(1, -1)
  return inner.split(/[│║]/).map(extractCellText)
}

function normalizeGrid(rawRows: string[][]): string[][] {
  const colCount = Math.max(...rawRows.map((row) => row.length), 0)
  return rawRows.map((row) =>
    row.length < colCount ? [...row, ...Array<string>(colCount - row.length).fill('')] : row,
  )
}

function parseBoxedTableAt(
  lines: string[],
  startIndex: number,
  isBorder: (line: string) => boolean,
  isRow: (line: string) => boolean,
  splitRow: (line: string) => string[],
  sourceFormat: 'ascii-grid' | 'unicode-box',
  defaultStyle: TableStyle,
): ParsedTable | null {
  if (startIndex >= lines.length || !isBorder(lines[startIndex])) return null
  const entries: Array<{ type: 'border' } | { type: 'row'; cells: string[] }> = []
  let i = startIndex
  let borderCount = 0
  let rowCount = 0

  while (i < lines.length) {
    const line = lines[i]
    if (isBorder(line)) {
      entries.push({ type: 'border' })
      borderCount += 1
      i += 1
    } else if (isRow(line)) {
      entries.push({ type: 'row', cells: splitRow(line) })
      rowCount += 1
      i += 1
    } else {
      break
    }
  }

  if (rowCount < 1 || borderCount < 2) return null

  // Find whether a border line separates the first data row from later data rows
  let firstRowEntryIndex = -1
  let hasHeaderSeparator = false
  for (let idx = 0; idx < entries.length; idx++) {
    if (entries[idx].type === 'row') {
      if (firstRowEntryIndex < 0) {
        firstRowEntryIndex = idx
      } else {
        for (let between = firstRowEntryIndex + 1; between < idx; between++) {
          if (entries[between].type === 'border') {
            hasHeaderSeparator = true
            break
          }
        }
        break
      }
    }
  }

  const allRawRows = entries
    .filter((entry): entry is { type: 'row'; cells: string[] } => entry.type === 'row')
    .map((entry) => entry.cells)
  const normalized = normalizeGrid(allRawRows)
  const colCount = normalized[0]?.length ?? 0
  if (colCount < 1) return null

  const headers = hasHeaderSeparator ? normalized[0] : []
  const rows = hasHeaderSeparator ? normalized.slice(1) : normalized

  return {
    sourceFormat,
    defaultStyle,
    headers,
    rows,
    alignments: Array<TableAlign>(colCount).fill('left'),
    startLine: startIndex,
    endLine: i,
  }
}

function isAsciiBorder(line: string): boolean {
  return ASCII_BORDER_PATTERN.test(line) && (line.match(/\+/g)?.length ?? 0) >= 2
}

function isAsciiRow(line: string): boolean {
  return ASCII_ROW_PATTERN.test(line)
}

function isUnicodeBorder(line: string): boolean {
  return UNICODE_BORDER_PATTERN.test(line) && UNICODE_HORIZONTAL_PATTERN.test(line)
}

function isUnicodeRow(line: string): boolean {
  return UNICODE_ROW_PATTERN.test(line)
}

function splitGfmRow(line: string): string[] {
  const trimmed = line.trim()
  const inner = trimmed.replace(/^\|/, '').replace(/\|$/, '')
  return inner.split('|').map(extractCellText)
}

function parseGfmDelimiter(line: string): TableAlign[] | null {
  if (!line.includes('|')) return null
  const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())
  if (!cells.length) return null
  if (!cells.every((cell) => GFM_DELIMITER_CELL_PATTERN.test(cell))) return null
  return cells.map((cell) => {
    const left = cell.startsWith(':')
    const right = cell.endsWith(':')
    if (left && right) return 'center'
    if (right) return 'right'
    return 'left'
  })
}

function parseGfmTableAt(lines: string[], startIndex: number): ParsedTable | null {
  if (startIndex + 1 >= lines.length) return null
  const headerLine = lines[startIndex]
  const delimiterLine = lines[startIndex + 1]
  if (!headerLine.includes('|')) return null
  const alignments = parseGfmDelimiter(delimiterLine)
  if (!alignments) return null

  const rawHeader = splitGfmRow(headerLine)
  const colCount = Math.max(rawHeader.length, alignments.length)
  const normalizedAlignments: TableAlign[] = Array.from({ length: colCount }, (_, idx) => alignments[idx] ?? 'left')
  const rawBody: string[][] = []

  let i = startIndex + 2
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim() || !line.includes('|') || isAsciiBorder(line)) break
    rawBody.push(splitGfmRow(line))
    i += 1
  }

  const [headers, ...rows] = normalizeGrid([rawHeader, ...rawBody])
  return {
    sourceFormat: 'gfm',
    defaultStyle: 'minimal',
    headers,
    rows,
    alignments: normalizedAlignments,
    startLine: startIndex,
    endLine: i,
  }
}

export function parseTableAt(lines: string[], startIndex: number): ParsedTable | null {
  return (
    parseBoxedTableAt(
      lines,
      startIndex,
      isAsciiBorder,
      isAsciiRow,
      (line) => splitDelimitedRow(line, '|'),
      'ascii-grid',
      'grid',
    ) ??
    parseBoxedTableAt(
      lines,
      startIndex,
      isUnicodeBorder,
      isUnicodeRow,
      splitUnicodeRow,
      'unicode-box',
      'box',
    ) ??
    parseGfmTableAt(lines, startIndex)
  )
}

export function hasMarkdownTable(body: string): boolean {
  const lines = body.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const table = parseTableAt(lines, i)
    if (table) return true
  }
  return false
}

function computeColumnWidths(headers: string[], rows: string[][]): number[] {
  const all = headers.length ? [headers, ...rows] : rows
  const colCount = Math.max(...all.map((row) => row.length), 0)
  return Array.from({ length: colCount }, (_, col) =>
    Math.max(1, ...all.map((row) => cellWidth(row[col] ?? ''))),
  )
}

export function formatAsciiGridTable(headers: string[], rows: string[][]): string {
  const widths = computeColumnWidths(headers, rows)
  if (!widths.length) return ''
  const border = `+${widths.map((w) => '-'.repeat(w + 2)).join('+')}+`
  const formatRow = (row: string[]) =>
    `|${widths.map((w, idx) => ` ${padRight(row[idx] ?? '', w)} `).join('|')}|`
  const out: string[] = [border]
  if (headers.length) {
    out.push(formatRow(headers))
    out.push(border)
  }
  for (const row of rows) out.push(formatRow(row))
  out.push(border)
  return out.join('\n')
}

export function formatUnicodeBoxTable(headers: string[], rows: string[][]): string {
  const widths = computeColumnWidths(headers, rows)
  if (!widths.length) return ''
  const top = `┌${widths.map((w) => '─'.repeat(w + 2)).join('┬')}┐`
  const mid = `├${widths.map((w) => '─'.repeat(w + 2)).join('┼')}┤`
  const bottom = `└${widths.map((w) => '─'.repeat(w + 2)).join('┴')}┘`
  const formatRow = (row: string[]) =>
    `│${widths.map((w, idx) => ` ${padRight(row[idx] ?? '', w)} `).join('│')}│`
  const out: string[] = [top]
  if (headers.length) {
    out.push(formatRow(headers))
    out.push(mid)
  }
  for (const row of rows) out.push(formatRow(row))
  out.push(bottom)
  return out.join('\n')
}

export function formatGfmTable(
  headers: string[],
  rows: string[][],
  alignments: TableAlign[] = [],
): string {
  const effectiveHeaders = headers.length ? headers : Array<string>(rows[0]?.length ?? 0).fill('')
  const widths = computeColumnWidths(effectiveHeaders, rows)
  if (!widths.length) return ''
  const formatRow = (row: string[]) =>
    `| ${widths.map((w, idx) => padRight(row[idx] ?? '', w)).join(' | ')} |`
  const delimiter = `| ${widths
    .map((w, idx) => {
      const align = alignments[idx] ?? 'left'
      const dashes = '-'.repeat(Math.max(3, w))
      if (align === 'center') return `:${dashes}:`
      if (align === 'right') return `${dashes}:`
      return `:${dashes}`
    })
    .join(' | ')} |`
  return [formatRow(effectiveHeaders), delimiter, ...rows.map(formatRow)].join('\n')
}

export function serializeTable(
  table: Pick<ParsedTable, 'sourceFormat' | 'headers' | 'rows' | 'alignments'>,
): string {
  if (table.sourceFormat === 'unicode-box') return formatUnicodeBoxTable(table.headers, table.rows)
  if (table.sourceFormat === 'gfm') return formatGfmTable(table.headers, table.rows, table.alignments)
  return formatAsciiGridTable(table.headers, table.rows)
}

function parseHtmlTableToGrid(html: string): { headers: string[]; rows: string[][] } | null {
  if (!html || !/<table\b/i.test(html) || typeof DOMParser === 'undefined') return null
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const tableEl = doc.querySelector('table')
  if (!tableEl) return null
  for (const unsafe of tableEl.querySelectorAll('script, style')) unsafe.remove()

  const trElements = [...tableEl.querySelectorAll('tr')]
  if (!trElements.length) return null

  const extractedRows: Array<{ isHeader: boolean; cells: string[] }> = []
  for (const tr of trElements) {
    const cellEls = [...tr.querySelectorAll(':scope > th, :scope > td')]
    if (!cellEls.length) continue
    const cells: string[] = []
    for (const cell of cellEls) {
      const text = (cell.textContent ?? '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()
      cells.push(text)
      const span = Math.min(20, Math.max(1, Number.parseInt(cell.getAttribute('colspan') ?? '1', 10) || 1))
      for (let extra = 1; extra < span; extra++) cells.push('')
    }
    const isHeader = tr.parentElement?.tagName === 'THEAD' || cellEls.every((el) => el.tagName === 'TH')
    extractedRows.push({ isHeader, cells })
  }

  if (!extractedRows.length) return null
  const normalized = normalizeGrid(extractedRows.map((entry) => entry.cells))
  const colCount = normalized[0]?.length ?? 0
  if (colCount < 2 && normalized.length < 2) return null

  const firstIsHeader = extractedRows[0].isHeader || normalized.length >= 2
  const headers = firstIsHeader ? normalized[0] : []
  const rows = firstIsHeader ? normalized.slice(1) : normalized
  return { headers, rows }
}

function parseTsvToGrid(plainText: string): { headers: string[]; rows: string[][] } | null {
  const lines = plainText
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((line) => line.trim().length > 0)
  if (lines.length < 2) return null
  if (!lines.every((line) => line.includes('\t'))) return null
  const rawRows = lines.map((line) => line.split('\t').map((cell) => cell.replace(/\s+$/, '')))
  const normalized = normalizeGrid(rawRows)
  if ((normalized[0]?.length ?? 0) < 2) return null
  return { headers: normalized[0], rows: normalized.slice(1) }
}

export function convertClipboardToTable(html: string, plainText: string): string | null {
  const htmlGrid = parseHtmlTableToGrid(html)
  if (htmlGrid) {
    return formatAsciiGridTable(htmlGrid.headers, htmlGrid.rows)
  }

  const normalizedPlain = plainText.replace(/\r\n?/g, '\n')
  const trimmedLines = normalizedPlain.split('\n')
  while (trimmedLines.length && !trimmedLines[0].trim()) trimmedLines.shift()
  while (trimmedLines.length && !trimmedLines[trimmedLines.length - 1].trim()) trimmedLines.pop()

  if (trimmedLines.length >= 2) {
    const parsed = parseTableAt(trimmedLines, 0)
    if (parsed && parsed.endLine === trimmedLines.length) {
      return serializeTable(parsed)
    }
  }

  const tsvGrid = parseTsvToGrid(normalizedPlain)
  if (tsvGrid) {
    return formatAsciiGridTable(tsvGrid.headers, tsvGrid.rows)
  }

  return null
}
