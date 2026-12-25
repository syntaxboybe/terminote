import type { ReactNode } from 'react'
import { isSafeImageSrc, parseLocalImageId } from './noteImages'
import type { StoredImage } from './noteImages'
import { parseTableAt, serializeTable, TABLE_STYLES } from './markdownTables'
import type { ParsedTable, TableStyle } from './markdownTables'

export type RenderMarkdownOptions = {
  images?: Record<string, StoredImage>
  onCopyImage?: (resolvedSrc: string, alt: string, imageKey: string) => void
  copiedImageKey?: string | null
  tableStyles?: Record<string, TableStyle>
  onChangeTableStyle?: (tableKey: string, style: TableStyle) => void
  onCopyTable?: (formattedText: string, tableKey: string) => void
  copiedTableKey?: string | null
}

const STANDALONE_IMAGE_PATTERN = /^\s*!\[([^\]]*)\]\(([^)\s]+)\)\s*$/
const CODE_FENCE_OPEN_PATTERN = /^\s*(`{3,}|~{3,})\s*([a-zA-Z0-9_-]*)\s*$/

function escapeHtml(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function formatInlineHtml(text: string) {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
}

function resolveDisplaySrc(src: string, images?: Record<string, StoredImage>): string | null {
  if (!isSafeImageSrc(src)) return null
  const localId = parseLocalImageId(src)
  if (localId) return images?.[localId]?.dataUrl ?? null
  return src
}

function renderImageFigure(
  alt: string,
  src: string,
  key: string,
  options?: RenderMarkdownOptions,
): ReactNode {
  const displayAlt = alt.trim() || 'image'
  const resolvedSrc = resolveDisplaySrc(src, options?.images)
  if (!resolvedSrc) {
    return (
      <figure key={key} className="md-image md-image-unavailable">
        <span className="md-image-missing">{`[image unavailable: ${displayAlt}]`}</span>
      </figure>
    )
  }
  const copied = options?.copiedImageKey === key
  return (
    <figure key={key} className="md-image">
      <img src={resolvedSrc} alt={displayAlt} loading="lazy" referrerPolicy="no-referrer" />
      <figcaption className="md-image-bar">
        <span className="md-image-caption">{displayAlt}</span>
        {options?.onCopyImage && (
          <button
            type="button"
            className="md-image-copy"
            aria-label={`Copy image ${displayAlt}`}
            onClick={() => options.onCopyImage?.(resolvedSrc, displayAlt, key)}
          >
            {copied ? '[copied]' : '[copy]'}
          </button>
        )}
      </figcaption>
    </figure>
  )
}

function renderTableBlock(
  table: ParsedTable,
  tableKey: string,
  options?: RenderMarkdownOptions,
): ReactNode {
  const activeStyle: TableStyle = options?.tableStyles?.[tableKey] ?? table.defaultStyle
  const copied = options?.copiedTableKey === tableKey
  const showToolbar = Boolean(options?.onChangeTableStyle || options?.onCopyTable)

  return (
    <div key={tableKey} className="md-table-block">
      {showToolbar && (
        <div className="md-table-toolbar" role="group" aria-label="Table style">
          {options?.onChangeTableStyle && (
            <div className="md-table-styles">
              {TABLE_STYLES.map((style) => (
                <button
                  key={style}
                  type="button"
                  className={activeStyle === style ? 'active' : undefined}
                  aria-label={`Table style: ${style}`}
                  aria-pressed={activeStyle === style}
                  onClick={() => options.onChangeTableStyle?.(tableKey, style)}
                >
                  {`[${style}]`}
                </button>
              ))}
            </div>
          )}
          {options?.onCopyTable && (
            <button
              type="button"
              className="md-table-copy"
              aria-label="Copy table"
              onClick={() => options.onCopyTable?.(serializeTable(table), tableKey)}
            >
              {copied ? '[copied]' : '[copy]'}
            </button>
          )}
        </div>
      )}
      <div className="md-table-wrap">
        <table className={`md-table md-table-${activeStyle}`}>
          {table.headers.length > 0 && (
            <thead>
              <tr>
                {table.headers.map((header, colIndex) => (
                  <th
                    key={colIndex}
                    scope="col"
                    className={`align-${table.alignments[colIndex] ?? 'left'}`}
                    dangerouslySetInnerHTML={{ __html: formatInlineHtml(header) }}
                  />
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {table.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, colIndex) => (
                  <td
                    key={colIndex}
                    className={`align-${table.alignments[colIndex] ?? 'left'}`}
                    dangerouslySetInnerHTML={{ __html: formatInlineHtml(cell) }}
                  />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function renderMarkdown(body: string, options?: RenderMarkdownOptions): ReactNode[] {
  const lines = body.split('\n')
  const nodes: ReactNode[] = []
  let tableCount = 0

  for (let index = 0; index < lines.length; ) {
    const fenceOpen = lines[index].match(CODE_FENCE_OPEN_PATTERN)
    if (fenceOpen) {
      const marker = fenceOpen[1]
      const fenceChar = marker[0]
      const fenceLen = marker.length
      const lang = fenceOpen[2] || undefined
      const codeLines: string[] = []
      let endIndex = index + 1
      while (endIndex < lines.length) {
        const candidate = lines[endIndex]
        const closeMatch = candidate.match(/^\s*(`{3,}|~{3,})\s*$/)
        if (closeMatch && closeMatch[1][0] === fenceChar && closeMatch[1].length >= fenceLen) {
          endIndex += 1
          break
        }
        codeLines.push(candidate)
        endIndex += 1
      }
      nodes.push(
        <pre key={`code-${index}`} className="md-code-block" data-lang={lang}>
          <code>{codeLines.join('\n')}</code>
        </pre>,
      )
      index = endIndex
      continue
    }

    const parsedTable = parseTableAt(lines, index)
    if (parsedTable) {
      const tableKey = `table-${tableCount++}`
      nodes.push(renderTableBlock(parsedTable, tableKey, options))
      index = parsedTable.endLine
      continue
    }

    const line = lines[index]
    if (!line) {
      nodes.push(<br key={index} />)
      index += 1
      continue
    }

    const standalone = line.match(STANDALONE_IMAGE_PATTERN)
    if (standalone && isSafeImageSrc(standalone[2])) {
      nodes.push(renderImageFigure(standalone[1], standalone[2], `md-img-${index}-${standalone[2]}`, options))
      index += 1
      continue
    }

    const headingLevel = line.startsWith('### ') ? 3 : line.startsWith('## ') ? 2 : line.startsWith('# ') ? 1 : 0
    const isListItem = line.startsWith('- ')
    const isBlockquote = line.startsWith('> ')
    const prefixLength = headingLevel === 3 ? 4 : headingLevel === 2 ? 3 : headingLevel === 1 || isListItem || isBlockquote ? 2 : 0
    const safe = formatInlineHtml(line.slice(prefixLength))
    if (headingLevel === 3) nodes.push(<h3 key={index} dangerouslySetInnerHTML={{ __html: safe }} />)
    else if (headingLevel === 2) nodes.push(<h2 key={index} dangerouslySetInnerHTML={{ __html: safe }} />)
    else if (headingLevel === 1) nodes.push(<h1 key={index} dangerouslySetInnerHTML={{ __html: safe }} />)
    else if (isListItem) nodes.push(<li key={index} dangerouslySetInnerHTML={{ __html: safe }} />)
    else if (isBlockquote) nodes.push(<blockquote key={index} dangerouslySetInnerHTML={{ __html: safe }} />)
    else nodes.push(<p key={index} dangerouslySetInnerHTML={{ __html: safe }} />)
    index += 1
  }

  return nodes
}
