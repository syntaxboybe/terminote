import type { Note } from './backup'

export function moveNoteToTrash(notes: Note[], id: string, deletedAt = Date.now()) {
  return notes.map((note) => note.id === id ? { ...note, deletedAt } : note)
}

export function restoreNote(notes: Note[], id: string, folders: string[]) {
  return notes.map((note) => {
    if (note.id !== id) return note
    const { deletedAt: _deletedAt, ...restored } = note
    return { ...restored, folder: folders.includes(note.folder) ? note.folder : 'Inbox' }
  })
}

export function permanentlyDeleteNote(notes: Note[], id: string) {
  return notes.filter((note) => note.id !== id)
}
