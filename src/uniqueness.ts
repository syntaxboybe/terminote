import type { Note } from './backup'
import { isFolderOrDescendant } from './folders'

export function normalizeNameKey(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
}

export function normalizeFolderPathKey(path: string): string {
  return path
    .split('/')
    .map((segment) => normalizeNameKey(segment))
    .filter(Boolean)
    .join('/')
}

export function findDuplicateFolder(
  folders: readonly string[],
  candidatePath: string,
  excludeSubtreeRoot?: string,
): string | null {
  const targetKey = normalizeFolderPathKey(candidatePath)
  if (!targetKey) return null
  for (const existing of folders) {
    if (excludeSubtreeRoot && isFolderOrDescendant(existing, excludeSubtreeRoot)) continue
    if (normalizeFolderPathKey(existing) === targetKey) return existing
  }
  return null
}

export function findDuplicateNoteTitle(
  notes: readonly Note[],
  candidateTitle: string,
  folder: string,
  excludeNoteId?: string,
): Note | null {
  const titleKey = normalizeNameKey(candidateTitle)
  if (!titleKey) return null
  const folderKey = normalizeFolderPathKey(folder)
  for (const note of notes) {
    if (note.deletedAt !== undefined) continue
    if (excludeNoteId && note.id === excludeNoteId) continue
    if (normalizeFolderPathKey(note.folder) !== folderKey) continue
    if (normalizeNameKey(note.title) === titleKey) return note
  }
  return null
}

export function makeUniqueNoteTitle(
  notes: readonly Note[],
  title: string,
  folder: string,
  excludeNoteId?: string,
): string {
  const trimmed = title.trim()
  if (!trimmed) return title
  if (!findDuplicateNoteTitle(notes, trimmed, folder, excludeNoteId)) return title

  const base = trimmed.replace(/\s+\(\d+\)$/, '').trim() || trimmed
  let suffix = 2
  while (findDuplicateNoteTitle(notes, `${base} (${suffix})`, folder, excludeNoteId)) {
    suffix += 1
  }
  return `${base} (${suffix})`
}
