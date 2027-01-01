import type { Note, NoteStatus } from './backup'

const statuses: NoteStatus[] = ['active', 'in-progress', 'done', 'archived']

export function safeFileSegment(value: string) {
  const safe = [...value.normalize('NFC').replace(/[\\/:*?"<>|]/g, '_')].map((char) => {
    const code = char.charCodeAt(0)
    return code < 32 || code === 127 ? '_' : char
  }).join('').replace(/\.{2,}/g, '_').replace(/[. ]+$/g, '').trim()
  return safe || 'Untitled'
}

export function noteToMarkdown(note: Note) {
  const metadata: Record<string, unknown> = {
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
  return `---\n${Object.entries(metadata).map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join('\n')}\n---\n\n# ${note.title || 'Untitled note'}\n\n${note.body}`
}

export function markdownToNote(text: string, filename: string, id: string, fallbackFolder: string, now = Date.now()): Note {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  let metadata: Record<string, unknown> = {}
  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1)
    if (end > 0) {
      for (const line of lines.slice(1, end)) {
        const colon = line.indexOf(':')
        if (colon < 1) continue
        try { metadata[line.slice(0, colon).trim()] = JSON.parse(line.slice(colon + 1).trim()) } catch { /* Ignore malformed metadata values. */ }
      }
      if (metadata.terminote === 1) lines.splice(0, end + 1)
      else metadata = {}
    }
  }
  const titleFromFile = filename.replace(/\.md$/i, '').replace(/[_-]+/g, ' ').trim() || 'Untitled note'
  let body = lines.join('\n').replace(/^\s*\n/, '')
  let title = typeof metadata.title === 'string' && metadata.title ? metadata.title : titleFromFile
  const heading = body.match(/^# (.*)(?:\r?\n|$)/)
  if (heading) {
    if (!metadata.title) title = heading[1].trim() || title
    body = body.slice(heading[0].length).replace(/^\s*\n/, '')
  }
  const tags = Array.isArray(metadata.tags) && metadata.tags.every((tag) => typeof tag === 'string') ? metadata.tags : []
  const status = statuses.includes(metadata.status as NoteStatus) ? metadata.status as NoteStatus : 'active'
  const note: Note = {
    id: typeof metadata.id === 'string' && metadata.id ? metadata.id : id,
    title,
    body,
    folder: typeof metadata.folder === 'string' && metadata.folder.trim() ? metadata.folder : fallbackFolder,
    tags,
    status,
    createdAt: typeof metadata.createdAt === 'number' ? metadata.createdAt : now,
    updatedAt: typeof metadata.updatedAt === 'number' ? metadata.updatedAt : now,
  }
  if (metadata.pinned === true) note.pinned = true
  if (metadata.hidden === true) note.hidden = true
  if (typeof metadata.deletedAt === 'number') note.deletedAt = metadata.deletedAt
  return note
}

export function uniqueArchivePath(path: string, used: Set<string>) {
  const dot = path.lastIndexOf('.')
  const stem = dot > path.lastIndexOf('/') ? path.slice(0, dot) : path
  const extension = dot > path.lastIndexOf('/') ? path.slice(dot) : ''
  let candidate = path
  let suffix = 2
  while (used.has(candidate.toLocaleLowerCase())) candidate = `${stem} (${suffix++})${extension}`
  used.add(candidate.toLocaleLowerCase())
  return candidate
}
