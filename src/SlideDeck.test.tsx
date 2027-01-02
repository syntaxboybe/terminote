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

const SINGLE_NOTE = {
  id: 'n1',
  title: 'Terminote Pitch',
  body: SAMPLE_BODY,
  tags: ['slides', 'demo'],
  statusLabel: 'Active',
}

describe('SlideDeck presentation overlay', () => {
  it('renders cover and content slides with keyboard and HUD navigation', () => {
    const onClose = vi.fn()
    render(
      <SlideDeck
        deckTitle="Terminote Pitch"
        notes={[SINGLE_NOTE]}
        images={SAMPLE_IMAGES}
        tableStylesByNoteId={{ n1: { 'table-0': 'box' } }}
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

  it('flows continuously across multiple notes in a folder deck and displays source note labels in HUD and overview grid', async () => {
    render(
      <SlideDeck
        deckTitle="Projects"
        notes={[
          { id: 'n1', title: 'Kickoff', body: '## Goals\n- Ship v1', tags: ['q4'], statusLabel: 'Active' },
          { id: 'n2', title: 'Timeline', body: 'Week 1\n---\nWeek 2', tags: [], statusLabel: 'In-progress' },
        ]}
        images={{}}
        onClose={vi.fn()}
      />,
    )

    expect(screen.getByRole('dialog', { name: 'Presenting: Projects' })).toBeTruthy()
    expect(screen.getByText('01 / 05')).toBeTruthy()
    expect(screen.getByText('Projects · Kickoff')).toBeTruthy()

    // Slide 2: Kickoff -> Goals
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(screen.getByText('02 / 05')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Goals' })).toBeTruthy()
    expect(screen.getByText('Projects · Kickoff')).toBeTruthy()

    // Slide 3: Flows directly into Note 2 (Timeline cover)
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(screen.getByText('03 / 05')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Timeline' })).toBeTruthy()
    expect(screen.getByText('Projects · Timeline')).toBeTruthy()

    // Overview grid shows note titles on cards and passes axe audit
    fireEvent.keyDown(window, { key: 'o' })
    expect(screen.getByRole('button', { name: /Slide 4: Week 1/ })).toBeTruthy()
    expect(screen.getAllByText('Timeline').length).toBeGreaterThanOrEqual(1)
    expect((await axe.run(document.body)).violations).toEqual([])
  })

  it('toggles overview grid, jumps to chosen slide, and uses Escape to close grid before closing deck', async () => {
    const onClose = vi.fn()
    render(
      <SlideDeck
        deckTitle="Terminote Pitch"
        notes={[SINGLE_NOTE]}
        images={SAMPLE_IMAGES}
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
        deckTitle="Terminote Pitch"
        notes={[SINGLE_NOTE]}
        images={SAMPLE_IMAGES}
        onClose={vi.fn()}
      />,
    )

    expect((await axe.run(document.body)).violations).toEqual([])

    fireEvent.keyDown(window, { key: 'f' })
    expect(requestFullscreen).toHaveBeenCalledTimes(1)
  })

  it('scrolls overflowing slide content with ArrowDown/ArrowUp/j/k/PageDown/PageUp before advancing slides and resets scroll on slide change', () => {
    render(
      <SlideDeck
        deckTitle="Long Deck"
        notes={[
          {
            id: 'long-1',
            title: 'Long Slide',
            body: 'Line 1\n\n---\n\nSecond Slide',
            tags: [],
            statusLabel: 'Active',
          },
        ]}
        images={{}}
        onClose={vi.fn()}
      />,
    )

    const viewport = document.querySelector<HTMLElement>('.slide-deck-viewport')!
    Object.defineProperty(viewport, 'clientHeight', { configurable: true, value: 400 })
    Object.defineProperty(viewport, 'scrollHeight', { configurable: true, value: 1000 })
    viewport.scrollTop = 0

    // ArrowDown scrolls down instead of skipping slide 1
    fireEvent.keyDown(window, { key: 'ArrowDown' })
    expect(screen.getByText('01 / 03')).toBeTruthy()
    expect(viewport.scrollTop).toBeGreaterThan(0)

    const afterArrowDown = viewport.scrollTop
    // PageDown scrolls further down
    fireEvent.keyDown(window, { key: 'PageDown' })
    expect(screen.getByText('01 / 03')).toBeTruthy()
    expect(viewport.scrollTop).toBeGreaterThan(afterArrowDown)

    // ArrowUp scrolls back up instead of retreating
    const beforeUp = viewport.scrollTop
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    expect(screen.getByText('01 / 03')).toBeTruthy()
    expect(viewport.scrollTop).toBeLessThan(beforeUp)

    // Once scrolled to the bottom, ArrowDown advances to slide 2 and resets scrollTop to 0
    viewport.scrollTop = 600
    fireEvent.keyDown(window, { key: 'ArrowDown' })
    expect(screen.getByText('02 / 03')).toBeTruthy()
    expect(viewport.scrollTop).toBe(0)
  })

  it('supports arrow keys, vim keys, Home/End, and Enter when selecting slides in the Slide overview grid', () => {
    render(
      <SlideDeck
        deckTitle="Grid Nav Deck"
        notes={[
          {
            id: 'g1',
            title: 'Deck Cover',
            body: '## Slide Two\nA\n## Slide Three\nB\n## Slide Four\nC',
            tags: [],
            statusLabel: 'Active',
          },
        ]}
        images={{}}
        onClose={vi.fn()}
      />,
    )

    // Open overview grid with 'o' -> focuses current active slide card (Slide 1)
    fireEvent.keyDown(window, { key: 'o' })
    const cards = [...document.querySelectorAll<HTMLButtonElement>('.slide-overview-card')]
    expect(cards).toHaveLength(4)
    expect(document.activeElement).toBe(cards[0])

    // Simulate a 2x2 grid layout via getBoundingClientRect so ArrowDown/ArrowUp jump rows
    const rects = [
      { top: 100, left: 0, width: 220, height: 112 },
      { top: 100, left: 232, width: 220, height: 112 },
      { top: 224, left: 0, width: 220, height: 112 },
      { top: 224, left: 232, width: 220, height: 112 },
    ]
    cards.forEach((card, i) => {
      vi.spyOn(card, 'getBoundingClientRect').mockReturnValue({
        ...rects[i],
        right: rects[i].left + rects[i].width,
        bottom: rects[i].top + rects[i].height,
        x: rects[i].left,
        y: rects[i].top,
        toJSON: () => ({}),
      })
    })

    // ArrowRight -> card 1 (Slide 2)
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(cards[1])

    // ArrowDown -> jumps down one row to card 3 (Slide 4)
    fireEvent.keyDown(window, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(cards[3])

    // ArrowLeft -> card 2 (Slide 3)
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(cards[2])

    // ArrowUp -> jumps up one row to card 0 (Slide 1)
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(cards[0])

    // End -> card 3, Home -> card 0, l -> card 1
    fireEvent.keyDown(window, { key: 'End' })
    expect(document.activeElement).toBe(cards[3])
    fireEvent.keyDown(window, { key: 'Home' })
    expect(document.activeElement).toBe(cards[0])
    fireEvent.keyDown(window, { key: 'l' })
    expect(document.activeElement).toBe(cards[1])

    // Enter selects focused slide (Slide 2) and closes overview grid
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(screen.queryByRole('region', { name: 'Slide overview' })).toBeNull()
    expect(screen.getByText('02 / 04')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Slide Two' })).toBeTruthy()
  })

  it('marks .mobile-shell inert while presenting and restores it on unmount', () => {
    const shell = document.createElement('div')
    shell.className = 'mobile-shell'
    document.body.appendChild(shell)
    try {
      const { unmount } = render(
        <SlideDeck
          deckTitle="Terminote Pitch"
          notes={[SINGLE_NOTE]}
          images={SAMPLE_IMAGES}
          onClose={vi.fn()}
        />,
      )

      expect(shell.inert).toBe(true)
      unmount()
      expect(shell.inert).toBe(false)
    } finally {
      shell.remove()
    }
  })

  it('ignores touch slide swipes that start inside horizontally scrollable code blocks or tables', () => {
    render(
      <SlideDeck
        deckTitle="Terminote Pitch"
        notes={[SINGLE_NOTE]}
        images={SAMPLE_IMAGES}
        onClose={vi.fn()}
      />,
    )

    // Go to Slide 2 (contains .md-code-block)
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(screen.getByText('02 / 03')).toBeTruthy()

    const codeBlock = document.querySelector<HTMLElement>('.md-code-block')!
    Object.defineProperty(codeBlock, 'clientWidth', { configurable: true, value: 300 })
    Object.defineProperty(codeBlock, 'scrollWidth', { configurable: true, value: 640 })

    // Swiping horizontally inside overflowing code block should NOT advance slide
    fireEvent.pointerDown(codeBlock, { pointerType: 'touch', clientX: 280, clientY: 200 })
    fireEvent.pointerUp(codeBlock, { pointerType: 'touch', clientX: 120, clientY: 205 })
    expect(screen.getByText('02 / 03')).toBeTruthy()

    // Swiping on the slide canvas outside scrollable containers DOES advance slide
    const canvas = document.querySelector<HTMLElement>('.slide-canvas')!
    fireEvent.pointerDown(canvas, { pointerType: 'touch', clientX: 280, clientY: 100 })
    fireEvent.pointerUp(canvas, { pointerType: 'touch', clientX: 120, clientY: 105 })
    expect(screen.getByText('03 / 03')).toBeTruthy()
  })

  it('replaces [fullscreen] with [rotate] on mobile/APK, toggles native orientation, restores auto on exit, and passes axe audit', async () => {
    const prevWidth = window.innerWidth
    const prevHeight = window.innerHeight
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 })
    const orientCalls: string[] = []
    window.TerminoteNative = {
      setScreenOrientation: (mode) => {
        orientCalls.push(mode)
        return true
      },
    }
    const onClose = vi.fn()
    try {
      const { unmount } = render(
        <SlideDeck
          deckTitle="Terminote Pitch"
          notes={[SINGLE_NOTE]}
          images={SAMPLE_IMAGES}
          onClose={onClose}
        />,
      )

      expect(screen.queryByRole('button', { name: 'Toggle fullscreen' })).toBeNull()
      const rotateBtn = screen.getByRole('button', { name: 'Rotate orientation' })
      expect(rotateBtn.textContent).toBe('[rotate]')
      expect(rotateBtn.getAttribute('aria-pressed')).toBe('false')

      // Tap [rotate] -> switches to landscape via native Android bridge
      fireEvent.click(rotateBtn)
      expect(orientCalls).toEqual(['landscape'])
      expect(rotateBtn.getAttribute('aria-pressed')).toBe('true')

      // Tap [rotate] again -> switches back to portrait
      fireEvent.click(rotateBtn)
      expect(orientCalls).toEqual(['landscape', 'portrait'])
      expect(rotateBtn.getAttribute('aria-pressed')).toBe('false')

      expect((await axe.run(document.body)).violations).toEqual([])

      // Exit restores auto orientation
      unmount()
      expect(orientCalls).toEqual(['landscape', 'portrait', 'auto'])
    } finally {
      delete window.TerminoteNative
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: prevWidth })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: prevHeight })
    }
  })

  it('falls back to CSS rotated landscape mode on mobile web when screen.orientation.lock is unavailable', () => {
    const prevWidth = window.innerWidth
    const prevHeight = window.innerHeight
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 })
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('max-width: 900px'),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    })

    try {
      render(
        <SlideDeck
          deckTitle="Terminote Pitch"
          notes={[SINGLE_NOTE]}
          images={SAMPLE_IMAGES}
          onClose={vi.fn()}
        />,
      )

      const rotateBtn = screen.getByRole('button', { name: 'Rotate orientation' })
      expect(document.querySelector('.slide-deck')?.classList.contains('slide-rotated')).toBe(false)

      fireEvent.click(rotateBtn)
      expect(document.querySelector('.slide-deck')?.classList.contains('slide-rotated')).toBe(true)
      expect(rotateBtn.getAttribute('aria-pressed')).toBe('true')

      fireEvent.click(rotateBtn)
      expect(document.querySelector('.slide-deck')?.classList.contains('slide-rotated')).toBe(false)
      expect(rotateBtn.getAttribute('aria-pressed')).toBe('false')
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: prevWidth })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: prevHeight })
    }
  })
})
