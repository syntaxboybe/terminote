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

    // Bottom navigation with 5 thumb-zone items
    const nav = screen.getByRole('navigation', { name: 'Mobile navigation' })
    expect(within(nav).getByRole('button', { name: '[notes]' })).toBeTruthy()
    expect(within(nav).getByRole('button', { name: '[folders]' })).toBeTruthy()
    expect(within(nav).getByRole('button', { name: 'New note' })).toBeTruthy()
    expect(within(nav).getByRole('button', { name: '[tags]' })).toBeTruthy()
    expect(within(nav).getByRole('button', { name: '[trash]' })).toBeTruthy()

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

    // Passes axe accessibility audit inside fullscreen Editor
    expect((await axe.run(document.body)).violations).toEqual([])

    // Unpin note and return to Notes list -> PINNED group disappears
    fireEvent.click(screen.getByRole('button', { name: 'Unpin note' }))
    fireEvent.click(screen.getByRole('button', { name: 'Back to Terminote' }))
    expect(screen.queryByText('PINNED')).toBeNull()
    expect(screen.getByRole('navigation', { name: 'Mobile navigation' })).toBeTruthy()
  })

  it('supports Folders, Tags filtering, tabbed Board status move, and Settings bottom sheet -> SyncModal', async () => {
    render(<App />)

    // Switch to Board view and move Daily log from Active -> Doing (in-progress)
    fireEvent.click(screen.getByRole('button', { name: 'Board view' }))
    expect(screen.getByRole('tablist', { name: 'Board status columns' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Move Daily log to doing' }))
    fireEvent.click(screen.getByRole('button', { name: 'List view' }))

    // Switch to Tags tab and tap #mobile -> filters Notes to Mobile roadmap only
    const nav = screen.getByRole('navigation', { name: 'Mobile navigation' })
    fireEvent.click(within(nav).getByRole('button', { name: '[tags]' }))
    expect(screen.getByText('#mobile')).toBeTruthy()
    fireEvent.click(screen.getByText('#mobile'))
    expect(screen.getByText('Mobile roadmap')).toBeTruthy()
    expect(screen.queryByText('Daily log')).toBeNull()

    // Switch to Folders tab, verify tree connectors & collapse/expand, pass axe audit, and tap Personal
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Mobile navigation' })).getByRole('button', { name: '[folders]' }))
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
        version: '0.1.0-beta.9',
        buildId: '20270102100000',
        apkUrl: 'https://syntaxboybe.github.io/terminote/terminote-android.apk',
        sizeBytes: 245000,
        sha256: sha,
      }), { status: 200 }),
    )

    render(<App />)

    const updateDialog = await screen.findByRole('dialog', { name: 'Update Terminote to v0.1.0-beta.9?' })
    expect(updateDialog).toBeTruthy()
    expect((await axe.run(document.body)).violations).toEqual([])

    // Dismiss with [later] -> modal closes, topbar [update] badge remains visible
    fireEvent.click(within(updateDialog).getByRole('button', { name: '[later]' }))
    expect(screen.queryByRole('dialog', { name: 'Update Terminote to v0.1.0-beta.9?' })).toBeNull()
    const topUpdateBtn = screen.getByRole('button', { name: 'Update available' })
    expect(topUpdateBtn).toBeTruthy()

    // Reopen via topbar [update] and confirm [update now]
    fireEvent.click(topUpdateBtn)
    const reopened = screen.getByRole('dialog', { name: 'Update Terminote to v0.1.0-beta.9?' })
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
})
