import type { Note } from './backup'

export function moveNoteToTrash(notes: Note[], id: string, deletedAt = Date.now()) {
  return notes.map((note) => note.id === id ? { ...note, deletedAt } : note)
}

export function moveNotesToTrash(notes: Note[], ids: Iterable<string>, deletedAt = Date.now()) {
  const idSet = new Set(ids)
  if (!idSet.size) return notes
  return notes.map((note) => idSet.has(note.id) ? { ...note, deletedAt } : note)
}

export function restoreNote(notes: Note[], id: string, folders: string[]) {
  return notes.map((note) => {
    if (note.id !== id) return note
    const { deletedAt: _deletedAt, ...restored } = note
    return { ...restored, folder: note.folder && folders.includes(note.folder) ? note.folder : '' }
  })
}

export function restoreNotes(notes: Note[], ids: Iterable<string>, folders: string[]) {
  const idSet = new Set(ids)
  if (!idSet.size) return notes
  return notes.map((note) => {
    if (!idSet.has(note.id)) return note
    const { deletedAt: _deletedAt, ...restored } = note
    return { ...restored, folder: note.folder && folders.includes(note.folder) ? note.folder : '' }
  })
}

export function permanentlyDeleteNote(notes: Note[], id: string) {
  return notes.filter((note) => note.id !== id)
}

export function permanentlyDeleteNotes(notes: Note[], ids: Iterable<string>) {
  const idSet = new Set(ids)
  if (!idSet.size) return notes
  return notes.filter((note) => !idSet.has(note.id))
}
