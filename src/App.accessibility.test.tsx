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
  document.documentElement.style.removeProperty('--app-font-family')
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
    expect(screen.getByRole('group', { name: 'Note status' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Import and export' }))
    expect(screen.getByRole('menuitem', { name: 'Import data' }).getAttribute('tabindex')).toBe('0')
    const [separator] = screen.getAllByRole('separator', { name: /Resize panes horizontally/ })
    expect(separator.getAttribute('aria-valuenow')).toBe('18')
    fireEvent.keyDown(separator, { key: 'ArrowRight' })
    expect(separator.getAttribute('aria-valuenow')).toBe('21')
  })

  it('opens the changelog page and displays the beta version', () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Open changelog' }))
    expect(screen.getByRole('heading', { name: 'Terminote v0.1.0-beta.10' })).toBeTruthy()
    expect(screen.getByText('December 25 beta of Terminote: single-note & folder slide presentations, TUI pane frames, dynamic corner radius (default squared), fenced code blocks, real-time PWA updates, empty-by-default folders, viewport-safe tooltips, and MIT open-source release.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Back to notes' }))
    expect(screen.getByRole('textbox', { name: 'Note title' })).toBeTruthy()
  })

  it('renders nested folder connector guides at each depth', () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    localStorage.setItem('terminote.folders.v1', JSON.stringify(['Inbox', 'Projects', 'Projects/Research', 'Projects/Research/Deep', 'Projects/Research/Next', 'Projects/Other', 'Other']))
    render(<App />)
    const parent = document.querySelector<HTMLElement>('[data-folder-name="Projects"]')?.closest('.folder-row') as HTMLElement | null
    const parentStem = parent?.querySelector('svg.folder-tree-parent-stem')
    expect(parentStem?.getAttribute('viewBox')).toBe('0 0 18 36')
    expect(parentStem?.querySelector('path')?.getAttribute('d')).toBe('M 7 24 V 36')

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

  it('renders plain bracketed text labels without icons on action buttons and menus', () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    render(<App />)

    const iconGlyphs = /[☰⌖⇄⇵↔?⋮＋+▣⌫◉◌•✎×☷▦↶↑↓⌕⇩⇧←󰸉✓]/u

    expect(screen.getByRole('button', { name: 'Toggle navigation' }).textContent).toBe('[menu]')
    expect(screen.getByRole('button', { name: /Focus .* pane/ }).textContent).toBe('[focus]')
    expect(screen.getByRole('button', { name: /Switch to .* mode/ }).textContent).toBe('[mode: normal]')
    expect(screen.getByRole('button', { name: 'Workspace panes' }).textContent).toBe('[workspace]')
    expect(screen.getByRole('button', { name: 'Keyboard shortcuts' }).textContent).toBe('[help]')
    expect(screen.getByRole('button', { name: 'Choose theme' }).textContent).toBe('[palette]')
    expect(screen.getByRole('button', { name: 'Choose font' }).textContent).toBe('[font]')
    expect(screen.getByRole('button', { name: 'Import and export' }).textContent).toBe('[io]')
    expect(screen.getByRole('button', { name: 'New note' }).textContent).toBe('[new]')
    expect(screen.getByRole('button', { name: 'Select notes' }).textContent).toBe('[check]')
    expect(screen.getByRole('button', { name: 'List view' }).textContent).toBe('[list]')
    expect(screen.getByRole('button', { name: 'Board view' }).textContent).toBe('[board]')
    expect(screen.getByRole('button', { name: 'Create note' }).textContent).toBe('[new]')
    expect(screen.getByRole('button', { name: 'Preview' }).textContent).toBe('[preview]')
    expect(screen.getByRole('button', { name: 'Edit' }).textContent).toBe('[edit]')
    expect(screen.getByRole('button', { name: 'Move to Trash' }).textContent).toBe('[delete]')
    expect(screen.getByRole('button', { name: 'Find in note' }).textContent).toBe('[find]')
    expect(screen.getByRole('button', { name: 'Toggle line wrap' }).textContent).toBe('[wrap]')
    expect(screen.getByRole('button', { name: 'Insert image' }).textContent).toBe('[image]')
    expect(screen.getByRole('button', { name: 'Open editor actions' }).textContent).toBe('[menu]')
    expect(screen.getByRole('button', { name: 'Add folder' }).textContent).toBe('[dir]')
    expect(screen.getByRole('button', { name: 'Show hidden sidebar menus' }).textContent).toBe('[unhide]')
    expect(screen.getByRole('button', { name: 'All notes' }).textContent).not.toMatch(iconGlyphs)
    expect(screen.getByRole('button', { name: 'Trash' }).textContent).not.toMatch(iconGlyphs)
    expect(screen.getByRole('button', { name: 'Open changelog' }).textContent).toContain('[releases]')

    fireEvent.click(screen.getByRole('button', { name: 'Import and export' }))
    for (const item of screen.getAllByRole('menuitem')) {
      expect(item.textContent).toMatch(/^\[.+\]/)
      expect(item.textContent).not.toMatch(iconGlyphs)
    }

    fireEvent.click(screen.getByRole('button', { name: 'Choose theme' }))
    for (const item of screen.getAllByRole('menuitem')) {
      expect(item.textContent).toMatch(/^\[.+\]/)
      expect(item.textContent).not.toMatch(iconGlyphs)
    }

    fireEvent.click(screen.getByRole('button', { name: 'Open editor actions' }))
    const editorMenuButtons = document.querySelectorAll('.editor-menu-wrap .action-menu button')
    expect(editorMenuButtons.length).toBe(5)
    for (const button of editorMenuButtons) {
      expect(button.textContent).toMatch(/^\[.+\]$/)
      expect(button.textContent).not.toMatch(iconGlyphs)
    }

    fireEvent.click(screen.getByRole('button', { name: 'Find in note' }))
    expect(screen.getByRole('button', { name: 'Previous match' }).textContent).toBe('[prev]')
    expect(screen.getByRole('button', { name: 'Next match' }).textContent).toBe('[next]')

    fireEvent.click(screen.getByRole('button', { name: 'Move to Trash' }))
    const dialog = screen.getByRole('dialog', { name: 'Move note to Trash?' })
    expect(dialog.querySelector('.modal-icon, img, svg')).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Cancel' }).textContent).toContain('[cancel]')
    expect(within(dialog).getByRole('button', { name: 'Move to Trash' }).textContent).toContain('[move to trash]')
  })

  it('supports Left/Right arrow selection and y/n shortcuts in confirmation modal', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Move to Trash' }))
    const dialog = screen.getByRole('dialog', { name: 'Move note to Trash?' })
    const cancel = within(dialog).getByRole('button', { name: 'Cancel' })
    const confirm = within(dialog).getByRole('button', { name: 'Move to Trash' })

    await waitFor(() => expect(document.activeElement).toBe(cancel))
    await user.keyboard('{ArrowRight}')
    expect(document.activeElement).toBe(confirm)
    await user.keyboard('{ArrowLeft}')
    expect(document.activeElement).toBe(cancel)
    await user.keyboard('l')
    expect(document.activeElement).toBe(confirm)
    await user.keyboard('h')
    expect(document.activeElement).toBe(cancel)

    await user.keyboard('n')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('Focus test')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Move to Trash' }))
    expect(screen.getByRole('dialog', { name: 'Move note to Trash?' })).toBeTruthy()
    await user.keyboard('y')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByText('Focus test')).toBeNull()
  })

  it('resizes focused pane with bracket, Shift+Arrow, and reset shortcuts', () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    render(<App />)

    const [sidebarSep, listSep] = screen.getAllByRole('separator', { name: /Resize panes horizontally/ })

    // Default focused pane is 'list' (34% of main split)
    expect(listSep.getAttribute('aria-valuenow')).toBe('34')
    fireEvent.keyDown(document, { key: ']' })
    expect(listSep.getAttribute('aria-valuenow')).toBe('38')
    fireEvent.keyDown(document, { key: '[' })
    expect(listSep.getAttribute('aria-valuenow')).toBe('34')
    fireEvent.keyDown(document, { key: 'ArrowRight', shiftKey: true })
    expect(listSep.getAttribute('aria-valuenow')).toBe('38')
    fireEvent.keyDown(document, { key: 'ArrowLeft', shiftKey: true })
    expect(listSep.getAttribute('aria-valuenow')).toBe('34')

    // Move focus left to 'sidebar' (18% of root split) and grow/reset
    fireEvent.keyDown(document, { key: 'ArrowLeft' })
    fireEvent.keyDown(document, { key: ']' })
    expect(sidebarSep.getAttribute('aria-valuenow')).toBe('22')
    fireEvent.keyDown(document, { key: '=' })
    const [resetSidebarSep, resetListSep] = screen.getAllByRole('separator', { name: /Resize panes horizontally/ })
    expect(resetSidebarSep.getAttribute('aria-valuenow')).toBe('18')
    expect(resetListSep.getAttribute('aria-valuenow')).toBe('34')

    // Move focus right from reset 'list' to 'editor': growing editor shrinks list pane ratio
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    fireEvent.keyDown(document, { key: ']' })
    expect(resetListSep.getAttribute('aria-valuenow')).toBe('30')
  })

  it('cycles note status with prev/next buttons and Left/Right arrows only', () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    render(<App />)

    const stepper = screen.getByRole('group', { name: 'Note status' })
    const prevBtn = within(stepper).getByRole('button', { name: 'Previous status' })
    const nextBtn = within(stepper).getByRole('button', { name: 'Next status' })

    expect(prevBtn.textContent).toBe('[prev]')
    expect(nextBtn.textContent).toBe('[next]')
    expect(stepper.querySelector('.status-value')?.textContent).toBe('Active')

    // Click next / prev
    fireEvent.click(nextBtn)
    expect(stepper.querySelector('.status-value')?.textContent).toBe('In-progress')
    fireEvent.click(prevBtn)
    expect(stepper.querySelector('.status-value')?.textContent).toBe('Active')

    // ArrowRight / ArrowLeft when focused on stepper
    stepper.focus()
    fireEvent.keyDown(stepper, { key: 'ArrowRight' })
    expect(stepper.querySelector('.status-value')?.textContent).toBe('In-progress')
    fireEvent.keyDown(stepper, { key: 'ArrowRight' })
    expect(stepper.querySelector('.status-value')?.textContent).toBe('Done')
    fireEvent.keyDown(stepper, { key: 'ArrowLeft' })
    expect(stepper.querySelector('.status-value')?.textContent).toBe('In-progress')

    // ArrowUp / ArrowDown must NOT change status
    fireEvent.keyDown(stepper, { key: 'ArrowDown' })
    fireEvent.keyDown(stepper, { key: 'ArrowUp' })
    expect(stepper.querySelector('.status-value')?.textContent).toBe('In-progress')

    // Wrapping from Active backwards goes to Archived
    fireEvent.keyDown(stepper, { key: 'ArrowLeft' })
    expect(stepper.querySelector('.status-value')?.textContent).toBe('Active')
    fireEvent.keyDown(stepper, { key: 'ArrowLeft' })
    expect(stepper.querySelector('.status-value')?.textContent).toBe('Archived')

    // Shift+S focuses the status stepper so Left/Right arrows immediately work
    stepper.blur()
    expect(document.activeElement).not.toBe(stepper)
    fireEvent.keyDown(document, { key: 'S', shiftKey: true })
    expect(document.activeElement).toBe(stepper)
    fireEvent.keyDown(stepper, { key: 'ArrowRight' })
    expect(stepper.querySelector('.status-value')?.textContent).toBe('Active')
  })

  it('autofocuses text input in folder modals and displays shortcut hints on all modal buttons', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    render(<App />)

    // Create folder modal: autofocuses input, shows esc / enter hints, submits on Enter
    fireEvent.click(screen.getByRole('button', { name: 'Add folder' }))
    const createDialog = screen.getByRole('dialog', { name: 'Create folder' })
    const createInput = within(createDialog).getByRole('textbox', { name: 'New folder name' })
    await waitFor(() => expect(document.activeElement).toBe(createInput))
    expect(within(createDialog).getByRole('button', { name: 'Cancel' }).querySelector('kbd')?.textContent).toBe('esc')
    expect(within(createDialog).getByRole('button', { name: 'Create folder' }).querySelector('kbd')?.textContent).toBe('enter')
    fireEvent.change(createInput, { target: { value: 'Ideas' } })
    fireEvent.keyDown(createInput, { key: 'Enter' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.querySelector('[data-folder-name="Ideas"]')).toBeTruthy()

    // Keyboard shortcuts modal: shows esc hint on close button and closes on q
    fireEvent.click(screen.getByRole('button', { name: 'Keyboard shortcuts' }))
    const helpDialog = screen.getByRole('dialog', { name: 'Keyboard shortcuts' })
    expect(within(helpDialog).getByRole('button', { name: 'Close' }).querySelector('kbd')?.textContent).toBe('esc')
    fireEvent.keyDown(window, { key: 'q' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('highlights first mnemonic letter and triggers topbar/list actions with Shift+letter', () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    localStorage.setItem('terminote.folders.v1', JSON.stringify(['Work']))
    render(<App />)

    expect(screen.getByRole('button', { name: 'List view' }).querySelector('.mnemonic-key')?.textContent).toBe('l')
    expect(screen.getByRole('button', { name: 'Board view' }).querySelector('.mnemonic-key')?.textContent).toBe('b')
    expect(screen.getByRole('button', { name: 'Select notes' }).querySelector('.mnemonic-key')?.textContent).toBe('c')
    expect(screen.getByRole('button', { name: 'Choose theme' }).querySelector('.mnemonic-key')?.textContent).toBe('p')
    expect(screen.getByRole('button', { name: 'Choose font' }).querySelector('.mnemonic-key')?.textContent).toBe('o')
    expect(screen.getByRole('button', { name: 'Import and export' }).querySelector('.mnemonic-key')?.textContent).toBe('i')
    expect(screen.getByRole('button', { name: 'All notes' }).querySelector('.mnemonic-key')?.textContent).toBe('a')
    expect(screen.getByRole('button', { name: 'Trash' }).querySelector('.mnemonic-key')?.textContent).toBe('t')
    expect(screen.getByRole('button', { name: 'Show hidden sidebar menus' }).querySelector('.mnemonic-key')?.textContent).toBe('u')
    expect(screen.getByRole('button', { name: 'Add folder' }).querySelector('.mnemonic-key')?.textContent).toBe('d')
    expect(screen.getByRole('button', { name: 'Open changelog' }).querySelector('.mnemonic-key')?.textContent).toBe('r')
    expect(screen.getByRole('button', { name: 'Open actions for Work' }).querySelector('.mnemonic-key')?.textContent).toBe('m')

    // Shift+B switches to kanban board, Shift+L switches back to list
    fireEvent.keyDown(document, { key: 'B', shiftKey: true })
    expect(document.querySelector('.kanban-board')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'L', shiftKey: true })
    expect(document.querySelector('.kanban-board')).toBeNull()

    // Shift+C toggles bulk selection bar
    fireEvent.keyDown(document, { key: 'C', shiftKey: true })
    expect(document.querySelector('.bulk-bar')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'C', shiftKey: true })
    expect(document.querySelector('.bulk-bar')).toBeNull()

    // Shift+W toggles workspace panes menu
    fireEvent.keyDown(document, { key: 'W', shiftKey: true })
    expect(document.querySelector('.workspace-menu')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'W', shiftKey: true })
    expect(document.querySelector('.workspace-menu')).toBeNull()

    // Shift+P toggles theme palette menu, Shift+I toggles IO menu
    fireEvent.keyDown(document, { key: 'P', shiftKey: true })
    expect(document.querySelector('.theme-menu')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'I', shiftKey: true })
    expect(document.querySelector('.backup-menu')).toBeTruthy()
    expect(document.querySelector('.theme-menu')).toBeNull()

    // Shift+T jumps to Trash, Shift+A jumps back to All notes
    fireEvent.keyDown(document, { key: 'T', shiftKey: true })
    expect(screen.getByRole('button', { name: 'Trash' }).className).toContain('selected')
    fireEvent.keyDown(document, { key: 'A', shiftKey: true })
    expect(screen.getByRole('button', { name: 'All notes' }).className).toContain('selected')

    // Shift+U toggles hidden sidebar visibility
    fireEvent.keyDown(document, { key: 'U', shiftKey: true })
    expect(screen.getByRole('button', { name: 'Hide hidden sidebar menus' })).toBeTruthy()

    // Shift+M toggles vim mode (normal -> insert -> normal)
    fireEvent.keyDown(document, { key: 'M', shiftKey: true })
    expect(screen.getByRole('button', { name: 'Switch to normal mode' }).textContent).toBe('[mode: insert]')
    fireEvent.keyDown(document, { key: 'M', shiftKey: true })
    expect(screen.getByRole('button', { name: 'Switch to insert mode' }).textContent).toBe('[mode: normal]')

    // Shift+D opens Create folder modal
    fireEvent.keyDown(document, { key: 'D', shiftKey: true })
    expect(screen.getByRole('dialog', { name: 'Create folder' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })

    // Shift+R opens release notes changelog and toggles back to notes
    fireEvent.keyDown(document, { key: 'R', shiftKey: true })
    expect(screen.getByRole('heading', { name: 'Terminote v0.1.0-beta.10' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Back to notes' }).querySelector('.mnemonic-key')?.textContent).toBe('r')
    fireEvent.keyDown(document, { key: 'R', shiftKey: true })
    expect(screen.getByRole('textbox', { name: 'Note title' })).toBeTruthy()

    // Shift+H opens keyboard shortcuts help
    fireEvent.keyDown(document, { key: 'H', shiftKey: true })
    expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeTruthy()
  })

  it('supports arrow navigation and number shortcuts in palette and io dropdown menus', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    render(<App />)

    // Open palette menu with Shift+P: auto-focuses current default theme (Catppuccin Mocha), arrows navigate, Enter selects
    fireEvent.keyDown(document, { key: 'P', shiftKey: true })
    const themeMenu = document.querySelector<HTMLElement>('.theme-menu')!
    const themeItems = within(themeMenu).getAllByRole('menuitem')
    expect(themeItems).toHaveLength(7)
    await waitFor(() => expect(document.activeElement).toBe(themeItems[1]))

    fireEvent.keyDown(document, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(themeItems[2])
    fireEvent.keyDown(document, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(themeItems[1])
    fireEvent.keyDown(document, { key: 'ArrowUp' })
    fireEvent.keyDown(document, { key: 'Enter' })
    expect(document.querySelector('.theme-menu')).toBeNull()
    expect(document.querySelector('.app-shell')?.className).toContain('theme-terminal')

    // Reopen palette and press '3' shortcut directly -> Catppuccin Latte
    fireEvent.keyDown(document, { key: 'P', shiftKey: true })
    fireEvent.keyDown(document, { key: '3' })
    expect(document.querySelector('.theme-menu')).toBeNull()
    expect(document.querySelector('.app-shell')?.className).toContain('theme-catppuccin-latte')

    // Select Nord via '6' and Dracula via '7'
    fireEvent.keyDown(document, { key: 'P', shiftKey: true })
    fireEvent.keyDown(document, { key: '6' })
    expect(document.querySelector('.theme-menu')).toBeNull()
    expect(document.querySelector('.app-shell')?.className).toContain('theme-nord')
    expect((await axe.run(document.body)).violations).toEqual([])

    fireEvent.keyDown(document, { key: 'P', shiftKey: true })
    fireEvent.keyDown(document, { key: '7' })
    expect(document.querySelector('.theme-menu')).toBeNull()
    expect(document.querySelector('.app-shell')?.className).toContain('theme-dracula')
    expect((await axe.run(document.body)).violations).toEqual([])

    // Open io menu with Shift+I: auto-focuses first item, arrows move through unified export/import items, Escape closes
    fireEvent.keyDown(document, { key: 'I', shiftKey: true })
    const ioMenu = document.querySelector<HTMLElement>('.backup-menu')!
    const ioItems = within(ioMenu).getAllByRole('menuitem')
    expect(ioItems.length).toBeGreaterThanOrEqual(2)
    expect(ioItems[0].textContent).toContain('[export all data]')
    expect(ioItems[1].textContent).toContain('[import data]')
    await waitFor(() => expect(document.activeElement).toBe(ioItems[0]))

    fireEvent.keyDown(document, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(ioItems[1])
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(document.querySelector('.backup-menu')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Import and export' }))
  })

  it('defaults to JetBrainsMono Nerd Font and supports keyboard, preset, and custom font selection', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    const user = userEvent.setup()
    const { unmount } = render(<App />)

    expect(document.documentElement.style.getPropertyValue('--app-font-family')).toContain('"JetBrainsMono Nerd Font"')

    // Shift+O opens font menu and closes other topbar menus
    fireEvent.keyDown(document, { key: 'P', shiftKey: true })
    expect(document.querySelector('.theme-menu')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'O', shiftKey: true })
    expect(document.querySelector('.theme-menu')).toBeNull()
    const fontMenu = document.querySelector<HTMLElement>('.font-menu')!
    expect(fontMenu).toBeTruthy()

    const fontItems = within(fontMenu).getAllByRole('menuitem')
    expect(fontItems).toHaveLength(7)
    expect(fontItems[0].className).toContain('selected')
    await waitFor(() => expect(document.activeElement).toBe(fontItems[0]))

    // Axe audit with font menu open
    const audit = await axe.run(document.body)
    expect(audit.violations).toEqual([])

    // Arrow navigation + Enter selects IBM Plex Mono
    fireEvent.keyDown(document, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(fontItems[1])
    fireEvent.keyDown(document, { key: 'Enter' })
    expect(document.querySelector('.font-menu')).toBeNull()
    expect(document.documentElement.style.getPropertyValue('--app-font-family')).toContain('"IBM Plex Mono"')
    expect(localStorage.getItem('terminote.font.v1')).toBe(JSON.stringify({ kind: 'preset', id: 'ibm-plex-mono' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Choose font' }))

    // Reopen and press '3' shortcut directly -> Fira Code
    fireEvent.keyDown(document, { key: 'O', shiftKey: true })
    fireEvent.keyDown(document, { key: '3' })
    expect(document.querySelector('.font-menu')).toBeNull()
    expect(document.documentElement.style.getPropertyValue('--app-font-family')).toContain('"Fira Code"')

    // Reopen, test blank submit is a no-op, then apply custom font name containing shortcut chars (j/k/h/1)
    fireEvent.keyDown(document, { key: 'O', shiftKey: true })
    const customInput = screen.getByRole('textbox', { name: 'Custom font family' })
    await user.click(customInput)
    await user.keyboard('{Enter}')
    expect(document.querySelector('.font-menu')).toBeTruthy()
    expect(document.documentElement.style.getPropertyValue('--app-font-family')).toContain('"Fira Code"')

    await user.type(customInput, 'Hack1 jk')
    expect(document.querySelector('.font-menu')).toBeTruthy()
    await user.keyboard('{Enter}')
    expect(document.querySelector('.font-menu')).toBeNull()
    expect(document.documentElement.style.getPropertyValue('--app-font-family')).toBe(
      '"Hack1 jk", "JetBrainsMono Nerd Font", "JetBrainsMono NF", "JetBrains Mono", monospace',
    )
    expect(localStorage.getItem('terminote.font.v1')).toBe(JSON.stringify({ kind: 'custom', name: 'Hack1 jk' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Choose font' }))

    // Reopen with custom font active focuses input and Escape closes cleanly
    fireEvent.keyDown(document, { key: 'O', shiftKey: true })
    const reopenedInput = screen.getByRole('textbox', { name: 'Custom font family' }) as HTMLInputElement
    await waitFor(() => expect(document.activeElement).toBe(reopenedInput))
    expect(reopenedInput.value).toBe('Hack1 jk')
    fireEvent.keyDown(reopenedInput, { key: 'Escape' })
    expect(document.querySelector('.font-menu')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Choose font' }))

    // Persists across remount
    unmount()
    document.documentElement.style.removeProperty('--app-font-family')
    render(<App />)
    expect(document.documentElement.style.getPropertyValue('--app-font-family')).toBe(
      '"Hack1 jk", "JetBrainsMono Nerd Font", "JetBrainsMono NF", "JetBrains Mono", monospace',
    )
  })

  it('shows only note title, status, and date & time in note list cards without body content', async () => {
    const richNote = {
      ...savedNote,
      title: 'Quarterly Ledger',
      body: '+---+---+\n| A | B |\n+---+---+\nSecret body snippet',
      tags: ['finance', 'q4'],
      status: 'in-progress' as const,
      updatedAt: new Date(2026, 11, 24, 9, 57).getTime(),
    }
    localStorage.setItem('terminote.notes.v1', JSON.stringify([richNote]))
    render(<App />)

    const card = document.querySelector<HTMLElement>('.note-card')!
    expect(card).toBeTruthy()
    expect(card.querySelector('strong')?.textContent).toBe('Quarterly Ledger')
    expect(card.querySelector('p')).toBeNull()
    expect(card.textContent).not.toContain('Secret body snippet')
    expect(card.textContent).not.toContain('+---+')
    expect(card.textContent).not.toContain('#finance')
    expect(card.querySelector('.note-status')?.textContent).toBe('In-progress')
    const timeText = card.querySelector('time')?.textContent ?? ''
    expect(timeText).toMatch(/Dec\s+24/i)
    expect(timeText).toMatch(/\d{1,2}:\d{2}/)

    expect((await axe.run(document.body)).violations).toEqual([])
  })

  it('links to the open-source GitHub repository in the sidebar footer and changelog page', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    render(<App />)

    const repoLink = screen.getByRole('link', { name: 'GitHub repository (open source)' }) as HTMLAnchorElement
    expect(repoLink.href).toBe('https://github.com/syntaxboybe/terminote')
    expect(repoLink.target).toBe('_blank')
    expect(repoLink.rel).toContain('noopener')
    expect(repoLink.rel).toContain('noreferrer')
    expect(repoLink.textContent).toContain('[github]')

    fireEvent.click(screen.getByRole('button', { name: 'Open changelog' }))
    const changelogRepoLink = screen.getByRole('link', { name: 'Contribute on GitHub' }) as HTMLAnchorElement
    expect(changelogRepoLink.href).toBe('https://github.com/syntaxboybe/terminote')
    expect(changelogRepoLink.target).toBe('_blank')
    expect(changelogRepoLink.rel).toContain('noopener')

    expect((await axe.run(document.body)).violations).toEqual([])
  })

  it('starts with no default folders and lets users create unfiled notes and delete any folder', async () => {
    render(<App />)

    expect(document.querySelectorAll('[data-folder-name]')).toHaveLength(0)
    expect(screen.getByText('No folders yet.')).toBeTruthy()
    const addNewFolderBtn = screen.getByRole('button', { name: 'Add new folder' })
    expect(addNewFolderBtn.textContent).toBe('[add new folder]')

    // Creating a note works with zero folders (unfiled under All notes)
    fireEvent.click(screen.getAllByRole('button', { name: 'New note' })[0])
    expect(screen.getByRole('textbox', { name: 'Note title' })).toBeTruthy()
    await waitFor(() => {
      const storedNotes = JSON.parse(localStorage.getItem('terminote.notes.v1') || '[]')
      expect(storedNotes).toHaveLength(1)
      expect(storedNotes[0].folder).toBe('')
    })

    // Fresh empty-state shortcut opens Create folder modal; even "Inbox" can be renamed or deleted
    fireEvent.click(addNewFolderBtn)
    const folderInput = screen.getByRole('textbox', { name: 'New folder name' })
    fireEvent.change(folderInput, { target: { value: 'Inbox' } })
    fireEvent.keyDown(folderInput, { key: 'Enter' })

    expect(screen.queryByRole('button', { name: 'Add new folder' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open actions for Inbox' }))
    expect(screen.getByRole('menuitem', { name: 'Rename folder' })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: 'Delete folder' })).toBeTruthy()
  })

  it('opens SlideDeck presentation mode via [present] button and Shift+V, blocks background shortcuts, and restores focus', async () => {
    const deckNote = {
      ...savedNote,
      title: 'Quarterly Demo',
      body: '## Highlights\n- Shipped slides\n\n## Next\n- Gather feedback',
    }
    localStorage.setItem('terminote.notes.v1', JSON.stringify([deckNote]))
    render(<App />)

    // Click [present] in editor toolbar
    const presentBtn = screen.getByRole('button', { name: 'Present as slides' })
    expect(presentBtn.textContent).toBe('[present]')
    presentBtn.focus()
    fireEvent.click(presentBtn)

    expect(screen.getByRole('dialog', { name: 'Presenting: Quarterly Demo' })).toBeTruthy()
    expect(screen.getByText('01 / 03')).toBeTruthy()

    // Background shortcuts (e.g. Shift+H help modal) must stay blocked while presenting
    fireEvent.keyDown(document, { key: 'H', shiftKey: true })
    expect(screen.queryByRole('dialog', { name: 'Keyboard shortcuts' })).toBeNull()

    // Navigate forward and exit with Escape -> restores focus to [present]
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(screen.getByText('02 / 03')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Presenting: Quarterly Demo' })).toBeNull()
    expect(document.activeElement).toBe(presentBtn)

    // Shift+V also opens presentation mode
    fireEvent.keyDown(document, { key: 'V', shiftKey: true })
    expect(screen.getByRole('dialog', { name: 'Presenting: Quarterly Demo' })).toBeTruthy()
    expect((await axe.run(document.body)).violations).toEqual([])
  })

  it('presents all notes inside one folder as a continuous multi-note deck via list [present] and folder [present folder]', async () => {
    const folderNotes = [
      { ...savedNote, id: 'n1', title: 'Part One', body: '## Intro\n- Context', folder: 'Talks' },
      { ...savedNote, id: 'n2', title: 'Part Two', body: '## Demo\n- Live run', folder: 'Talks' },
      { ...savedNote, id: 'n3', title: 'Other Note', body: 'Unrelated', folder: 'Other' },
    ]
    localStorage.setItem('terminote.folders.v1', JSON.stringify(['Talks', 'Other', 'Empty']))
    localStorage.setItem('terminote.notes.v1', JSON.stringify(folderNotes))
    render(<App />)

    // Select Talks folder and verify [present] mnemonic + Shift+E shortcut
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-folder-name="Talks"]')!)
    const presentFolderBtn = screen.getByRole('button', { name: 'Present folder notes' })
    expect(presentFolderBtn.querySelector('.mnemonic-key')?.textContent).toBe('e')
    expect(presentFolderBtn.getAttribute('data-tooltip')).toContain('Shift+E')

    fireEvent.keyDown(document, { key: 'E', shiftKey: true })
    expect(screen.getByRole('dialog', { name: 'Presenting: Talks' })).toBeTruthy()
    expect(screen.getByText('01 / 04')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Presenting: Talks' })).toBeNull()

    // Click list header [present]
    fireEvent.click(presentFolderBtn)

    expect(screen.getByRole('dialog', { name: 'Presenting: Talks' })).toBeTruthy()
    expect(screen.getByText('01 / 04')).toBeTruthy()
    expect(screen.getByText('Talks · Part One')).toBeTruthy()

    // Advance across Part One (2 slides) into Part Two (slide 3)
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(screen.getByText('02 / 04')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(screen.getByText('03 / 04')).toBeTruthy()
    expect(screen.getByText('Talks · Part Two')).toBeTruthy()
    expect((await axe.run(document.body)).violations).toEqual([])

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Presenting: Talks' })).toBeNull()

    // Launch via folder [menu] -> [present folder]
    fireEvent.click(screen.getByRole('button', { name: 'Open actions for Talks' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Present folder' }))
    expect(screen.getByRole('dialog', { name: 'Presenting: Talks' })).toBeTruthy()
    expect(screen.getByText('01 / 04')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })

    // Empty folder disables [present folder]
    fireEvent.click(screen.getByRole('button', { name: 'Open actions for Empty' }))
    expect((screen.getByRole('menuitem', { name: 'Present folder' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('displays TUI pane frame labels [folders], [notes], and dynamic [editor]/[preview]', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    render(<App />)

    const labels = [...document.querySelectorAll('.pane-frame-label')].map((el) => el.textContent)
    expect(labels).toEqual(['[folders]', '[notes]', '[editor]'])

    // Toggle editor into preview mode -> label switches to [preview]
    fireEvent.click(screen.getByRole('button', { name: 'Open editor actions' }))
    fireEvent.click(screen.getByRole('button', { name: 'Preview note' }))
    const previewLabels = [...document.querySelectorAll('.pane-frame-label')].map((el) => el.textContent)
    expect(previewLabels).toEqual(['[folders]', '[notes]', '[preview]'])

    // Toggle back to edit mode -> label switches back to [editor]
    fireEvent.click(screen.getByRole('button', { name: 'Open editor actions' }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit note' }))
    const editLabels = [...document.querySelectorAll('.pane-frame-label')].map((el) => el.textContent)
    expect(editLabels).toEqual(['[folders]', '[notes]', '[editor]'])

    expect((await axe.run(document.body)).violations).toEqual([])
  })

  it('defaults to 0px squared corners globally and lets users customize corner radius dynamically in [palette]', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    const { unmount } = render(<App />)

    expect(document.documentElement.style.getPropertyValue('--radius')).toBe('0px')
    expect(document.documentElement.style.getPropertyValue('--radius-sm')).toBe('0px')
    expect(document.documentElement.style.getPropertyValue('--radius-lg')).toBe('0px')

    // Open [palette] menu
    fireEvent.keyDown(document, { key: 'P', shiftKey: true })
    const radiusGroup = screen.getByRole('group', { name: 'Corner radius' })
    expect(radiusGroup).toBeTruthy()
    expect((await axe.run(document.body)).violations).toEqual([])

    // Arrow keys navigate from default theme item (index 1 of 7) into corner radius presets, Left/Right step presets, Enter applies
    for (let step = 0; step < 6; step += 1) {
      fireEvent.keyDown(document, { key: 'ArrowDown' })
    }
    const squareBtn = screen.getByRole('button', { name: 'Corner radius: square (0px)' })
    const subtleBtn = screen.getByRole('button', { name: 'Corner radius: subtle (2px)' })
    const softBtn = screen.getByRole('button', { name: 'Corner radius: soft (4px)' })
    expect(document.activeElement).toBe(squareBtn)

    fireEvent.keyDown(document, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(subtleBtn)
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(softBtn)
    fireEvent.keyDown(document, { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(subtleBtn)
    fireEvent.keyDown(document, { key: 'Enter' })
    expect(document.documentElement.style.getPropertyValue('--radius')).toBe('2px')
    expect(localStorage.getItem('terminote.radius.v1')).toBe('2')

    // Select [round 8px] preset -> updates CSS variables live and persists
    fireEvent.click(screen.getByRole('button', { name: 'Corner radius: round (8px)' }))
    expect(document.documentElement.style.getPropertyValue('--radius')).toBe('8px')
    expect(document.documentElement.style.getPropertyValue('--radius-sm')).toBe('4px')
    expect(document.documentElement.style.getPropertyValue('--radius-lg')).toBe('12px')
    expect(localStorage.getItem('terminote.radius.v1')).toBe('8')

    // Typing digits in custom input must not trigger theme shortcuts
    const customInput = screen.getByRole('spinbutton', { name: 'Custom corner radius in pixels' })
    fireEvent.focus(customInput)
    fireEvent.keyDown(customInput, { key: '2' })
    expect(document.querySelector('.theme-menu')).toBeTruthy()
    fireEvent.change(customInput, { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply custom corner radius' }))
    expect(document.documentElement.style.getPropertyValue('--radius')).toBe('12px')
    expect(localStorage.getItem('terminote.radius.v1')).toBe('12')

    // Persists across remount
    unmount()
    document.documentElement.style.removeProperty('--radius')
    render(<App />)
    expect(document.documentElement.style.getPropertyValue('--radius')).toBe('12px')
  })

  it('guards against duplicate folder names in modals and duplicate note titles in editor with inline feedback & blur auto-dedupe', async () => {
    localStorage.setItem('terminote.folders.v1', JSON.stringify(['Work', 'Personal']))
    localStorage.setItem('terminote.notes.v1', JSON.stringify([
      { ...savedNote, id: 'dup-1', title: 'Roadmap', folder: 'Work' },
      { ...savedNote, id: 'dup-2', title: 'Scratch', folder: 'Work', updatedAt: savedNote.updatedAt + 10 },
    ]))
    render(<App />)

    // Create folder modal flags case-insensitive duplicate and disables submit
    fireEvent.click(screen.getByRole('button', { name: 'Add folder' }))
    const folderInput = screen.getByRole('textbox', { name: 'New folder name' })
    fireEvent.change(folderInput, { target: { value: '  work ' } })
    expect(screen.getByRole('alert').textContent).toContain('already exists')
    const createBtn = screen.getByRole<HTMLButtonElement>('button', { name: 'Create folder' })
    expect(createBtn.disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    // Rename folder modal blocks case-insensitive collision with sibling
    fireEvent.click(screen.getByRole('button', { name: 'Open actions for Personal' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename folder' }))
    const renameInput = screen.getByRole('textbox', { name: 'New folder name' })
    fireEvent.change(renameInput, { target: { value: 'WORK' } })
    expect(screen.getByRole('alert').textContent).toContain('already exists')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Rename folder' }).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    // Switch back to All notes, select Scratch (dup-2), then type duplicate title "roadmap" -> live warning & auto-dedupe on blur
    fireEvent.click(screen.getByRole('button', { name: 'All notes' }))
    fireEvent.click(screen.getByText('Scratch'))
    const titleInput = screen.getByRole<HTMLInputElement>('textbox', { name: 'Note title' })
    fireEvent.change(titleInput, { target: { value: 'roadmap' } })
    expect(titleInput.getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByRole('alert').textContent).toContain('Duplicate title in this folder')
    expect(screen.getByRole('button', { name: '[use "roadmap (2)"]' })).toBeTruthy()
    fireEvent.blur(titleInput)
    expect(titleInput.value).toBe('roadmap (2)')
    expect(titleInput.getAttribute('aria-invalid')).toBeNull()
  })
})
