import { describe, expect, it } from 'vitest'
import {
  createEmptySketch,
  createSketchHistory,
  eraseAtPoint,
  hitTestSketchElement,
  pushHistory,
  redoHistory,
  sanitizeSketchDocument,
  undoHistory,
} from './sketch'
import type { SketchElement } from './sketch'

describe('sketch vector model & history', () => {
  it('supports immutable undo and redo history transitions', () => {
    const line: SketchElement = { id: 'l1', type: 'line', x1: 0, y1: 0, x2: 100, y2: 100, color: '#9be28f', width: 4 }
    const rect: SketchElement = { id: 'r1', type: 'rect', x1: 10, y1: 10, x2: 80, y2: 60, color: '#e4bb73', width: 3 }

    const h0 = createSketchHistory()
    const h1 = pushHistory(h0, [line])
    const h2 = pushHistory(h1, [line, rect])

    expect(h0.present).toEqual([])
    expect(h2.present).toHaveLength(2)

    const undone = undoHistory(h2)
    expect(undone.present).toEqual([line])
    expect(undone.future).toHaveLength(1)

    const redone = redoHistory(undone)
    expect(redone.present).toEqual([line, rect])
    expect(redone.future).toHaveLength(0)

    // Pushing after undo clears redo branch
    const branched = pushHistory(undone, [rect])
    expect(branched.present).toEqual([rect])
    expect(branched.future).toEqual([])
  })

  it('hit-tests freehand strokes, shapes, and text accurately for vector erasing', () => {
    const pen: SketchElement = {
      id: 'p1',
      type: 'pen',
      points: [[10, 10], [50, 10], [90, 50]],
      color: '#9be28f',
      width: 4,
    }
    const arrow: SketchElement = { id: 'a1', type: 'arrow', x1: 100, y1: 100, x2: 200, y2: 100, color: '#e4bb73', width: 4 }
    const rect: SketchElement = { id: 'r1', type: 'rect', x1: 20, y1: 140, x2: 120, y2: 200, color: '#e98787', width: 2 }
    const label: SketchElement = { id: 't1', type: 'text', x: 220, y: 80, text: 'API Gateway', color: '#ffffff', size: 18 }

    expect(hitTestSketchElement(pen, 30, 12)).toBe(true)
    expect(hitTestSketchElement(pen, 30, 80)).toBe(false)

    expect(hitTestSketchElement(arrow, 150, 103)).toBe(true)
    expect(hitTestSketchElement(arrow, 150, 140)).toBe(false)

    // Rect hits on border, not empty interior far from edges
    expect(hitTestSketchElement(rect, 70, 141)).toBe(true)
    expect(hitTestSketchElement(rect, 70, 170, 5)).toBe(false)

    expect(hitTestSketchElement(label, 240, 74)).toBe(true)
    expect(hitTestSketchElement(label, 10, 10)).toBe(false)

    const all = [pen, arrow, rect, label]
    const afterErase = eraseAtPoint(all, 150, 102)
    expect(afterErase.map((el) => el.id)).toEqual(['p1', 'r1', 't1'])
  })

  it('sanitizes valid SketchDocuments and rejects malformed payloads', () => {
    const empty = createEmptySketch()
    expect(sanitizeSketchDocument(empty)).toEqual(empty)
    expect(sanitizeSketchDocument(null)).toBeUndefined()
    expect(sanitizeSketchDocument({ version: 2, width: 960, height: 600, elements: [] })).toBeUndefined()

    const mixed = sanitizeSketchDocument({
      version: 1,
      width: 800,
      height: 500,
      background: 'dark',
      grid: false,
      elements: [
        { id: 'ok', type: 'line', x1: 1, y1: 2, x2: 3, y2: 4, color: '#fff', width: 2 },
        { id: 'bad', type: 'pen', points: [], color: '#fff', width: 2 },
        { id: 'bad2', type: 'unknown' },
      ],
    })
    expect(mixed?.elements).toHaveLength(1)
    expect(mixed?.elements[0].id).toBe('ok')
  })
})
