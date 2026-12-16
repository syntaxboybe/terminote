import type { Note } from './backup'

export type SyncResult = { notes: Note[]; changed: boolean }

function sameNote(a: Note, b: Note) {
  return JSON.stringify(a) === JSON.stringify(b)
}

/** Three-way merge: independent changes combine; concurrent edits retain both versions. */
export function mergeConcurrentNotes(base: Note[], local: Note[], remote: Note[]): SyncResult {
  const baseById = new Map(base.map((note) => [note.id, note]))
  const localById = new Map(local.map((note) => [note.id, note]))
  const remoteById = new Map(remote.map((note) => [note.id, note]))
  const merged: Note[] = []
  let changed = false

  for (const id of new Set([...baseById.keys(), ...localById.keys(), ...remoteById.keys()])) {
    const original = baseById.get(id)
    const localNote = localById.get(id)
    const remoteNote = remoteById.get(id)
    const localChanged = original ? !localNote || !sameNote(original, localNote) : Boolean(localNote)
    const remoteChanged = original ? !remoteNote || !sameNote(original, remoteNote) : Boolean(remoteNote)

    if (!localChanged) {
      if (remoteNote) merged.push(remoteNote)
      continue
    }
    if (!remoteChanged) {
      if (localNote) merged.push(localNote)
      continue
    }
    if (!localNote && !remoteNote) continue
    if (!localNote) { merged.push(remoteNote!); changed = true; continue }
    if (!remoteNote) { merged.push(localNote); changed = true; continue }
    if (sameNote(localNote, remoteNote)) { merged.push(remoteNote); continue }

    // Preserve remote as canonical and retain local edit as a separately editable conflict copy.
    merged.push(remoteNote)
    const conflictId = `${id}-conflict-${localNote.updatedAt}-${Math.random().toString(36).slice(2, 7)}`
    merged.push({ ...localNote, id: conflictId, title: `${localNote.title || 'Untitled note'} (conflict copy)` })
    changed = true
  }
  return { notes: merged, changed }
}
