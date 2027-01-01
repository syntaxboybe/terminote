export type MarkdownToolAction = 'h2' | 'bold' | 'list' | 'task' | 'code'

export function applyMarkdownTool(
  body: string,
  selStart: number,
  selEnd: number,
  action: MarkdownToolAction,
): { body: string; selectionStart: number; selectionEnd: number } {
  const start = Math.max(0, Math.min(body.length, selStart))
  const end = Math.max(start, Math.min(body.length, selEnd))
  const before = body.slice(0, start)
  const selected = body.slice(start, end)
  const after = body.slice(end)

  if (action === 'bold') {
    const inner = selected || 'text'
    const inserted = `**${inner}**`
    return {
      body: `${before}${inserted}${after}`,
      selectionStart: start + 2,
      selectionEnd: start + 2 + inner.length,
    }
  }

  if (action === 'code') {
    if (selected.includes('\n')) {
      const prefix = before.length > 0 && !before.endsWith('\n') ? '\n' : ''
      const suffix = after.length > 0 && !after.startsWith('\n') ? '\n' : ''
      const block = `${prefix}\`\`\`\n${selected}\n\`\`\`${suffix}`
      const codeStart = start + prefix.length + 4
      return {
        body: `${before}${block}${after}`,
        selectionStart: codeStart,
        selectionEnd: codeStart + selected.length,
      }
    }
    const inner = selected || 'code'
    const inserted = `\`${inner}\``
    return {
      body: `${before}${inserted}${after}`,
      selectionStart: start + 1,
      selectionEnd: start + 1 + inner.length,
    }
  }

  const linePrefix = action === 'h2' ? '## ' : action === 'list' ? '- ' : '- [ ] '
  const needsNewline = before.length > 0 && !before.endsWith('\n')
  const lead = needsNewline ? '\n' : ''
  const inserted = `${lead}${linePrefix}${selected}`
  const cursor = start + inserted.length
  return {
    body: `${before}${inserted}${after}`,
    selectionStart: cursor,
    selectionEnd: cursor,
  }
}

export function toggleTaskLineAt(body: string, lineIndex: number): string {
  const lines = body.split('\n')
  if (lineIndex < 0 || lineIndex >= lines.length) return body
  const line = lines[lineIndex]
  const match = line.match(/^(\s*(?:[-*•])\s+\[)( |x|X)(\]\s+.*)$/u)
  if (!match) return body
  const nextMark = match[2].toLowerCase() === 'x' ? ' ' : 'x'
  lines[lineIndex] = `${match[1]}${nextMark}${match[3]}`
  return lines.join('\n')
}

export function extractNoteExcerpt(body: string): string {
  if (!body) return ''
  const lines = body.split(/\r?\n/)
  let inFence = false
  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed) continue
    if (/^(?:`{3,}|~{3,})/.test(trimmed)) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) continue
    if (/^!\[[^\]]*\]\([^)]+\)$/.test(trimmed)) continue

    const cleaned = trimmed
      .replace(/^#{1,6}\s+/, '')
      .replace(/^>\s*/, '')
      .replace(/^(?:[-*•]|\d+\.)\s+(?:\[(?: |x|X)\]\s+)?/u, '')
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*`~]+/g, '')
      .replace(/\s+/g, ' ')
      .trim()

    if (cleaned) return cleaned
  }
  return ''
}
