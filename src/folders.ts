import type { Note } from './backup'

export function isFolderOrDescendant(candidate: string, folder: string) {
  return candidate === folder || candidate.startsWith(`${folder}/`)
}

export function hasFollowingFolderSibling(folders: string[], folder: string) {
  const parent = folder.includes('/') ? folder.slice(0, folder.lastIndexOf('/')) : ''
  const siblings = folders.filter((candidate) => {
    const candidateParent = candidate.includes('/') ? candidate.slice(0, candidate.lastIndexOf('/')) : ''
    return candidateParent === parent
  })
  return siblings.indexOf(folder) < siblings.length - 1
}

export function folderSubtree(folders: string[], folder: string) {
  return folders.filter((candidate) => isFolderOrDescendant(candidate, folder))
}

export function renameFolderTree(folders: string[], notes: Note[], folder: string, newName: string) {
  const parent = folder.includes('/') ? folder.slice(0, folder.lastIndexOf('/')) : ''
  const destination = parent ? `${parent}/${newName}` : newName
  const subtree = folderSubtree(folders, folder)
  const mapped = subtree.map((item) => `${destination}${item.slice(folder.length)}`)
  const collisions = mapped.filter((item) => folders.includes(item) && !subtree.includes(item))
  if (collisions.length) return { ok: false as const, collisions }
  return {
    ok: true as const,
    destination,
    folders: [...folders.filter((item) => !subtree.includes(item)), ...mapped],
    notes: notes.map((note) => isFolderOrDescendant(note.folder, folder)
      ? { ...note, folder: `${destination}${note.folder.slice(folder.length)}` }
      : note),
    subtree,
  }
}

export function deleteFolderTree(folders: string[], notes: Note[], folder: string) {
  const subtree = folderSubtree(folders, folder)
  const movedNotes = notes.filter((note) => isFolderOrDescendant(note.folder, folder)).length
  return {
    folders: folders.filter((item) => !subtree.includes(item)),
    notes: notes.map((note) => isFolderOrDescendant(note.folder, folder) ? { ...note, folder: 'Inbox' } : note),
    subtree,
    movedNotes,
  }
}
