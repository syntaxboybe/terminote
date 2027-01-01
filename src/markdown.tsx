import type { CSSProperties, ReactNode } from 'react'
import { isSafeImageSrc, parseLocalImageId } from './noteImages'
import type { StoredImage } from './noteImages'
import { parseTableAt, serializeTable, TABLE_STYLES } from './markdownTables'
import type { ParsedTable, TableStyle } from './markdownTables'

export type RenderMarkdownOptions = {
  images?: Record<string, StoredImage>
  onCopyImage?: (resolvedSrc: string, alt: string, imageKey: string) => void
  onEditImage?: (imageId: string) => void
  copiedImageKey?: string | null
  tableStyles?: Record<string, TableStyle>
  onChangeTableStyle?: (tableKey: string, style: TableStyle) => void
  onCopyTable?: (formattedText: string, tableKey: string) => void
  copiedTableKey?: string | null
  onToggleTaskLine?: (lineIndex: number) => void
  onCopyCode?: (code: string, codeKey: string) => void
  copiedCodeKey?: string | null
}

const STANDALONE_IMAGE_PATTERN = /^\s*!\[([^\]]*)\]\(([^)\s]+)\)\s*$/
const CODE_FENCE_OPEN_PATTERN = /^\s*(`{3,}|~{3,})\s*([a-zA-Z0-9_-]*)\s*$/
const HORIZONTAL_RULE_PATTERN = /^\s*(?:---+|\*\*\*+|___+)\s*$/
const UNORDERED_ITEM_PATTERN = /^(\s*)(?:[-*•])\s+(.*)$/u
const ORDERED_ITEM_PATTERN = /^(\s*)(\d+)\.\s+(.*)$/
const TASK_PREFIX_PATTERN = /^\[( |x|X)\]\s+(.*)$/
const SAFE_URL_PATTERN = /^(?:https?:\/\/|mailto:)/i

function escapeHtml(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escapeAttr(text: string) {
  return escapeHtml(text).replace(/"/g, '&quot;')
}

function formatInlineHtml(text: string) {
  const placeholders: string[] = []
  const stash = (html: string) => {
    const token = `\uE000MD${placeholders.length}\uE001`
    placeholders.push(html)
    return token
  }

  let output = escapeHtml(text)

  // Inline code first so inner syntax/URLs are not mutated
  output = output.replace(/`([^`]+)`/g, (_match, code: string) => stash(`<code>${code}</code>`))

  // Markdown links: [label](url)
  output = output.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_match, label: string, rawUrl: string) => {
    if (!SAFE_URL_PATTERN.test(rawUrl)) return label
    return stash(`<a href="${escapeAttr(rawUrl)}" target="_blank" rel="noopener noreferrer">${label}</a>`)
  })

  // Bare http(s) URLs (excluding trailing sentence punctuation)
  output = output.replace(/(https?:\/\/[^\s<>()]+)(?=[\s<>().,;!?]|$)/g, (rawUrl: string) => {
    let url = rawUrl
    let trailing = ''
    while (/[.,;!?)]$/.test(url)) {
      trailing = url.slice(-1) + trailing
      url = url.slice(0, -1)
    }
    if (!url) return rawUrl
    return `${stash(`<a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">${url}</a>`)}${trailing}`
  })

  output = output
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')

  return output.replace(/\uE000MD(\d+)\uE001/g, (_match, idx: string) => placeholders[Number(idx)] ?? '')
}

type ParsedListLine = {
  ordered: boolean
  indent: number
  taskChecked: boolean | null
  content: string
}

function parseListLine(line: string): ParsedListLine | null {
  const unordered = line.match(UNORDERED_ITEM_PATTERN)
  if (unordered) {
    const spaces = unordered[1].replace(/\t/g, '  ').length
    const indent = Math.min(6, Math.floor(spaces / 2))
    const rawContent = unordered[2]
    const taskMatch = rawContent.match(TASK_PREFIX_PATTERN)
    if (taskMatch) {
      return {
        ordered: false,
        indent,
        taskChecked: taskMatch[1].toLowerCase() === 'x',
        content: taskMatch[2],
      }
    }
    return { ordered: false, indent, taskChecked: null, content: rawContent }
  }
  const ordered = line.match(ORDERED_ITEM_PATTERN)
  if (ordered) {
    const spaces = ordered[1].replace(/\t/g, '  ').length
    const indent = Math.min(6, Math.floor(spaces / 2))
    return { ordered: true, indent, taskChecked: null, content: ordered[3] }
  }
  return null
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
  const localId = parseLocalImageId(src)
  const canEditSketch = Boolean(localId && options?.onEditImage && options.images?.[localId]?.sketch)
  return (
    <figure key={key} className="md-image">
      <img src={resolvedSrc} alt={displayAlt} loading="lazy" referrerPolicy="no-referrer" />
      <figcaption className="md-image-bar">
        <span className="md-image-caption">{displayAlt}</span>
        {(canEditSketch || options?.onCopyImage) && (
          <span className="md-image-actions">
            {canEditSketch && localId && (
              <button
                type="button"
                className="md-image-copy"
                aria-label={`Edit sketch ${displayAlt}`}
                onClick={() => options?.onEditImage?.(localId)}
              >
                [edit]
              </button>
            )}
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
          </span>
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
      const codeText = codeLines.join('\n')
      const codeKey = `code-${index}`
      if (options?.onCopyCode) {
        const copied = options.copiedCodeKey === codeKey
        nodes.push(
          <div key={codeKey} className="md-code-wrap">
            <div className="md-code-head">
              <span className="md-code-lang">{lang || 'code'}</span>
              <button
                type="button"
                className="md-code-copy"
                aria-label="Copy code"
                onClick={() => options.onCopyCode?.(codeText, codeKey)}
              >
                {copied ? '[copied]' : '[copy]'}
              </button>
            </div>
            <pre className="md-code-block" data-lang={lang}>
              <code>{codeText}</code>
            </pre>
          </div>,
        )
      } else {
        nodes.push(
          <pre key={codeKey} className="md-code-block" data-lang={lang}>
            <code>{codeText}</code>
          </pre>,
        )
      }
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
    if (!line.trim()) {
      index += 1
      continue
    }

    if (HORIZONTAL_RULE_PATTERN.test(line)) {
      nodes.push(<hr key={`hr-${index}`} className="md-hr" />)
      index += 1
      continue
    }

    const firstList = parseListLine(line)
    if (firstList) {
      const ordered = firstList.ordered
      const listStart = index
      const items: Array<{ lineIndex: number; parsed: ParsedListLine }> = []
      while (index < lines.length) {
        const candidate = parseListLine(lines[index])
        if (!candidate || candidate.ordered !== ordered) break
        items.push({ lineIndex: index, parsed: candidate })
        index += 1
      }
      const listChildren = items.map(({ lineIndex, parsed }) => {
        const safeContent = formatInlineHtml(parsed.content)
        const indentStyle = parsed.indent > 0 ? ({ '--md-indent': parsed.indent } as CSSProperties) : undefined
        if (parsed.taskChecked !== null) {
          const plainTaskLabel = parsed.content.replace(/[*`~[\]]/g, '').trim() || 'task'
          return (
            <li
              key={`li-${lineIndex}`}
              className={`md-task-item ${parsed.taskChecked ? 'is-checked' : ''}`.trim()}
              style={indentStyle}
            >
              {options?.onToggleTaskLine ? (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={parsed.taskChecked}
                  aria-label={`${parsed.taskChecked ? 'Uncheck' : 'Check'} ${plainTaskLabel}`}
                  className="md-task-box md-task-toggle"
                  onClick={() => options.onToggleTaskLine?.(lineIndex)}
                >
                  {parsed.taskChecked ? '✓' : ''}
                </button>
              ) : (
                <span className="md-task-box" aria-hidden="true">{parsed.taskChecked ? '✓' : ''}</span>
              )}
              <span className="md-task-text" dangerouslySetInnerHTML={{ __html: safeContent }} />
            </li>
          )
        }
        return (
          <li
            key={`li-${lineIndex}`}
            className={parsed.indent > 0 ? 'md-indented' : undefined}
            style={indentStyle}
            dangerouslySetInnerHTML={{ __html: safeContent }}
          />
        )
      })
      if (ordered) {
        nodes.push(<ol key={`ol-${listStart}`} className="md-list md-list-ordered">{listChildren}</ol>)
      } else {
        nodes.push(<ul key={`ul-${listStart}`} className="md-list">{listChildren}</ul>)
      }
      continue
    }

    const standalone = line.match(STANDALONE_IMAGE_PATTERN)
    if (standalone && isSafeImageSrc(standalone[2])) {
      nodes.push(renderImageFigure(standalone[1], standalone[2], `md-img-${index}-${standalone[2]}`, options))
      index += 1
      continue
    }

    const headingLevel = line.startsWith('### ') ? 3 : line.startsWith('## ') ? 2 : line.startsWith('# ') ? 1 : 0
    const isBlockquote = line.startsWith('> ')
    const prefixLength = headingLevel === 3 ? 4 : headingLevel === 2 ? 3 : headingLevel === 1 || isBlockquote ? 2 : 0
    const safe = formatInlineHtml(line.slice(prefixLength))
    if (headingLevel === 3) nodes.push(<h3 key={index} dangerouslySetInnerHTML={{ __html: safe }} />)
    else if (headingLevel === 2) nodes.push(<h2 key={index} dangerouslySetInnerHTML={{ __html: safe }} />)
    else if (headingLevel === 1) nodes.push(<h1 key={index} dangerouslySetInnerHTML={{ __html: safe }} />)
    else if (isBlockquote) nodes.push(<blockquote key={index} dangerouslySetInnerHTML={{ __html: safe }} />)
    else nodes.push(<p key={index} dangerouslySetInnerHTML={{ __html: safe }} />)
    index += 1
  }

  return nodes
}
