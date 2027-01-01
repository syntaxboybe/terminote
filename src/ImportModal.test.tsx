// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ImportModal from './ImportModal'
import type { ParsedImportPayload } from './workspaceTransfer'

afterEach(() => {
  cleanup()
})

const workspacePayload: ParsedImportPayload = {
  source: 'workspace-zip',
  label: 'Terminote workspace archive',
  allowReplace: true,
  preserveNoteIds: true,
  notes: [
    { id: '1', title: 'One', body: 'A', folder: 'Work', tags: [], status: 'active', createdAt: 1, updatedAt: 2 },
    { id: '2', title: 'Old', body: 'B', folder: '', tags: [], status: 'active', createdAt: 1, updatedAt: 2, deletedAt: 50 },
  ],
  folders: ['Work', 'Empty'],
  hiddenFolders: ['Empty'],
  images: {
    'img-1': {
      id: 'img-1',
      name: 'sketch.png',
      mimeType: 'image/png',
      dataUrl: 'data:image/png;base64,AA==',
      size: 10,
      createdAt: 1,
      sketch: { version: 1, width: 100, height: 100, background: 'theme', grid: false, elements: [] },
    },
  },
  preferences: { theme: 'dracula', radiusPx: 4 },
}

describe('ImportModal', () => {
  it('displays summary stats, defaults to merge with prefs unchecked, and switches cleanly to replace', () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(<ImportModal payload={workspacePayload} onConfirm={onConfirm} onCancel={onCancel} />)

    expect(screen.getByRole('dialog', { name: /import workspace/i })).toBeTruthy()
    expect(screen.getByText(/2 notes/i)).toBeTruthy()
    expect(screen.getByText(/1 trashed/i)).toBeTruthy()
    expect(screen.getByText(/2 folders/i)).toBeTruthy()
    expect(screen.getByText(/1 empty/i)).toBeTruthy()
    expect(screen.getByText(/1 image/i)).toBeTruthy()

    const prefsCheckbox = screen.getByRole('checkbox', { name: /apply theme, font & corner radius/i }) as HTMLInputElement
    expect(prefsCheckbox.checked).toBe(false)

    // Switch to replace all: auto-checks preferences & shows safety backup notice
    fireEvent.click(screen.getByRole('button', { name: /replace all/i }))
    expect(prefsCheckbox.checked).toBe(true)
    expect(screen.getByText(/safety backup \(\.zip\)/i)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /\[replace all\]/i }))
    expect(onConfirm).toHaveBeenCalledWith({ mode: 'replace', applyPreferences: true })
  })

  it('hides replace mode for folder/markdown imports and cancels on Escape', () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    const folderPayload: ParsedImportPayload = {
      ...workspacePayload,
      source: 'folder-zip',
      label: 'Terminote folder archive (Work)',
      allowReplace: false,
      preferences: undefined,
    }
    render(<ImportModal payload={folderPayload} onConfirm={onConfirm} onCancel={onCancel} />)

    expect(screen.queryByRole('button', { name: /replace all/i })).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onCancel).toHaveBeenCalledTimes(1)
  })
})
