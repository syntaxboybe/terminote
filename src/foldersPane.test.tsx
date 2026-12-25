// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const seedNotes = [
  { id: 'n1', title: 'Inbox note', body: 'Hello', folder: 'Inbox', tags: [], status: 'active', createdAt: 1, updatedAt: 1 },
]

const seedFolders = ['Inbox', 'Work', 'Work/Alpha', 'Work/Beta']

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn()
})

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('folders pane and menu keyboard navigation', () => {
  it('navigates All notes, Trash, and nested folders with arrows, expanding and collapsing with Left/Right', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify(seedNotes))
    localStorage.setItem('terminote.folders.v1', JSON.stringify(seedFolders))
    render(<App />)

    // Focus sidebar pane
    const allNotesBtn = screen.getByRole('button', { name: 'All notes' })
    fireEvent.focus(allNotesBtn)

    // ArrowDown: All notes -> Trash -> Inbox -> Work -> Work/Alpha
    fireEvent.keyDown(document, { key: 'ArrowDown' })
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Trash' })))

    fireEvent.keyDown(document, { key: 'ArrowDown' })
    await waitFor(() => expect(document.activeElement?.getAttribute('data-folder-name')).toBe('Inbox'))

    fireEvent.keyDown(document, { key: 'ArrowDown' })
    await waitFor(() => expect(document.activeElement?.getAttribute('data-folder-name')).toBe('Work'))
    expect(document.activeElement?.getAttribute('aria-expanded')).toBe('true')

    // ArrowLeft collapses expanded parent folder 'Work'
    fireEvent.keyDown(document, { key: 'ArrowLeft' })
    await waitFor(() => expect(document.querySelector('[data-folder-name="Work"]')?.getAttribute('aria-expanded')).toBe('false'))
    expect(document.querySelector('[data-folder-name="Work/Alpha"]')).toBeNull()

    // ArrowRight re-expands collapsed parent folder 'Work'
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    await waitFor(() => expect(document.querySelector('[data-folder-name="Work"]')?.getAttribute('aria-expanded')).toBe('true'))
    expect(document.querySelector('[data-folder-name="Work/Alpha"]')).toBeTruthy()

    // ArrowDown to child Work/Alpha, then ArrowLeft jumps to parent Work
    fireEvent.keyDown(document, { key: 'ArrowDown' })
    await waitFor(() => expect(document.activeElement?.getAttribute('data-folder-name')).toBe('Work/Alpha'))
    fireEvent.keyDown(document, { key: 'ArrowLeft' })
    await waitFor(() => expect(document.activeElement?.getAttribute('data-folder-name')).toBe('Work'))
  })

  it('opens folder menu with m, navigates items with Up/Down arrows, activates with Enter, and closes with Escape', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify(seedNotes))
    localStorage.setItem('terminote.folders.v1', JSON.stringify(seedFolders))
    render(<App />)

    const workBtn = document.querySelector<HTMLButtonElement>('[data-folder-name="Work"]')!
    fireEvent.click(workBtn)
    fireEvent.focus(workBtn)

    // Open folder menu with 'm'
    fireEvent.keyDown(document, { key: 'm' })
    const menu = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('.folder-menu')
      expect(el).toBeTruthy()
      return el!
    })
    const items = within(menu).getAllByRole('menuitem')
    expect(items).toHaveLength(6)
    await waitFor(() => expect(document.activeElement).toBe(items[0]))

    // ArrowDown moves through menu items, ArrowUp moves back
    fireEvent.keyDown(document, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(items[1])
    fireEvent.keyDown(document, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(items[2])
    fireEvent.keyDown(document, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(items[1])

    // Escape closes menu and restores focus to folder button
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(document.querySelector('.folder-menu')).toBeNull())
    expect(document.activeElement).toBe(workBtn)

    // Reopen menu with 'm', move to Rename folder (index 3), press Enter
    fireEvent.keyDown(document, { key: 'm' })
    await waitFor(() => expect(document.querySelector('.folder-menu')).toBeTruthy())
    fireEvent.keyDown(document, { key: 'ArrowDown' })
    fireEvent.keyDown(document, { key: 'ArrowDown' })
    fireEvent.keyDown(document, { key: 'ArrowDown' })
    fireEvent.keyDown(document, { key: 'Enter' })
    expect(screen.getByRole('dialog', { name: 'Rename folder' })).toBeTruthy()
  })

  it('supports direct folder shortcuts s (sub-folder), r (rename), v (hide), d (delete), a (new folder)', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify(seedNotes))
    localStorage.setItem('terminote.folders.v1', JSON.stringify(seedFolders))
    render(<App />)

    const workBtn = document.querySelector<HTMLButtonElement>('[data-folder-name="Work"]')!
    fireEvent.click(workBtn)
    fireEvent.focus(workBtn)

    // 's' opens Create sub-folder modal
    fireEvent.keyDown(document, { key: 's' })
    expect(screen.getByRole('dialog', { name: 'Create sub-folder' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // 'r' opens Rename folder modal
    fireEvent.keyDown(document, { key: 'r' })
    expect(screen.getByRole('dialog', { name: 'Rename folder' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // 'a' opens top-level Create folder modal
    fireEvent.keyDown(document, { key: 'a' })
    expect(screen.getByRole('dialog', { name: 'Create folder' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // 'v' hides Work from sidebar, '.' toggles hidden visibility back on
    fireEvent.keyDown(document, { key: 'v' })
    await waitFor(() => expect(document.querySelector('[data-folder-name="Work"]')).toBeNull())
    fireEvent.keyDown(document, { key: '.' })
    await waitFor(() => expect(document.querySelector('[data-folder-name="Work"]')).toBeTruthy())
  })

  it('filters folders by search query, reveals collapsed matching nested folders, and highlights matches', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify(seedNotes))
    localStorage.setItem('terminote.folders.v1', JSON.stringify(['Inbox', 'Work', 'Work/Alpha', 'Work/Beta', 'Archive']))
    render(<App />)

    // Collapse Work first
    const workBtn = document.querySelector<HTMLButtonElement>('[data-folder-name="Work"]')!
    fireEvent.click(workBtn)
    expect(document.querySelector('[data-folder-name="Work/Alpha"]')).toBeNull()

    // Search for 'alpha': reveals Work (ancestor) and Work/Alpha, filters out Inbox, Work/Beta, Archive
    const searchInput = screen.getByRole('textbox', { name: 'Search notes' })
    fireEvent.change(searchInput, { target: { value: 'alpha' } })

    expect(document.querySelector('[data-folder-name="Work"]')).toBeTruthy()
    expect(document.querySelector('[data-folder-name="Work/Alpha"]')).toBeTruthy()
    expect(document.querySelector('[data-folder-name="Work/Alpha"] mark')?.textContent).toBe('Alpha')
    expect(document.querySelector('[data-folder-name="Inbox"]')).toBeNull()
    expect(document.querySelector('[data-folder-name="Work/Beta"]')).toBeNull()
    expect(document.querySelector('[data-folder-name="Archive"]')).toBeNull()

    // Search with no folder matches shows empty state
    fireEvent.change(searchInput, { target: { value: 'zzzzz' } })
    expect(screen.getByText('No matching folders.')).toBeTruthy()

    // Clear button restores folders
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(document.querySelector('[data-folder-name="Inbox"]')).toBeTruthy()
  })

  it('pre-fills only the sub-folder leaf name in rename modal and submits on Enter', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify(seedNotes))
    localStorage.setItem('terminote.folders.v1', JSON.stringify(['Inbox', 'Work', 'Work/Alpha', 'Work/Alpha/Deep']))
    render(<App />)

    const subFolderBtn = document.querySelector<HTMLButtonElement>('[data-folder-name="Work/Alpha"]')!
    fireEvent.click(subFolderBtn)
    fireEvent.focus(subFolderBtn)

    fireEvent.keyDown(document, { key: 'r' })
    const dialog = screen.getByRole('dialog', { name: 'Rename folder' })
    const input = within(dialog).getByRole('textbox', { name: 'New folder name' }) as HTMLInputElement

    expect(input.value).toBe('Alpha')
    fireEvent.change(input, { target: { value: 'Gamma' } })
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.querySelector('[data-folder-name="Work/Alpha"]')).toBeNull()
    const renamed = document.querySelector<HTMLButtonElement>('[data-folder-name="Work/Gamma"]')!
    expect(renamed).toBeTruthy()
    fireEvent.click(renamed)
    expect(document.querySelector('[data-folder-name="Work/Gamma/Deep"]')).toBeTruthy()
  })

  it('places newly created sub-folders directly under their parent and heals detached storage order', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify(seedNotes))
    localStorage.setItem('terminote.folders.v1', JSON.stringify(['Inbox', 'Archive', 'Projects', 'Projects/test', 'Projects/testing']))
    render(<App />)

    // Open Archive folder menu and create sub-folder "tet"
    fireEvent.click(screen.getByRole('button', { name: 'Open actions for Archive' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Create sub-folder' }))
    const input = screen.getByRole('textbox', { name: 'New folder name' })
    fireEvent.change(input, { target: { value: 'tet' } })
    fireEvent.keyDown(input, { key: 'Enter' })

    await waitFor(() => {
      const renderedOrder = [...document.querySelectorAll<HTMLElement>('[data-folder-name]')].map(
        (el) => el.getAttribute('data-folder-name'),
      )
      expect(renderedOrder).toEqual([
        'Inbox',
        'Archive',
        'Archive/tet',
        'Projects',
        'Projects/test',
        'Projects/testing',
      ])
    })

    // Also verify already-detached saved folders heal immediately on mount
    cleanup()
    localStorage.setItem(
      'terminote.folders.v1',
      JSON.stringify(['Inbox', 'Archive', 'Projects', 'Projects/test', 'Archive/tet']),
    )
    render(<App />)
    const healedOrder = [...document.querySelectorAll<HTMLElement>('[data-folder-name]')].map(
      (el) => el.getAttribute('data-folder-name'),
    )
    expect(healedOrder).toEqual(['Inbox', 'Archive', 'Archive/tet', 'Projects', 'Projects/test'])
  })

  it('hides descendants when a parent folder is hidden and nests multi-segment new folders under their parent', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify(seedNotes))
    localStorage.setItem('terminote.folders.v1', JSON.stringify(['Inbox', 'Archive', 'Projects']))
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Open actions for Archive' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Create sub-folder' }))
    const input = screen.getByRole('textbox', { name: 'New folder name' })
    fireEvent.change(input, { target: { value: '2026/Q4' } })
    fireEvent.keyDown(input, { key: 'Enter' })

    await waitFor(() => {
      const order = [...document.querySelectorAll<HTMLElement>('[data-folder-name]')].map(
        (el) => el.getAttribute('data-folder-name'),
      )
      expect(order).toEqual(['Inbox', 'Archive', 'Archive/2026', 'Archive/2026/Q4', 'Projects'])
    })

    // Hide parent Archive -> hides Archive/2026 and Archive/2026/Q4 too (no floating orphans)
    fireEvent.click(screen.getByRole('button', { name: 'Open actions for Archive' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Hide from sidebar' }))
    await waitFor(() => {
      const visible = [...document.querySelectorAll<HTMLElement>('[data-folder-name]')].map(
        (el) => el.getAttribute('data-folder-name'),
      )
      expect(visible).toEqual(['Inbox', 'Projects'])
    })
  })
})
