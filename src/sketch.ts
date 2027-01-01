export type SketchTool = 'pen' | 'highlighter' | 'line' | 'arrow' | 'rect' | 'text' | 'eraser'

export type SketchBackground = 'theme' | 'transparent' | 'light' | 'dark'

export type SketchPoint = readonly [number, number]

export type SketchFreehandElement = {
  readonly id: string
  readonly type: 'pen' | 'highlighter'
  readonly points: readonly SketchPoint[]
  readonly color: string
  readonly width: number
}

export type SketchShapeElement = {
  readonly id: string
  readonly type: 'line' | 'arrow' | 'rect'
  readonly x1: number
  readonly y1: number
  readonly x2: number
  readonly y2: number
  readonly color: string
  readonly width: number
}

export type SketchTextElement = {
  readonly id: string
  readonly type: 'text'
  readonly x: number
  readonly y: number
  readonly text: string
  readonly color: string
  readonly size: number
}

export type SketchElement = SketchFreehandElement | SketchShapeElement | SketchTextElement

export type SketchDocument = {
  readonly version: 1
  readonly width: number
  readonly height: number
  readonly background: SketchBackground
  readonly grid: boolean
  readonly elements: readonly SketchElement[]
}

export type SketchHistory = {
  readonly past: readonly (readonly SketchElement[])[]
  readonly present: readonly SketchElement[]
  readonly future: readonly (readonly SketchElement[])[]
}

export const DEFAULT_SKETCH_WIDTH = 960
export const DEFAULT_SKETCH_HEIGHT = 600
const MAX_HISTORY_STEPS = 60

export function createSketchId(prefix = 'el'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

export function createEmptySketch(
  width = DEFAULT_SKETCH_WIDTH,
  height = DEFAULT_SKETCH_HEIGHT,
): SketchDocument {
  return {
    version: 1,
    width,
    height,
    background: 'theme',
    grid: true,
    elements: [],
  }
}

export function createSketchHistory(elements: readonly SketchElement[] = []): SketchHistory {
  return {
    past: [],
    present: [...elements],
    future: [],
  }
}

export function pushHistory(
  history: SketchHistory,
  nextElements: readonly SketchElement[],
): SketchHistory {
  const nextPast = [...history.past, history.present].slice(-MAX_HISTORY_STEPS)
  return {
    past: nextPast,
    present: [...nextElements],
    future: [],
  }
}

export function undoHistory(history: SketchHistory): SketchHistory {
  if (!history.past.length) return history
  const previous = history.past[history.past.length - 1]
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future].slice(0, MAX_HISTORY_STEPS),
  }
}

export function redoHistory(history: SketchHistory): SketchHistory {
  if (!history.future.length) return history
  const [next, ...rest] = history.future
  return {
    past: [...history.past, history.present].slice(-MAX_HISTORY_STEPS),
    present: next,
    future: rest,
  }
}

function pointToSegmentDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1
  const dy = y2 - y1
  const lenSq = dx * dx + dy * dy
  if (lenSq <= 0.0001) return Math.hypot(px - x1, py - y1)
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq))
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
}

export function hitTestSketchElement(
  element: SketchElement,
  x: number,
  y: number,
  tolerance = 10,
): boolean {
  if (element.type === 'pen' || element.type === 'highlighter') {
    const pts = element.points
    if (!pts.length) return false
    const threshold = tolerance + element.width * 0.65
    if (pts.length === 1) {
      return Math.hypot(x - pts[0][0], y - pts[0][1]) <= threshold
    }
    for (let i = 1; i < pts.length; i++) {
      if (pointToSegmentDistance(x, y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= threshold) {
        return true
      }
    }
    return false
  }

  if (element.type === 'line' || element.type === 'arrow') {
    const threshold = tolerance + element.width * 0.65
    return pointToSegmentDistance(x, y, element.x1, element.y1, element.x2, element.y2) <= threshold
  }

  if (element.type === 'rect') {
    const minX = Math.min(element.x1, element.x2)
    const maxX = Math.max(element.x1, element.x2)
    const minY = Math.min(element.y1, element.y2)
    const maxY = Math.max(element.y1, element.y2)
    const threshold = tolerance + element.width * 0.65
    return (
      pointToSegmentDistance(x, y, minX, minY, maxX, minY) <= threshold
      || pointToSegmentDistance(x, y, maxX, minY, maxX, maxY) <= threshold
      || pointToSegmentDistance(x, y, maxX, maxY, minX, maxY) <= threshold
      || pointToSegmentDistance(x, y, minX, maxY, minX, minY) <= threshold
    )
  }

  if (element.type !== 'text') return false

  // Text element bounding box (baseline y)
  const approxWidth = Math.max(24, element.text.length * element.size * 0.64)
  const top = element.y - element.size * 1.05
  const bottom = element.y + element.size * 0.25
  return (
    x >= element.x - tolerance
    && x <= element.x + approxWidth + tolerance
    && y >= top - tolerance
    && y <= bottom + tolerance
  )
}

export function eraseAtPoint(
  elements: readonly SketchElement[],
  x: number,
  y: number,
  tolerance = 12,
): readonly SketchElement[] {
  const remaining = elements.filter((el) => !hitTestSketchElement(el, x, y, tolerance))
  return remaining.length === elements.length ? elements : remaining
}

function isFiniteNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isSafeColor(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 40
}

function sanitizeElement(raw: unknown): SketchElement | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const el = raw as Record<string, unknown>
  if (typeof el.id !== 'string' || !el.id.trim() || !isSafeColor(el.color)) return null

  if (el.type === 'pen' || el.type === 'highlighter') {
    if (!Array.isArray(el.points) || !isFiniteNum(el.width) || el.width <= 0) return null
    const points: SketchPoint[] = []
    for (const pt of el.points) {
      if (!Array.isArray(pt) || pt.length !== 2 || !isFiniteNum(pt[0]) || !isFiniteNum(pt[1])) return null
      points.push([pt[0], pt[1]])
    }
    if (!points.length) return null
    return { id: el.id, type: el.type, points, color: el.color, width: Math.min(48, el.width) }
  }

  if (el.type === 'line' || el.type === 'arrow' || el.type === 'rect') {
    if (
      !isFiniteNum(el.x1) || !isFiniteNum(el.y1) || !isFiniteNum(el.x2) || !isFiniteNum(el.y2)
      || !isFiniteNum(el.width) || el.width <= 0
    ) {
      return null
    }
    return {
      id: el.id,
      type: el.type,
      x1: el.x1,
      y1: el.y1,
      x2: el.x2,
      y2: el.y2,
      color: el.color,
      width: Math.min(48, el.width),
    }
  }

  if (el.type === 'text') {
    if (!isFiniteNum(el.x) || !isFiniteNum(el.y) || typeof el.text !== 'string' || !el.text.trim() || !isFiniteNum(el.size) || el.size <= 0) {
      return null
    }
    return {
      id: el.id,
      type: 'text',
      x: el.x,
      y: el.y,
      text: el.text.slice(0, 300),
      color: el.color,
      size: Math.min(96, Math.max(8, el.size)),
    }
  }

  return null
}

const VALID_BACKGROUNDS: readonly SketchBackground[] = ['theme', 'transparent', 'light', 'dark']

export function sanitizeSketchDocument(value: unknown): SketchDocument | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const doc = value as Record<string, unknown>
  if (doc.version !== 1) return undefined
  if (!isFiniteNum(doc.width) || doc.width < 100 || doc.width > 4096) return undefined
  if (!isFiniteNum(doc.height) || doc.height < 100 || doc.height > 4096) return undefined
  if (!Array.isArray(doc.elements)) return undefined

  const background: SketchBackground =
    typeof doc.background === 'string' && (VALID_BACKGROUNDS as readonly string[]).includes(doc.background)
      ? (doc.background as SketchBackground)
      : 'theme'
  const elements: SketchElement[] = []
  for (const item of doc.elements) {
    const clean = sanitizeElement(item)
    if (clean) elements.push(clean)
  }

  return {
    version: 1,
    width: Math.round(doc.width),
    height: Math.round(doc.height),
    background,
    grid: Boolean(doc.grid),
    elements,
  }
}
