import type { Note } from './backup'

export function isFolderOrDescendant(candidate: string, folder: string) {
  return candidate === folder || candidate.startsWith(`${folder}/`)
}

export function folderParent(folder: string) {
  const slash = folder.lastIndexOf('/')
  return slash >= 0 ? folder.slice(0, slash) : ''
}

export function expandFolderAncestors(rawPath: string): string[] {
  const segments = rawPath.split('/').map((part) => part.trim()).filter(Boolean)
  return segments.map((_, index) => segments.slice(0, index + 1).join('/'))
}

export function normalizeFolderTree(folders: string[]): string[] {
  const unique: string[] = []
  const seen = new Set<string>()
  for (const folder of folders) {
    if (!folder || seen.has(folder)) continue
    seen.add(folder)
    unique.push(folder)
  }

  const roots: string[] = []
  const childrenByParent = new Map<string, string[]>()
  for (const folder of unique) {
    const parent = folderParent(folder)
    if (parent && seen.has(parent)) {
      const siblings = childrenByParent.get(parent)
      if (siblings) siblings.push(folder)
      else childrenByParent.set(parent, [folder])
    } else {
      roots.push(folder)
    }
  }

  const ordered: string[] = []
  const visit = (node: string) => {
    ordered.push(node)
    const children = childrenByParent.get(node)
    if (!children) return
    for (const child of children) visit(child)
  }
  for (const root of roots) visit(root)
  return ordered
}

export function reorderFolderTree(
  folders: string[],
  draggedFolder: string,
  targetFolder: string,
  position: 'before' | 'after' = 'before',
): string[] {
  const ordered = normalizeFolderTree(folders)
  if (!draggedFolder || !targetFolder || draggedFolder === targetFolder) return ordered
  if (!ordered.includes(draggedFolder) || !ordered.includes(targetFolder)) return ordered
  if (isFolderOrDescendant(targetFolder, draggedFolder)) return ordered
  if (folderParent(draggedFolder) !== folderParent(targetFolder)) return ordered

  const draggedSubtree = ordered.filter((item) => isFolderOrDescendant(item, draggedFolder))
  const remaining = ordered.filter((item) => !isFolderOrDescendant(item, draggedFolder))
  const targetStart = remaining.indexOf(targetFolder)
  if (targetStart < 0) return ordered

  let insertAt = targetStart
  if (position === 'after') {
    let targetEnd = targetStart + 1
    while (targetEnd < remaining.length && isFolderOrDescendant(remaining[targetEnd], targetFolder)) {
      targetEnd += 1
    }
    insertAt = targetEnd
  }

  return [
    ...remaining.slice(0, insertAt),
    ...draggedSubtree,
    ...remaining.slice(insertAt),
  ]
}

export function hasFollowingFolderSibling(folders: string[], folder: string) {
  const parent = folderParent(folder)
  const siblings = folders.filter((candidate) => folderParent(candidate) === parent)
  return siblings.indexOf(folder) < siblings.length - 1
}

export function folderSubtree(folders: string[], folder: string) {
  return folders.filter((candidate) => isFolderOrDescendant(candidate, folder))
}

export function renameFolderTree(folders: string[], notes: Note[], folder: string, newName: string) {
  const parent = folderParent(folder)
  const destination = parent ? `${parent}/${newName}` : newName
  const subtree = folderSubtree(folders, folder)
  const mapped = subtree.map((item) => `${destination}${item.slice(folder.length)}`)
  const remaining = folders.filter((item) => !subtree.includes(item))
  const remainingKeys = new Set(remaining.map((item) => item.split('/').map((s) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase()).join('/')))
  const collisions = mapped.filter((item) => remainingKeys.has(item.split('/').map((s) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase()).join('/')))
  if (collisions.length) return { ok: false as const, collisions }
  return {
    ok: true as const,
    destination,
    folders: normalizeFolderTree([...remaining, ...mapped]),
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
    notes: notes.map((note) => isFolderOrDescendant(note.folder, folder) ? { ...note, folder: '' } : note),
    subtree,
    movedNotes,
  }
}

export function moveFolderTree(
  folders: string[],
  notes: Note[],
  hiddenFolders: string[],
  sourceFolder: string,
  targetParent: string,
):
  | { ok: true; destination: string; folders: string[]; notes: Note[]; hiddenFolders: string[] }
  | { ok: false; reason: 'invalid' | 'same-parent' | 'descendant' | 'collision' } {
  const ordered = normalizeFolderTree(folders)
  if (!sourceFolder || !ordered.includes(sourceFolder)) return { ok: false, reason: 'invalid' }
  if (targetParent && !ordered.includes(targetParent)) return { ok: false, reason: 'invalid' }
  if (targetParent && isFolderOrDescendant(targetParent, sourceFolder)) return { ok: false, reason: 'descendant' }
  if (folderParent(sourceFolder) === targetParent) return { ok: false, reason: 'same-parent' }

  const leafName = sourceFolder.split('/').pop() || sourceFolder
  const destination = targetParent ? `${targetParent}/${leafName}` : leafName
  const subtree = folderSubtree(ordered, sourceFolder)
  const mapped = subtree.map((item) => `${destination}${item.slice(sourceFolder.length)}`)
  const remaining = ordered.filter((item) => !subtree.includes(item))
  const remainingKeys = new Set(remaining.map((item) => item.split('/').map((s) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase()).join('/')))
  if (mapped.some((item) => remainingKeys.has(item.split('/').map((s) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase()).join('/')))) {
    return { ok: false, reason: 'collision' }
  }

  return {
    ok: true,
    destination,
    folders: normalizeFolderTree([...remaining, ...mapped]),
    notes: notes.map((note) =>
      isFolderOrDescendant(note.folder, sourceFolder)
        ? { ...note, folder: `${destination}${note.folder.slice(sourceFolder.length)}` }
        : note,
    ),
    hiddenFolders: [...new Set(hiddenFolders.map((item) =>
      isFolderOrDescendant(item, sourceFolder)
        ? `${destination}${item.slice(sourceFolder.length)}`
        : item,
    ))],
  }
}
