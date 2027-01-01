import type { SketchBackground, SketchDocument, SketchElement } from './sketch'

const FALLBACK_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='

export type SketchRenderOptions = {
  readonly themeBg: string
  readonly gridColor: string
  readonly fontFamily: string
  readonly previewElement?: SketchElement | null
  readonly includeGrid?: boolean
}

export function resolveCanvasBackground(bg: SketchBackground, themeBg: string): string | null {
  switch (bg) {
    case 'transparent': return null
    case 'light': return '#f8f9fa'
    case 'dark': return '#090d0b'
    case 'theme':
    default:
      return themeBg || '#0d1410'
  }
}

function drawElement(ctx: CanvasRenderingContext2D, element: SketchElement, fontFamily: string): void {
  ctx.save()
  ctx.strokeStyle = element.color
  ctx.fillStyle = element.color
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  if (element.type === 'pen' || element.type === 'highlighter') {
    const pts = element.points
    if (!pts.length) {
      ctx.restore()
      return
    }
    const isMarker = element.type === 'highlighter'
    ctx.globalAlpha = isMarker ? 0.34 : 1
    ctx.lineWidth = isMarker ? element.width * 3.4 : element.width

    ctx.beginPath()
    if (pts.length === 1) {
      ctx.arc(pts[0][0], pts[0][1], ctx.lineWidth * 0.5, 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.moveTo(pts[0][0], pts[0][1])
      for (let i = 1; i < pts.length - 1; i++) {
        const midX = (pts[i][0] + pts[i + 1][0]) * 0.5
        const midY = (pts[i][1] + pts[i + 1][1]) * 0.5
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], midX, midY)
      }
      const last = pts[pts.length - 1]
      ctx.lineTo(last[0], last[1])
      ctx.stroke()
    }
    ctx.restore()
    return
  }

  if (element.type === 'line') {
    ctx.lineWidth = element.width
    ctx.beginPath()
    ctx.moveTo(element.x1, element.y1)
    ctx.lineTo(element.x2, element.y2)
    ctx.stroke()
    ctx.restore()
    return
  }

  if (element.type === 'arrow') {
    ctx.lineWidth = element.width
    ctx.beginPath()
    ctx.moveTo(element.x1, element.y1)
    ctx.lineTo(element.x2, element.y2)
    ctx.stroke()

    const angle = Math.atan2(element.y2 - element.y1, element.x2 - element.x1)
    const headLen = Math.max(12, element.width * 3.8)
    const spread = Math.PI / 6
    ctx.beginPath()
    ctx.moveTo(element.x2, element.y2)
    ctx.lineTo(element.x2 - headLen * Math.cos(angle - spread), element.y2 - headLen * Math.sin(angle - spread))
    ctx.moveTo(element.x2, element.y2)
    ctx.lineTo(element.x2 - headLen * Math.cos(angle + spread), element.y2 - headLen * Math.sin(angle + spread))
    ctx.stroke()
    ctx.restore()
    return
  }

  if (element.type === 'rect') {
    ctx.lineWidth = element.width
    ctx.lineJoin = 'miter'
    const x = Math.min(element.x1, element.x2)
    const y = Math.min(element.y1, element.y2)
    const w = Math.abs(element.x2 - element.x1)
    const h = Math.abs(element.y2 - element.y1)
    ctx.strokeRect(x, y, w, h)
    ctx.restore()
    return
  }

  if (element.type === 'text') {
    ctx.font = `600 ${element.size}px ${fontFamily}`
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(element.text, element.x, element.y)
  }
  ctx.restore()
}

export function renderSketchToContext(
  ctx: CanvasRenderingContext2D,
  doc: SketchDocument,
  options: SketchRenderOptions,
): void {
  const { width, height, background, grid, elements } = doc
  ctx.clearRect(0, 0, width, height)

  const bgFill = resolveCanvasBackground(background, options.themeBg)
  if (bgFill) {
    ctx.fillStyle = bgFill
    ctx.fillRect(0, 0, width, height)
  }

  if (grid && (options.includeGrid ?? true)) {
    const step = 24
    ctx.save()
    ctx.fillStyle = background === 'light' ? 'rgba(30, 41, 59, 0.22)' : options.gridColor
    for (let y = step; y < height; y += step) {
      for (let x = step; x < width; x += step) {
        ctx.fillRect(x - 0.75, y - 0.75, 1.5, 1.5)
      }
    }
    ctx.restore()
  }

  for (const el of elements) {
    drawElement(ctx, el, options.fontFamily)
  }
  if (options.previewElement) {
    drawElement(ctx, options.previewElement, options.fontFamily)
  }
}

export function exportSketchToPng(
  doc: SketchDocument,
  options: SketchRenderOptions & { readonly scale?: number },
): string {
  if (typeof document === 'undefined') return FALLBACK_PNG_DATA_URL
  const scale = options.scale ?? 2
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(doc.width * scale)
  canvas.height = Math.round(doc.height * scale)

  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) return FALLBACK_PNG_DATA_URL
    ctx.scale(scale, scale)
    renderSketchToContext(ctx, doc, {
      ...options,
      includeGrid: doc.grid && doc.background !== 'transparent',
    })
    const url = canvas.toDataURL('image/png')
    return url.startsWith('data:image/png;base64,') ? url : FALLBACK_PNG_DATA_URL
  } catch {
    return FALLBACK_PNG_DATA_URL
  }
}
