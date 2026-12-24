// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  convertClipboardToTable,
  formatAsciiGridTable,
  formatGfmTable,
  formatUnicodeBoxTable,
  hasMarkdownTable,
  parseTableAt,
} from './markdownTables'

const TREE_GRID_TABLE = [
  '+----+------------------------+----------+----------+----------+',
  '| #  | Tree Node              | Type     | Status   | Actions  |',
  '+----+------------------------+----------+----------+----------+',
  '| 1  | ▼ Accounting           | Folder   | Active   | [...]    |',
  '| 2  | ├── Chart of Accounts  | Module   | Active   | [...]    |',
  '| 3  | ├── Journal Entries    | Module   | Active   | [...]    |',
  '| 4  | └── Reports            | Folder   | Active   | [...]    |',
  '| 5  |     ├── Balance Sheet  | Report   | Active   | [...]    |',
  '| 6  |     └── Profit & Loss  | Report   | Active   | [...]    |',
  '| 7  | ▶ Inventory            | Folder   | Inactive | [...]    |',
  '| 8  | ▶ Payroll              | Folder   | Active   | [...]    |',
  '+----+------------------------+----------+----------+----------+',
].join('\n')

describe('markdownTables parsers', () => {
  it('parses ASCII grid tree table and preserves cell indentation', () => {
    const lines = TREE_GRID_TABLE.split('\n')
    const parsed = parseTableAt(lines, 0)
    expect(parsed).not.toBeNull()
    expect(parsed?.sourceFormat).toBe('ascii-grid')
    expect(parsed?.defaultStyle).toBe('grid')
    expect(parsed?.headers).toEqual(['#', 'Tree Node', 'Type', 'Status', 'Actions'])
    expect(parsed?.rows).toHaveLength(8)
    expect(parsed?.rows[0]).toEqual(['1', '▼ Accounting', 'Folder', 'Active', '[...]'])
    expect(parsed?.rows[4]).toEqual(['5', '    ├── Balance Sheet', 'Report', 'Active', '[...]'])
    expect(parsed?.rows[5]).toEqual(['6', '    └── Profit & Loss', 'Report', 'Active', '[...]'])
    expect(parsed?.endLine).toBe(lines.length)
    expect(hasMarkdownTable(TREE_GRID_TABLE)).toBe(true)
  })

  it('parses Unicode box-drawing tables with box default style', () => {
    const unicodeTable = [
      '┌───┬────────────────┐',
      '│ # │ Item           │',
      '├───┼────────────────┤',
      '│ 1 │   ├── Nested   │',
      '└───┴────────────────┘',
    ].join('\n')
    const parsed = parseTableAt(unicodeTable.split('\n'), 0)
    expect(parsed).toMatchObject({
      sourceFormat: 'unicode-box',
      defaultStyle: 'box',
      headers: ['#', 'Item'],
      rows: [['1', '  ├── Nested']],
      startLine: 0,
      endLine: 5,
    })
  })

  it('parses GFM pipe tables with column alignments and minimal default style', () => {
    const gfmTable = [
      '| Name | Count | Price |',
      '| :--- | :---: | ---: |',
      '| Apple | 3 | $4.50 |',
      '| Pear | 12 | $10.00 |',
    ].join('\n')
    const parsed = parseTableAt(gfmTable.split('\n'), 0)
    expect(parsed).toMatchObject({
      sourceFormat: 'gfm',
      defaultStyle: 'minimal',
      headers: ['Name', 'Count', 'Price'],
      alignments: ['left', 'center', 'right'],
      rows: [
        ['Apple', '3', '$4.50'],
        ['Pear', '12', '$10.00'],
      ],
      startLine: 0,
      endLine: 4,
    })
  })

  it('returns false for hasMarkdownTable on normal notes without tables', () => {
    expect(hasMarkdownTable('# Title\n\nJust a paragraph\n- bullet item')).toBe(false)
  })
})

describe('markdownTables formatters and clipboard conversion', () => {
  it('formats aligned ASCII grid, Unicode box, and GFM tables cleanly', () => {
    const ascii = formatAsciiGridTable(['#', 'Node'], [['1', '▼ Root'], ['2', '  └── Leaf']])
    expect(ascii).toBe([
      '+---+------------+',
      '| # | Node       |',
      '+---+------------+',
      '| 1 | ▼ Root     |',
      '| 2 |   └── Leaf |',
      '+---+------------+',
    ].join('\n'))

    const unicode = formatUnicodeBoxTable(['A', 'B'], [['1', 'two']])
    expect(unicode).toContain('┌───┬─────┐')
    expect(unicode).toContain('│ 1 │ two │')

    const gfm = formatGfmTable(['A', 'B'], [['1', 'two']], ['left', 'right'])
    expect(gfm).toBe([
      '| A | B   |',
      '| :--- | ---: |',
      '| 1 | two |',
    ].join('\n'))
  })

  it('re-aligns uneven pasted ASCII grid tables while keeping indentation', () => {
    const messy = [
      '+--+------+',
      '| # | Tree Node |',
      '+--+------+',
      '| 1 | ▼ Accounting |',
      '| 2 |     ├── Balance Sheet |',
      '+--+------+',
    ].join('\n')

    const adapted = convertClipboardToTable('', messy)
    expect(adapted).toBe([
      '+---+-----------------------+',
      '| # | Tree Node             |',
      '+---+-----------------------+',
      '| 1 | ▼ Accounting          |',
      '| 2 |     ├── Balance Sheet |',
      '+---+-----------------------+',
    ].join('\n'))
  })

  it('converts copied HTML tables (with colspan and script stripping) into aligned ASCII grid tables', () => {
    const html = `
      <table>
        <thead><tr><th>#</th><th>Module</th><th>Status</th></tr></thead>
        <tbody>
          <tr><td>1</td><td>Accounting<script>alert(1)</script></td><td>Active</td></tr>
          <tr><td colspan="2">Summary</td><td>OK</td></tr>
        </tbody>
      </table>
    `
    const adapted = convertClipboardToTable(html, '#\tModule\tStatus')
    expect(adapted).not.toBeNull()
    expect(adapted).not.toContain('alert(1)')
    expect(adapted).toContain('| #       | Module     | Status |')
    expect(adapted).toContain('| 1       | Accounting | Active |')
    expect(adapted).toContain('| Summary |            | OK     |')
  })

  it('converts pasted TSV spreadsheet rows into aligned ASCII grid tables', () => {
    const tsv = 'Col A\tCol B\nAlpha\t100\nBeta\t2000'
    const adapted = convertClipboardToTable('', tsv)
    expect(adapted).toBe([
      '+-------+-------+',
      '| Col A | Col B |',
      '+-------+-------+',
      '| Alpha | 100   |',
      '| Beta  | 2000  |',
      '+-------+-------+',
    ].join('\n'))
  })

  it('returns null for ordinary non-table clipboard content', () => {
    expect(convertClipboardToTable('<p>Hello world</p>', 'Hello world')).toBeNull()
    expect(convertClipboardToTable('', 'Line one\nLine two')).toBeNull()
  })
})
