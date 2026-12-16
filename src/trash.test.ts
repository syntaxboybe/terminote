import { describe, expect, it } from 'vitest'
import { moveNoteToTrash, permanentlyDeleteNote, restoreNote } from './trash'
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
  it('restores to Inbox if original folder no longer exists', () => {
    expect(restoreNote([{ ...note, deletedAt: 30 }], note.id, ['Inbox'])[0]).toEqual({ ...note, folder: 'Inbox' })
  })
  it('permanently deletes only requested note', () => {
    expect(permanentlyDeleteNote([{ ...note, deletedAt: 30 }, { ...note, id: 'other' }], note.id)).toEqual([{ ...note, id: 'other' }])
  })
})
