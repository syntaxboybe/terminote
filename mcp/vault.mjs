import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

export const NOTE_STATUSES = ['active', 'in-progress', 'done', 'archived']
export const FOLDERS_META_FILE = '.terminote-folders.json'
export const BRIDGE_TOKEN_FILE = '.terminote-bridge-token'
export const TRASH_DIR_NAME = '.trash'

const RESERVED_FILES = new Set([FOLDERS_META_FILE, BRIDGE_TOKEN_FILE])

export function getDefaultVaultDir(argv = process.argv.slice(2), env = process.env) {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--vault' && argv[i + 1]) return resolve(expandHome(argv[i + 1]))
    if (argv[i].startsWith('--vault=')) return resolve(expandHome(argv[i].slice('--vault='.length)))
  }
  if (env.TERMINOTE_VAULT_DIR?.trim()) return resolve(expandHome(env.TERMINOTE_VAULT_DIR.trim()))
  return join(homedir(), 'terminote-vault')
}

function expandHome(input) {
  if (input === '~') return homedir()
  if (input.startsWith('~/')) return join(homedir(), input.slice(2))
  return input
}

export function safeFileSegment(value) {
  const safe = [...String(value ?? '').normalize('NFC').replace(/[\\/:*?"<>|]/g, '_')]
    .map((char) => {
      const code = char.charCodeAt(0)
      return code < 32 || code === 127 ? '_' : char
    })
    .join('')
    .replace(/\.{2,}/g, '_')
    .replace(/[. ]+$/g, '')
    .trim()
  return safe || 'Untitled'
}

export function cleanFolderPath(rawPath) {
  if (!rawPath || typeof rawPath !== 'string') return ''
  const parts = rawPath
    .split('/')
    .map((part) => part.trim())
    .filter((part) => part && part !== '.' && part !== '..' && !part.startsWith('.'))
    .map((part) => safeFileSegment(part))
  return parts.join('/')
}

export function expandFolderAncestors(folderPath) {
  const clean = cleanFolderPath(folderPath)
  if (!clean) return []
  const parts = clean.split('/')
  return parts.map((_, idx) => parts.slice(0, idx + 1).join('/'))
}

export function normalizeFolderTree(folders) {
  const unique = []
  const seen = new Set()
  for (const raw of folders) {
    for (const ancestor of expandFolderAncestors(raw)) {
      if (!seen.has(ancestor)) {
        seen.add(ancestor)
        unique.push(ancestor)
      }
    }
  }
  const byParent = new Map()
  for (const folder of unique) {
    const slash = folder.lastIndexOf('/')
    const parent = slash < 0 ? '' : folder.slice(0, slash)
    const list = byParent.get(parent) ?? []
    list.push(folder)
    byParent.set(parent, list)
  }
  const ordered = []
  const visit = (parent) => {
    for (const child of byParent.get(parent) ?? []) {
      ordered.push(child)
      visit(child)
    }
  }
  visit('')
  return ordered
}

export function normalizeTags(tags) {
  if (!Array.isArray(tags)) return []
  const out = []
  const seen = new Set()
  for (const raw of tags) {
    if (typeof raw !== 'string') continue
    const clean = raw.trim().replace(/^#+/, '').toLowerCase()
    if (clean && !seen.has(clean)) {
      seen.add(clean)
      out.push(clean)
    }
  }
  return out
}

export async function resolveSafeVaultPath(vaultRoot, relativePath) {
  if (typeof relativePath !== 'string' || !relativePath.trim()) {
    throw new Error('Invalid vault path: path cannot be empty.')
  }
  if (relativePath.includes('\0')) {
    throw new Error('Invalid vault path: null byte not allowed.')
  }
  if (isAbsolute(relativePath)) {
    throw new Error('Invalid vault path: absolute paths are not allowed.')
  }
  const normalizedSegments = relativePath.replace(/\\/g, '/').split('/').filter(Boolean)
  if (normalizedSegments.some((seg) => seg === '..' || seg === '.')) {
    throw new Error('Invalid vault path: traversal segments are not allowed.')
  }
  if (normalizedSegments.length === 1 && RESERVED_FILES.has(normalizedSegments[0])) {
    throw new Error('Invalid vault path: access to reserved metadata file denied.')
  }

  await mkdir(vaultRoot, { recursive: true })
  const realRoot = await realpath(vaultRoot)
  const candidate = resolve(realRoot, ...normalizedSegments)
  if (candidate !== realRoot && !candidate.startsWith(`${realRoot}${sep}`)) {
    throw new Error('Invalid vault path: escapes vault root.')
  }

  // Verify existing ancestor chain contains no symlink escaping vault root
  let probe = candidate
  while (probe !== realRoot && probe.length > realRoot.length) {
    try {
      const resolvedProbe = await realpath(probe)
      if (resolvedProbe !== realRoot && !resolvedProbe.startsWith(`${realRoot}${sep}`)) {
        throw new Error('Invalid vault path: symlink escapes vault root.')
      }
      break
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
        probe = dirname(probe)
        continue
      }
      throw error
    }
  }

  return candidate
}

export function noteToVaultMarkdown(note) {
  const metadata = {
    terminote: 1,
    id: note.id,
    title: note.title,
    folder: note.folder,
    tags: note.tags,
    status: note.status,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  }
  if (note.pinned) metadata.pinned = true
  if (note.hidden) metadata.hidden = true
  if (typeof note.deletedAt === 'number') metadata.deletedAt = note.deletedAt
  const frontmatter = Object.entries(metadata)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join('\n')
  return `---\n${frontmatter}\n---\n\n# ${note.title || 'Untitled note'}\n\n${note.body ?? ''}`
}

export function vaultMarkdownToNote(text, relativeFilePath, mtimeMs = Date.now()) {
  const normalizedRel = relativeFilePath.replace(/\\/g, '/')
  const inTrash = normalizedRel.startsWith(`${TRASH_DIR_NAME}/`)
  const filename = basename(normalizedRel)
  const dirPart = dirname(normalizedRel)
  const fallbackFolder = inTrash || dirPart === '.' ? '' : cleanFolderPath(dirPart)

  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  let metadata = {}
  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1)
    if (end > 0) {
      for (const line of lines.slice(1, end)) {
        const colon = line.indexOf(':')
        if (colon < 1) continue
        try {
          metadata[line.slice(0, colon).trim()] = JSON.parse(line.slice(colon + 1).trim())
        } catch {
          // Ignore malformed metadata values.
        }
      }
      if (metadata.terminote === 1) lines.splice(0, end + 1)
      else metadata = {}
    }
  }

  const titleFromFile = filename.replace(/\.md$/i, '').replace(/--[a-f0-9]{6,8}$/i, '').replace(/[_-]+/g, ' ').trim() || 'Untitled note'
  let body = lines.join('\n').replace(/^\s*\n/, '')
  let title = typeof metadata.title === 'string' && metadata.title ? metadata.title : titleFromFile
  const heading = body.match(/^# (.*)(?:\r?\n|$)/)
  if (heading) {
    if (!metadata.title) title = heading[1].trim() || title
    body = body.slice(heading[0].length).replace(/^\s*\n/, '')
  }

  const stableId = `vault-${createHash('sha1').update(normalizedRel).digest('hex').slice(0, 12)}`
  const tags = Array.isArray(metadata.tags) ? normalizeTags(metadata.tags) : []
  const status = NOTE_STATUSES.includes(metadata.status) ? metadata.status : 'active'

  const note = {
    id: typeof metadata.id === 'string' && metadata.id ? metadata.id : stableId,
    title,
    body,
    folder: typeof metadata.folder === 'string' ? cleanFolderPath(metadata.folder) : fallbackFolder,
    tags,
    status,
    createdAt: typeof metadata.createdAt === 'number' ? metadata.createdAt : Math.round(mtimeMs),
    updatedAt: typeof metadata.updatedAt === 'number' ? metadata.updatedAt : Math.round(mtimeMs),
  }
  if (metadata.pinned === true) note.pinned = true
  if (metadata.hidden === true) note.hidden = true
  if (typeof metadata.deletedAt === 'number') note.deletedAt = metadata.deletedAt
  else if (inTrash) note.deletedAt = note.updatedAt
  return note
}

async function atomicWriteFile(filePath, content) {
  await mkdir(dirname(filePath), { recursive: true })
  const tempPath = `${filePath}.${randomUUID().slice(0, 8)}.tmp`
  await writeFile(tempPath, content, 'utf8')
  await rename(tempPath, filePath)
}

async function readFoldersMeta(vaultRoot) {
  const metaPath = join(vaultRoot, FOLDERS_META_FILE)
  try {
    const raw = await readFile(metaPath, 'utf8')
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) return normalizeFolderTree(parsed)
  } catch {
    // Missing or unreadable folders meta file defaults to empty.
  }
  return []
}

async function writeFoldersMeta(vaultRoot, folders) {
  const normalized = normalizeFolderTree(folders)
  const metaPath = join(vaultRoot, FOLDERS_META_FILE)
  const nextRaw = `${JSON.stringify(normalized, null, 2)}\n`
  try {
    const existingRaw = await readFile(metaPath, 'utf8')
    if (existingRaw === nextRaw) return { folders: normalized, wrote: false }
  } catch {
    // File does not exist yet.
  }
  await atomicWriteFile(metaPath, nextRaw)
  return { folders: normalized, wrote: true }
}

async function scanMarkdownFiles(vaultRoot) {
  await mkdir(vaultRoot, { recursive: true })
  const realRoot = await realpath(vaultRoot)
  const results = []

  const walk = async (dir) => {
    const entries = await readdir(dir, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.name.startsWith('.') && entry.name !== TRASH_DIR_NAME) continue
      if (entry.isSymbolicLink()) continue
      const fullPath = join(dir, entry.name)
      if (entry.isDirectory()) {
        await walk(fullPath)
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
        const rel = relative(realRoot, fullPath).replace(/\\/g, '/')
        const info = await stat(fullPath)
        results.push({ fullPath, rel, mtimeMs: info.mtimeMs })
      }
    }
  }

  await walk(realRoot)
  return results
}

function buildTargetRelativePath(note, occupiedPaths) {
  const baseName = safeFileSegment(note.title || 'Untitled note')
  const folderPrefix = typeof note.deletedAt === 'number'
    ? `${TRASH_DIR_NAME}/`
    : (cleanFolderPath(note.folder) ? `${cleanFolderPath(note.folder)}/` : '')

  const primary = `${folderPrefix}${baseName}.md`
  if (!occupiedPaths.has(primary.toLowerCase())) {
    occupiedPaths.add(primary.toLowerCase())
    return primary
  }
  const shortId = safeFileSegment(note.id).slice(0, 8) || randomUUID().slice(0, 8)
  let candidate = `${folderPrefix}${baseName}--${shortId}.md`
  let suffix = 2
  while (occupiedPaths.has(candidate.toLowerCase())) {
    candidate = `${folderPrefix}${baseName}--${shortId}-${suffix++}.md`
  }
  occupiedPaths.add(candidate.toLowerCase())
  return candidate
}

export async function readVault(vaultRoot) {
  const files = await scanMarkdownFiles(vaultRoot)
  const byId = new Map()
  const pathById = new Map()

  for (const file of files) {
    const raw = await readFile(file.fullPath, 'utf8')
    const note = vaultMarkdownToNote(raw, file.rel, file.mtimeMs)
    const existing = byId.get(note.id)
    if (!existing || note.updatedAt >= existing.updatedAt) {
      byId.set(note.id, note)
      pathById.set(note.id, file.rel)
    }
  }

  const notes = [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt)
  const storedFolders = await readFoldersMeta(vaultRoot)
  const folderSet = normalizeFolderTree([
    ...storedFolders,
    ...notes.filter((note) => note.deletedAt === undefined && note.folder).map((note) => note.folder),
  ])

  return { notes, folders: folderSet, pathById }
}

async function persistVaultNote(vaultRoot, note, existingPath, allPathsExcludingSelf) {
  const occupied = new Set([...allPathsExcludingSelf].map((p) => p.toLowerCase()))
  const targetRel = buildTargetRelativePath(note, occupied)
  const targetAbs = await resolveSafeVaultPath(vaultRoot, targetRel)
  await atomicWriteFile(targetAbs, noteToVaultMarkdown(note))

  if (existingPath && existingPath.toLowerCase() !== targetRel.toLowerCase()) {
    try {
      const oldAbs = await resolveSafeVaultPath(vaultRoot, existingPath)
      await rm(oldAbs, { force: true })
    } catch {
      // Ignore cleanup errors on already-removed files.
    }
  }
  return targetRel
}

export async function listNotes(vaultRoot, options = {}) {
  const { notes } = await readVault(vaultRoot)
  const folderFilter = typeof options.folder === 'string' && options.folder.trim() ? cleanFolderPath(options.folder) : null
  const statusFilter = typeof options.status === 'string' && NOTE_STATUSES.includes(options.status) ? options.status : null
  const tagFilter = typeof options.tag === 'string' && options.tag.trim() ? options.tag.trim().replace(/^#+/, '').toLowerCase() : null
  const includeTrash = options.includeTrash === true
  const includeHidden = options.includeHidden === true
  const limit = typeof options.limit === 'number' && options.limit > 0 ? Math.min(200, Math.floor(options.limit)) : 100

  return notes
    .filter((note) => {
      if (!includeTrash && note.deletedAt !== undefined) return false
      if (!includeHidden && note.hidden) return false
      if (folderFilter !== null && note.folder !== folderFilter && !note.folder.startsWith(`${folderFilter}/`)) return false
      if (statusFilter !== null && note.status !== statusFilter) return false
      if (tagFilter !== null && !note.tags.includes(tagFilter)) return false
      return true
    })
    .slice(0, limit)
    .map((note) => ({
      id: note.id,
      title: note.title,
      folder: note.folder,
      status: note.status,
      tags: note.tags,
      updatedAt: note.updatedAt,
      ...(note.hidden ? { hidden: true } : {}),
      ...(note.deletedAt !== undefined ? { deletedAt: note.deletedAt } : {}),
    }))
}

export async function searchNotes(vaultRoot, options) {
  if (!options?.query || typeof options.query !== 'string' || !options.query.trim()) {
    throw new Error('search_notes requires a non-empty query string.')
  }
  const needle = options.query.trim().toLowerCase()
  const folderFilter = typeof options.folder === 'string' && options.folder.trim() ? cleanFolderPath(options.folder) : null
  const includeTrash = options.includeTrash === true
  const limit = typeof options.limit === 'number' && options.limit > 0 ? Math.min(100, Math.floor(options.limit)) : 30
  const { notes } = await readVault(vaultRoot)

  return notes
    .filter((note) => {
      if (!includeTrash && note.deletedAt !== undefined) return false
      if (folderFilter !== null && note.folder !== folderFilter && !note.folder.startsWith(`${folderFilter}/`)) return false
      const hay = `${note.title}\n${note.body}\n${note.tags.join(' ')}\n${note.folder}`.toLowerCase()
      return hay.includes(needle)
    })
    .slice(0, limit)
    .map((note) => {
      const idx = note.body.toLowerCase().indexOf(needle)
      const snippet = idx >= 0
        ? note.body.slice(Math.max(0, idx - 40), idx + needle.length + 80).replace(/\s+/g, ' ').trim()
        : note.body.slice(0, 120).replace(/\s+/g, ' ').trim()
      return {
        id: note.id,
        title: note.title,
        folder: note.folder,
        status: note.status,
        tags: note.tags,
        updatedAt: note.updatedAt,
        snippet,
      }
    })
}

export async function readNote(vaultRoot, options) {
  const { notes } = await readVault(vaultRoot)
  if (typeof options?.id === 'string' && options.id.trim()) {
    const found = notes.find((note) => note.id === options.id.trim())
    if (!found) throw new Error(`Note not found: ${options.id}`)
    return found
  }
  if (typeof options?.title === 'string' && options.title.trim()) {
    const needle = options.title.trim().toLowerCase()
    const exact = notes.find((note) => note.title.toLowerCase() === needle)
    if (exact) return exact
    const partial = notes.find((note) => note.title.toLowerCase().includes(needle))
    if (partial) return partial
    throw new Error(`Note not found matching title: ${options.title}`)
  }
  throw new Error('read_note requires either id or title.')
}

export async function createNote(vaultRoot, options) {
  if (!options?.title || typeof options.title !== 'string' || !options.title.trim()) {
    throw new Error('create_note requires a non-empty title.')
  }
  const status = options.status ?? 'active'
  if (!NOTE_STATUSES.includes(status)) {
    throw new Error(`Invalid status "${status}". Expected one of: ${NOTE_STATUSES.join(', ')}.`)
  }
  const folder = cleanFolderPath(options.folder ?? '')
  const now = Date.now()
  const note = {
    id: randomUUID(),
    title: options.title.trim(),
    body: typeof options.body === 'string' ? options.body : '',
    folder,
    tags: normalizeTags(options.tags ?? []),
    status,
    createdAt: now,
    updatedAt: now,
    ...(options.pinned === true ? { pinned: true } : {}),
  }

  const { folders, pathById } = await readVault(vaultRoot)
  await persistVaultNote(vaultRoot, note, null, new Set(pathById.values()))
  if (folder) {
    await writeFoldersMeta(vaultRoot, [...folders, folder])
  }
  return note
}

export async function updateNote(vaultRoot, options) {
  if (!options?.id || typeof options.id !== 'string' || !options.id.trim()) {
    throw new Error('update_note requires a note id.')
  }
  const { notes, folders, pathById } = await readVault(vaultRoot)
  const existing = notes.find((n) => n.id === options.id.trim())
  if (!existing) throw new Error(`Note not found: ${options.id}`)

  const nextStatus = options.status !== undefined ? options.status : existing.status
  if (!NOTE_STATUSES.includes(nextStatus)) {
    throw new Error(`Invalid status "${nextStatus}". Expected one of: ${NOTE_STATUSES.join(', ')}.`)
  }

  const nextFolder = options.folder !== undefined ? cleanFolderPath(options.folder) : existing.folder
  const now = Math.max(Date.now(), existing.updatedAt + 1)
  const updated = {
    ...existing,
    title: typeof options.title === 'string' ? (options.title.trim() || existing.title) : existing.title,
    body: typeof options.body === 'string' ? options.body : existing.body,
    folder: nextFolder,
    tags: options.tags !== undefined ? normalizeTags(options.tags) : existing.tags,
    status: nextStatus,
    updatedAt: now,
  }
  if (options.pinned !== undefined) {
    if (options.pinned) updated.pinned = true
    else delete updated.pinned
  }
  if (options.hidden !== undefined) {
    if (options.hidden) updated.hidden = true
    else delete updated.hidden
  }

  const existingPath = pathById.get(existing.id) ?? null
  const otherPaths = new Set([...pathById.entries()].filter(([id]) => id !== existing.id).map(([, p]) => p))
  await persistVaultNote(vaultRoot, updated, existingPath, otherPaths)
  if (nextFolder) {
    await writeFoldersMeta(vaultRoot, [...folders, nextFolder])
  }
  return updated
}

export async function appendNote(vaultRoot, options) {
  if (!options?.id || typeof options.id !== 'string' || !options.id.trim()) {
    throw new Error('append_note requires a note id.')
  }
  if (typeof options?.content !== 'string' || !options.content.length) {
    throw new Error('append_note requires non-empty content.')
  }
  const existing = await readNote(vaultRoot, { id: options.id })
  const sepStr = typeof options.separator === 'string' ? options.separator : '\n'
  const nextBody = existing.body ? `${existing.body}${sepStr}${options.content}` : options.content
  return updateNote(vaultRoot, { id: existing.id, body: nextBody })
}

export async function setNoteStatus(vaultRoot, options) {
  if (!options?.id || typeof options.id !== 'string') {
    throw new Error('set_note_status requires a note id.')
  }
  if (!NOTE_STATUSES.includes(options?.status)) {
    throw new Error(`Invalid status "${options?.status}". Expected one of: ${NOTE_STATUSES.join(', ')}.`)
  }
  return updateNote(vaultRoot, { id: options.id, status: options.status })
}

export async function trashNote(vaultRoot, options) {
  if (!options?.id || typeof options.id !== 'string') {
    throw new Error('trash_note requires a note id.')
  }
  const { notes, pathById } = await readVault(vaultRoot)
  const existing = notes.find((n) => n.id === options.id.trim())
  if (!existing) throw new Error(`Note not found: ${options.id}`)

  const now = Math.max(Date.now(), existing.updatedAt + 1)
  const trashed = { ...existing, deletedAt: now, updatedAt: now }
  const existingPath = pathById.get(existing.id) ?? null
  const otherPaths = new Set([...pathById.entries()].filter(([id]) => id !== existing.id).map(([, p]) => p))
  await persistVaultNote(vaultRoot, trashed, existingPath, otherPaths)
  return trashed
}

export async function listFolders(vaultRoot) {
  const { notes, folders } = await readVault(vaultRoot)
  return folders.map((folderPath) => ({
    path: folderPath,
    noteCount: notes.filter((note) => note.deletedAt === undefined && note.folder === folderPath).length,
  }))
}

export async function createFolder(vaultRoot, options) {
  if (!options?.path || typeof options.path !== 'string' || !cleanFolderPath(options.path)) {
    throw new Error('create_folder requires a valid folder path.')
  }
  const clean = cleanFolderPath(options.path)
  const targetDir = await resolveSafeVaultPath(vaultRoot, clean)
  await mkdir(targetDir, { recursive: true })
  const { folders } = await readVault(vaultRoot)
  const { folders: nextFolders } = await writeFoldersMeta(vaultRoot, [...folders, clean])
  return { path: clean, folders: nextFolders }
}

export async function syncVaultState(vaultRoot, payload) {
  const incomingNotes = Array.isArray(payload?.notes) ? payload.notes : []
  const incomingFolders = Array.isArray(payload?.folders) ? payload.folders : []
  const deletedSet = new Set(Array.isArray(payload?.deletedNoteIds) ? payload.deletedNoteIds.filter((id) => typeof id === 'string') : [])
  const deletedFoldersSet = new Set(
    Array.isArray(payload?.deletedFolders)
      ? payload.deletedFolders.filter((f) => typeof f === 'string').map((f) => cleanFolderPath(f)).filter(Boolean)
      : [],
  )

  const { notes: diskNotes, folders: diskFolders, pathById } = await readVault(vaultRoot)

  let wroteAny = false
  // Remove explicitly hard-deleted notes from disk
  for (const deletedId of deletedSet) {
    const oldRel = pathById.get(deletedId)
    if (oldRel) {
      try {
        const oldAbs = await resolveSafeVaultPath(vaultRoot, oldRel)
        await rm(oldAbs, { force: true })
        pathById.delete(deletedId)
        wroteAny = true
      } catch {
        // Ignore already-missing file.
      }
    }
  }

  const mergedById = new Map()
  for (const diskNote of diskNotes) {
    if (deletedSet.has(diskNote.id)) continue
    mergedById.set(diskNote.id, diskNote)
  }

  for (const rawNote of incomingNotes) {
    if (!rawNote || typeof rawNote !== 'object' || typeof rawNote.id !== 'string' || !rawNote.id) continue
    if (deletedSet.has(rawNote.id)) continue
    const sanitized = {
      id: rawNote.id,
      title: typeof rawNote.title === 'string' ? rawNote.title : 'Untitled note',
      body: typeof rawNote.body === 'string' ? rawNote.body : '',
      folder: cleanFolderPath(typeof rawNote.folder === 'string' ? rawNote.folder : ''),
      tags: normalizeTags(rawNote.tags ?? []),
      status: NOTE_STATUSES.includes(rawNote.status) ? rawNote.status : 'active',
      createdAt: typeof rawNote.createdAt === 'number' ? rawNote.createdAt : Date.now(),
      updatedAt: typeof rawNote.updatedAt === 'number' ? rawNote.updatedAt : Date.now(),
      ...(rawNote.pinned ? { pinned: true } : {}),
      ...(rawNote.hidden ? { hidden: true } : {}),
      ...(typeof rawNote.deletedAt === 'number' ? { deletedAt: rawNote.deletedAt } : {}),
    }
    const current = mergedById.get(sanitized.id)
    const incomingStamp = Math.max(sanitized.updatedAt, sanitized.deletedAt ?? 0)
    const currentStamp = current ? Math.max(current.updatedAt, current.deletedAt ?? 0) : -1
    if (!current || incomingStamp > currentStamp) {
      mergedById.set(sanitized.id, sanitized)
    }
  }

  // Persist all merged notes whose content or path differs from disk
  const occupied = new Set()
  const finalNotes = [...mergedById.values()].sort((a, b) => b.updatedAt - a.updatedAt)
  for (const note of finalNotes) {
    const existingPath = pathById.get(note.id) ?? null
    const targetRel = buildTargetRelativePath(note, occupied)
    const targetAbs = await resolveSafeVaultPath(vaultRoot, targetRel)
    const nextMarkdown = noteToVaultMarkdown(note)

    let needsWrite = true
    if (existingPath && existingPath.toLowerCase() === targetRel.toLowerCase()) {
      try {
        const currentRaw = await readFile(targetAbs, 'utf8')
        if (currentRaw === nextMarkdown) needsWrite = false
      } catch {
        needsWrite = true
      }
    }

    if (needsWrite) {
      await atomicWriteFile(targetAbs, nextMarkdown)
      wroteAny = true
    }
    if (existingPath && existingPath.toLowerCase() !== targetRel.toLowerCase()) {
      try {
        const oldAbs = await resolveSafeVaultPath(vaultRoot, existingPath)
        await rm(oldAbs, { force: true })
        wroteAny = true
      } catch {
        // Ignore cleanup failure.
      }
    }
  }

  const { folders: mergedFolders, wrote: wroteFolders } = await writeFoldersMeta(vaultRoot, [
    ...diskFolders.filter((folder) => !deletedFoldersSet.has(folder)),
    ...incomingFolders.filter((folder) => !deletedFoldersSet.has(cleanFolderPath(folder))),
    ...finalNotes.filter((n) => n.deletedAt === undefined && n.folder).map((n) => n.folder),
  ])

  return { notes: finalNotes, folders: mergedFolders, changed: wroteAny || wroteFolders }
}
