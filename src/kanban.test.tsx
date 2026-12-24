// @vitest-environment jsdom
import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const notes = [
  { id: 'n1', title: 'First note', body: 'One', folder: 'Inbox', tags: [], status: 'active', createdAt: 1, updatedAt: 2, order: 3 },
  { id: 'n2', title: 'Second note', body: 'Two', folder: 'Inbox', tags: [], status: 'in-progress', createdAt: 1, updatedAt: 2, order: 2 },
  { id: 'n3', title: 'Third note', body: 'Three', folder: 'Inbox', tags: [], status: 'in-progress', createdAt: 1, updatedAt: 2, order: 1 },
]

function createDataTransfer() {
  return {
    effectAllowed: 'none',
    setData: vi.fn(),
  }
}

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn()
})

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('kanban drag indicator', () => {
  it('highlights target column and shows drop indicator while dragging a card across columns', () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify(notes))
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Board view' }))
    const card = screen.getByText('First note').closest('button')!
    const doneColumn = document.querySelector<HTMLElement>('.kanban-column[data-status="done"]')!

    fireEvent.dragStart(card, { dataTransfer: createDataTransfer() })
    expect(card.className).toContain('dragging')

    fireEvent.dragOver(doneColumn)
    expect(doneColumn.className).toContain('drop-active')
    expect(doneColumn.querySelector('.kanban-drop-badge')?.textContent).toBe('[drop here]')
    expect(screen.getByRole('status', { name: 'Kanban drag target' }).textContent).toContain('Done')

    fireEvent.drop(doneColumn)
    expect(doneColumn.className).not.toContain('drop-active')
    expect(doneColumn.textContent).toContain('First note')
  })

  it('shows before/after insertion indicator on hovered card and drops in that position', () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify(notes))
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Board view' }))
    const draggedCard = screen.getByText('First note').closest('button')!
    const targetCard = screen.getByText('Third note').closest('button')!
    const inProgressColumn = document.querySelector<HTMLElement>('.kanban-column[data-status="in-progress"]')!

    vi.spyOn(targetCard, 'getBoundingClientRect').mockReturnValue({
      top: 100, bottom: 160, height: 60, left: 0, right: 160, width: 160, x: 0, y: 100, toJSON: () => ({}),
    })

    fireEvent.dragStart(draggedCard, { dataTransfer: createDataTransfer() })
    const dragOverAfter = createEvent.dragOver(targetCard)
    Object.defineProperty(dragOverAfter, 'clientY', { value: 150 })
    fireEvent(targetCard, dragOverAfter)
    expect(targetCard.className).toContain('drop-after')

    const dragOverBefore = createEvent.dragOver(targetCard)
    Object.defineProperty(dragOverBefore, 'clientY', { value: 110 })
    fireEvent(targetCard, dragOverBefore)

    expect(inProgressColumn.className).toContain('drop-active')
    expect(targetCard.className).toContain('drop-before')
    expect(screen.getByRole('status', { name: 'Kanban drag target' }).textContent).toContain('In-progress')

    fireEvent.drop(inProgressColumn)
    const titles = [...inProgressColumn.querySelectorAll('.kanban-card strong')].map((el) => el.textContent)
    expect(titles).toEqual(['Second note', 'First note', 'Third note'])
  })

  it('shows only title, status, and date & time on board cards without body content or tags', () => {
    const richNotes = [
      {
        id: 'k1',
        title: 'Board Ledger',
        body: '+---+---+\n| A | B |\nSecret board body',
        folder: 'Inbox',
        tags: ['finance'],
        status: 'in-progress',
        createdAt: 1,
        updatedAt: new Date(2026, 11, 24, 9, 57).getTime(),
      },
    ]
    localStorage.setItem('terminote.notes.v1', JSON.stringify(richNotes))
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Board view' }))
    const card = document.querySelector<HTMLElement>('.kanban-card')!
    expect(card).toBeTruthy()
    expect(card.querySelector('strong')?.textContent).toBe('Board Ledger')
    expect(card.querySelector('p')).toBeNull()
    expect(card.textContent).not.toContain('Secret board body')
    expect(card.textContent).not.toContain('#finance')
    expect(card.querySelector('.note-status')?.textContent).toBe('In-progress')
    const timeText = card.querySelector('time')?.textContent ?? ''
    expect(timeText).toMatch(/Dec\s+24/i)
    expect(timeText).toMatch(/\d{1,2}:\d{2}/)
  })
})
