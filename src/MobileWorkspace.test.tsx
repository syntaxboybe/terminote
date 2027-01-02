// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import axe from 'axe-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { buildWorkspaceZip } from './workspaceTransfer'

const seedNotes = [
  {
    id: 'm-1',
    title: 'Mobile roadmap',
    body: '## Launch checklist\n- [x] Sketch wireframes\n- [ ] Build note editor\n\n```bash\nnpm run dev\n```',
    folder: 'Projects/Terminote',
    tags: ['mobile', 'design'],
    status: 'in-progress' as const,
    pinned: true,
    createdAt: 1000,
    updatedAt: 2000,
  },
  {
    id: 'm-2',
    title: 'Daily log',
    body: 'Today progress and next steps.',
    folder: 'Personal',
    tags: ['daily'],
    status: 'active' as const,
    createdAt: 1000,
    updatedAt: 1500,
  },
]

function mockMobileViewport(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('max-width: 900px') ? matches : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
}

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn()
  localStorage.clear()
  localStorage.setItem('terminote.notes.v1', JSON.stringify(seedNotes))
  localStorage.setItem('terminote.folders.v1', JSON.stringify(['Projects', 'Projects/Terminote', 'Personal']))
  mockMobileViewport(true)
})

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  delete window.TerminoteNative
  delete window.__terminoteUpdateStatus
  vi.restoreAllMocks()
})

describe('MobileWorkspace shell (<= 900px)', () => {
  it('renders bottom nav, PINNED + RECENT note cards with excerpts, fullscreen editor with Markdown toolbar & interactive Preview checkboxes, and passes axe audit', async () => {
    render(<App />)

    // Bottom navigation with 5 thumb-zone items in [folders], [notes], [new], [tags], [trash] order
    const nav = screen.getByRole('navigation', { name: 'Mobile navigation' })
    const navLabels = within(nav).getAllByRole('button').map((btn) => btn.textContent?.trim())
    expect(navLabels).toEqual(['[folders]', '[notes]', '[new]', '[tags]', '[trash]'])
    expect(within(nav).getByRole('button', { name: '[folders]' })).toBeTruthy()
    expect(within(nav).getByRole('button', { name: '[notes]' })).toBeTruthy()
    expect(within(nav).getByRole('button', { name: 'New note' })).toBeTruthy()
    expect(within(nav).getByRole('button', { name: '[tags]' })).toBeTruthy()
    expect(within(nav).getByRole('button', { name: '[trash]' })).toBeTruthy()

    // Mobile starts on [folders] menu with focused TUI pane frame & notched label
    expect(document.querySelector('.m-pane-frame.pane-focused .m-pane-frame-label')?.textContent).toBe('[folders]')
    expect(within(nav).getByRole('button', { name: '[folders]' }).getAttribute('aria-current')).toBe('page')

    // Switch to [notes] tab and verify focused TUI pane frame & notched label
    fireEvent.click(within(nav).getByRole('button', { name: '[notes]' }))
    expect(document.querySelector('.m-pane-frame.pane-focused .m-pane-frame-label')?.textContent).toBe('[notes]')

    // PINNED and RECENT groups with 1-line excerpt
    expect(screen.getByText('PINNED')).toBeTruthy()
    expect(screen.getByText('RECENT')).toBeTruthy()
    expect(screen.getByText('Launch checklist')).toBeTruthy()
    expect(screen.getByText('Today progress and next steps.')).toBeTruthy()

    // Passes axe accessibility audit on Notes screen
    expect((await axe.run(document.body)).violations).toEqual([])

    // Tap Mobile roadmap -> opens fullscreen Editor in Preview mode (since note has body)
    fireEvent.click(screen.getByText('Mobile roadmap'))
    expect(screen.queryByRole('navigation', { name: 'Mobile navigation' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Back to Terminote' })).toBeTruthy()
    expect(document.querySelector('.m-pane-frame.pane-focused .m-pane-frame-label')?.textContent).toBe('[preview]')

    // Interactive Preview checkbox toggles task directly in note body
    const taskBox = screen.getByRole('checkbox', { name: 'Check Build note editor' })
    expect(taskBox.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(taskBox)
    expect(screen.getByRole('checkbox', { name: 'Uncheck Build note editor' }).getAttribute('aria-checked')).toBe('true')

    // Switch to [edit] tab -> sticky Markdown toolbar appears and inserts task syntax
    fireEvent.click(screen.getByRole('tab', { name: '[edit]' }))
    const toolbar = screen.getByRole('toolbar', { name: 'Markdown formatting' })
    const bodyInput = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Note body' })
    bodyInput.setSelectionRange(bodyInput.value.length, bodyInput.value.length)
    fireEvent.click(within(toolbar).getByRole('button', { name: 'Insert task checkbox' }))
    expect(bodyInput.value).toContain('- [ ] ')

    // Passes axe accessibility audit inside fullscreen Editor & updates pane label to [editor]
    expect(document.querySelector('.m-pane-frame.pane-focused .m-pane-frame-label')?.textContent).toBe('[editor]')
    expect((await axe.run(document.body)).violations).toEqual([])

    // Unpin note and return to Notes list -> PINNED group disappears
    fireEvent.click(screen.getByRole('button', { name: 'Unpin note' }))
    fireEvent.click(screen.getByRole('button', { name: 'Back to Terminote' }))
    expect(screen.queryByText('PINNED')).toBeNull()
    expect(screen.getByRole('navigation', { name: 'Mobile navigation' })).toBeTruthy()
  })

  it('supports Folders, Tags filtering, tabbed Board status move, and Settings bottom sheet -> SyncModal', async () => {
    render(<App />)

    // Starts on [folders] tab; switch to [notes] -> Board view and move Daily log from Active -> Doing (in-progress)
    const nav = screen.getByRole('navigation', { name: 'Mobile navigation' })
    expect(document.querySelector('.m-pane-frame.pane-focused .m-pane-frame-label')?.textContent).toBe('[folders]')
    fireEvent.click(within(nav).getByRole('button', { name: '[notes]' }))
    fireEvent.click(screen.getByRole('button', { name: 'Board view' }))
    expect(document.querySelector('.m-pane-frame.pane-focused .m-pane-frame-label')?.textContent).toBe('[board]')
    expect(screen.getByRole('tablist', { name: 'Board status columns' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Move Daily log to doing' }))
    fireEvent.click(screen.getByRole('button', { name: 'List view' }))
    expect(document.querySelector('.m-pane-frame.pane-focused .m-pane-frame-label')?.textContent).toBe('[notes]')

    // Switch to Tags tab and tap #mobile -> filters Notes to Mobile roadmap only
    fireEvent.click(within(nav).getByRole('button', { name: '[tags]' }))
    expect(document.querySelector('.m-pane-frame.pane-focused .m-pane-frame-label')?.textContent).toBe('[tags]')
    expect(screen.getByText('#mobile')).toBeTruthy()
    fireEvent.click(screen.getByText('#mobile'))
    expect(screen.getByText('Mobile roadmap')).toBeTruthy()
    expect(screen.queryByText('Daily log')).toBeNull()

    // Switch to Folders tab, verify tree connectors & collapse/expand, pass axe audit, and tap Personal
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Mobile navigation' })).getByRole('button', { name: '[folders]' }))
    expect(document.querySelector('.m-pane-frame.pane-focused .m-pane-frame-label')?.textContent).toBe('[folders]')
    expect(document.querySelectorAll('.m-folder-tree-parent-stem').length).toBeGreaterThanOrEqual(1)
    expect(document.querySelectorAll('.m-folder-tree-segment').length).toBeGreaterThanOrEqual(1)
    expect(document.querySelectorAll('.m-folder-main .folder-icon').length).toBe(3)
    expect((await axe.run(document.body)).violations).toEqual([])

    // Collapse Projects -> hides child and removes parent stem, Expand restores them
    fireEvent.click(screen.getByRole('button', { name: 'Collapse Projects' }))
    expect(document.querySelector('[data-folder-name="Projects/Terminote"]')).toBeNull()
    expect(document.querySelectorAll('.m-folder-tree-parent-stem').length).toBe(0)
    fireEvent.click(screen.getByRole('button', { name: 'Expand Projects' }))
    expect(document.querySelector('[data-folder-name="Projects/Terminote"]')).toBeTruthy()
    expect(document.querySelectorAll('.m-folder-tree-parent-stem').length).toBe(1)

    fireEvent.click(document.querySelector<HTMLElement>('[data-folder-name="Personal"]')!)
    expect(screen.getByText('Daily log')).toBeTruthy()
    expect(screen.queryByText('Mobile roadmap')).toBeNull()

    // Open Settings bottom sheet -> Sync & agent bridge opens SyncModal
    fireEvent.click(screen.getByRole('button', { name: 'Workspace settings' }))
    const sheet = screen.getByRole('dialog', { name: 'Workspace settings' })
    expect((await axe.run(document.body)).violations).toEqual([])
    fireEvent.click(within(sheet).getByRole('button', { name: /sync & agent bridge/i }))
    expect(screen.getByRole('dialog', { name: 'Sync & Agent Bridge' })).toBeTruthy()
  })

  it('shows in-app update confirmation modal in Android APK, supports [later] -> topbar [update], and triggers native installer on [update now]', async () => {
    const installApkUpdate = vi.fn(() => true)
    window.TerminoteNative = { installApkUpdate }
    const sha = 'b'.repeat(64)
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({
        version: '0.1.0-beta.11',
        buildId: '20270102100000',
        apkUrl: 'https://syntaxboybe.github.io/terminote/terminote-android.apk',
        sizeBytes: 245000,
        sha256: sha,
      }), { status: 200 }),
    )

    render(<App />)

    const updateDialog = await screen.findByRole('dialog', { name: 'Update Terminote to v0.1.0-beta.11?' })
    expect(updateDialog).toBeTruthy()
    expect((await axe.run(document.body)).violations).toEqual([])

    // Dismiss with [later] -> modal closes, topbar [update] badge remains visible
    fireEvent.click(within(updateDialog).getByRole('button', { name: '[later]' }))
    expect(screen.queryByRole('dialog', { name: 'Update Terminote to v0.1.0-beta.11?' })).toBeNull()
    const topUpdateBtn = screen.getByRole('button', { name: 'Update available' })
    expect(topUpdateBtn).toBeTruthy()

    // Reopen via topbar [update] and confirm [update now]
    fireEvent.click(topUpdateBtn)
    const reopened = screen.getByRole('dialog', { name: 'Update Terminote to v0.1.0-beta.11?' })
    fireEvent.click(within(reopened).getByRole('button', { name: '[update now]' }))

    await waitFor(() => {
      expect(installApkUpdate).toHaveBeenCalledWith(
        'https://syntaxboybe.github.io/terminote/terminote-android.apk',
        sha,
      )
    })
    expect(screen.getByText(/Downloading update package/i)).toBeTruthy()
  })

  it('supports unified mobile Import & Export (including empty folders & preferences) and per-folder [export folder]', async () => {
    render(<App />)

    // Verify [export folder] is available in mobile folder actions sheet
    const nav = screen.getByRole('navigation', { name: 'Mobile navigation' })
    fireEvent.click(within(nav).getByRole('button', { name: '[folders]' }))
    fireEvent.click(screen.getByRole('button', { name: 'More actions for Projects' }))
    const folderSheet = screen.getByRole('dialog', { name: 'Folder actions for Projects' })
    expect(within(folderSheet).getByRole('button', { name: '[export folder]' })).toBeTruthy()
    fireEvent.click(within(folderSheet).getByRole('button', { name: 'Close folder actions' }))

    // Open Settings -> Import & Export -> upload unified workspace .zip containing an empty folder + note + theme
    fireEvent.click(screen.getByRole('button', { name: 'Workspace settings' }))
    const settingsSheet = screen.getByRole('dialog', { name: 'Workspace settings' })
    fireEvent.click(within(settingsSheet).getByRole('button', { name: /import & export/i }))

    const ioSheet = screen.getByRole('dialog', { name: 'Import and export' })
    expect(within(ioSheet).getByRole('button', { name: '[export all data]' })).toBeTruthy()
    const fileInput = ioSheet.querySelector<HTMLInputElement>('input[type="file"]')!

    const zipBytes = buildWorkspaceZip({
      notes: [
        {
          id: 'xfer-1',
          title: 'Transferred from desktop',
          body: 'Synced cleanly',
          folder: 'Imported/Active',
          tags: [],
          status: 'active',
          createdAt: 100,
          updatedAt: 200,
        },
      ],
      folders: ['Imported', 'Imported/Active', 'Imported/EmptySub'],
      hiddenFolders: [],
      images: {},
      preferences: { theme: 'dracula', radiusPx: 4 },
    })
    const zipFile = new File([Uint8Array.from(zipBytes)], 'terminote-workspace-2027-01-01.zip', { type: 'application/zip' })
    Object.defineProperty(zipFile, 'arrayBuffer', {
      value: async () => Uint8Array.from(zipBytes).buffer,
    })

    fireEvent.change(fileInput, { target: { files: [zipFile] } })

    const importDialog = await screen.findByRole('dialog', { name: /import workspace data/i })
    expect(within(importDialog).getByText(/3 folders \(1 empty\)/i)).toBeTruthy()
    fireEvent.click(within(importDialog).getByRole('checkbox', { name: /apply theme, font & corner radius/i }))
    fireEvent.click(within(importDialog).getByRole('button', { name: '[merge data]' }))

    // Empty subfolder & note are merged into workspace and theme applied
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /import workspace data/i })).toBeNull()
    })
    expect(document.querySelector('.app-shell')?.className).toContain('theme-dracula')
    expect(JSON.parse(localStorage.getItem('terminote.folders.v1') || '[]')).toContain('Imported/EmptySub')
  })

  it('supports touch/pointer drag & drop for reordering notes, filing into folders via drop strip, and reordering/nesting folders', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([
      { id: 'n-a', title: 'Alpha', body: 'First', folder: 'Projects', tags: [], status: 'active', createdAt: 1, updatedAt: 300 },
      { id: 'n-b', title: 'Beta', body: 'Second', folder: 'Projects', tags: [], status: 'active', createdAt: 1, updatedAt: 200 },
    ]))
    localStorage.setItem('terminote.folders.v1', JSON.stringify(['Projects', 'Personal']))
    render(<App />)
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Mobile navigation' })).getByRole('button', { name: '[notes]' }))

    // Mock card rects for jsdom hit-testing: Alpha (y 100..160), Beta (y 170..230)
    const alphaCard = document.querySelector<HTMLElement>('[data-drop-note-id="n-a"]')!
    const betaCard = document.querySelector<HTMLElement>('[data-drop-note-id="n-b"]')!
    vi.spyOn(alphaCard, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 360, top: 100, bottom: 160, width: 360, height: 60, x: 0, y: 100, toJSON: () => ({}) } as DOMRect)
    vi.spyOn(betaCard, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 360, top: 170, bottom: 230, width: 360, height: 60, x: 0, y: 170, toJSON: () => ({}) } as DOMRect)

    // Drag Beta via [::] handle above Alpha's midpoint (y=110 -> before Alpha)
    const betaHandle = screen.getByRole('button', { name: 'Drag Beta' })
    fireEvent.pointerDown(betaHandle, { pointerId: 1, button: 0, clientX: 20, clientY: 200 })
    // Floating folder drop strip should appear while dragging a note
    expect(screen.getByRole('region', { name: 'Drop note into folder' })).toBeTruthy()
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 120, clientY: 110 })
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 120, clientY: 110 })

    // Verify Beta is now ordered before Alpha
    const orderedIds = [...document.querySelectorAll<HTMLElement>('[data-note-id]')].map((el) => el.dataset.noteId)
    expect(orderedIds).toEqual(['n-b', 'n-a'])

    // Drag Beta onto the Personal chip in the folder drop strip
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Drag Beta' }), { pointerId: 2, button: 0, clientX: 20, clientY: 120 })
    const personalChip = document.querySelector<HTMLElement>('[data-drop-note-folder="Personal"]')!
    vi.spyOn(personalChip, 'getBoundingClientRect').mockReturnValue({ left: 100, right: 200, top: 700, bottom: 740, width: 100, height: 40, x: 100, y: 700, toJSON: () => ({}) } as DOMRect)
    fireEvent.pointerMove(window, { pointerId: 2, clientX: 150, clientY: 720 })
    fireEvent.pointerUp(window, { pointerId: 2, clientX: 150, clientY: 720 })
    expect(document.querySelector('[data-note-id="n-b"] .m-note-folder')?.textContent).toBe('Personal')

    // Switch to Folders tab and drag Personal before Projects (top 20% of Projects row)
    const nav = screen.getByRole('navigation', { name: 'Mobile navigation' })
    fireEvent.click(within(nav).getByRole('button', { name: '[folders]' }))
    const projectsRow = document.querySelector<HTMLElement>('[data-drop-folder-row="Projects"]')!
    const personalRow = document.querySelector<HTMLElement>('[data-drop-folder-row="Personal"]')!
    vi.spyOn(projectsRow, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 360, top: 100, bottom: 150, width: 360, height: 50, x: 0, y: 100, toJSON: () => ({}) } as DOMRect)
    vi.spyOn(personalRow, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 360, top: 160, bottom: 210, width: 360, height: 50, x: 0, y: 160, toJSON: () => ({}) } as DOMRect)

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Drag folder Personal' }), { pointerId: 3, button: 0, clientX: 300, clientY: 185 })
    fireEvent.pointerMove(window, { pointerId: 3, clientX: 180, clientY: 105 })
    fireEvent.pointerUp(window, { pointerId: 3, clientX: 180, clientY: 105 })
    expect(JSON.parse(localStorage.getItem('terminote.folders.v1') || '[]')).toEqual(['Personal', 'Projects'])

    // Drag Projects into middle of Personal -> nests Projects as Personal/Projects
    const personalRowAfter = document.querySelector<HTMLElement>('[data-drop-folder-row="Personal"]')!
    vi.spyOn(personalRowAfter, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 360, top: 100, bottom: 150, width: 360, height: 50, x: 0, y: 100, toJSON: () => ({}) } as DOMRect)
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Drag folder Projects' }), { pointerId: 4, button: 0, clientX: 300, clientY: 185 })
    fireEvent.pointerMove(window, { pointerId: 4, clientX: 180, clientY: 125 })
    fireEvent.pointerUp(window, { pointerId: 4, clientX: 180, clientY: 125 })
    expect(JSON.parse(localStorage.getItem('terminote.folders.v1') || '[]')).toEqual(['Personal', 'Personal/Projects'])
  })

  it('guards duplicate note titles in mobile editor and auto-dedupes when dragging note into folder with same title', () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([
      { id: 'mn-1', title: 'Plan', body: '', folder: 'Projects', tags: [], status: 'active', createdAt: 1, updatedAt: 300 },
      { id: 'mn-2', title: 'Draft', body: '', folder: 'Projects', tags: [], status: 'active', createdAt: 1, updatedAt: 200 },
      { id: 'mn-3', title: 'Plan', body: '', folder: 'Personal', tags: [], status: 'active', createdAt: 1, updatedAt: 100 },
    ]))
    localStorage.setItem('terminote.folders.v1', JSON.stringify(['Projects', 'Personal']))
    render(<App />)
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Mobile navigation' })).getByRole('button', { name: '[notes]' }))

    // Open Draft in mobile editor (empty body -> edit mode) and type duplicate title "plan"
    fireEvent.click(screen.getByText('Draft'))
    const titleInput = screen.getByRole<HTMLInputElement>('textbox', { name: 'Note title' })
    fireEvent.change(titleInput, { target: { value: 'plan' } })
    expect(screen.getByRole('alert').textContent).toContain('Duplicate title in this folder')
    fireEvent.click(screen.getByRole('button', { name: '[use "plan (2)"]' }))
    expect(titleInput.value).toBe('plan (2)')
    fireEvent.click(screen.getByRole('button', { name: 'Back to Projects' }))

    // Drag mn-1 ("Plan" in Projects) into Personal (which already has "Plan") -> auto-dedupes to "Plan (2)"
    const mn1Handle = document.querySelector<HTMLElement>('[data-note-id="mn-1"] .m-drag-handle')!
    fireEvent.pointerDown(mn1Handle, { pointerId: 9, button: 0, clientX: 20, clientY: 120 })
    const personalChip = document.querySelector<HTMLElement>('[data-drop-note-folder="Personal"]')!
    vi.spyOn(personalChip, 'getBoundingClientRect').mockReturnValue({ left: 100, right: 200, top: 700, bottom: 740, width: 100, height: 40, x: 100, y: 700, toJSON: () => ({}) } as DOMRect)
    fireEvent.pointerMove(window, { pointerId: 9, clientX: 150, clientY: 720 })
    fireEvent.pointerUp(window, { pointerId: 9, clientX: 150, clientY: 720 })
    expect(document.querySelector('[data-note-id="mn-1"] .m-note-title')?.textContent).toBe('Plan (2)')
    expect(document.querySelector('[data-note-id="mn-1"] .m-note-folder')?.textContent).toBe('Personal')
  })

  it('supports global case- & accent-insensitive search across folders, mobile Folders/Tags search, and Preview in-note [find]', () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([
      { id: 's-1', title: 'Café Launch', body: 'Ship CAFE build on Android', folder: 'Projects/Mobile', tags: ['Release'], status: 'in-progress', createdAt: 1, updatedAt: 300 },
      { id: 's-2', title: 'Groceries', body: 'Milk and eggs', folder: 'Personal', tags: ['Home'], status: 'active', createdAt: 1, updatedAt: 200 },
    ]))
    localStorage.setItem('terminote.folders.v1', JSON.stringify(['Projects', 'Projects/Mobile', 'Personal']))
    render(<App />)

    // Filter into Personal folder first, then run global multi-word mixed-case search -> finds note in Projects/Mobile!
    const nav = screen.getByRole('navigation', { name: 'Mobile navigation' })
    fireEvent.click(within(nav).getByRole('button', { name: '[folders]' }))
    // Case-insensitive folder search
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search folders' }), { target: { value: 'MOBILE' } })
    expect(document.querySelector('[data-folder-name="Projects/Mobile"]')).toBeTruthy()
    expect(document.querySelector('[data-folder-name="Personal"]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Clear folder search' }))
    fireEvent.click(document.querySelector<HTMLElement>('[data-folder-name="Personal"]')!)

    // Global search from inside Personal finds Café Launch in Projects/Mobile
    fireEvent.change(screen.getByRole('textbox', { name: 'Search notes' }), { target: { value: 'CAFE doing' } })
    expect(document.querySelector('[data-note-id="s-1"]')).toBeTruthy()
    expect(document.querySelector('[data-note-id="s-2"]')).toBeNull()
    expect(document.querySelectorAll('[data-note-id="s-1"] mark').length).toBeGreaterThanOrEqual(1)

    // Open note in Preview mode and use case-insensitive [find] right inside Preview
    fireEvent.click(document.querySelector<HTMLElement>('[data-note-id="s-1"] .m-note-card-main')!)
    fireEvent.click(screen.getByRole('button', { name: 'Find in note' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Find in note' }), { target: { value: 'cafe' } })
    expect(screen.getByText('1/1')).toBeTruthy()
    expect(document.querySelectorAll('.m-preview-body mark.find-mark')).toHaveLength(1)

    // Return and test case-insensitive Tags search
    fireEvent.click(screen.getByRole('button', { name: 'Back to Mobile' }))
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Mobile navigation' })).getByRole('button', { name: '[tags]' }))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search tags' }), { target: { value: 'REL' } })
    expect(document.querySelector('.m-tag-row')?.textContent).toContain('#Release')
    expect(document.querySelector('.m-tag-row mark')?.textContent).toBe('Rel')
    expect(document.querySelectorAll('.m-tag-row')).toHaveLength(1)
  })
})
