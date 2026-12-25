// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import CustomCaret from './CustomCaret'

afterEach(() => {
  cleanup()
})

describe('CustomCaret global chevron cursor', () => {
  it('renders custom chevron caret on focused text inputs and textareas, and hides on blur or range selection', () => {
    const { container } = render(
      <div>
        <input type="text" aria-label="Title" defaultValue="Hello" />
        <textarea aria-label="Body" defaultValue="Line 1\nLine 2" />
        <input type="number" aria-label="Radius" defaultValue="4" />
        <CustomCaret />
      </div>,
    )

    const title = container.querySelector<HTMLInputElement>('input[type="text"]')!
    const body = container.querySelector<HTMLTextAreaElement>('textarea')!
    const numberInput = container.querySelector<HTMLInputElement>('input[type="number"]')!

    // Hidden initially when nothing is focused
    expect(container.querySelector('.custom-caret')).toBeNull()

    // Focusing text input activates custom chevron caret & marks element for transparent native caret
    title.focus()
    title.setSelectionRange(2, 2)
    fireEvent.focusIn(title)
    expect(container.querySelector('.custom-caret')).toBeTruthy()
    expect(container.querySelector('.custom-caret svg')).toBeTruthy()
    expect(title.getAttribute('data-custom-caret')).toBe('active')

    // Range selection hides custom caret and removes transparent native caret attribute
    title.setSelectionRange(0, 3)
    fireEvent.keyUp(title)
    expect(container.querySelector('.custom-caret')).toBeNull()
    expect(title.getAttribute('data-custom-caret')).toBeNull()

    // Focusing textarea activates custom caret there
    body.focus()
    body.setSelectionRange(4, 4)
    fireEvent.focusIn(body)
    expect(container.querySelector('.custom-caret')).toBeTruthy()
    expect(body.getAttribute('data-custom-caret')).toBe('active')

    // Focusing number input does NOT hijack caret (keeps native numeric caret)
    numberInput.focus()
    fireEvent.focusIn(numberInput)
    expect(container.querySelector('.custom-caret')).toBeNull()
    expect(numberInput.getAttribute('data-custom-caret')).toBeNull()
    expect(body.getAttribute('data-custom-caret')).toBeNull()
  })
})
