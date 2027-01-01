import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { sanitizeWorkspacePreferences, validateBackup, validateNotesList } from './backup'
import type { Note, WorkspacePreferences } from './backup'
import { expandFolderAncestors, isFolderOrDescendant, normalizeFolderTree } from './folders'
import { markdownToNote, noteToMarkdown, safeFileSegment, uniqueArchivePath } from './markdownFiles'
import { isAndroidApp } from './nativeBridge'
import {
  bytesToDataUrl,
  collectReferencedImageIds,
  dataUrlToBytes,
  extensionFromMimeType,
  extractInlineDataImages,
  isAllowedImageMimeType,
  MAX_IMAGE_BYTES,
  rewriteImagesForZip,
  rewriteZipAssetLinks,
} from './noteImages'
import type { AllowedImageMimeType, StoredImage } from './noteImages'
import { sanitizeSketchDocument } from './sketch'
import type { SketchDocument } from './sketch'

export const WORKSPACE_MANIFEST_FILE = 'terminote-workspace.json'

export type WorkspaceImageEntry = {
  id: string
  name: string
  mimeType: AllowedImageMimeType
  size: number
  createdAt: number
  assetPath: string
  sketch?: SketchDocument
}

export type WorkspaceManifest = {
  version: 2
  scope: 'workspace' | 'folder'
  rootFolder?: string
  exportedAt: string
  notes: Note[]
  folders: string[]
  hiddenFolders: string[]
  images: Record<string, WorkspaceImageEntry>
  preferences?: WorkspacePreferences
}

export type ParsedImportSource =
  | 'workspace-zip'
  | 'folder-zip'
  | 'json-backup'
  | 'markdown-zip'
  | 'markdown-files'
  | 'local-folder'

export type ParsedImportPayload = {
  source: ParsedImportSource
  label: string
  allowReplace: boolean
  preserveNoteIds: boolean
  notes: Note[]
  folders: string[]
  hiddenFolders: string[]
  images: Record<string, StoredImage>
  preferences?: WorkspacePreferences
}

export type ImportSummary = {
  totalNotes: number
  activeNotes: number
  trashedNotes: number
  totalFolders: number
  emptyFolders: number
  imageCount: number
  sketchCount: number
  hasPreferences: boolean
}

export type ImportInputFile = {
  name: string
  relativePath?: string
  bytes: Uint8Array
}

export type ParseImportOptions = {
  defaultFolder?: string
  createId?: () => string
  now?: number
}

const JUNK_SEGMENTS = new Set(['__macosx', '.ds_store', 'thumbs.db', 'desktop.ini'])

function isIgnoredArchivePath(normalizedPath: string): boolean {
  const segments = normalizedPath.split('/').filter(Boolean)
  if (!segments.length) return true
  for (const segment of segments) {
    const lower = segment.toLowerCase()
    if (JUNK_SEGMENTS.has(lower) || segment.startsWith('._') || segment.startsWith('.')) {
      return true
    }
  }
  return false
}

function defaultCreateId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function expandNormalizedFolders(rawFolders: string[], notes: Note[]): string[] {
  const expanded: string[] = []
  for (const folder of rawFolders) {
    if (folder.trim()) expanded.push(...expandFolderAncestors(folder))
  }
  for (const note of notes) {
    if (note.folder.trim()) expanded.push(...expandFolderAncestors(note.folder))
  }
  return normalizeFolderTree(expanded)
}

export function buildWorkspaceZip(input: {
  notes: Note[]
  folders: string[]
  hiddenFolders: string[]
  images: Record<string, StoredImage>
  preferences?: WorkspacePreferences
  scopeFolder?: string
  exportedAt?: string
}): Uint8Array {
  const scopeFolder = input.scopeFolder?.trim() || undefined
  const allFolders = expandNormalizedFolders(input.folders, input.notes)

  const scopedNotes = scopeFolder
    ? input.notes.filter((note) => note.deletedAt === undefined && isFolderOrDescendant(note.folder, scopeFolder))
    : [...input.notes]

  const scopedFolders = scopeFolder
    ? normalizeFolderTree([
        ...expandFolderAncestors(scopeFolder),
        ...allFolders.filter((folder) => isFolderOrDescendant(folder, scopeFolder)),
      ])
    : allFolders

  const scopedFolderSet = new Set(scopedFolders)
  const scopedHiddenFolders = [...new Set(input.hiddenFolders.filter((folder) => scopedFolderSet.has(folder)))]

  const files: Record<string, Uint8Array> = {}

  // Emit explicit ZIP directory entries for every folder (including empty folders & nested subfolders)
  for (const folder of scopedFolders) {
    const safeDir = folder.split('/').map(safeFileSegment).join('/')
    if (safeDir) files[`${safeDir}/`] = new Uint8Array(0)
  }

  // Emit human-readable Markdown notes & shared assets/ files
  const usedPaths = new Set<string>()
  for (const note of scopedNotes.filter((item) => item.deletedAt === undefined)) {
    const folderSegments = note.folder ? note.folder.split('/').map(safeFileSegment) : []
    const folderPath = folderSegments.join('/')
    const basePath = folderPath
      ? `${folderPath}/${safeFileSegment(note.title || 'Untitled note')}.md`
      : `${safeFileSegment(note.title || 'Untitled note')}.md`
    const archivePath = uniqueArchivePath(basePath, usedPaths)
    const rewritten = rewriteImagesForZip(note.body, folderSegments.length, input.images)
    files[archivePath] = strToU8(noteToMarkdown({ ...note, body: rewritten.body }))
    for (const asset of rewritten.assets) {
      if (!files[asset.path]) files[asset.path] = asset.bytes
    }
  }

  // Collect all referenced images (active + trashed notes) and store binary once under assets/
  const referencedImageIds = collectReferencedImageIds(scopedNotes)
  const manifestImages: Record<string, WorkspaceImageEntry> = {}
  for (const imageId of referencedImageIds) {
    const image = input.images[imageId]
    if (!image) continue
    const ext = extensionFromMimeType(image.mimeType)
    const assetPath = `assets/${image.id}.${ext}`
    if (!files[assetPath]) {
      const bytes = dataUrlToBytes(image.dataUrl)
      if (!bytes) continue
      files[assetPath] = bytes
    }
    const sketch = sanitizeSketchDocument(image.sketch)
    manifestImages[image.id] = {
      id: image.id,
      name: image.name,
      mimeType: image.mimeType,
      size: image.size,
      createdAt: image.createdAt,
      assetPath,
      ...(sketch ? { sketch } : {}),
    }
  }

  const sanitizedPrefs = !scopeFolder ? sanitizeWorkspacePreferences(input.preferences) : undefined
  const manifest: WorkspaceManifest = {
    version: 2,
    scope: scopeFolder ? 'folder' : 'workspace',
    ...(scopeFolder ? { rootFolder: scopeFolder } : {}),
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    notes: scopedNotes,
    folders: scopedFolders,
    hiddenFolders: scopedHiddenFolders,
    images: manifestImages,
    ...(sanitizedPrefs ? { preferences: sanitizedPrefs } : {}),
  }

  files[WORKSPACE_MANIFEST_FILE] = strToU8(JSON.stringify(manifest, null, 2))
  return zipSync(files)
}

function parseManifestFromZip(
  rawText: string,
  archive: Record<string, Uint8Array>,
): ParsedImportPayload {
  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(rawText)
  } catch {
    throw new Error('Workspace manifest inside ZIP is invalid JSON.')
  }
  if (!parsedJson || typeof parsedJson !== 'object' || Array.isArray(parsedJson)) {
    throw new Error('Workspace manifest inside ZIP must be an object.')
  }
  const raw = parsedJson as Record<string, unknown>
  if (raw.version !== 2) {
    throw new Error('Unsupported workspace archive version.')
  }
  const notesCheck = validateNotesList(raw.notes)
  if (!notesCheck.ok) throw new Error(notesCheck.error)
  if (raw.folders !== undefined && (!Array.isArray(raw.folders) || !raw.folders.every((f) => typeof f === 'string' && f.trim()))) {
    throw new Error('Workspace archive “folders” must be an array of non-empty strings.')
  }
  if (raw.hiddenFolders !== undefined && (!Array.isArray(raw.hiddenFolders) || !raw.hiddenFolders.every((f) => typeof f === 'string' && f.trim()))) {
    throw new Error('Workspace archive “hiddenFolders” must be an array of non-empty strings.')
  }

  const folders = expandNormalizedFolders((raw.folders as string[] | undefined) ?? [], notesCheck.notes)
  const folderSet = new Set(folders)
  const hiddenFolders = [...new Set(((raw.hiddenFolders as string[] | undefined) ?? []).filter((f) => folderSet.has(f)))]

  const hydratedImages: Record<string, StoredImage> = {}
  if (raw.images && typeof raw.images === 'object' && !Array.isArray(raw.images)) {
    for (const [key, entry] of Object.entries(raw.images as Record<string, unknown>)) {
      if (!/^[a-zA-Z0-9_-]+$/.test(key) || !entry || typeof entry !== 'object' || Array.isArray(entry)) continue
      const img = entry as Record<string, unknown>
      if (img.id !== key || typeof img.name !== 'string' || !img.name.trim()) continue
      if (typeof img.mimeType !== 'string' || !isAllowedImageMimeType(img.mimeType)) continue
      if (typeof img.assetPath !== 'string' || !img.assetPath.trim()) continue
      const normalizedAsset = img.assetPath.replace(/\\/g, '/').replace(/^\/+/, '')
      const assetBytes = archive[normalizedAsset]
      if (!assetBytes || assetBytes.length === 0 || assetBytes.length > MAX_IMAGE_BYTES) continue
      const sketch = sanitizeSketchDocument(img.sketch)
      hydratedImages[key] = {
        id: img.id,
        name: img.name,
        mimeType: img.mimeType,
        dataUrl: bytesToDataUrl(assetBytes, img.mimeType),
        size: typeof img.size === 'number' && Number.isFinite(img.size) && img.size > 0 ? img.size : assetBytes.length,
        createdAt: typeof img.createdAt === 'number' && Number.isFinite(img.createdAt) ? img.createdAt : Date.now(),
        ...(sketch ? { sketch } : {}),
      }
    }
  }

  const isFolderScope = raw.scope === 'folder'
  const rootFolder = typeof raw.rootFolder === 'string' && raw.rootFolder.trim() ? raw.rootFolder.trim() : undefined
  const preferences = !isFolderScope ? sanitizeWorkspacePreferences(raw.preferences) : undefined

  if (!notesCheck.notes.length && !folders.length) {
    throw new Error('Archive contains no notes or folders.')
  }

  return {
    source: isFolderScope ? 'folder-zip' : 'workspace-zip',
    label: isFolderScope && rootFolder ? `Terminote folder archive (${rootFolder})` : 'Terminote workspace archive',
    allowReplace: !isFolderScope,
    preserveNoteIds: true,
    notes: notesCheck.notes,
    folders,
    hiddenFolders,
    images: hydratedImages,
    ...(preferences ? { preferences } : {}),
  }
}

export function parseWorkspaceZipBytes(bytes: Uint8Array, options: ParseImportOptions = {}): ParsedImportPayload {
  const archive = unzipSync(bytes)

  // Check for lossless Terminote workspace manifest at ZIP root
  const manifestBytes = archive[WORKSPACE_MANIFEST_FILE]
  if (manifestBytes && manifestBytes.length > 0) {
    return parseManifestFromZip(strFromU8(manifestBytes), archive)
  }

  const defaultFolder = options.defaultFolder ?? ''
  const createId = options.createId ?? defaultCreateId
  const now = options.now ?? Date.now()

  const assetMap = new Map<string, Uint8Array>()
  const explicitFolders: string[] = []

  for (const [rawEntryPath, entryBytes] of Object.entries(archive)) {
    const normalized = rawEntryPath.replace(/\\/g, '/').replace(/^\/+/, '')
    if (!normalized) continue
    if (normalized.endsWith('/')) {
      const dirPath = normalized.replace(/\/+$/, '')
      if (!dirPath || isIgnoredArchivePath(dirPath)) continue
      const firstSeg = dirPath.split('/')[0]?.toLowerCase()
      if (firstSeg === 'assets') continue
      explicitFolders.push(...expandFolderAncestors(dirPath))
      continue
    }
    if (isIgnoredArchivePath(normalized)) continue
    if (!normalized.toLowerCase().endsWith('.md') && entryBytes.length) {
      assetMap.set(normalized, entryBytes)
    }
  }

  const notes: Note[] = []
  const images: Record<string, StoredImage> = {}

  for (const [rawEntryPath, entryBytes] of Object.entries(archive)) {
    const normalized = rawEntryPath.replace(/\\/g, '/').replace(/^\/+/, '')
    if (!normalized || normalized.endsWith('/') || isIgnoredArchivePath(normalized)) continue
    if (!normalized.toLowerCase().endsWith('.md')) continue

    const parts = normalized.split('/')
    const filename = parts.pop() || 'Untitled.md'
    const zipFolder = parts.length ? parts.join('/') : defaultFolder
    const parsed = markdownToNote(strFromU8(entryBytes), filename, createId(), zipFolder, now)
    const zipLinked = rewriteZipAssetLinks(parsed.body, normalized, assetMap, () => `img-${createId()}`, now)
    const extracted = extractInlineDataImages(zipLinked.body, () => `img-${createId()}`, now)
    notes.push({ ...parsed, body: extracted.body })
    for (const img of [...zipLinked.images, ...extracted.images]) {
      images[img.id] = img
    }
  }

  const folders = expandNormalizedFolders(explicitFolders, notes)
  if (!notes.length && !folders.length) {
    throw new Error('Archive contains no notes or folders.')
  }

  return {
    source: 'markdown-zip',
    label: 'Markdown ZIP archive',
    allowReplace: false,
    preserveNoteIds: false,
    notes,
    folders,
    hiddenFolders: [],
    images,
  }
}

export function parseImportInputs(files: ImportInputFile[], options: ParseImportOptions = {}): ParsedImportPayload {
  if (!files.length) throw new Error('Select a backup (.zip, .json) or Markdown (.md) file.')

  const createId = options.createId ?? defaultCreateId
  const now = options.now ?? Date.now()
  const defaultFolder = options.defaultFolder ?? ''

  // Single JSON backup file
  if (files.length === 1 && files[0].name.toLowerCase().endsWith('.json')) {
    let parsedJson: unknown
    try {
      parsedJson = JSON.parse(strFromU8(files[0].bytes))
    } catch {
      throw new Error('Invalid JSON backup file.')
    }
    const validated = validateBackup(parsedJson)
    if (!validated.ok) throw new Error(validated.error)
    if (!validated.notes.length && !validated.folders.length) {
      throw new Error('Backup contains no notes or folders.')
    }
    return {
      source: 'json-backup',
      label: 'Terminote JSON backup',
      allowReplace: true,
      preserveNoteIds: true,
      notes: validated.notes,
      folders: validated.folders,
      hiddenFolders: validated.hiddenFolders,
      images: validated.images,
      ...(validated.preferences ? { preferences: validated.preferences } : {}),
    }
  }

  // Single ZIP archive
  if (files.length === 1 && files[0].name.toLowerCase().endsWith('.zip')) {
    return parseWorkspaceZipBytes(files[0].bytes, options)
  }

  // Multi-file or local folder import (webkitRelativePath)
  const hasRelativePaths = files.some((file) => Boolean(file.relativePath && file.relativePath.includes('/')))
  const assetMap = new Map<string, Uint8Array>()
  for (const file of files) {
    const path = (file.relativePath || file.name).replace(/\\/g, '/').replace(/^\/+/, '')
    if (!path || isIgnoredArchivePath(path)) continue
    if (!path.toLowerCase().endsWith('.md') && !path.toLowerCase().endsWith('.zip') && file.bytes.length) {
      assetMap.set(path, file.bytes)
    }
  }

  const allNotes: Note[] = []
  const allFolders: string[] = []
  const allHiddenFolders: string[] = []
  const allImages: Record<string, StoredImage> = {}

  for (const file of files) {
    const path = (file.relativePath || file.name).replace(/\\/g, '/').replace(/^\/+/, '')
    if (!path || isIgnoredArchivePath(path)) continue
    const lower = file.name.toLowerCase()
    if (lower.endsWith('.zip')) {
      const sub = parseWorkspaceZipBytes(file.bytes, options)
      allNotes.push(...sub.notes)
      allFolders.push(...sub.folders)
      allHiddenFolders.push(...sub.hiddenFolders)
      Object.assign(allImages, sub.images)
    } else if (lower.endsWith('.json')) {
      let parsedJson: unknown
      try {
        parsedJson = JSON.parse(strFromU8(file.bytes))
      } catch {
        continue
      }
      const validated = validateBackup(parsedJson)
      if (!validated.ok) continue
      allNotes.push(...validated.notes)
      allFolders.push(...validated.folders)
      allHiddenFolders.push(...validated.hiddenFolders)
      Object.assign(allImages, validated.images)
    } else if (lower.endsWith('.md')) {
      const parts = path.split('/')
      const filename = parts.pop() || 'Untitled.md'
      const derivedFolder = parts.length ? parts.join('/') : defaultFolder
      const parsed = markdownToNote(strFromU8(file.bytes), filename, createId(), derivedFolder, now)
      const linked = rewriteZipAssetLinks(parsed.body, path, assetMap, () => `img-${createId()}`, now)
      const extracted = extractInlineDataImages(linked.body, () => `img-${createId()}`, now)
      allNotes.push({ ...parsed, body: extracted.body })
      for (const img of [...linked.images, ...extracted.images]) {
        allImages[img.id] = img
      }
    }
  }

  const normalizedFolders = expandNormalizedFolders(allFolders, allNotes)
  const folderSet = new Set(normalizedFolders)
  const normalizedHidden = [...new Set(allHiddenFolders.filter((f) => folderSet.has(f)))]

  if (!allNotes.length && !normalizedFolders.length) {
    throw new Error('Select one or more .zip, .json, or .md files containing notes or folders.')
  }

  return {
    source: hasRelativePaths ? 'local-folder' : 'markdown-files',
    label: hasRelativePaths ? 'Local folder import' : 'Markdown files',
    allowReplace: false,
    preserveNoteIds: false,
    notes: allNotes,
    folders: normalizedFolders,
    hiddenFolders: normalizedHidden,
    images: allImages,
  }
}

export function summarizeImportPayload(payload: ParsedImportPayload): ImportSummary {
  const activeNotes = payload.notes.filter((note) => note.deletedAt === undefined)
  const trashedNotes = payload.notes.length - activeNotes.length
  const emptyFolders = payload.folders.filter(
    (folder) => !activeNotes.some((note) => isFolderOrDescendant(note.folder, folder)),
  ).length
  const images = Object.values(payload.images)
  const sketchCount = images.filter((img) => Boolean(img.sketch)).length
  return {
    totalNotes: payload.notes.length,
    activeNotes: activeNotes.length,
    trashedNotes,
    totalFolders: payload.folders.length,
    emptyFolders,
    imageCount: images.length,
    sketchCount,
    hasPreferences: Boolean(payload.preferences && Object.keys(payload.preferences).length > 0),
  }
}

export function supportsFolderDirectoryInput(): boolean {
  if (typeof document === 'undefined' || isAndroidApp()) return false
  const input = document.createElement('input')
  return 'webkitdirectory' in input
}
