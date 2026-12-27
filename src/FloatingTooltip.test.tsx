// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import FloatingTooltip from './FloatingTooltip'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('FloatingTooltip', () => {
  it('renders a fixed tooltip clamped inside the viewport and dismisses on leave or click', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 320 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 600 })

    const { container } = render(
      <div>
        <button data-tooltip="Create folder (Shift+D / a)">[dir]</button>
        <FloatingTooltip />
      </div>,
    )

    const button = container.querySelector('button')!
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      bottom: 120,
      left: 280,
      right: 315,
      width: 35,
      height: 20,
      x: 280,
      y: 100,
      toJSON: () => ({}),
    })

    fireEvent.mouseOver(button)
    const tip = document.querySelector<HTMLElement>('.floating-tooltip')
    expect(tip).toBeTruthy()
    expect(tip?.textContent).toBe('Create folder (Shift+D / a)')

    // Clamped so it never overflows left (< 8) or right (> innerWidth - 8)
    const left = Number.parseFloat(tip!.style.left)
    expect(left).toBeGreaterThanOrEqual(8)
    expect(left).toBeLessThanOrEqual(320 - 8)

    fireEvent.pointerDown(button)
    expect(document.querySelector('.floating-tooltip')).toBeNull()

    fireEvent.mouseOver(button)
    expect(document.querySelector('.floating-tooltip')).toBeTruthy()
    fireEvent.mouseOut(button)
    expect(document.querySelector('.floating-tooltip')).toBeNull()
  })

  it('flips tooltip above trigger when near the bottom of the viewport', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 400 })

    const { container } = render(
      <div>
        <button data-tooltip="Release notes (Shift+R)">[releases]</button>
        <FloatingTooltip />
      </div>,
    )

    const button = container.querySelector('button')!
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue({
      top: 375,
      bottom: 395,
      left: 20,
      right: 100,
      width: 80,
      height: 20,
      x: 20,
      y: 375,
      toJSON: () => ({}),
    })

    fireEvent.mouseOver(button)
    const tip = document.querySelector<HTMLElement>('.floating-tooltip')!
    expect(tip).toBeTruthy()
    const top = Number.parseFloat(tip.style.top)
    expect(top).toBeLessThan(375)
  })

  it('suppresses floating tooltips after touch input while preserving keyboard focus tooltips', () => {
    const { container } = render(
      <div>
        <button data-tooltip="New note (Shift+N)">[new]</button>
        <FloatingTooltip />
      </div>,
    )

    const button = container.querySelector('button')!
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue({
      top: 40,
      bottom: 64,
      left: 20,
      right: 80,
      width: 60,
      height: 24,
      x: 20,
      y: 40,
      toJSON: () => ({}),
    })

    // Touch pointerdown suppresses hover/focus tooltips
    fireEvent.pointerDown(button, { pointerType: 'touch' })
    fireEvent.mouseOver(button)
    fireEvent.focusIn(button)
    expect(document.querySelector('.floating-tooltip')).toBeNull()

    // Keyboard interaction re-enables focus tooltips
    fireEvent.keyDown(document, { key: 'Tab' })
    fireEvent.focusIn(button)
    expect(document.querySelector('.floating-tooltip')?.textContent).toBe('New note (Shift+N)')
  })
})
