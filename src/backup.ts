import { expandFolderAncestors, normalizeFolderTree } from './folders'
import { FONT_PRESETS, sanitizeCustomFontName } from './fonts'
import type { FontPreference } from './fonts'
import { isAllowedImageMimeType, isSafeRasterDataUrl, MAX_IMAGE_BYTES } from './noteImages'
import type { StoredImage } from './noteImages'
import { clampRadius } from './radius'
import { sanitizeSketchDocument } from './sketch'

export type NoteStatus = 'active' | 'in-progress' | 'done' | 'archived'

export type Note = {
  id: string
  title: string
  body: string
  folder: string
  tags: string[]
  status: NoteStatus
  updatedAt: number
  createdAt: number
  order?: number
  pinned?: boolean
  hidden?: boolean
  deletedAt?: number
}

export type WorkspacePreferences = {
  theme?: string
  font?: FontPreference
  radiusPx?: number
}

export type Backup = {
  version: 1
  exportedAt?: string
  notes: Note[]
  folders: string[]
  hiddenFolders?: string[]
  images?: Record<string, StoredImage>
  preferences?: WorkspacePreferences
}

const noteStatuses: NoteStatus[] = ['active', 'in-progress', 'done', 'archived']

export function sanitizeWorkspacePreferences(value: unknown): WorkspacePreferences | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const raw = value as Record<string, unknown>
  const prefs: WorkspacePreferences = {}
  if (typeof raw.theme === 'string' && /^[a-z0-9-]+$/.test(raw.theme.trim())) {
    prefs.theme = raw.theme.trim()
  }
  if (raw.font && typeof raw.font === 'object' && !Array.isArray(raw.font)) {
    const f = raw.font as { kind?: unknown; id?: unknown; name?: unknown }
    if (f.kind === 'preset' && typeof f.id === 'string') {
      const matched = FONT_PRESETS.find((preset) => preset.id === f.id)
      if (matched) prefs.font = { kind: 'preset', id: matched.id }
    } else if (f.kind === 'custom' && typeof f.name === 'string') {
      const safeName = sanitizeCustomFontName(f.name)
      if (safeName) prefs.font = { kind: 'custom', name: safeName }
    }
  }
  if (typeof raw.radiusPx === 'number' && Number.isFinite(raw.radiusPx)) {
    prefs.radiusPx = clampRadius(raw.radiusPx)
  }
  return Object.keys(prefs).length > 0 ? prefs : undefined
}

export function mergeNotes(current: Note[], incoming: Note[]): Note[] {
  const ids = new Set(current.map((note) => note.id))
  return [...current, ...incoming.filter((note) => !ids.has(note.id))]
}

export function validateNotesList(rawNotes: unknown): { ok: true; notes: Note[] } | { ok: false; error: string } {
  if (!Array.isArray(rawNotes)) return { ok: false, error: 'Backup “notes” must be an array.' }
  const ids = new Set<string>()
  for (const [index, item] of rawNotes.entries()) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return { ok: false, error: `Note ${index + 1} must be an object.` }
    const note = item as Record<string, unknown>
    if (typeof note.id !== 'string' || !note.id.trim()) return { ok: false, error: `Note ${index + 1} needs a non-empty string ID.` }
    if (ids.has(note.id)) return { ok: false, error: `Duplicate note ID “${note.id}”.` }
    ids.add(note.id)
    if (typeof note.title !== 'string' || typeof note.body !== 'string' || typeof note.folder !== 'string') return { ok: false, error: `Note “${note.id}” needs string title, body, and folder fields.` }
    if (!Array.isArray(note.tags) || !note.tags.every((tag) => typeof tag === 'string')) return { ok: false, error: `Note “${note.id}” tags must be an array of strings.` }
    if (!noteStatuses.includes(note.status as NoteStatus)) return { ok: false, error: `Note “${note.id}” has unsupported status.` }
    if (typeof note.updatedAt !== 'number' || !Number.isFinite(note.updatedAt) || typeof note.createdAt !== 'number' || !Number.isFinite(note.createdAt)) return { ok: false, error: `Note “${note.id}” needs numeric createdAt and updatedAt values.` }
    if (note.order !== undefined && (typeof note.order !== 'number' || !Number.isFinite(note.order))) return { ok: false, error: `Note “${note.id}” order must be numeric.` }
    if (note.pinned !== undefined && typeof note.pinned !== 'boolean') return { ok: false, error: `Note “${note.id}” pinned must be boolean.` }
    if (note.hidden !== undefined && typeof note.hidden !== 'boolean') return { ok: false, error: `Note “${note.id}” hidden must be boolean.` }
    if (note.deletedAt !== undefined && (typeof note.deletedAt !== 'number' || !Number.isFinite(note.deletedAt))) return { ok: false, error: `Note “${note.id}” deletedAt must be numeric.` }
  }
  return { ok: true, notes: rawNotes as Note[] }
}

export function validateBackup(value: unknown): {
  ok: true
  notes: Note[]
  folders: string[]
  hiddenFolders: string[]
  images: Record<string, StoredImage>
  preferences?: WorkspacePreferences
} | { ok: false; error: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false, error: 'File must contain a backup object.' }
  const backup = value as Record<string, unknown>
  if (backup.version !== 1) return { ok: false, error: 'Unsupported or missing backup version. Expected version 1.' }
  const notesResult = validateNotesList(backup.notes)
  if (!notesResult.ok) return notesResult
  if (backup.folders !== undefined && (!Array.isArray(backup.folders) || !backup.folders.every((folder) => typeof folder === 'string' && folder.trim()))) return { ok: false, error: 'Backup “folders” must be an array of non-empty strings.' }
  if (backup.hiddenFolders !== undefined && (!Array.isArray(backup.hiddenFolders) || !backup.hiddenFolders.every((folder) => typeof folder === 'string' && folder.trim()))) {
    return { ok: false, error: 'Backup “hiddenFolders” must be an array of non-empty strings.' }
  }
  const validatedImages: Record<string, StoredImage> = {}
  if (backup.images !== undefined) {
    if (!backup.images || typeof backup.images !== 'object' || Array.isArray(backup.images)) {
      return { ok: false, error: 'Backup “images” must be an object map.' }
    }
    for (const [key, entry] of Object.entries(backup.images as Record<string, unknown>)) {
      if (!/^[a-zA-Z0-9_-]+$/.test(key) || !entry || typeof entry !== 'object' || Array.isArray(entry)) {
        return { ok: false, error: `Backup image “${key}” is invalid.` }
      }
      const img = entry as Record<string, unknown>
      if (img.id !== key || typeof img.name !== 'string' || !img.name.trim()) {
        return { ok: false, error: `Backup image “${key}” needs matching id and name.` }
      }
      if (typeof img.mimeType !== 'string' || !isAllowedImageMimeType(img.mimeType)) {
        return { ok: false, error: `Backup image “${key}” has unsupported MIME type.` }
      }
      if (typeof img.dataUrl !== 'string' || !isSafeRasterDataUrl(img.dataUrl)) {
        return { ok: false, error: `Backup image “${key}” has invalid image data.` }
      }
      if (typeof img.size !== 'number' || !Number.isFinite(img.size) || img.size <= 0 || img.size > MAX_IMAGE_BYTES) {
        return { ok: false, error: `Backup image “${key}” has invalid size.` }
      }
      if (typeof img.createdAt !== 'number' || !Number.isFinite(img.createdAt)) {
        return { ok: false, error: `Backup image “${key}” needs numeric createdAt.` }
      }
      const sketch = sanitizeSketchDocument(img.sketch)
      validatedImages[key] = {
        id: img.id,
        name: img.name,
        mimeType: img.mimeType,
        dataUrl: img.dataUrl,
        size: img.size,
        createdAt: img.createdAt,
        ...(sketch ? { sketch } : {}),
      }
    }
  }
  const rawFolders = (backup.folders as string[] | undefined) ?? []
  const expanded: string[] = []
  for (const folder of rawFolders) expanded.push(...expandFolderAncestors(folder))
  for (const note of notesResult.notes) {
    if (note.folder.trim()) expanded.push(...expandFolderAncestors(note.folder))
  }
  const folders = normalizeFolderTree(expanded)
  const folderSet = new Set(folders)
  const rawHidden = (backup.hiddenFolders as string[] | undefined) ?? []
  const hiddenFolders = [...new Set(rawHidden.map((item) => item.trim()).filter((item) => folderSet.has(item)))]
  const preferences = sanitizeWorkspacePreferences(backup.preferences)
  return {
    ok: true,
    notes: notesResult.notes,
    folders,
    hiddenFolders,
    images: validatedImages,
    ...(preferences ? { preferences } : {}),
  }
}
