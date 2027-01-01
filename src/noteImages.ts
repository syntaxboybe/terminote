import type { Note } from './backup'
import type { SketchDocument } from './sketch'

export const IMAGE_SCHEME = 'terminote-img://'
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
] as const

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number]

export type StoredImage = {
  id: string
  name: string
  mimeType: AllowedImageMimeType
  dataUrl: string
  size: number
  createdAt: number
  sketch?: SketchDocument
}

export type MarkdownImageRef = {
  raw: string
  alt: string
  src: string
  imageId: string | null
  start: number
  end: number
}

const SAFE_IMAGE_ID_PATTERN = /^[a-zA-Z0-9_-]+$/
const SAFE_DATA_URL_PATTERN = /^data:(image\/(?:png|jpeg|webp|gif|avif));base64,([A-Za-z0-9+/=]+)$/
const MARKDOWN_IMAGE_PATTERN = /!\[([^\]]*)\]\(([^)\s]+)\)/g

const MIME_TO_EXT: Record<AllowedImageMimeType, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
}

const EXT_TO_MIME: Record<string, AllowedImageMimeType> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
}

export function isAllowedImageMimeType(mime: string): mime is AllowedImageMimeType {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mime)
}

export function extensionFromMimeType(mime: AllowedImageMimeType): string {
  return MIME_TO_EXT[mime]
}

export function mimeTypeFromExtension(filename: string): AllowedImageMimeType | null {
  const dot = filename.lastIndexOf('.')
  if (dot < 0) return null
  const ext = filename.slice(dot + 1).toLowerCase()
  return EXT_TO_MIME[ext] ?? null
}

export function validateImageFile(
  file: Pick<File, 'type' | 'size' | 'name'>,
): { ok: true } | { ok: false; error: string } {
  const mime = file.type || mimeTypeFromExtension(file.name) || ''
  if (!isAllowedImageMimeType(mime)) {
    return { ok: false, error: 'Unsupported image type. Use PNG, JPEG, WebP, GIF, or AVIF.' }
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: 'Image file is empty.' }
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { ok: false, error: 'Image exceeds 10 MB limit.' }
  }
  return { ok: true }
}

export function parseLocalImageId(src: string): string | null {
  if (!src.startsWith(IMAGE_SCHEME)) return null
  const id = src.slice(IMAGE_SCHEME.length)
  return SAFE_IMAGE_ID_PATTERN.test(id) ? id : null
}

export function isSafeRasterDataUrl(src: string): boolean {
  return SAFE_DATA_URL_PATTERN.test(src)
}

export function isSafeImageSrc(src: string): boolean {
  const trimmed = src.trim()
  if (!trimmed) return false
  if (parseLocalImageId(trimmed) !== null) return true
  if (isSafeRasterDataUrl(trimmed)) return true
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    try {
      const parsed = new URL(trimmed)
      return parsed.protocol === 'https:' || parsed.protocol === 'http:'
    } catch {
      return false
    }
  }
  return false
}

export function sanitizeImageAlt(name: string): string {
  const withoutExt = name.replace(/\.[^.]+$/, '')
  const cleaned = withoutExt
    .replace(/[[\]\r\n]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned || 'image'
}

export function formatImageMarkdown(name: string, imageId: string): string {
  return `![${sanitizeImageAlt(name)}](${IMAGE_SCHEME}${imageId})`
}

export function insertImageMarkdown(
  body: string,
  selectionStart: number,
  selectionEnd: number,
  markdownSnippet: string,
): { body: string; cursor: number } {
  const start = Math.max(0, Math.min(selectionStart, body.length))
  const end = Math.max(start, Math.min(selectionEnd, body.length))
  const before = body.slice(0, start)
  const after = body.slice(end)
  const prefix = before.length > 0 && !before.endsWith('\n') ? '\n' : ''
  const suffix = after.length > 0 && !after.startsWith('\n') ? '\n' : ''
  const nextBody = `${before}${prefix}${markdownSnippet}${suffix}${after}`
  const cursor = before.length + prefix.length + markdownSnippet.length
  return { body: nextBody, cursor }
}

export function extractImageRefs(body: string): MarkdownImageRef[] {
  const refs: MarkdownImageRef[] = []
  MARKDOWN_IMAGE_PATTERN.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = MARKDOWN_IMAGE_PATTERN.exec(body)) !== null) {
    const [raw, alt, src] = match
    if (!isSafeImageSrc(src)) continue
    refs.push({
      raw,
      alt,
      src,
      imageId: parseLocalImageId(src),
      start: match.index,
      end: match.index + raw.length,
    })
  }
  return refs
}

export function collectReferencedImageIds(notes: Pick<Note, 'body'>[]): Set<string> {
  const ids = new Set<string>()
  for (const note of notes) {
    for (const ref of extractImageRefs(note.body)) {
      if (ref.imageId) ids.add(ref.imageId)
    }
  }
  return ids
}

export function removeImageRef(
  body: string,
  ref: Pick<MarkdownImageRef, 'start' | 'end'>,
): string {
  const before = body.slice(0, ref.start)
  const after = body.slice(ref.end)
  if (before.endsWith('\n') && after.startsWith('\n')) {
    return `${before}${after.slice(1)}`
  }
  if (before.length === 0 && after.startsWith('\n')) {
    return after.slice(1)
  }
  if (after.length === 0 && before.endsWith('\n')) {
    return before.slice(0, -1)
  }
  return `${before}${after}`
}

export function dataUrlToBytes(dataUrl: string): Uint8Array | null {
  const match = dataUrl.match(SAFE_DATA_URL_PATTERN)
  if (!match) return null
  const binary = atob(match[2])
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function bytesToDataUrl(bytes: Uint8Array, mimeType: AllowedImageMimeType): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return `data:${mimeType};base64,${btoa(binary)}`
}

export function rewriteImagesForInlineMarkdown(
  body: string,
  images: Record<string, StoredImage>,
): string {
  return body.replace(MARKDOWN_IMAGE_PATTERN, (raw, alt: string, src: string) => {
    const id = parseLocalImageId(src)
    if (!id) return raw
    const image = images[id]
    return image ? `![${alt}](${image.dataUrl})` : raw
  })
}

export function rewriteImagesForZip(
  body: string,
  folderDepth: number,
  images: Record<string, StoredImage>,
): { body: string; assets: Array<{ path: string; bytes: Uint8Array }> } {
  const assets: Array<{ path: string; bytes: Uint8Array }> = []
  const seen = new Set<string>()
  const prefix = folderDepth > 0 ? '../'.repeat(folderDepth) : './'
  const rewritten = body.replace(MARKDOWN_IMAGE_PATTERN, (raw, alt: string, src: string) => {
    const id = parseLocalImageId(src)
    if (!id) return raw
    const image = images[id]
    if (!image) return raw
    const ext = extensionFromMimeType(image.mimeType)
    const assetPath = `assets/${id}.${ext}`
    if (!seen.has(assetPath)) {
      const bytes = dataUrlToBytes(image.dataUrl)
      if (!bytes) return raw
      seen.add(assetPath)
      assets.push({ path: assetPath, bytes })
    }
    return `![${alt}](${prefix}${assetPath})`
  })
  return { body: rewritten, assets }
}

export function extractInlineDataImages(
  body: string,
  createId: () => string,
  now = Date.now(),
): { body: string; images: StoredImage[] } {
  const images: StoredImage[] = []
  const rewritten = body.replace(MARKDOWN_IMAGE_PATTERN, (raw, alt: string, src: string) => {
    const match = src.match(SAFE_DATA_URL_PATTERN)
    if (!match) return raw
    const mimeType = match[1] as AllowedImageMimeType
    const bytes = dataUrlToBytes(src)
    if (!bytes || bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return raw
    const id = createId()
    const ext = extensionFromMimeType(mimeType)
    images.push({
      id,
      name: `${sanitizeImageAlt(alt)}.${ext}`,
      mimeType,
      dataUrl: src,
      size: bytes.length,
      createdAt: now,
    })
    return `![${alt}](${IMAGE_SCHEME}${id})`
  })
  return { body: rewritten, images }
}

function normalizeRelativePath(notePath: string, relativeRef: string): string | null {
  const cleanRef = relativeRef.split('#')[0].split('?')[0].replace(/\\/g, '/')
  if (!cleanRef || cleanRef.startsWith('/') || /^[a-zA-Z]+:/.test(cleanRef)) return null
  const noteDir = notePath.replace(/\\/g, '/').split('/').slice(0, -1)
  const parts = [...noteDir, ...cleanRef.split('/')]
  const resolved: string[] = []
  for (const part of parts) {
    if (!part || part === '.') continue
    if (part === '..') {
      if (!resolved.length) return null
      resolved.pop()
    } else {
      resolved.push(part)
    }
  }
  return resolved.join('/')
}

export function rewriteZipAssetLinks(
  body: string,
  notePath: string,
  assetFiles: Map<string, Uint8Array>,
  createId: () => string,
  now = Date.now(),
): { body: string; images: StoredImage[] } {
  const images: StoredImage[] = []
  const pathToId = new Map<string, string>()
  const rewritten = body.replace(MARKDOWN_IMAGE_PATTERN, (raw, alt: string, src: string) => {
    const normalized = normalizeRelativePath(notePath, src)
    if (!normalized) return raw
    const existingId = pathToId.get(normalized)
    if (existingId) return `![${alt}](${IMAGE_SCHEME}${existingId})`
    const bytes = assetFiles.get(normalized)
    if (!bytes || bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return raw
    const mimeType = mimeTypeFromExtension(normalized)
    if (!mimeType) return raw
    const id = createId()
    const filename = normalized.split('/').pop() || `${sanitizeImageAlt(alt)}.${extensionFromMimeType(mimeType)}`
    images.push({
      id,
      name: filename,
      mimeType,
      dataUrl: bytesToDataUrl(bytes, mimeType),
      size: bytes.length,
      createdAt: now,
    })
    pathToId.set(normalized, id)
    return `![${alt}](${IMAGE_SCHEME}${id})`
  })
  return { body: rewritten, images }
}
