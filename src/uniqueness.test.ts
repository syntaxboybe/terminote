import { describe, expect, it } from 'vitest'
import type { Note } from './backup'
import {
  findDuplicateFolder,
  findDuplicateNoteTitle,
  makeUniqueNoteTitle,
  normalizeFolderPathKey,
  normalizeNameKey,
} from './uniqueness'

const makeNote = (id: string, title: string, folder = '', extra: Partial<Note> = {}): Note => ({
  id,
  title,
  body: '',
  folder,
  tags: [],
  status: 'active',
  createdAt: 1,
  updatedAt: 2,
  ...extra,
})

describe('uniqueness guards', () => {
  it('normalizes names and folder paths case-insensitively with collapsed whitespace', () => {
    expect(normalizeNameKey('  My   Note  ')).toBe('my note')
    expect(normalizeFolderPathKey(' Work /  Sub  Folder ')).toBe('work/sub folder')
  })

  it('detects case-insensitive duplicate folders per parent while allowing different parents and self-casing rename', () => {
    const folders = ['Work', 'Work/Notes', 'Personal']
    expect(findDuplicateFolder(folders, 'work')).toBe('Work')
    expect(findDuplicateFolder(folders, 'WORK/notes')).toBe('Work/Notes')
    expect(findDuplicateFolder(folders, 'Personal/Notes')).toBeNull()
    expect(findDuplicateFolder(folders, 'WORK', 'Work')).toBeNull()
    expect(findDuplicateFolder(folders, 'personal', 'Work')).toBe('Personal')
  })

  it('detects duplicate active note titles in the same folder while ignoring blank, trashed, self, and other folders', () => {
    const notes = [
      makeNote('1', 'Roadmap', 'Work'),
      makeNote('2', 'Archived Draft', 'Work', { deletedAt: 123 }),
      makeNote('3', 'Roadmap', 'Personal'),
      makeNote('4', '', 'Work'),
    ]
    expect(findDuplicateNoteTitle(notes, '  roadmap ', 'Work', '5')?.id).toBe('1')
    expect(findDuplicateNoteTitle(notes, 'Roadmap', 'Work', '1')).toBeNull()
    expect(findDuplicateNoteTitle(notes, 'Archived Draft', 'Work', '5')).toBeNull()
    expect(findDuplicateNoteTitle(notes, '   ', 'Work', '5')).toBeNull()
    expect(findDuplicateNoteTitle(notes, 'Roadmap', '', '5')).toBeNull()
  })

  it('generates clean incremented unique note titles without stacking suffixes', () => {
    const notes = [
      makeNote('1', 'Plan', 'Work'),
      makeNote('2', 'Plan (2)', 'Work'),
      makeNote('3', 'Other', 'Work'),
    ]
    expect(makeUniqueNoteTitle(notes, 'Plan', 'Work', '4')).toBe('Plan (3)')
    expect(makeUniqueNoteTitle(notes, 'plan (2)', 'Work', '4')).toBe('plan (3)')
    expect(makeUniqueNoteTitle(notes, 'Fresh', 'Work', '4')).toBe('Fresh')
    expect(makeUniqueNoteTitle(notes, '   ', 'Work', '4')).toBe('   ')
  })
})
