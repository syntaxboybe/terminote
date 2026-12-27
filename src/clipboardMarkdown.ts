const SAFE_LINK_SCHEME = /^(?:https?:\/\/|mailto:)/i
const RICH_HTML_SELECTOR =
  'ul, ol, li, input[type="checkbox"], [role="checkbox"], [aria-checked], [data-checked], h1, h2, h3, h4, h5, h6, strong, b, em, i, code, pre, blockquote, hr, s, del, a[href]'

const CHECKED_EMOJI_RE = /^(\s*)(?:✅|☑️|☑|✔|✓)\s+(.*)$/u
const UNCHECKED_EMOJI_RE = /^(\s*)(?:☐|⬜|🔲)\s+(.*)$/u
const BULLET_CHAR_RE = /^(\s*)[•◦▪▫‣⁃]\s+(.*)$/u
const UNDERLINE_DIVIDER_RE = /^\s*[_─━═—–-]{5,}\s*$/u

function isSafeLinkHref(href: string | null | undefined): href is string {
  if (!href) return false
  return SAFE_LINK_SCHEME.test(href.trim())
}

function normalizeInlineWhitespace(text: string): string {
  return text.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ')
}

function getCheckboxState(el: Element): boolean | null {
  if (el instanceof HTMLInputElement && el.type === 'checkbox') {
    return el.checked || el.hasAttribute('checked')
  }
  const ariaChecked = el.getAttribute('aria-checked')
  if (ariaChecked === 'true') return true
  if (ariaChecked === 'false') return false
  const dataChecked = el.getAttribute('data-checked')
  if (dataChecked === 'true') return true
  if (dataChecked === 'false') return false
  return null
}

function renderInlineNodes(nodes: NodeListOf<ChildNode> | ChildNode[]): string {
  let out = ''
  for (const node of nodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      out += normalizeInlineWhitespace(node.textContent ?? '')
      continue
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue
    const el = node as Element
    const tag = el.tagName.toLowerCase()

    if (tag === 'script' || tag === 'style' || tag === 'noscript' || tag === 'svg') continue
    if (tag === 'input' && (el as HTMLInputElement).type === 'checkbox') continue
    if (tag === 'br') {
      out += '\n'
      continue
    }
    if (tag === 'ul' || tag === 'ol') continue

    const inner = renderInlineNodes(el.childNodes)
    const trimmed = inner.trim()
    if (!trimmed) continue

    if (tag === 'strong' || tag === 'b') {
      out += `**${trimmed}**`
    } else if (tag === 'em' || tag === 'i') {
      out += `*${trimmed}*`
    } else if (tag === 'code') {
      out += `\`${trimmed.replace(/`/g, '')}\``
    } else if (tag === 's' || tag === 'del' || tag === 'strike') {
      out += `~~${trimmed}~~`
    } else if (tag === 'a') {
      const href = el.getAttribute('href')?.trim()
      if (isSafeLinkHref(href)) {
        out += trimmed === href ? href : `[${trimmed}](${href})`
      } else {
        out += trimmed
      }
    } else {
      out += inner
    }
  }
  return out
}

function cleanLine(text: string): string {
  return text
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim()
}

type BlockPiece = {
  kind: 'list' | 'paragraph' | 'divider' | 'code' | 'heading' | 'quote'
  lines: string[]
}

function hasMultipleBlockChildren(el: Element): boolean {
  let blockCount = 0
  for (const child of el.children) {
    const tag = child.tagName.toLowerCase()
    if (['div', 'p', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'hr', 'section', 'article'].includes(tag)) {
      blockCount += 1
      if (blockCount >= 2 || tag === 'ul' || tag === 'ol' || tag === 'hr' || tag === 'pre' || /^h[1-6]$/.test(tag)) {
        return true
      }
    }
  }
  return false
}

function detectLeadingCheckboxFromElement(el: Element): boolean | null {
  const directState = getCheckboxState(el)
  if (directState !== null) return directState

  const isListItem = el.tagName.toLowerCase() === 'li'
  if (!isListItem && hasMultipleBlockChildren(el)) return null

  const input = el.querySelector<HTMLInputElement>(':scope > input[type="checkbox"], :scope > label > input[type="checkbox"], :scope > span > input[type="checkbox"]')
  if (input) return getCheckboxState(input)

  const firstChild = el.firstElementChild
  if (firstChild && !firstChild.textContent?.trim()) {
    const firstState = getCheckboxState(firstChild)
    if (firstState !== null) return firstState
  }

  return null
}

function applyTextPrefixNormalization(rawLine: string, indent: string, defaultMarker?: string): string {
  const checkedMatch = rawLine.match(CHECKED_EMOJI_RE)
  if (checkedMatch) return `${indent}- [x] ${checkedMatch[2].trim()}`
  const uncheckedMatch = rawLine.match(UNCHECKED_EMOJI_RE)
  if (uncheckedMatch) return `${indent}- [ ] ${uncheckedMatch[2].trim()}`
  const bulletMatch = rawLine.match(BULLET_CHAR_RE)
  if (bulletMatch) return `${indent}- ${bulletMatch[2].trim()}`
  if (defaultMarker) return `${indent}${defaultMarker}${rawLine}`
  return `${indent}${rawLine}`
}

function collectListItems(listEl: Element, depth: number): string[] {
  const ordered = listEl.tagName.toLowerCase() === 'ol'
  const lines: string[] = []
  let orderIndex = 1

  for (const child of listEl.children) {
    const tag = child.tagName.toLowerCase()
    if (tag === 'ul' || tag === 'ol') {
      lines.push(...collectListItems(child, depth + 1))
      continue
    }
    if (tag !== 'li') continue

    const indent = '  '.repeat(depth)
    const checked = detectLeadingCheckboxFromElement(child)
    const nestedLists: Element[] = []
    const inlineNodes: ChildNode[] = []

    for (const sub of child.childNodes) {
      if (sub.nodeType === Node.ELEMENT_NODE) {
        const subEl = sub as Element
        const subTag = subEl.tagName.toLowerCase()
        if (subTag === 'ul' || subTag === 'ol') {
          nestedLists.push(subEl)
          continue
        }
        if (subTag === 'input' && (subEl as HTMLInputElement).type === 'checkbox') continue
        if (subEl.getAttribute('role') === 'checkbox' && !subEl.textContent?.trim()) continue
      }
      inlineNodes.push(sub)
    }

    const text = cleanLine(renderInlineNodes(inlineNodes))
    if (text) {
      if (checked !== null) {
        lines.push(`${indent}- [${checked ? 'x' : ' '}] ${text}`)
      } else if (ordered) {
        lines.push(applyTextPrefixNormalization(text, indent, `${orderIndex}. `))
        orderIndex += 1
      } else {
        lines.push(applyTextPrefixNormalization(text, indent, '- '))
      }
    }

    for (const nested of nestedLists) {
      lines.push(...collectListItems(nested, depth + 1))
    }
  }

  return lines
}

function collectBlocks(container: Element): BlockPiece[] {
  const blocks: BlockPiece[] = []

  const pushTextBlock = (rawText: string) => {
    const text = cleanLine(rawText)
    if (!text) return
    if (UNDERLINE_DIVIDER_RE.test(text)) {
      blocks.push({ kind: 'divider', lines: ['___'] })
      return
    }
    if (CHECKED_EMOJI_RE.test(text) || UNCHECKED_EMOJI_RE.test(text) || BULLET_CHAR_RE.test(text)) {
      blocks.push({ kind: 'list', lines: [applyTextPrefixNormalization(text, '')] })
      return
    }
    blocks.push({ kind: 'paragraph', lines: [text] })
  }

  let pendingInline: ChildNode[] = []
  const flushInline = () => {
    if (!pendingInline.length) return
    const text = renderInlineNodes(pendingInline)
    pendingInline = []
    for (const line of text.split('\n')) {
      pushTextBlock(line)
    }
  }

  for (const child of container.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      if (child.textContent?.trim()) pendingInline.push(child)
      continue
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue
    const el = child as Element
    const tag = el.tagName.toLowerCase()

    if (tag === 'script' || tag === 'style' || tag === 'noscript' || tag === 'meta' || tag === 'link') continue

    const isInlineTag = ['span', 'strong', 'b', 'em', 'i', 'code', 'a', 's', 'del', 'strike', 'u', 'small', 'mark', 'br'].includes(tag)
    if (isInlineTag && getCheckboxState(el) === null) {
      pendingInline.push(el)
      continue
    }

    flushInline()

    if (tag === 'hr') {
      blocks.push({ kind: 'divider', lines: ['___'] })
      continue
    }

    if (tag === 'pre') {
      const codeText = (el.textContent ?? '').replace(/\r\n?/g, '\n').replace(/\n+$/, '')
      if (codeText.trim()) {
        blocks.push({ kind: 'code', lines: ['```', ...codeText.split('\n'), '```'] })
      }
      continue
    }

    if (tag === 'blockquote') {
      const inner = collectBlocks(el).flatMap((b) => b.lines)
      if (inner.length) {
        blocks.push({ kind: 'quote', lines: inner.map((line) => `> ${line}`) })
      }
      continue
    }

    if (/^h[1-6]$/.test(tag)) {
      const level = Math.min(3, Number(tag[1]))
      const text = cleanLine(renderInlineNodes(el.childNodes))
      if (text) blocks.push({ kind: 'heading', lines: [`${'#'.repeat(level)} ${text}`] })
      continue
    }

    if (tag === 'ul' || tag === 'ol') {
      const items = collectListItems(el, 0)
      if (items.length) blocks.push({ kind: 'list', lines: items })
      continue
    }

    const checkboxState = detectLeadingCheckboxFromElement(el)
    if (checkboxState !== null) {
      const text = cleanLine(renderInlineNodes(el.childNodes))
      if (text) {
        blocks.push({ kind: 'list', lines: [`- [${checkboxState ? 'x' : ' '}] ${text}`] })
      }
      continue
    }

    if (tag === 'p') {
      const text = renderInlineNodes(el.childNodes)
      for (const line of text.split('\n')) {
        pushTextBlock(line)
      }
      continue
    }

    // Generic container (div, section, article, main, etc.): recurse if it holds block children
    const hasBlockChildren = [...el.children].some((c) => {
      const cTag = c.tagName.toLowerCase()
      return ['div', 'p', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'hr', 'section', 'article'].includes(cTag)
        || getCheckboxState(c) !== null
    })
    if (hasBlockChildren) {
      blocks.push(...collectBlocks(el))
    } else {
      const text = renderInlineNodes(el.childNodes)
      for (const line of text.split('\n')) {
        pushTextBlock(line)
      }
    }
  }

  flushInline()
  return blocks
}

function joinBlocks(blocks: BlockPiece[]): string {
  const out: string[] = []
  for (let i = 0; i < blocks.length; i += 1) {
    const current = blocks[i]
    const prev = i > 0 ? blocks[i - 1] : null
    if (prev) {
      const bothList = prev.kind === 'list' && current.kind === 'list'
      if (!bothList) out.push('')
    }
    out.push(...current.lines)
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

function convertPlainTextToMarkdown(plain: string): string | null {
  const normalized = plain.replace(/\r\n?/g, '\n')
  const rawLines = normalized.split('\n')
  let changed = false
  const blocks: BlockPiece[] = []

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim()
    if (!trimmed) continue

    const checkedMatch = rawLine.match(CHECKED_EMOJI_RE)
    if (checkedMatch) {
      changed = true
      const indent = '  '.repeat(Math.floor(checkedMatch[1].replace(/\t/g, '  ').length / 2))
      blocks.push({ kind: 'list', lines: [`${indent}- [x] ${checkedMatch[2].trim()}`] })
      continue
    }

    const uncheckedMatch = rawLine.match(UNCHECKED_EMOJI_RE)
    if (uncheckedMatch) {
      changed = true
      const indent = '  '.repeat(Math.floor(uncheckedMatch[1].replace(/\t/g, '  ').length / 2))
      blocks.push({ kind: 'list', lines: [`${indent}- [ ] ${uncheckedMatch[2].trim()}`] })
      continue
    }

    const bulletMatch = rawLine.match(BULLET_CHAR_RE)
    if (bulletMatch) {
      changed = true
      const indent = '  '.repeat(Math.floor(bulletMatch[1].replace(/\t/g, '  ').length / 2))
      blocks.push({ kind: 'list', lines: [`${indent}- ${bulletMatch[2].trim()}`] })
      continue
    }

    if (UNDERLINE_DIVIDER_RE.test(trimmed) && !/^-{3,}$/.test(trimmed)) {
      changed = true
      blocks.push({ kind: 'divider', lines: ['___'] })
      continue
    }

    blocks.push({ kind: 'paragraph', lines: [trimmed] })
  }

  if (!changed) return null
  return joinBlocks(blocks)
}

export function convertClipboardToMarkdown(html: string, plain: string): string | null {
  if (html && typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const hasRichNodes = Boolean(doc.body.querySelector(RICH_HTML_SELECTOR))
    if (hasRichNodes) {
      const blocks = collectBlocks(doc.body)
      const markdown = joinBlocks(blocks)
      if (markdown) return markdown
    }
  }

  if (plain) {
    return convertPlainTextToMarkdown(plain)
  }

  return null
}
