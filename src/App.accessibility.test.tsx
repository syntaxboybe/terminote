// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const savedNote = {
  id: 'focus-note', title: 'Focus test', body: 'Body', folder: 'Inbox', tags: [], status: 'active', createdAt: 1, updatedAt: 1,
}

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn()
})

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('modal accessibility', () => {
  it('focuses Cancel first, traps Tab, closes on Escape, and restores focus', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    const user = userEvent.setup()
    render(<App />)
    const trigger = screen.getByRole('button', { name: 'Move to Trash' })
    trigger.focus()
    await user.click(trigger)
    const dialog = screen.getByRole('dialog', { name: 'Move note to Trash?' })
    const cancel = screen.getByRole('button', { name: 'Cancel' })
    const confirm = within(dialog).getByRole('button', { name: 'Move to Trash' })
    await waitFor(() => expect(document.activeElement).toBe(cancel))
    await user.tab()
    expect(document.activeElement).toBe(confirm)
    await user.tab()
    expect(document.activeElement).toBe(cancel)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger)
    expect(dialog.isConnected).toBe(false)
  })

  it('names editor controls, exposes backup actions in the kebab menu, and makes separators keyboard adjustable', () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    render(<App />)
    expect(screen.getByRole('textbox', { name: 'Search notes' })).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Note title' })).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Note body' })).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Tags, comma separated' })).toBeTruthy()
    expect(screen.getByRole('combobox', { name: 'Note status' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Import and export' }))
    expect(screen.getByRole('menuitem', { name: 'Import Markdown files' }).getAttribute('tabindex')).toBe('0')
    const separator = screen.getByRole('separator', { name: /Resize sidebar/ })
    fireEvent.keyDown(separator, { key: 'ArrowRight' })
    expect(separator.getAttribute('aria-valuenow')).toBe('235')
  })

  it('opens the changelog page and displays the alpha version', () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Open changelog' }))
    expect(screen.getByRole('heading', { name: 'Terminote v0.1.0-alpha.1' })).toBeTruthy()
    expect(screen.getByText('First public alpha of Terminote: a local-first Markdown notes workspace.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Back to notes' }))
    expect(screen.getByRole('textbox', { name: 'Note title' })).toBeTruthy()
  })

  it('renders nested folder connector guides at each depth', () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    localStorage.setItem('terminote.folders.v1', JSON.stringify(['Inbox', 'Projects', 'Projects/Research', 'Projects/Research/Deep', 'Projects/Research/Next', 'Projects/Other', 'Other']))
    render(<App />)
    const nested = screen.getByRole('button', { name: 'Deep' }).closest('.folder-row') as HTMLElement | null
    expect(nested?.style.getPropertyValue('--folder-depth')).toBe('2')
    expect(nested?.querySelectorAll('.folder-tree-segment')).toHaveLength(2)
    expect(nested?.querySelectorAll('.folder-tree-segment path')).toHaveLength(2)
  })

  it('gives dialogs accessible names and keeps background inert', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Move to Trash' }))
    const dialog = screen.getByRole('dialog', { name: 'Move note to Trash?' })
    expect((document.querySelector('.workspace') as HTMLElement | null)?.inert).toBe(true)
    const results = await axe.run(dialog, { rules: { 'color-contrast': { enabled: false } } })
    expect(results.violations).toEqual([])
  })
})
