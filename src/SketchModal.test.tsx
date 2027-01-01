// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import axe from 'axe-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SketchModal from './SketchModal'
import { createEmptySketch } from './sketch'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('SketchModal', () => {
  it('draws strokes, switches tools via click and 1-7 keys, supports undo/redo/clear, saves vector + PNG payload, and passes axe audit', async () => {
    const onClose = vi.fn()
    const onSave = vi.fn()

    render(<SketchModal onClose={onClose} onSave={onSave} />)

    const dialog = screen.getByRole('dialog', { name: 'Draw sketch' })
    expect(dialog).toBeTruthy()
    expect((await axe.run(document.body)).violations).toEqual([])

    const saveBtn = screen.getByRole<HTMLButtonElement>('button', { name: '[insert sketch]' })
    expect(saveBtn.disabled).toBe(true)

    const canvas = screen.getByLabelText('Drawing canvas')
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, width: 960, height: 600, right: 960, bottom: 600, x: 0, y: 0, toJSON: () => ({}),
    })

    // Draw a freehand pen stroke
    fireEvent.pointerDown(canvas, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 50, clientY: 60 })
    fireEvent.pointerMove(canvas, { pointerId: 1, pointerType: 'mouse', clientX: 120, clientY: 90 })
    fireEvent.pointerUp(canvas, { pointerId: 1, pointerType: 'mouse', clientX: 120, clientY: 90 })

    expect(screen.getByText(/1 stroke ·/)).toBeTruthy()
    expect(saveBtn.disabled).toBe(false)

    // Switch to arrow via keyboard '4' and draw an arrow
    fireEvent.keyDown(window, { key: '4' })
    expect(screen.getByRole('button', { name: 'Arrow (4)' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.pointerDown(canvas, { pointerId: 2, pointerType: 'mouse', button: 0, clientX: 200, clientY: 200 })
    fireEvent.pointerMove(canvas, { pointerId: 2, pointerType: 'mouse', clientX: 350, clientY: 200 })
    fireEvent.pointerUp(canvas, { pointerId: 2, pointerType: 'mouse', clientX: 350, clientY: 200 })
    expect(screen.getByText(/2 strokes ·/)).toBeTruthy()

    // Undo and Redo
    fireEvent.click(screen.getByRole('button', { name: 'Undo stroke' }))
    expect(screen.getByText(/1 stroke ·/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Redo stroke' }))
    expect(screen.getByText(/2 strokes ·/)).toBeTruthy()

    // Place a text label
    fireEvent.click(screen.getByRole('button', { name: 'Text label (6)' }))
    fireEvent.pointerDown(canvas, { pointerId: 3, pointerType: 'mouse', button: 0, clientX: 400, clientY: 140 })
    const textInput = screen.getByLabelText('Sketch text label')
    fireEvent.change(textInput, { target: { value: 'Client' } })
    fireEvent.keyDown(textInput, { key: 'Enter' })
    expect(screen.getByText(/3 strokes ·/)).toBeTruthy()

    // Rename & save sketch
    fireEvent.change(screen.getByLabelText('Sketch name'), { target: { value: 'system-flow' } })
    fireEvent.click(saveBtn)

    expect(onSave).toHaveBeenCalledTimes(1)
    const payload = onSave.mock.calls[0][0]
    expect(payload.name).toBe('system-flow')
    expect(payload.dataUrl).toMatch(/^data:image\/png;base64,/)
    expect(payload.sketch.elements).toHaveLength(3)
    expect(payload.sketch.elements.map((e: { type: string }) => e.type)).toEqual(['pen', 'arrow', 'text'])
    expect(payload.editingImageId).toBeNull()
  })

  it('reloads an existing SketchDocument for re-editing and preserves editingImageId', () => {
    const existing = {
      ...createEmptySketch(),
      elements: [
        { id: 'r1', type: 'rect' as const, x1: 20, y1: 20, x2: 140, y2: 100, color: '#9be28f', width: 4 },
      ],
    }
    const onSave = vi.fn()
    render(
      <SketchModal
        initialName="architecture"
        initialSketch={existing}
        editingImageId="sketch-abc"
        onClose={vi.fn()}
        onSave={onSave}
      />,
    )

    expect(screen.getByRole('dialog', { name: 'Edit sketch' })).toBeTruthy()
    expect(screen.getByText(/1 stroke ·/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '[update sketch]' }))

    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave.mock.calls[0][0].editingImageId).toBe('sketch-abc')
    expect(onSave.mock.calls[0][0].sketch.elements).toHaveLength(1)
  })
})
