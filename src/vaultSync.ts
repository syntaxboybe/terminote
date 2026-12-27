import type { Note } from './backup'
import { expandFolderAncestors, normalizeFolderTree } from './folders'
import { markdownToNote, noteToMarkdown, safeFileSegment } from './markdownFiles'

export const FOLDERS_META_FILE = '.terminote-folders.json'
export const TRASH_DIR_NAME = '.trash'

export type VaultWritable = {
  write: (data: string) => Promise<void>
  close: () => Promise<void>
}

export type VaultFileHandle = {
  kind: 'file'
  name: string
  getFile: () => Promise<{ text: () => Promise<string>; lastModified: number }>
  createWritable: () => Promise<VaultWritable>
}

export type VaultDirHandle = {
  kind: 'directory'
  name: string
  values: () => AsyncIterable<VaultFileHandle | VaultDirHandle>
  getDirectoryHandle: (name: string, options?: { create?: boolean }) => Promise<VaultDirHandle>
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<VaultFileHandle>
  removeEntry: (name: string, options?: { recursive?: boolean }) => Promise<void>
}

type WindowWithDirectoryPicker = Window & {
  showDirectoryPicker?: (options?: { id?: string; mode?: 'read' | 'readwrite' }) => Promise<VaultDirHandle>
}

export function supportsLocalFolderVault(): boolean {
  return typeof window !== 'undefined' && typeof (window as WindowWithDirectoryPicker).showDirectoryPicker === 'function'
}

export async function pickVaultDirectory(): Promise<VaultDirHandle> {
  const picker = (window as WindowWithDirectoryPicker).showDirectoryPicker
  if (typeof picker !== 'function') {
    throw new Error('Local Folder Sync requires a Chromium browser with File System Access API support. Use Local Bridge in Firefox/Safari.')
  }
  return picker({ id: 'terminote-vault', mode: 'readwrite' })
}

function stableExternalId(relativePath: string): string {
  let hash = 2166136261
  for (let i = 0; i < relativePath.length; i += 1) {
    hash ^= relativePath.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return `vault-${(hash >>> 0).toString(16).padStart(8, '0')}`
}

function cleanFolderPath(raw: string): string {
  return raw
    .split('/')
    .map((part) => part.trim())
    .filter((part) => part && part !== '.' && part !== '..' && !part.startsWith('.'))
    .map((part) => safeFileSegment(part))
    .join('/')
}

async function resolveDirForPath(root: VaultDirHandle, segments: string[], create: boolean): Promise<VaultDirHandle> {
  let current = root
  for (const segment of segments) {
    current = await current.getDirectoryHandle(segment, { create })
  }
  return current
}

async function writeTextFile(root: VaultDirHandle, relativePath: string, content: string): Promise<void> {
  const parts = relativePath.split('/').filter(Boolean)
  const fileName = parts.pop()
  if (!fileName) return
  const dir = await resolveDirForPath(root, parts, true)
  const fileHandle = await dir.getFileHandle(fileName, { create: true })
  const writable = await fileHandle.createWritable()
  await writable.write(content)
  await writable.close()
}

async function removeFileAtPath(root: VaultDirHandle, relativePath: string): Promise<void> {
  const parts = relativePath.split('/').filter(Boolean)
  const fileName = parts.pop()
  if (!fileName) return
  try {
    const dir = await resolveDirForPath(root, parts, false)
    await dir.removeEntry(fileName)
  } catch {
    // Ignore missing entry.
  }
}

export async function readVaultFromDirectory(root: VaultDirHandle): Promise<{
  notes: Note[]
  folders: string[]
  pathById: Map<string, string>
  rawByPath: Map<string, string>
  rawFoldersMeta: string | null
}> {
  const byId = new Map<string, Note>()
  const pathById = new Map<string, string>()
  const rawByPath = new Map<string, string>()
  let storedFolders: string[] = []
  let rawFoldersMeta: string | null = null

  const walk = async (dir: VaultDirHandle, prefix: string) => {
    for await (const entry of dir.values()) {
      if (entry.kind === 'directory') {
        if (entry.name.startsWith('.') && entry.name !== TRASH_DIR_NAME) continue
        await walk(entry, prefix ? `${prefix}/${entry.name}` : entry.name)
        continue
      }
      if (entry.name === FOLDERS_META_FILE && !prefix) {
        try {
          const file = await entry.getFile()
          rawFoldersMeta = await file.text()
          const parsed: unknown = JSON.parse(rawFoldersMeta)
          if (Array.isArray(parsed)) {
            storedFolders = normalizeFolderTree(parsed.filter((item): item is string => typeof item === 'string'))
          }
        } catch {
          // Ignore malformed folders meta.
        }
        continue
      }
      if (entry.name.startsWith('.') || !entry.name.toLowerCase().endsWith('.md')) continue
      const relPath = prefix ? `${prefix}/${entry.name}` : entry.name
      const inTrash = relPath.startsWith(`${TRASH_DIR_NAME}/`)
      const fallbackFolder = inTrash ? '' : cleanFolderPath(prefix)
      const file = await entry.getFile()
      const raw = await file.text()
      rawByPath.set(relPath, raw)
      const note = markdownToNote(raw, entry.name, stableExternalId(relPath), fallbackFolder, file.lastModified || Date.now())
      if (inTrash && note.deletedAt === undefined) note.deletedAt = note.updatedAt
      const existing = byId.get(note.id)
      if (!existing || note.updatedAt >= existing.updatedAt) {
        byId.set(note.id, note)
        pathById.set(note.id, relPath)
      }
    }
  }

  await walk(root, '')
  const notes = [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt)
  const folders = normalizeFolderTree([
    ...storedFolders,
    ...notes.filter((note) => note.deletedAt === undefined && note.folder).flatMap((note) => expandFolderAncestors(note.folder)),
  ])
  return { notes, folders, pathById, rawByPath, rawFoldersMeta }
}

function buildTargetPath(note: Note, occupied: Set<string>): string {
  const baseName = safeFileSegment(note.title || 'Untitled note')
  const folderPrefix = typeof note.deletedAt === 'number'
    ? `${TRASH_DIR_NAME}/`
    : (cleanFolderPath(note.folder) ? `${cleanFolderPath(note.folder)}/` : '')

  const primary = `${folderPrefix}${baseName}.md`
  if (!occupied.has(primary.toLowerCase())) {
    occupied.add(primary.toLowerCase())
    return primary
  }
  const shortId = safeFileSegment(note.id).slice(0, 8) || 'note'
  let candidate = `${folderPrefix}${baseName}--${shortId}.md`
  let suffix = 2
  while (occupied.has(candidate.toLowerCase())) {
    candidate = `${folderPrefix}${baseName}--${shortId}-${suffix++}.md`
  }
  occupied.add(candidate.toLowerCase())
  return candidate
}

export async function syncDirectoryVault(
  root: VaultDirHandle,
  payload: { notes: Note[]; folders: string[]; deletedNoteIds?: string[]; deletedFolders?: string[] },
): Promise<{ notes: Note[]; folders: string[] }> {
  const deletedSet = new Set(payload.deletedNoteIds ?? [])
  const deletedFoldersSet = new Set(payload.deletedFolders ?? [])
  const { notes: diskNotes, folders: diskFolders, pathById, rawByPath, rawFoldersMeta } = await readVaultFromDirectory(root)

  for (const deletedId of deletedSet) {
    const oldPath = pathById.get(deletedId)
    if (oldPath) {
      await removeFileAtPath(root, oldPath)
      pathById.delete(deletedId)
    }
  }

  const mergedById = new Map<string, Note>()
  for (const diskNote of diskNotes) {
    if (!deletedSet.has(diskNote.id)) mergedById.set(diskNote.id, diskNote)
  }
  for (const note of payload.notes) {
    if (deletedSet.has(note.id)) continue
    const existing = mergedById.get(note.id)
    const noteStamp = Math.max(note.updatedAt, note.deletedAt ?? 0)
    const existingStamp = existing ? Math.max(existing.updatedAt, existing.deletedAt ?? 0) : -1
    if (!existing || noteStamp > existingStamp) {
      mergedById.set(note.id, note)
    }
  }

  const finalNotes = [...mergedById.values()].sort((a, b) => b.updatedAt - a.updatedAt)
  const occupied = new Set<string>()
  for (const note of finalNotes) {
    const existingPath = pathById.get(note.id) ?? null
    const targetPath = buildTargetPath(note, occupied)
    const nextMarkdown = noteToMarkdown(note)
    const unchanged = existingPath && existingPath.toLowerCase() === targetPath.toLowerCase() && rawByPath.get(existingPath) === nextMarkdown
    if (!unchanged) {
      await writeTextFile(root, targetPath, nextMarkdown)
    }
    if (existingPath && existingPath.toLowerCase() !== targetPath.toLowerCase()) {
      await removeFileAtPath(root, existingPath)
    }
  }

  const finalFolders = normalizeFolderTree([
    ...diskFolders.filter((folder) => !deletedFoldersSet.has(folder)),
    ...payload.folders.flatMap((folder) => expandFolderAncestors(folder)).filter((folder) => !deletedFoldersSet.has(folder)),
    ...finalNotes.filter((n) => n.deletedAt === undefined && n.folder).flatMap((n) => expandFolderAncestors(n.folder)),
  ])
  const nextFoldersRaw = `${JSON.stringify(finalFolders, null, 2)}\n`
  if (rawFoldersMeta !== nextFoldersRaw) {
    await writeTextFile(root, FOLDERS_META_FILE, nextFoldersRaw)
  }

  return { notes: finalNotes, folders: finalFolders }
}
