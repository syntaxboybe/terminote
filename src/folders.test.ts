import { describe, expect, it } from 'vitest'
import { deleteFolderTree, expandFolderAncestors, hasFollowingFolderSibling, moveFolderTree, normalizeFolderTree, renameFolderTree, reorderFolderTree } from './folders'
import type { Note } from './backup'

const note = (id: string, folder: string): Note => ({ id, title: id, body: '', folder, tags: [], status: 'active', createdAt: 1, updatedAt: 1 })

describe('folder tree operations', () => {
  it('determines continuation from siblings at same nesting level', () => {
    const folders = ['A', 'A/B', 'A/B/C', 'A/B/D', 'A/E', 'Z']
    expect(hasFollowingFolderSibling(folders, 'A/B')).toBe(true)
    expect(hasFollowingFolderSibling(folders, 'A/B/C')).toBe(true)
    expect(hasFollowingFolderSibling(folders, 'A/B/D')).toBe(false)
    expect(hasFollowingFolderSibling(folders, 'A/E')).toBe(false)
  })
  it('renames parent and descendants, including note paths', () => {
    const result = renameFolderTree(['Projects', 'Projects/Research', 'Projects/Research/Notes', 'Inbox'], [note('n', 'Projects/Research/Notes')], 'Projects', 'Work')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.folders).toEqual(['Inbox', 'Work', 'Work/Research', 'Work/Research/Notes'])
      expect(result.notes[0].folder).toBe('Work/Research/Notes')
      // Result is the persisted folder/note state consumed on next application load.
      expect(JSON.parse(JSON.stringify(result.folders))).toContain('Work/Research')
    }
  })

  it('detects collisions anywhere in destination subtree without mutating inputs', () => {
    const folders = ['Projects', 'Projects/Research', 'Work', 'Work/Research']
    const original = [...folders]
    const result = renameFolderTree(folders, [note('n', 'Projects/Research')], 'Projects', 'Work')
    expect(result).toMatchObject({ ok: false, collisions: ['Work', 'Work/Research'] })
    expect(folders).toEqual(original)
  })

  it('deletes full subtree and unfiles every descendant note so it stays in All notes', () => {
    const result = deleteFolderTree(['Projects', 'Projects/Research', 'Other'], [note('a', 'Projects'), note('b', 'Projects/Research'), note('c', 'Other')], 'Projects')
    expect(result.subtree).toEqual(['Projects', 'Projects/Research'])
    expect(result.movedNotes).toBe(2)
    expect(result.folders).toEqual(['Other'])
    expect(result.notes.map(({ folder }) => folder)).toEqual(['', '', 'Other'])
  })

  it('includes descendant note paths even if folder registry is incomplete', () => {
    const result = renameFolderTree(['Projects'], [note('n', 'Projects/MissingChild')], 'Projects', 'Work')
    expect(result.ok && result.notes[0].folder).toBe('Work/MissingChild')
  })

  it('normalizes detached sub-folders directly under their parent while preserving sibling order', () => {
    const detached = ['Inbox', 'Archive', 'Projects', 'Projects/test', 'Projects/testing', 'Archive/tet']
    expect(normalizeFolderTree(detached)).toEqual([
      'Inbox',
      'Archive',
      'Archive/tet',
      'Projects',
      'Projects/test',
      'Projects/testing',
    ])

    const deepDetached = [
      'Projects',
      'Projects/ERP',
      'Projects/ERP/Revisions',
      'Projects/HRM',
      'Projects/HRM/Enhancements',
      'Projects/ERP/Revisions/v2',
    ]
    expect(normalizeFolderTree(deepDetached)).toEqual([
      'Projects',
      'Projects/ERP',
      'Projects/ERP/Revisions',
      'Projects/ERP/Revisions/v2',
      'Projects/HRM',
      'Projects/HRM/Enhancements',
    ])
  })

  it('keeps renamed sub-folders grouped under their parent folder', () => {
    const folders = ['Inbox', 'Archive', 'Archive/tet', 'Projects', 'Projects/test']
    const result = renameFolderTree(folders, [note('n', 'Archive/tet')], 'Archive/tet', 'done')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.folders).toEqual(['Inbox', 'Archive', 'Archive/done', 'Projects', 'Projects/test'])
    }
  })

  it('reorders sibling subtrees together without detaching children or dropping into descendants', () => {
    const folders = ['Inbox', 'Archive', 'Archive/tet', 'Projects', 'Projects/test', 'Projects/testing']
    expect(reorderFolderTree(folders, 'Projects', 'Archive', 'before')).toEqual([
      'Inbox',
      'Projects',
      'Projects/test',
      'Projects/testing',
      'Archive',
      'Archive/tet',
    ])
    expect(reorderFolderTree(folders, 'Projects/testing', 'Projects/test', 'before')).toEqual([
      'Inbox',
      'Archive',
      'Archive/tet',
      'Projects',
      'Projects/testing',
      'Projects/test',
    ])
    expect(reorderFolderTree(folders, 'Projects', 'Projects/test', 'after')).toEqual(folders)
    expect(reorderFolderTree(folders, 'Archive/tet', 'Projects', 'after')).toEqual(folders)
  })

  it('expands multi-segment folder paths into clean ancestor chains', () => {
    expect(expandFolderAncestors('Archive / 2026 / Q4')).toEqual(['Archive', 'Archive/2026', 'Archive/2026/Q4'])
    expect(expandFolderAncestors('///')).toEqual([])
  })

  it('moves a folder subtree into another folder or promotes to root while remapping notes and hiddenFolders', () => {
    const folders = ['Projects', 'Work', 'Work/Sub', 'Other']
    const notes = [note('n1', 'Work'), note('n2', 'Work/Sub'), note('n3', 'Other')]
    const nested = moveFolderTree(folders, notes, ['Work/Sub'], 'Work', 'Projects')
    expect(nested.ok).toBe(true)
    if (nested.ok) {
      expect(nested.destination).toBe('Projects/Work')
      expect(nested.folders).toEqual(['Projects', 'Projects/Work', 'Projects/Work/Sub', 'Other'])
      expect(nested.notes.map((n) => n.folder)).toEqual(['Projects/Work', 'Projects/Work/Sub', 'Other'])
      expect(nested.hiddenFolders).toEqual(['Projects/Work/Sub'])

      // Promote nested folder back to root
      const promoted = moveFolderTree(nested.folders, nested.notes, nested.hiddenFolders, 'Projects/Work', '')
      expect(promoted.ok).toBe(true)
      if (promoted.ok) {
        expect(promoted.destination).toBe('Work')
        expect(promoted.folders).toEqual(['Projects', 'Other', 'Work', 'Work/Sub'])
        expect(promoted.notes.map((n) => n.folder)).toEqual(['Work', 'Work/Sub', 'Other'])
        expect(promoted.hiddenFolders).toEqual(['Work/Sub'])
      }
    }

    // Rejects self/descendant/same-parent/collision (including case-insensitive) without mutating inputs
    expect(moveFolderTree(folders, notes, [], 'Work', 'Work')).toEqual({ ok: false, reason: 'descendant' })
    expect(moveFolderTree(folders, notes, [], 'Work', 'Work/Sub')).toEqual({ ok: false, reason: 'descendant' })
    expect(moveFolderTree(folders, notes, [], 'Work', '')).toEqual({ ok: false, reason: 'same-parent' })
    expect(moveFolderTree(['Projects', 'Projects/work', 'Work'], notes, [], 'Work', 'Projects')).toEqual({ ok: false, reason: 'collision' })

    // Rename detects case-insensitive sibling collision but allows casing-only rename of self
    expect(renameFolderTree(['Work', 'Personal'], notes, 'Work', 'personal').ok).toBe(false)
    const caseSelf = renameFolderTree(['Work', 'Work/Sub', 'Personal'], notes, 'Work', 'WORK')
    expect(caseSelf.ok).toBe(true)
    if (caseSelf.ok) {
      expect(caseSelf.folders).toEqual(['Personal', 'WORK', 'WORK/Sub'])
    }
  })
})
