// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import axe from 'axe-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StoredImage } from './noteImages'
import SlideDeck from './SlideDeck'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const SAMPLE_BODY = [
  '## Architecture',
  '- Pure parser',
  '- Reuses markdown renderer',
  '',
  '```ts',
  'const slides = parseNoteToSlides(title, body)',
  '```',
  '',
  '## Data & Media',
  '![diagram](terminote-img://img-1)',
  '+----+--------+',
  '| ID | Name   |',
  '+----+--------+',
  '| 01 | Alpha  |',
  '+----+--------+',
].join('\n')

const SAMPLE_IMAGES: Record<string, StoredImage> = {
  'img-1': {
    id: 'img-1',
    name: 'diagram.png',
    mimeType: 'image/png',
    dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2m8AAAAASUVORK5CYII=',
    size: 68,
    createdAt: 1,
  },
}

describe('SlideDeck presentation overlay', () => {
  it('renders cover and content slides with keyboard and HUD navigation', () => {
    const onClose = vi.fn()
    render(
      <SlideDeck
        noteTitle="Terminote Pitch"
        noteBody={SAMPLE_BODY}
        noteTags={['slides', 'demo']}
        noteStatusLabel="Active"
        images={SAMPLE_IMAGES}
        tableStyles={{ 'table-0': 'box' }}
        onClose={onClose}
      />,
    )

    expect(screen.getByRole('dialog', { name: 'Presenting: Terminote Pitch' })).toBeTruthy()
    expect(screen.getByText('01 / 03')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Terminote Pitch' })).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Previous slide' }) as HTMLButtonElement).disabled).toBe(true)

    // Advance with ArrowRight -> Slide 2
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(screen.getByText('02 / 03')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Architecture' })).toBeTruthy()
    expect(document.querySelector('pre.md-code-block code')?.textContent).toContain('parseNoteToSlides')

    // Advance with Space -> Slide 3 (images + read-only styled table without toolbar)
    fireEvent.keyDown(window, { key: ' ' })
    expect(screen.getByText('03 / 03')).toBeTruthy()
    expect(screen.getByRole('img', { name: 'diagram' })).toBeTruthy()
    expect(document.querySelector('table.md-table-box')).toBeTruthy()
    expect(document.querySelector('.md-table-toolbar')).toBeNull()
    expect((screen.getByRole('button', { name: 'Next slide' }) as HTMLButtonElement).disabled).toBe(true)

    // Home / End / prev / next
    fireEvent.keyDown(window, { key: 'Home' })
    expect(screen.getByText('01 / 03')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'End' })
    expect(screen.getByText('03 / 03')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'k' })
    expect(screen.getByText('02 / 03')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Previous slide' }))
    expect(screen.getByText('01 / 03')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('toggles overview grid, jumps to chosen slide, and uses Escape to close grid before closing deck', async () => {
    const onClose = vi.fn()
    render(
      <SlideDeck
        noteTitle="Terminote Pitch"
        noteBody={SAMPLE_BODY}
        noteTags={[]}
        noteStatusLabel="Active"
        images={SAMPLE_IMAGES}
        tableStyles={{}}
        onClose={onClose}
      />,
    )

    // Open overview grid with 'o'
    fireEvent.keyDown(window, { key: 'o' })
    expect(screen.getByRole('region', { name: 'Slide overview' })).toBeTruthy()
    expect((await axe.run(document.body)).violations).toEqual([])

    // Jump to Slide 3 from grid
    fireEvent.click(screen.getByRole('button', { name: /Slide 3: Data & Media/ }))
    expect(screen.queryByRole('region', { name: 'Slide overview' })).toBeNull()
    expect(screen.getByText('03 / 03')).toBeTruthy()

    // Open grid via button, first Escape closes grid, second Escape closes deck
    fireEvent.click(screen.getByRole('button', { name: 'Toggle slide overview' }))
    expect(screen.getByRole('region', { name: 'Slide overview' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('region', { name: 'Slide overview' })).toBeNull()
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('toggles browser fullscreen safely and passes axe audit in slide view', async () => {
    const requestFullscreen = vi.fn(async () => undefined)
    const exitFullscreen = vi.fn(async () => undefined)
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
      value: requestFullscreen,
      configurable: true,
    })
    Object.defineProperty(document, 'exitFullscreen', {
      value: exitFullscreen,
      configurable: true,
    })

    render(
      <SlideDeck
        noteTitle="Terminote Pitch"
        noteBody={SAMPLE_BODY}
        noteTags={['demo']}
        noteStatusLabel="Active"
        images={SAMPLE_IMAGES}
        tableStyles={{}}
        onClose={vi.fn()}
      />,
    )

    expect((await axe.run(document.body)).violations).toEqual([])

    fireEvent.keyDown(window, { key: 'f' })
    expect(requestFullscreen).toHaveBeenCalledTimes(1)
  })
})
