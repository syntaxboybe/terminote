// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import CustomCaret from './CustomCaret'

afterEach(() => {
  cleanup()
})

describe('CustomCaret terminal prompt + block cursor', () => {
  it('renders blinking block cursor globally and fixed left ❯ prompt on editor/title/modal inputs', () => {
    const { container } = render(
      <div>
        <input type="text" className="title-input" aria-label="Title" defaultValue="Hello" />
        <textarea className="body-input" aria-label="Body" defaultValue="Line 1\nLine 2" />
        <input type="text" className="rename-input" aria-label="Folder" defaultValue="Work" />
        <input type="text" aria-label="Search" defaultValue="query" />
        <input type="number" aria-label="Radius" defaultValue="4" />
        <CustomCaret />
      </div>,
    )

    const title = container.querySelector<HTMLInputElement>('.title-input')!
    const body = container.querySelector<HTMLTextAreaElement>('.body-input')!
    const rename = container.querySelector<HTMLInputElement>('.rename-input')!
    const search = container.querySelector<HTMLInputElement>('input[aria-label="Search"]')!
    const numberInput = container.querySelector<HTMLInputElement>('input[type="number"]')!

    expect(container.querySelector('.custom-caret-block')).toBeNull()
    expect(container.querySelector('.custom-caret-prompt')).toBeNull()

    // Title input: renders both fixed left ❯ prompt and blinking block cursor
    title.focus()
    title.setSelectionRange(5, 5)
    fireEvent.focusIn(title)
    const block = container.querySelector<HTMLElement>('.custom-caret-block')
    const prompt = container.querySelector<HTMLElement>('.custom-caret-prompt')
    expect(block).toBeTruthy()
    expect(prompt).toBeTruthy()
    expect(prompt?.querySelector('svg')).toBeTruthy()
    expect(parseFloat(prompt!.style.left)).toBeLessThan(parseFloat(block!.style.left))
    expect(title.getAttribute('data-custom-caret')).toBe('active')

    // Range selection hides both and restores native selection
    title.setSelectionRange(0, 3)
    fireEvent.keyUp(title)
    expect(container.querySelector('.custom-caret-block')).toBeNull()
    expect(container.querySelector('.custom-caret-prompt')).toBeNull()
    expect(title.getAttribute('data-custom-caret')).toBeNull()

    // Body textarea: renders both fixed left ❯ prompt and block cursor
    body.focus()
    body.setSelectionRange(4, 4)
    fireEvent.focusIn(body)
    expect(container.querySelector('.custom-caret-block')).toBeTruthy()
    expect(container.querySelector('.custom-caret-prompt')).toBeTruthy()
    expect(body.getAttribute('data-custom-caret')).toBe('active')

    // Modal rename input: renders both prompt (inside left padding) and block cursor
    rename.focus()
    rename.setSelectionRange(4, 4)
    fireEvent.focusIn(rename)
    expect(container.querySelector('.custom-caret-block')).toBeTruthy()
    expect(container.querySelector('.custom-caret-prompt')).toBeTruthy()

    // Generic input (e.g. search with its own prefix): renders block cursor only, no overlapping prompt
    search.focus()
    search.setSelectionRange(2, 2)
    fireEvent.focusIn(search)
    expect(container.querySelector('.custom-caret-block')).toBeTruthy()
    expect(container.querySelector('.custom-caret-prompt')).toBeNull()

    // Number input keeps native caret untouched
    numberInput.focus()
    fireEvent.focusIn(numberInput)
    expect(container.querySelector('.custom-caret-block')).toBeNull()
    expect(container.querySelector('.custom-caret-prompt')).toBeNull()
    expect(numberInput.getAttribute('data-custom-caret')).toBeNull()
  })
})
