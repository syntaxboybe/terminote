export type OcrLine = {
  readonly text: string
  readonly height?: number
}

export type OcrBlock = {
  readonly lines: readonly OcrLine[]
}

const UNCHECKED_RE = /^(?:[-*•◦▪–—]\s*)?(?:☐|□|\[\s*\]|\(\s*\))\s+(.+)$/
const CHECKED_RE = /^(?:[-*•◦▪–—]\s*)?(?:☑|☒|✓|✔|\[[xX]\])\s+(.+)$/
const BULLET_RE = /^(?:[•◦▪–—*-])\s+(.+)$/
const NUMBERED_RE = /^(\d{1,3})[.)]\s+(.+)$/

function normalizeSpaces(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim()
}

function classifyLine(rawText: string): { kind: 'list' | 'text'; formatted: string } {
  const text = normalizeSpaces(rawText)
  if (!text) return { kind: 'text', formatted: '' }

  const checked = text.match(CHECKED_RE)
  if (checked) return { kind: 'list', formatted: `- [x] ${checked[1].trim()}` }

  const unchecked = text.match(UNCHECKED_RE)
  if (unchecked) return { kind: 'list', formatted: `- [ ] ${unchecked[1].trim()}` }

  const numbered = text.match(NUMBERED_RE)
  if (numbered) return { kind: 'list', formatted: `${numbered[1]}. ${numbered[2].trim()}` }

  const bullet = text.match(BULLET_RE)
  if (bullet) return { kind: 'list', formatted: `- ${bullet[1].trim()}` }

  return { kind: 'text', formatted: text }
}

function computeMedianHeight(blocks: readonly OcrBlock[]): number {
  const heights: number[] = []
  for (const block of blocks) {
    for (const line of block.lines) {
      if (
        normalizeSpaces(line.text) &&
        typeof line.height === 'number' &&
        Number.isFinite(line.height) &&
        line.height > 0
      ) {
        heights.push(line.height)
      }
    }
  }
  if (heights.length < 2) return 0
  heights.sort((a, b) => a - b)
  return heights[Math.floor((heights.length - 1) / 2)]
}

function appendWrappedText(prev: string, next: string): string {
  if (/[a-zA-Z0-9]-$/.test(prev) && /^[a-zA-Z]/.test(next)) {
    return `${prev.slice(0, -1)}${next}`
  }
  return `${prev} ${next}`
}

export function formatOcrBlocksToMarkdown(blocks: readonly OcrBlock[]): string {
  const medianHeight = computeMedianHeight(blocks)
  const paragraphs: string[] = []
  let hasH1 = false

  for (const block of blocks) {
    const nonEmptyLines = block.lines
      .map((line) => ({ text: normalizeSpaces(line.text), height: line.height }))
      .filter((line) => line.text.length > 0)

    if (nonEmptyLines.length === 0) continue

    if (
      nonEmptyLines.length === 1 &&
      medianHeight > 0 &&
      typeof nonEmptyLines[0].height === 'number' &&
      nonEmptyLines[0].height >= medianHeight * 1.38 &&
      nonEmptyLines[0].text.length <= 90 &&
      classifyLine(nonEmptyLines[0].text).kind === 'text'
    ) {
      const prefix = hasH1 ? '##' : '#'
      hasH1 = true
      paragraphs.push(`${prefix} ${nonEmptyLines[0].text}`)
      continue
    }

    const outLines: string[] = []
    for (const line of nonEmptyLines) {
      const classified = classifyLine(line.text)
      if (!classified.formatted) continue
      if (classified.kind === 'list') {
        outLines.push(classified.formatted)
      } else if (outLines.length > 0) {
        outLines[outLines.length - 1] = appendWrappedText(outLines[outLines.length - 1], classified.formatted)
      } else {
        outLines.push(classified.formatted)
      }
    }
    if (outLines.length > 0) {
      paragraphs.push(outLines.join('\n'))
    }
  }

  return paragraphs.join('\n\n').trim()
}

export function cleanVisionAiMarkdown(raw: string): string {
  const normalized = raw.replace(/\r\n/g, '\n').trim()
  if (!normalized) return ''
  const lines = normalized.split('\n')
  if (
    lines.length >= 2 &&
    /^```(?:markdown|md)?\s*$/i.test(lines[0].trim()) &&
    /^```\s*$/.test(lines[lines.length - 1].trim())
  ) {
    return lines.slice(1, -1).join('\n').trim()
  }
  return normalized
}
