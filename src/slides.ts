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
  noteId?: string
  noteTitle?: string
}

export type SlideNoteInput = {
  id: string
  title: string
  body: string
  tags?: string[]
  status?: string
}

const FENCE_OPEN_PATTERN = /^\s*(`{3,}|~{3,})/
const HORIZONTAL_RULE_PATTERN = /^\s*---\s*$/
const SPLIT_HEADING_PATTERN = /^#{1,2}\s+\S/
const ANY_HEADING_PATTERN = /^#{1,3}\s+(.+)$/

type FenceState = { char: '`' | '~'; length: number } | null

function nextFenceState(line: string, current: FenceState): FenceState {
  const match = line.match(FENCE_OPEN_PATTERN)
  if (!match) return current
  const marker = match[1]
  const char = marker[0] as '`' | '~'
  if (!current) return { char, length: marker.length }
  if (current.char === char && marker.length >= current.length && /^\s*(`{3,}|~{3,})\s*$/.test(line)) {
    return null
  }
  return current
}

function extractSlideTitle(markdown: string, fallback: string): string {
  const lines = markdown.split('\n')
  let fence: FenceState = null
  for (const line of lines) {
    fence = nextFenceState(line, fence)
    if (fence) continue
    const heading = line.match(ANY_HEADING_PATTERN)
    if (heading) return heading[1].trim()
  }
  const firstPlain = lines.find((line) => line.trim().length > 0)?.trim()
  if (!firstPlain) return fallback
  return firstPlain.length > 60 ? `${firstPlain.slice(0, 57)}...` : firstPlain
}

function isSimpleCoverMarkdown(markdown: string): boolean {
  const nonEmpty = markdown.split('\n').map((line) => line.trim()).filter(Boolean)
  if (!nonEmpty.length || !nonEmpty[0].startsWith('# ')) return false
  if (nonEmpty.length > 3) return false
  return !nonEmpty.some((line) => FENCE_OPEN_PATTERN.test(line) || line.startsWith('|') || line.startsWith('+---'))
}

function splitByHorizontalRule(lines: string[]): string[] | null {
  const chunks: string[][] = [[]]
  let fence: FenceState = null
  let foundSeparator = false

  for (const line of lines) {
    const updatedFence = nextFenceState(line, fence)
    if (!fence && !updatedFence && HORIZONTAL_RULE_PATTERN.test(line)) {
      foundSeparator = true
      chunks.push([])
      continue
    }
    fence = updatedFence
    chunks[chunks.length - 1].push(line)
  }

  if (!foundSeparator) return null
  return chunks.map((chunk) => chunk.join('\n').trim()).filter(Boolean)
}

function splitByHeadings(lines: string[]): { preamble: string; sections: string[] } {
  const preambleLines: string[] = []
  const sections: string[][] = []
  let fence: FenceState = null

  for (const line of lines) {
    const updatedFence = nextFenceState(line, fence)
    if (!fence && !updatedFence && SPLIT_HEADING_PATTERN.test(line)) {
      sections.push([line])
      continue
    }
    fence = updatedFence
    if (sections.length === 0) preambleLines.push(line)
    else sections[sections.length - 1].push(line)
  }

  return {
    preamble: preambleLines.join('\n').trim(),
    sections: sections.map((section) => section.join('\n').trim()).filter(Boolean),
  }
}

function indexSlides(slides: Array<Omit<Slide, 'index'>>): Slide[] {
  return slides.map((slide, index) => ({ ...slide, index }))
}

export function parseNoteToSlides(title: string, body: string, meta?: SlideMeta): Slide[] {
  const trimmedTitle = title.trim()
  const displayTitle = trimmedTitle || 'Untitled note'
  const normalizedBody = body.replace(/\r\n/g, '\n')
  const lines = normalizedBody.split('\n')

  const hrChunks = splitByHorizontalRule(lines)
  if (hrChunks !== null) {
    if (hrChunks.length === 0) {
      return [{ index: 0, kind: 'cover', title: displayTitle, markdown: '', meta }]
    }

    const result: Array<Omit<Slide, 'index'>> = []
    const firstStartsWithH1 = hrChunks[0].startsWith('# ')
    if (!firstStartsWithH1 && trimmedTitle) {
      result.push({ kind: 'cover', title: displayTitle, markdown: '', meta })
    }

    hrChunks.forEach((chunk, idx) => {
      const isCoverChunk = idx === 0 && firstStartsWithH1 && isSimpleCoverMarkdown(chunk)
      result.push({
        kind: isCoverChunk ? 'cover' : 'content',
        title: extractSlideTitle(chunk, `Slide ${result.length + 1}`),
        markdown: chunk,
        ...(isCoverChunk && meta ? { meta } : {}),
      })
    })
    return indexSlides(result)
  }

  const { preamble, sections } = splitByHeadings(lines)
  if (sections.length > 0) {
    const firstHeadingMatch = sections[0].match(/^#\s+(.+)$/m)
    const firstSectionIsDuplicateCover =
      !preamble &&
      sections[0].startsWith('# ') &&
      Boolean(firstHeadingMatch) &&
      firstHeadingMatch![1].trim().toLowerCase() === displayTitle.toLowerCase()

    if (firstSectionIsDuplicateCover) {
      const [first, ...rest] = sections
      return indexSlides([
        {
          kind: 'cover',
          title: extractSlideTitle(first, displayTitle),
          markdown: first,
          meta,
        },
        ...rest.map((section, idx) => ({
          kind: 'content' as const,
          title: extractSlideTitle(section, `Slide ${idx + 2}`),
          markdown: section,
        })),
      ])
    }

    return indexSlides([
      { kind: 'cover', title: displayTitle, markdown: preamble, meta },
      ...sections.map((section, idx) => ({
        kind: 'content' as const,
        title: extractSlideTitle(section, `Slide ${idx + 2}`),
        markdown: section,
      })),
    ])
  }

  const trimmedBody = normalizedBody.trim()
  if (!trimmedBody) {
    return [{ index: 0, kind: 'cover', title: displayTitle, markdown: '', meta }]
  }

  return [
    {
      index: 0,
      kind: 'content',
      title: displayTitle,
      markdown: `# ${displayTitle}\n\n${trimmedBody}`,
      meta,
    },
  ]
}

export function parseNotesToDeck(deckTitle: string, entries: SlideNoteInput[]): Slide[] {
  const safeDeckTitle = deckTitle.trim() || 'Presentation'
  if (!entries.length) {
    return [
      {
        index: 0,
        kind: 'cover',
        title: safeDeckTitle,
        markdown: 'No notes to present.',
      },
    ]
  }

  const combined: Array<Omit<Slide, 'index'>> = []
  for (const entry of entries) {
    const noteTitle = entry.title.trim() || 'Untitled note'
    const noteSlides = parseNoteToSlides(entry.title, entry.body, {
      tags: entry.tags,
      status: entry.status,
    })
    for (const slide of noteSlides) {
      combined.push({
        kind: slide.kind,
        title: slide.title,
        markdown: slide.markdown,
        ...(slide.meta ? { meta: slide.meta } : {}),
        noteId: entry.id,
        noteTitle,
      })
    }
  }
  return indexSlides(combined)
}
