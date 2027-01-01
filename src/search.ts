import type { Note, NoteStatus } from './backup'

export type TextMatchRange = {
  start: number
  end: number
}

const COMBINING_MARKS_RE = /[\u0300-\u036f]/g

const STATUS_ALIASES: Record<NoteStatus, string> = {
  active: 'active',
  'in-progress': 'in-progress in progress doing',
  done: 'done',
  archived: 'archived archive',
}

export function normalizeSearchText(text: string): string {
  return text.normalize('NFD').replace(COMBINING_MARKS_RE, '').toLocaleLowerCase()
}

export function tokenizeSearchQuery(query: string): string[] {
  const normalized = normalizeSearchText(query).trim()
  if (!normalized) return []
  return [...new Set(normalized.split(/\s+/).filter(Boolean))]
}

export function matchesFolderSearch(folderPath: string, query: string): boolean {
  const tokens = tokenizeSearchQuery(query)
  if (!tokens.length) return true
  const haystack = normalizeSearchText(folderPath)
  return tokens.every((token) => haystack.includes(token))
}

export function matchesNoteSearch(note: Note, query: string): boolean {
  const tokens = tokenizeSearchQuery(query)
  if (!tokens.length) return true
  const haystack = normalizeSearchText([
    note.title,
    note.body,
    note.folder,
    note.tags.join(' '),
    STATUS_ALIASES[note.status] ?? note.status,
  ].join(' '))
  return tokens.every((token) => haystack.includes(token))
}

export function scoreNoteSearch(note: Note, query: string): number {
  const tokens = tokenizeSearchQuery(query)
  if (!tokens.length) return 0
  const normalizedQuery = tokens.join(' ')
  const title = normalizeSearchText(note.title)
  const folder = normalizeSearchText(note.folder)
  const tags = normalizeSearchText(note.tags.join(' '))
  const status = normalizeSearchText(STATUS_ALIASES[note.status] ?? note.status)
  const body = normalizeSearchText(note.body)

  let score = 0
  if (title === normalizedQuery) score += 120
  else if (title.startsWith(normalizedQuery)) score += 80
  else if (title.includes(normalizedQuery)) score += 60

  let titleHits = 0
  for (const token of tokens) {
    if (title.includes(token)) {
      titleHits += 1
      score += 30
    } else if (tags.includes(token) || folder.includes(token) || status.includes(token)) {
      score += 18
    } else if (body.includes(token)) {
      score += 6
    }
  }
  if (titleHits === tokens.length) score += 35
  return score
}

type NormalizedIndexMap = {
  normalized: string
  starts: number[]
  ends: number[]
}

function buildNormalizedIndexMap(text: string): NormalizedIndexMap {
  let normalized = ''
  const starts: number[] = []
  const ends: number[] = []

  let i = 0
  while (i < text.length) {
    const cp = text.codePointAt(i)!
    const step = cp > 0xffff ? 2 : 1
    let clusterEnd = i + step
    // Attach trailing combining marks in the original string to the same grapheme cluster
    while (clusterEnd < text.length) {
      const nextChar = text[clusterEnd]
      if (/[\u0300-\u036f]/.test(nextChar)) {
        clusterEnd += 1
      } else {
        break
      }
    }
    const rawCluster = text.slice(i, clusterEnd)
    const clean = rawCluster.normalize('NFD').replace(COMBINING_MARKS_RE, '').toLocaleLowerCase()
    for (let k = 0; k < clean.length; k++) {
      normalized += clean[k]
      starts.push(i)
      ends.push(clusterEnd)
    }
    i = clusterEnd
  }

  return { normalized, starts, ends }
}

export function findTextMatches(text: string, query: string): TextMatchRange[] {
  const needle = normalizeSearchText(query)
  if (!needle || !text) return []
  const map = buildNormalizedIndexMap(text)
  const ranges: TextMatchRange[] = []
  let from = 0
  while (from <= map.normalized.length - needle.length) {
    const idx = map.normalized.indexOf(needle, from)
    if (idx < 0) break
    const endIdx = idx + needle.length - 1
    ranges.push({
      start: map.starts[idx],
      end: map.ends[endIdx],
    })
    from = idx + Math.max(1, needle.length)
  }
  return ranges
}

export function findHighlightRanges(text: string, query: string): TextMatchRange[] {
  const tokens = tokenizeSearchQuery(query)
  if (!tokens.length || !text) return []
  const map = buildNormalizedIndexMap(text)
  const raw: TextMatchRange[] = []
  for (const token of tokens) {
    let from = 0
    while (from <= map.normalized.length - token.length) {
      const idx = map.normalized.indexOf(token, from)
      if (idx < 0) break
      raw.push({
        start: map.starts[idx],
        end: map.ends[idx + token.length - 1],
      })
      from = idx + token.length
    }
  }
  if (!raw.length) return []
  raw.sort((a, b) => a.start - b.start || b.end - a.end)
  const merged: TextMatchRange[] = [raw[0]]
  for (let i = 1; i < raw.length; i++) {
    const prev = merged[merged.length - 1]
    const curr = raw[i]
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end)
    } else {
      merged.push({ ...curr })
    }
  }
  return merged
}

export function clearPreviewFindHighlights(container: HTMLElement | null): void {
  if (!container) return
  const existing = container.querySelectorAll('mark.find-mark')
  existing.forEach((mark) => {
    const parent = mark.parentNode
    if (!parent) return
    parent.replaceChild(document.createTextNode(mark.textContent ?? ''), mark)
    parent.normalize()
  })
}

export function applyPreviewFindHighlights(
  container: HTMLElement | null,
  query: string,
  activeIndex: number,
): number {
  if (!container) return 0
  clearPreviewFindHighlights(container)
  const needle = normalizeSearchText(query)
  if (!needle) return 0

  const textNodes: Text[] = []
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
  let current = walker.nextNode()
  while (current) {
    const parentEl = current.parentElement
    if (
      current.nodeValue &&
      parentEl &&
      !parentEl.closest('button, script, style, .code-copy-btn, .table-copy-btn')
    ) {
      textNodes.push(current as Text)
    }
    current = walker.nextNode()
  }

  const createdMarks: HTMLElement[] = []
  for (const textNode of textNodes) {
    const value = textNode.nodeValue ?? ''
    const matches = findTextMatches(value, query)
    if (!matches.length) continue
    const fragment = document.createDocumentFragment()
    let cursor = 0
    for (const match of matches) {
      if (match.start > cursor) {
        fragment.appendChild(document.createTextNode(value.slice(cursor, match.start)))
      }
      const mark = document.createElement('mark')
      mark.className = 'find-mark'
      mark.textContent = value.slice(match.start, match.end)
      createdMarks.push(mark)
      fragment.appendChild(mark)
      cursor = match.end
    }
    if (cursor < value.length) {
      fragment.appendChild(document.createTextNode(value.slice(cursor)))
    }
    textNode.parentNode?.replaceChild(fragment, textNode)
  }

  if (createdMarks.length > 0) {
    const safeIndex = ((activeIndex % createdMarks.length) + createdMarks.length) % createdMarks.length
    const activeMark = createdMarks[safeIndex]
    activeMark.classList.add('find-mark-active')
    if (typeof activeMark.scrollIntoView === 'function') {
      activeMark.scrollIntoView({ block: 'center', inline: 'nearest' })
    }
  }

  return createdMarks.length
}
