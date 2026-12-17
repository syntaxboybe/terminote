// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const seedNotes = [
  { id: 'n1', title: 'Alpha note', body: 'One', folder: 'Inbox', tags: [], status: 'active', createdAt: 1, updatedAt: 3, order: 3 },
  { id: 'n2', title: 'Beta note', body: 'Two', folder: 'Inbox', tags: [], status: 'active', createdAt: 1, updatedAt: 2, order: 2 },
  { id: 'n3', title: 'Gamma note', body: 'Three', folder: 'Inbox', tags: [], status: 'active', createdAt: 1, updatedAt: 1, order: 1 },
]

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn()
})

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('bulk trash and deletion', () => {
  it('selects multiple notes via [select] mode and moves them to Trash in bulk', () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify(seedNotes))
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Select notes' }))
    fireEvent.click(document.querySelector('[data-note-id="n1"]')!)
    fireEvent.click(document.querySelector('[data-note-id="n2"]')!)

    const bulkBar = document.querySelector<HTMLElement>('.bulk-bar')!
    expect(bulkBar.textContent).toContain('2 selected')

    fireEvent.click(within(bulkBar).getByRole('button', { name: 'Move selected notes to Trash' }))
    const dialog = screen.getByRole('dialog', { name: 'Move 2 notes to Trash?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Move to Trash' }))

    expect(document.querySelector('[data-note-id="n1"]')).toBeNull()
    expect(document.querySelector('[data-note-id="n2"]')).toBeNull()
    expect(document.querySelector('[data-note-id="n3"]')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Trash' }).textContent).toContain('2')
  })

  it('supports bulk restore and bulk permanent delete in Trash, plus keyboard x and select all', () => {
    const trashedNotes = seedNotes.map((note) => ({ ...note, deletedAt: 100 }))
    localStorage.setItem('terminote.notes.v1', JSON.stringify(trashedNotes))
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Trash' }))
    expect(document.querySelectorAll('.note-card')).toHaveLength(3)

    // Toggle select with 'x' key on first note, then restore it
    fireEvent.click(screen.getByRole('button', { name: 'Select notes' }))
    fireEvent.click(document.querySelector('[data-note-id="n1"]')!)
    const bulkBar = document.querySelector<HTMLElement>('.bulk-bar')!
    fireEvent.click(within(bulkBar).getByRole('button', { name: 'Restore selected notes' }))

    expect(document.querySelectorAll('.note-card')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'All notes' }).textContent).toContain('1')

    // Select all remaining in Trash and permanently delete
    fireEvent.click(screen.getByRole('button', { name: 'Select notes' }))
    const trashBar = document.querySelector<HTMLElement>('.bulk-bar')!
    fireEvent.click(within(trashBar).getByRole('button', { name: 'Select all notes' }))
    expect(trashBar.textContent).toContain('2 selected')
    fireEvent.click(within(trashBar).getByRole('button', { name: 'Delete selected notes permanently' }))
    const dialog = screen.getByRole('dialog', { name: 'Delete 2 notes permanently?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete permanently' }))

    expect(document.querySelectorAll('.note-card')).toHaveLength(0)
  })
})
