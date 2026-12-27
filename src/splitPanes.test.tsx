// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const seedNotes = [
  {
    id: 'note-alpha',
    title: 'Alpha Note',
    body: 'Alpha body content',
    folder: 'Inbox',
    tags: ['alpha'],
    status: 'active' as const,
    createdAt: 1,
    updatedAt: 2,
  },
  {
    id: 'note-beta',
    title: 'Beta Note',
    body: 'Beta body content',
    folder: 'Inbox',
    tags: ['beta'],
    status: 'in-progress' as const,
    createdAt: 1,
    updatedAt: 1,
  },
]

describe('split panes workspace', () => {
  beforeEach(() => {
    HTMLElement.prototype.scrollIntoView = vi.fn()
    localStorage.clear()
    localStorage.setItem('terminote.notes.v1', JSON.stringify(seedNotes))
  })

  afterEach(() => {
    cleanup()
  })

  it('splits panes right and down via [workspace] menu and Normal-mode shortcuts, then zooms, closes, and resets', () => {
    render(<App />)

    expect(document.querySelectorAll('[data-pane="editor"]')).toHaveLength(1)

    // Open [workspace] menu with Shift+W and trigger [split right] with key 1
    fireEvent.keyDown(document, { key: 'W', shiftKey: true })
    const wsMenu = screen.getByRole('menu', { name: 'Workspace panes' })
    expect(within(wsMenu).getByRole('menuitem', { name: 'Split right' })).toBeTruthy()
    expect(within(wsMenu).getByRole('menuitem', { name: 'Split down' })).toBeTruthy()
    fireEvent.keyDown(document, { key: '1' })
    expect(document.querySelectorAll('[data-pane="editor"]')).toHaveLength(2)

    // Split down with Normal-mode '-' shortcut
    fireEvent.keyDown(document, { key: '-' })
    expect(document.querySelectorAll('[data-pane="editor"]')).toHaveLength(3)
    expect(document.querySelector('.pane-split-column')).toBeTruthy()

    // Zoom focused pane with Normal-mode 'z' shortcut
    fireEvent.keyDown(document, { key: 'z' })
    expect(document.querySelector('.workspace-zoomed')).toBeTruthy()
    expect(document.querySelectorAll('[data-pane]')).toHaveLength(1)

    // Unzoom with 'z'
    fireEvent.keyDown(document, { key: 'z' })
    expect(document.querySelector('.workspace-zoomed')).toBeNull()
    expect(document.querySelectorAll('[data-pane="editor"]')).toHaveLength(3)

    // Close focused pane with 'q'
    fireEvent.keyDown(document, { key: 'q' })
    expect(document.querySelectorAll('[data-pane="editor"]')).toHaveLength(2)

    // Reset default 3-pane layout with '='
    fireEvent.keyDown(document, { key: '=' })
    expect(document.querySelectorAll('[data-pane="editor"]')).toHaveLength(1)
    expect(document.querySelectorAll('[data-pane]')).toHaveLength(3)
  })

  it('opens herdr-style right-click pane context menu on panes, swaps/closes/reopens folders, and preserves native menu inside text inputs', () => {
    render(<App />)

    const titleInput = screen.getByRole('textbox', { name: 'Note title' })
    fireEvent.contextMenu(titleInput)
    expect(screen.queryByRole('menu', { name: 'Pane actions' })).toBeNull()

    const bodyInput = screen.getByRole('textbox', { name: 'Note body' })
    fireEvent.contextMenu(bodyInput)
    expect(screen.queryByRole('menu', { name: 'Pane actions' })).toBeNull()

    // Right-clicking sidebar pane opens context menu with Swap with focused (list is focused initially)
    const sidebar = document.querySelector<HTMLElement>('[data-pane="sidebar"]')!
    fireEvent.contextMenu(sidebar, { clientX: 120, clientY: 160 })
    const ctxMenu = screen.getByRole('menu', { name: 'Pane actions' })
    expect(within(ctxMenu).getByRole('menuitem', { name: 'Swap with focused pane' })).toBeTruthy()

    // Close sidebar via context menu
    fireEvent.click(within(ctxMenu).getByRole('menuitem', { name: 'Close pane' }))
    expect(document.querySelector('[data-pane="sidebar"]')).toBeNull()

    // Reopen folders pane via [workspace] menu
    fireEvent.keyDown(document, { key: 'W', shiftKey: true })
    const wsMenu = screen.getByRole('menu', { name: 'Workspace panes' })
    fireEvent.click(within(wsMenu).getByRole('menuitem', { name: 'Open folders pane' }))
    expect(document.querySelector('[data-pane="sidebar"]')).toBeTruthy()
  })

  it('allows two editor panes to view and edit different notes independently with separate preview states', () => {
    render(<App />)

    // Focus the first editor pane and split right with '|'
    const firstEditor = document.querySelector<HTMLElement>('[data-pane="editor"]')!
    fireEvent.mouseDown(firstEditor)
    fireEvent.keyDown(document, { key: '|' })

    const editors = [...document.querySelectorAll<HTMLElement>('[data-pane="editor"]')]
    expect(editors).toHaveLength(2)

    // Newly created second editor is focused; clicking Beta Note loads it into second editor while first stays on Alpha Note
    const betaCard = document.querySelector<HTMLElement>('[data-note-id="note-beta"]')!
    fireEvent.click(betaCard)

    const updatedEditors = [...document.querySelectorAll<HTMLElement>('[data-pane="editor"]')]
    expect(within(updatedEditors[0]).getByRole<HTMLInputElement>('textbox', { name: 'Note title' }).value).toBe('Alpha Note')
    expect(within(updatedEditors[1]).getByRole<HTMLInputElement>('textbox', { name: 'Note title' }).value).toBe('Beta Note')

    // Toggle preview on only the second editor pane; first stays in edit mode
    fireEvent.click(within(updatedEditors[1]).getByRole('button', { name: 'Open editor actions' }))
    fireEvent.click(within(updatedEditors[1]).getByRole('button', { name: 'Preview note' }))

    expect(updatedEditors[0].querySelector('textarea.body-input')).toBeTruthy()
    expect(updatedEditors[1].querySelector('.markdown-preview')).toBeTruthy()
  })

  it('never duplicates an already-open note across split editor panes when only 1 note exists', () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([seedNotes[0]]))
    render(<App />)

    // Split down with only 1 note in workspace: new pane opens empty instead of duplicating Alpha Note
    const firstEditor = document.querySelector<HTMLElement>('[data-pane="editor"]')!
    fireEvent.mouseDown(firstEditor)
    fireEvent.keyDown(document, { key: '-' })

    const editors = [...document.querySelectorAll<HTMLElement>('[data-pane="editor"]')]
    expect(editors).toHaveLength(2)
    expect(within(editors[0]).getByRole<HTMLInputElement>('textbox', { name: 'Note title' }).value).toBe('Alpha Note')
    expect(within(editors[1]).queryByRole('textbox', { name: 'Note title' })).toBeNull()
    expect(within(editors[1]).getByText('Nothing open')).toBeTruthy()

    // Clicking Alpha Note in the list focuses the existing pane instead of duplicating it into the empty pane
    fireEvent.click(document.querySelector<HTMLElement>('[data-note-id="note-alpha"]')!)
    const afterClickEditors = [...document.querySelectorAll<HTMLElement>('[data-pane="editor"]')]
    expect(afterClickEditors[0].className).toContain('pane-focused')
    expect(within(afterClickEditors[1]).getByText('Nothing open')).toBeTruthy()

    // Creating a note from the empty pane opens the new note right in that pane
    fireEvent.click(within(afterClickEditors[1]).getByRole('button', { name: 'New note' }))
    const afterCreateEditors = [...document.querySelectorAll<HTMLElement>('[data-pane="editor"]')]
    expect(within(afterCreateEditors[0]).getByRole<HTMLInputElement>('textbox', { name: 'Note title' }).value).toBe('Alpha Note')
    expect(within(afterCreateEditors[1]).getByRole<HTMLInputElement>('textbox', { name: 'Note title' }).value).toBe('Untitled note')
  })

  it('renders a small close button on each editor pane frame, closes the targeted pane, and disables closing the last pane', () => {
    render(<App />)

    // Only editor panes get the frame close button (not folders or notes)
    expect(document.querySelector('.pane-frame-sidebar .pane-frame-close')).toBeNull()
    expect(document.querySelector('.pane-frame-list .pane-frame-close')).toBeNull()
    expect(document.querySelectorAll('.pane-frame-editor .pane-frame-close')).toHaveLength(1)

    // Focus editor and split down -> two editor panes, each with its own close button
    const firstEditor = document.querySelector<HTMLElement>('[data-pane="editor"]')!
    fireEvent.mouseDown(firstEditor)
    fireEvent.keyDown(document, { key: '-' })

    const editorFrames = [...document.querySelectorAll<HTMLElement>('.pane-frame-editor')]
    expect(editorFrames).toHaveLength(2)
    expect(within(editorFrames[0]).getByRole('button', { name: 'Close editor pane' })).toBeTruthy()
    expect(within(editorFrames[1]).getByRole('button', { name: 'Close editor pane' })).toBeTruthy()

    // Second editor is focused; clicking the unfocused first editor's close button closes only the first and keeps second focused
    expect(editorFrames[1].className).toContain('pane-focused')
    const firstCloseBtn = within(editorFrames[0]).getByRole('button', { name: 'Close editor pane' })
    fireEvent.mouseDown(firstCloseBtn)
    fireEvent.click(firstCloseBtn)

    const remainingEditors = [...document.querySelectorAll<HTMLElement>('.pane-frame-editor')]
    expect(remainingEditors).toHaveLength(1)
    expect(remainingEditors[0].className).toContain('pane-focused')
    expect(within(remainingEditors[0]).getByRole<HTMLInputElement>('textbox', { name: 'Note title' }).value).toBe('Beta Note')

    // Close sidebar and list panes so only 1 editor pane remains in workspace -> its close button becomes disabled
    const sidebar = document.querySelector<HTMLElement>('[data-pane="sidebar"]')!
    fireEvent.mouseDown(sidebar)
    fireEvent.keyDown(document, { key: 'q' })
    const list = document.querySelector<HTMLElement>('[data-pane="list"]')!
    fireEvent.mouseDown(list)
    fireEvent.keyDown(document, { key: 'q' })

    expect(document.querySelectorAll('[data-pane]')).toHaveLength(1)
    const lastCloseBtn = screen.getByRole<HTMLButtonElement>('button', { name: 'Close editor pane' })
    expect(lastCloseBtn.disabled).toBe(true)
    fireEvent.click(lastCloseBtn)
    expect(document.querySelectorAll('[data-pane="editor"]')).toHaveLength(1)
  })

  it('moves focus between top and bottom split editor panes with ArrowDown/ArrowUp (and j/k) without trapping focus in title input', async () => {
    render(<App />)

    // Split the editor pane vertically (top editor + bottom editor)
    const firstEditor = document.querySelector<HTMLElement>('[data-pane="editor"]')!
    fireEvent.mouseDown(firstEditor)
    fireEvent.keyDown(document, { key: '-' })

    const getEditorFrames = () => [...document.querySelectorAll<HTMLElement>('.pane-frame-editor')]
    expect(getEditorFrames()).toHaveLength(2)

    // Move focus left from bottom editor directly to [notes] list pane
    fireEvent.keyDown(document, { key: 'ArrowLeft' })
    await new Promise((resolve) => window.setTimeout(resolve, 10))
    expect(document.querySelector('.pane-frame-list')?.className).toContain('pane-focused')

    // Move right from [notes] into top editor pane; wait for async focus effect
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    await new Promise((resolve) => window.setTimeout(resolve, 10))
    expect(getEditorFrames()[0].className).toContain('pane-focused')
    // Navigating into an editor pane in Normal mode must NOT trap focus inside the title input
    expect(document.activeElement?.tagName).not.toBe('INPUT')
    expect(document.activeElement?.tagName).not.toBe('TEXTAREA')

    // ArrowDown from top editor moves focus to bottom editor
    fireEvent.keyDown(document.activeElement || document, { key: 'ArrowDown' })
    await new Promise((resolve) => window.setTimeout(resolve, 10))
    expect(getEditorFrames()[1].className).toContain('pane-focused')
    expect(getEditorFrames()[0].className).not.toContain('pane-focused')

    // ArrowUp from bottom editor moves focus back to top editor
    fireEvent.keyDown(document.activeElement || document, { key: 'ArrowUp' })
    await new Promise((resolve) => window.setTimeout(resolve, 10))
    expect(getEditorFrames()[0].className).toContain('pane-focused')
    expect(getEditorFrames()[1].className).not.toContain('pane-focused')

    // j / k also move down / up between split editor panes
    fireEvent.keyDown(document.activeElement || document, { key: 'j' })
    await new Promise((resolve) => window.setTimeout(resolve, 10))
    expect(getEditorFrames()[1].className).toContain('pane-focused')

    fireEvent.keyDown(document.activeElement || document, { key: 'k' })
    await new Promise((resolve) => window.setTimeout(resolve, 10))
    expect(getEditorFrames()[0].className).toContain('pane-focused')

    // ArrowRight on top editor does NOT falsely jump to bottom editor (nothing is to the right)
    fireEvent.keyDown(document.activeElement || document, { key: 'ArrowRight' })
    await new Promise((resolve) => window.setTimeout(resolve, 10))
    expect(getEditorFrames()[0].className).toContain('pane-focused')
  })

  it('opens and toggles the Pane actions menu at the bottom-right of the focused pane with w in Normal mode (and not Shift+F10)', () => {
    render(<App />)

    const listPane = document.querySelector<HTMLElement>('[data-pane="list"]')!
    vi.spyOn(listPane, 'getBoundingClientRect').mockReturnValue({
      left: 200,
      top: 60,
      right: 600,
      bottom: 700,
      width: 400,
      height: 640,
      x: 200,
      y: 60,
      toJSON: () => ({}),
    })

    // Normal mode 'w' opens Pane actions menu anchored at the bottom-right of focused list pane
    fireEvent.keyDown(document, { key: 'w' })
    const menu = screen.getByRole('menu', { name: 'Pane actions' })
    expect(within(menu).getByRole('menuitem', { name: 'Split right' })).toBeTruthy()
    expect(within(menu).getByRole('menuitem', { name: 'Switch pane to editor' })).toBeTruthy()
    expect(menu.style.right).toBe(`${Math.max(12, Math.round(window.innerWidth - 600 + 14))}px`)
    expect(menu.style.bottom).toBe(`${Math.max(12, Math.round(window.innerHeight - 700 + 14))}px`)
    expect(menu.style.left).toBe('')
    expect(menu.style.top).toBe('')

    // Pressing 'w' again closes it
    fireEvent.keyDown(document, { key: 'w' })
    expect(screen.queryByRole('menu', { name: 'Pane actions' })).toBeNull()

    // Shift+F10 does not open the menu
    fireEvent.keyDown(document, { key: 'F10', shiftKey: true })
    expect(screen.queryByRole('menu', { name: 'Pane actions' })).toBeNull()

    // Pressing 'w' then '2' triggers [split down] on focused pane
    fireEvent.keyDown(document, { key: 'w' })
    expect(screen.getByRole('menu', { name: 'Pane actions' })).toBeTruthy()
    fireEvent.keyDown(document, { key: '2' })
    expect(screen.queryByRole('menu', { name: 'Pane actions' })).toBeNull()
    expect(document.querySelectorAll('[data-pane="editor"]')).toHaveLength(2)

    // Typing 'w' inside a text input (Insert mode) does NOT open Pane actions
    const titleInputs = screen.getAllByRole('textbox', { name: 'Note title' })
    titleInputs[0].focus()
    fireEvent.keyDown(titleInputs[0], { key: 'w' })
    expect(screen.queryByRole('menu', { name: 'Pane actions' })).toBeNull()
  })

  it('reorders panes with < / > and { / } shortcuts so notes can sit left, editor center, and folders right', () => {
    render(<App />)

    const paneOrder = () => [...document.querySelectorAll<HTMLElement>('[data-pane]')].map((el) => el.dataset.pane)
    expect(paneOrder()).toEqual(['sidebar', 'list', 'editor'])

    // Focus folders (sidebar) and press '>' twice -> [notes | editor | folders]
    fireEvent.mouseDown(document.querySelector<HTMLElement>('[data-pane="sidebar"]')!)
    fireEvent.keyDown(document, { key: '>', shiftKey: true })
    expect(paneOrder()).toEqual(['list', 'sidebar', 'editor'])
    // Focus follows moved folders pane
    expect(document.querySelector('.pane-frame-sidebar')?.className).toContain('pane-focused')

    fireEvent.keyDown(document, { key: '>', shiftKey: true })
    expect(paneOrder()).toEqual(['list', 'editor', 'sidebar'])
    expect(document.querySelector('.pane-frame-sidebar')?.className).toContain('pane-focused')

    // Press '<' once -> moves folders back to center
    fireEvent.keyDown(document, { key: '<', shiftKey: true })
    expect(paneOrder()).toEqual(['list', 'sidebar', 'editor'])

    // Vertical split editor: '{' / '}' swaps top and bottom editor panes
    fireEvent.mouseDown(document.querySelector<HTMLElement>('[data-pane="editor"]')!)
    fireEvent.keyDown(document, { key: '-' })
    const editorTitles = () => [...document.querySelectorAll<HTMLElement>('[data-pane="editor"]')].map(
      (pane) => within(pane).getByRole<HTMLInputElement>('textbox', { name: 'Note title' }).value,
    )
    expect(editorTitles()).toEqual(['Alpha Note', 'Beta Note'])
    fireEvent.keyDown(document, { key: '{', shiftKey: true })
    expect(editorTitles()).toEqual(['Beta Note', 'Alpha Note'])
    fireEvent.keyDown(document, { key: '}', shiftKey: true })
    expect(editorTitles()).toEqual(['Alpha Note', 'Beta Note'])
  })

  it('swaps panes via mouse drag-and-drop on pane frame labels and shows drop target feedback', () => {
    render(<App />)

    const paneOrder = () => [...document.querySelectorAll<HTMLElement>('[data-pane]')].map((el) => el.dataset.pane)
    expect(paneOrder()).toEqual(['sidebar', 'list', 'editor'])

    const sidebarHandle = document.querySelector<HTMLElement>('[data-pane-drag-handle="pane-sidebar"]')!
    const editorFrame = document.querySelector<HTMLElement>('.pane-frame-editor')!
    expect(sidebarHandle).toBeTruthy()
    expect(sidebarHandle.getAttribute('draggable')).toBe('true')

    const dataTransfer = {
      effectAllowed: '',
      dropEffect: '',
      setData: vi.fn(),
      getData: vi.fn(() => 'pane-sidebar'),
    }

    fireEvent.dragStart(sidebarHandle, { dataTransfer })
    expect(document.querySelector('.pane-frame-sidebar')?.className).toContain('pane-dragging')

    fireEvent.dragOver(editorFrame, { dataTransfer })
    expect(editorFrame.className).toContain('pane-drop-target')
    expect(editorFrame.textContent).toContain('[drop to swap]')

    fireEvent.drop(editorFrame, { dataTransfer })
    fireEvent.dragEnd(sidebarHandle, { dataTransfer })

    expect(paneOrder()).toEqual(['editor', 'list', 'sidebar'])
    expect(document.querySelector('.pane-frame-sidebar')?.className).toContain('pane-focused')
    expect(document.querySelector('.pane-drop-target')).toBeNull()
  })
})
