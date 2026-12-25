import { describe, expect, it } from 'vitest'
import { moveNotesToTrash, moveNoteToTrash, permanentlyDeleteNote, permanentlyDeleteNotes, restoreNote, restoreNotes } from './trash'
import type { Note } from './backup'

const note: Note = { id: 'n1', title: 'Title', body: 'Body', folder: 'Projects', tags: ['tag'], status: 'done', createdAt: 10, updatedAt: 20 }

describe('trash operations', () => {
  it('moves a note to trash without changing content or timestamps', () => {
    const moved = moveNoteToTrash([note], note.id, 30)[0]
    expect(moved).toEqual({ ...note, deletedAt: 30 })
  })
  it('restores to original folder and preserves note data and timestamps', () => {
    expect(restoreNote([{ ...note, deletedAt: 30 }], note.id, ['Inbox', 'Projects'])[0]).toEqual(note)
  })
  it('restores as unfiled if original folder no longer exists', () => {
    expect(restoreNote([{ ...note, deletedAt: 30 }], note.id, ['Work'])[0]).toEqual({ ...note, folder: '' })
    expect(restoreNote([{ ...note, folder: '', deletedAt: 30 }], note.id, [])[0]).toEqual({ ...note, folder: '' })
  })
  it('permanently deletes only requested note', () => {
    expect(permanentlyDeleteNote([{ ...note, deletedAt: 30 }, { ...note, id: 'other' }], note.id)).toEqual([{ ...note, id: 'other' }])
  })
  it('supports bulk trash, restore, and permanent delete without mutating input', () => {
    const list: Note[] = [note, { ...note, id: 'n2', folder: 'Missing' }, { ...note, id: 'n3' }]
    const trashed = moveNotesToTrash(list, ['n1', 'n2'], 50)
    expect(trashed.map((item) => item.deletedAt)).toEqual([50, 50, undefined])
    expect(list[0].deletedAt).toBeUndefined()

    const restored = restoreNotes(trashed, ['n1', 'n2'], ['Work', 'Projects'])
    expect(restored[0]).toEqual(note)
    expect(restored[1]).toEqual({ ...note, id: 'n2', folder: '' })

    const remaining = permanentlyDeleteNotes(trashed, ['n1', 'n2'])
    expect(remaining.map((item) => item.id)).toEqual(['n3'])
  })
})
