import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { registerAndroidBackHandler } from './nativeBridge'
import {
  createEmptySketch,
  createSketchHistory,
  createSketchId,
  eraseAtPoint,
  pushHistory,
  redoHistory,
  undoHistory,
} from './sketch'
import type { SketchBackground, SketchDocument, SketchElement, SketchPoint, SketchTool } from './sketch'
import { exportSketchToPng, renderSketchToContext } from './sketchCanvas'

export type SketchSavePayload = {
  readonly name: string
  readonly dataUrl: string
  readonly sketch: SketchDocument
  readonly editingImageId?: string | null
}

export type SketchModalProps = {
  initialName?: string
  initialSketch?: SketchDocument
  editingImageId?: string | null
  onClose: () => void
  onSave: (payload: SketchSavePayload) => void
}

const TOOLS: ReadonlyArray<{ id: SketchTool; label: string; key: string; title: string }> = [
  { id: 'pen', label: '[pen]', key: '1', title: 'Freehand pen (1)' },
  { id: 'highlighter', label: '[mark]', key: '2', title: 'Highlighter (2)' },
  { id: 'line', label: '[line]', key: '3', title: 'Line (3)' },
  { id: 'arrow', label: '[arrow]', key: '4', title: 'Arrow (4)' },
  { id: 'rect', label: '[rect]', key: '5', title: 'Rectangle (5)' },
  { id: 'text', label: '[text]', key: '6', title: 'Text label (6)' },
  { id: 'eraser', label: '[erase]', key: '7', title: 'Stroke eraser (7)' },
]

const STROKE_WIDTHS: ReadonlyArray<{ id: string; label: string; value: number }> = [
  { id: 's', label: 'S', value: 2 },
  { id: 'm', label: 'M', value: 4 },
  { id: 'l', label: 'L', value: 8 },
]

const BACKGROUNDS: readonly SketchBackground[] = ['theme', 'transparent', 'light', 'dark']

type Swatch = { readonly id: string; readonly label: string; readonly hex: string }

function resolveThemeSwatches(el: HTMLElement | null): {
  swatches: Swatch[]
  themeBg: string
  gridColor: string
  fontFamily: string
} {
  const styles = el && typeof getComputedStyle === 'function' ? getComputedStyle(el) : null
  const get = (name: string, fallback: string) => styles?.getPropertyValue(name).trim() || fallback
  const green = get('--green', '#9be28f')
  const amber = get('--amber', '#e4bb73')
  const red = get('--red', '#e98787')
  const text = get('--text', '#c8d3c0')
  const dim = get('--green-dim', '#5b9b5d')
  const themeBg = get('--panel', '#0d1410')
  const line = get('--line-bright', '#38523f')
  const fontFamily = get('--font-mono', 'ui-monospace, SFMono-Regular, Menlo, monospace')

  return {
    swatches: [
      { id: 'accent', label: 'Accent color', hex: green },
      { id: 'amber', label: 'Amber color', hex: amber },
      { id: 'red', label: 'Red color', hex: red },
      { id: 'dim', label: 'Secondary color', hex: dim },
      { id: 'text', label: 'Text color', hex: text },
      { id: 'white', label: 'White color', hex: '#ffffff' },
      { id: 'ink', label: 'Dark ink color', hex: '#090d0b' },
    ],
    themeBg,
    gridColor: line,
    fontFamily,
  }
}

export default function SketchModal({
  initialName,
  initialSketch,
  editingImageId = null,
  onClose,
  onSave,
}: SketchModalProps) {
  const baseDoc = useMemo(() => {
    if (initialSketch) return initialSketch
    const isPortraitMobile =
      typeof window !== 'undefined' && window.innerWidth <= 720 && window.innerHeight > window.innerWidth
    return isPortraitMobile ? createEmptySketch(600, 760) : createEmptySketch()
  }, [initialSketch])

  const [name, setName] = useState(() => initialName?.trim() || 'sketch')
  const [tool, setTool] = useState<SketchTool>('pen')
  const [strokeWidth, setStrokeWidth] = useState(4)
  const [background, setBackground] = useState<SketchBackground>(baseDoc.background)
  const [grid, setGrid] = useState<boolean>(baseDoc.grid)
  const [history, setHistory] = useState(() => createSketchHistory(baseDoc.elements))
  const [draftElement, setDraftElement] = useState<SketchElement | null>(null)
  const [pendingText, setPendingText] = useState<{ x: number; y: number; value: string } | null>(null)

  const modalRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textInputRef = useRef<HTMLInputElement>(null)
  const erasingRef = useRef<{ active: boolean; before: readonly SketchElement[]; current: readonly SketchElement[] } | null>(null)
  const activePointerIdRef = useRef<number | null>(null)

  const [themeTokens, setThemeTokens] = useState(() => resolveThemeSwatches(null))
  const [color, setColor] = useState<string>('#9be28f')

  useEffect(() => {
    const resolved = resolveThemeSwatches(modalRef.current)
    setThemeTokens(resolved)
    setColor(resolved.swatches[0].hex)
  }, [])

  useEffect(() => {
    if (pendingText) {
      window.setTimeout(() => textInputRef.current?.focus(), 0)
    }
  }, [pendingText])

  useEffect(() => {
    return registerAndroidBackHandler(() => {
      if (pendingText) {
        setPendingText(null)
        return true
      }
      onClose()
      return true
    })
  }, [pendingText, onClose])

  const currentDoc: SketchDocument = useMemo(
    () => ({
      version: 1,
      width: baseDoc.width,
      height: baseDoc.height,
      background,
      grid,
      elements: history.present,
    }),
    [baseDoc.width, baseDoc.height, background, grid, history.present],
  )

  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let ctx: CanvasRenderingContext2D | null = null
    try {
      ctx = canvas.getContext('2d')
    } catch {
      return
    }
    if (!ctx) return
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1
    const targetW = Math.round(currentDoc.width * dpr)
    const targetH = Math.round(currentDoc.height * dpr)
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }
    ctx.save()
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    renderSketchToContext(ctx, currentDoc, {
      themeBg: themeTokens.themeBg,
      gridColor: themeTokens.gridColor,
      fontFamily: themeTokens.fontFamily,
      previewElement: draftElement,
      includeGrid: grid,
    })
    ctx.restore()
  }, [currentDoc, draftElement, grid, themeTokens])

  useEffect(() => {
    drawCanvas()
  }, [drawCanvas])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement

      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (pendingText) {
          setPendingText(null)
        } else {
          onClose()
        }
        return
      }

      if (typing) return

      const mod = event.ctrlKey || event.metaKey
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        event.stopPropagation()
        setHistory((curr) => (event.shiftKey ? redoHistory(curr) : undoHistory(curr)))
        return
      }
      if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault()
        event.stopPropagation()
        setHistory((curr) => redoHistory(curr))
        return
      }
      if (!mod && !event.altKey) {
        const matchedTool = TOOLS.find((item) => item.key === event.key)
        if (matchedTool) {
          event.preventDefault()
          setTool(matchedTool.id)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [onClose, pendingText])

  function getCanvasCoords(event: ReactPointerEvent<HTMLCanvasElement>): SketchPoint {
    const canvas = canvasRef.current
    if (!canvas) return [0, 0]
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) {
      return [Math.round(event.clientX), Math.round(event.clientY)]
    }
    const x = ((event.clientX - rect.left) / rect.width) * currentDoc.width
    const y = ((event.clientY - rect.top) / rect.height) * currentDoc.height
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10]
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0 && event.pointerType === 'mouse') return
    event.preventDefault()
    const [x, y] = getCanvasCoords(event)

    if (tool === 'text') {
      setPendingText({ x, y, value: '' })
      return
    }

    activePointerIdRef.current = event.pointerId
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // jsdom / unsupported pointer capture
    }

    if (tool === 'eraser') {
      const next = eraseAtPoint(history.present, x, y, 14)
      erasingRef.current = { active: true, before: history.present, current: next }
      if (next !== history.present) {
        setHistory((curr) => ({ ...curr, present: next }))
      }
      return
    }

    if (tool === 'pen' || tool === 'highlighter') {
      setDraftElement({
        id: createSketchId(tool),
        type: tool,
        points: [[x, y]],
        color,
        width: strokeWidth,
      })
      return
    }

    setDraftElement({
      id: createSketchId(tool),
      type: tool,
      x1: x,
      y1: y,
      x2: x,
      y2: y,
      color,
      width: strokeWidth,
    })
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (activePointerIdRef.current !== event.pointerId) return
    const [x, y] = getCanvasCoords(event)

    if (erasingRef.current?.active) {
      const next = eraseAtPoint(erasingRef.current.current, x, y, 14)
      if (next !== erasingRef.current.current) {
        erasingRef.current.current = next
        setHistory((curr) => ({ ...curr, present: next }))
      }
      return
    }

    setDraftElement((curr) => {
      if (!curr) return null
      if (curr.type === 'pen' || curr.type === 'highlighter') {
        const last = curr.points[curr.points.length - 1]
        if (last && Math.hypot(x - last[0], y - last[1]) < 1.5) return curr
        return { ...curr, points: [...curr.points, [x, y]] }
      }
      if (curr.type === 'line' || curr.type === 'arrow' || curr.type === 'rect') {
        return { ...curr, x2: x, y2: y }
      }
      return curr
    })
  }

  function finishPointer(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (activePointerIdRef.current !== event.pointerId) return
    activePointerIdRef.current = null
    try {
      event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      // Ignore release failure.
    }

    if (erasingRef.current?.active) {
      const { before, current } = erasingRef.current
      erasingRef.current = null
      if (current !== before) {
        setHistory((curr) => ({
          past: [...curr.past, before],
          present: current,
          future: [],
        }))
      }
      return
    }

    if (draftElement) {
      const committed = draftElement
      setDraftElement(null)
      setHistory((curr) => pushHistory(curr, [...curr.present, committed]))
    }
  }

  function commitPendingText() {
    if (!pendingText) return
    const trimmed = pendingText.value.trim()
    setPendingText(null)
    if (!trimmed) return
    const fontSize = strokeWidth === 2 ? 16 : strokeWidth === 8 ? 28 : 22
    const textEl: SketchElement = {
      id: createSketchId('text'),
      type: 'text',
      x: pendingText.x,
      y: pendingText.y,
      text: trimmed,
      color,
      size: fontSize,
    }
    setHistory((curr) => pushHistory(curr, [...curr.present, textEl]))
  }

  function handleTextKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault()
      commitPendingText()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      setPendingText(null)
    }
  }

  function handleClear() {
    if (!history.present.length) return
    setHistory((curr) => pushHistory(curr, []))
  }

  function cycleBackground() {
    const idx = BACKGROUNDS.indexOf(background)
    setBackground(BACKGROUNDS[(idx + 1) % BACKGROUNDS.length])
  }

  function handleSave() {
    if (!history.present.length) return
    const cleanName = name.trim() || 'sketch'
    const dataUrl = exportSketchToPng(currentDoc, {
      themeBg: themeTokens.themeBg,
      gridColor: themeTokens.gridColor,
      fontFamily: themeTokens.fontFamily,
      scale: 2,
    })
    onSave({
      name: cleanName,
      dataUrl,
      sketch: currentDoc,
      editingImageId,
    })
  }

  return (
    <div
      className="modal-backdrop sketch-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        ref={modalRef}
        className="sketch-modal"
        role="dialog"
        aria-modal="true"
        aria-label={editingImageId ? 'Edit sketch' : 'Draw sketch'}
      >
        <header className="sketch-head">
          <div className="sketch-title-wrap">
            <span className="sketch-eyebrow">{editingImageId ? 'EDIT SKETCH' : 'SKETCHPAD'}</span>
            <input
              className="sketch-name-input"
              aria-label="Sketch name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="sketch"
            />
          </div>
          <div className="sketch-head-actions">
            <button
              type="button"
              className="sketch-btn"
              aria-label="Undo stroke"
              disabled={!history.past.length}
              onClick={() => setHistory((curr) => undoHistory(curr))}
            >
              [undo]
            </button>
            <button
              type="button"
              className="sketch-btn"
              aria-label="Redo stroke"
              disabled={!history.future.length}
              onClick={() => setHistory((curr) => redoHistory(curr))}
            >
              [redo]
            </button>
            <button
              type="button"
              className={`sketch-btn ${grid ? 'active' : ''}`}
              aria-label="Toggle dot grid"
              aria-pressed={grid}
              onClick={() => setGrid((value) => !value)}
            >
              [grid]
            </button>
            <button
              type="button"
              className="sketch-btn"
              aria-label={`Canvas background: ${background}`}
              onClick={cycleBackground}
            >
              {`[bg:${background}]`}
            </button>
            <button
              type="button"
              className="sketch-btn danger"
              aria-label="Clear canvas"
              disabled={!history.present.length}
              onClick={handleClear}
            >
              [clear]
            </button>
          </div>
        </header>

        <div className="sketch-toolbar" role="toolbar" aria-label="Drawing tools">
          <div className="sketch-tools-group">
            {TOOLS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`sketch-tool-btn ${tool === item.id ? 'active' : ''}`}
                aria-label={item.title}
                aria-pressed={tool === item.id}
                onClick={() => setTool(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="sketch-style-group">
            <div className="sketch-swatches" role="group" aria-label="Stroke color">
              {themeTokens.swatches.map((swatch) => (
                <button
                  key={swatch.id}
                  type="button"
                  className={`sketch-swatch ${color === swatch.hex ? 'active' : ''}`}
                  aria-label={swatch.label}
                  aria-pressed={color === swatch.hex}
                  style={{ backgroundColor: swatch.hex }}
                  onClick={() => setColor(swatch.hex)}
                />
              ))}
            </div>

            <div className="sketch-widths" role="group" aria-label="Stroke width">
              {STROKE_WIDTHS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`sketch-width-btn ${strokeWidth === item.value ? 'active' : ''}`}
                  aria-label={`Stroke size ${item.label}`}
                  aria-pressed={strokeWidth === item.value}
                  onClick={() => setStrokeWidth(item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className={`sketch-stage bg-${background}`}>
          <canvas
            ref={canvasRef}
            className={`sketch-canvas tool-${tool}`}
            style={{ aspectRatio: `${currentDoc.width} / ${currentDoc.height}` }}
            aria-label="Drawing canvas"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishPointer}
            onPointerCancel={finishPointer}
          />
          {pendingText && (
            <div
              className="sketch-text-popover"
              style={{
                left: `${Math.min(72, Math.max(4, (pendingText.x / currentDoc.width) * 100))}%`,
                top: `${Math.min(82, Math.max(6, (pendingText.y / currentDoc.height) * 100))}%`,
              }}
            >
              <input
                ref={textInputRef}
                type="text"
                aria-label="Sketch text label"
                value={pendingText.value}
                placeholder="Type label..."
                onChange={(event) => setPendingText((curr) => (curr ? { ...curr, value: event.target.value } : null))}
                onKeyDown={handleTextKeyDown}
              />
              <button type="button" className="sketch-btn active" onClick={commitPendingText}>[add]</button>
              <button type="button" className="sketch-btn" onClick={() => setPendingText(null)}>[x]</button>
            </div>
          )}
        </div>

        <footer className="sketch-foot">
          <span className="sketch-status">
            {`${history.present.length} stroke${history.present.length === 1 ? '' : 's'} · ${currentDoc.width}×${currentDoc.height}`}
          </span>
          <div className="sketch-foot-actions">
            <button type="button" className="modal-cancel sketch-action-btn" onClick={onClose}>
              [cancel]
            </button>
            <button
              type="button"
              className="modal-confirm rename-submit sketch-action-btn"
              disabled={!history.present.length}
              onClick={handleSave}
            >
              {editingImageId ? '[update sketch]' : '[insert sketch]'}
            </button>
          </div>
        </footer>
      </section>
    </div>
  )
}
