import { describe, expect, it } from 'vitest'
import {
  ALLOWED_IMAGE_MIME_TYPES,
  IMAGE_SCHEME,
  MAX_IMAGE_BYTES,
  collectReferencedImageIds,
  extractImageRefs,
  extractInlineDataImages,
  formatImageMarkdown,
  insertImageMarkdown,
  isAllowedImageMimeType,
  isSafeImageSrc,
  mimeTypeFromExtension,
  removeImageRef,
  rewriteImagesForInlineMarkdown,
  rewriteImagesForZip,
  rewriteZipAssetLinks,
  sanitizeImageAlt,
  validateImageFile,
} from './noteImages'
import type { StoredImage } from './noteImages'

const PNG_1X1_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const PNG_1X1_DATA_URL = `data:image/png;base64,${PNG_1X1_BASE64}`

const sampleImage: StoredImage = {
  id: 'img-1',
  name: 'diagram.png',
  mimeType: 'image/png',
  dataUrl: PNG_1X1_DATA_URL,
  size: 68,
  createdAt: 1000,
}

describe('noteImages validation and security', () => {
  it('allows only safe raster MIME types and rejects SVG', () => {
    for (const mime of ALLOWED_IMAGE_MIME_TYPES) {
      expect(isAllowedImageMimeType(mime)).toBe(true)
    }
    expect(isAllowedImageMimeType('image/svg+xml')).toBe(false)
    expect(isAllowedImageMimeType('text/html')).toBe(false)
    expect(isAllowedImageMimeType('')).toBe(false)
  })

  it('validates file MIME type and 10 MB size limit', () => {
    expect(validateImageFile({ name: 'shot.png', type: 'image/png', size: 1024 })).toEqual({ ok: true })
    expect(validateImageFile({ name: 'icon.svg', type: 'image/svg+xml', size: 512 }).ok).toBe(false)
    expect(validateImageFile({ name: 'empty.png', type: 'image/png', size: 0 }).ok).toBe(false)
    expect(validateImageFile({ name: 'huge.png', type: 'image/png', size: MAX_IMAGE_BYTES + 1 }).ok).toBe(false)
  })

  it('validates safe Markdown image sources and blocks XSS vectors', () => {
    expect(isSafeImageSrc(`${IMAGE_SCHEME}img_123-abc`)).toBe(true)
    expect(isSafeImageSrc('https://example.com/photo.png')).toBe(true)
    expect(isSafeImageSrc('http://example.com/photo.jpg')).toBe(true)
    expect(isSafeImageSrc(PNG_1X1_DATA_URL)).toBe(true)

    expect(isSafeImageSrc('javascript:alert(1)')).toBe(false)
    expect(isSafeImageSrc('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBe(false)
    expect(isSafeImageSrc('data:text/html;base64,PHNjcmlwdD4=')).toBe(false)
    expect(isSafeImageSrc('terminote-img://../etc/passwd')).toBe(false)
    expect(isSafeImageSrc('')).toBe(false)
  })

  it('sanitizes alt text and formats clean Markdown image syntax', () => {
    expect(sanitizeImageAlt('my [cool]\nshot.png')).toBe('my cool shot')
    expect(sanitizeImageAlt('   .png')).toBe('image')
    expect(formatImageMarkdown('diagram.png', 'img-1')).toBe('![diagram](terminote-img://img-1)')
  })

  it('maps image file extensions to allowed MIME types', () => {
    expect(mimeTypeFromExtension('photo.jpg')).toBe('image/jpeg')
    expect(mimeTypeFromExtension('photo.JPEG')).toBe('image/jpeg')
    expect(mimeTypeFromExtension('pic.webp')).toBe('image/webp')
    expect(mimeTypeFromExtension('vector.svg')).toBeNull()
  })
})

describe('noteImages Markdown insertion, extraction, and removal', () => {
  it('inserts Markdown image cleanly at cursor position', () => {
    const snippet = formatImageMarkdown('shot.png', 'img-1')
    expect(insertImageMarkdown('', 0, 0, snippet)).toEqual({
      body: '![shot](terminote-img://img-1)',
      cursor: snippet.length,
    })

    const mid = insertImageMarkdown('Hello world', 5, 5, snippet)
    expect(mid.body).toBe('Hello\n![shot](terminote-img://img-1)\n world')
    expect(mid.cursor).toBe('Hello\n![shot](terminote-img://img-1)'.length)
  })

  it('extracts safe image refs and collects referenced local IDs', () => {
    const body = [
      'Intro',
      '![local](terminote-img://img-1)',
      '![bad](javascript:alert(1))',
      '![remote](https://example.com/a.png)',
    ].join('\n')

    const refs = extractImageRefs(body)
    expect(refs).toHaveLength(2)
    expect(refs[0]).toMatchObject({ alt: 'local', src: 'terminote-img://img-1', imageId: 'img-1' })
    expect(refs[1]).toMatchObject({ alt: 'remote', src: 'https://example.com/a.png', imageId: null })

    expect([...collectReferencedImageIds([{ body }, { body: '![other](terminote-img://img-2)' }])]).toEqual([
      'img-1',
      'img-2',
    ])
  })

  it('removes an image reference cleanly without leaving excess blank lines', () => {
    const body = 'Before\n![local](terminote-img://img-1)\nAfter'
    const [ref] = extractImageRefs(body)
    expect(removeImageRef(body, ref)).toBe('Before\nAfter')
  })
})

describe('noteImages export and import rewrites', () => {
  it('rewrites local image links to inline data URLs for single-note Markdown export', () => {
    const body = 'See:\n![diagram](terminote-img://img-1)\n![missing](terminote-img://missing-id)'
    const rewritten = rewriteImagesForInlineMarkdown(body, { 'img-1': sampleImage })
    expect(rewritten).toContain(`![diagram](${PNG_1X1_DATA_URL})`)
    expect(rewritten).toContain('![missing](terminote-img://missing-id)')
  })

  it('rewrites local image links to relative assets/ paths for ZIP export and extracts binary bytes', () => {
    const body = '![diagram](terminote-img://img-1)'
    const result = rewriteImagesForZip(body, 2, { 'img-1': sampleImage })
    expect(result.body).toBe('![diagram](../../assets/img-1.png)')
    expect(result.assets).toHaveLength(1)
    expect(result.assets[0].path).toBe('assets/img-1.png')
    expect(result.assets[0].bytes.length).toBeGreaterThan(0)
  })

  it('extracts inline raster data URLs from imported Markdown into StoredImage records', () => {
    const body = `Hello\n![pasted](${PNG_1X1_DATA_URL})\n![svg](data:image/svg+xml;base64,PHN2Zz4=)`
    let seq = 0
    const result = extractInlineDataImages(body, () => `gen-${++seq}`, 2000)
    expect(result.images).toHaveLength(1)
    expect(result.images[0]).toMatchObject({
      id: 'gen-1',
      name: 'pasted.png',
      mimeType: 'image/png',
      dataUrl: PNG_1X1_DATA_URL,
      createdAt: 2000,
    })
    expect(result.body).toContain('![pasted](terminote-img://gen-1)')
    expect(result.body).toContain('![svg](data:image/svg+xml;base64,PHN2Zz4=)')
  })

  it('resolves relative asset paths from an imported Markdown ZIP into StoredImage records', () => {
    const { assets } = rewriteImagesForZip('![diagram](terminote-img://img-1)', 1, { 'img-1': sampleImage })
    const assetMap = new Map<string, Uint8Array>([[assets[0].path, assets[0].bytes]])
    let seq = 0
    const imported = rewriteZipAssetLinks(
      '![diagram](../assets/img-1.png)',
      'Inbox/My Note.md',
      assetMap,
      () => `zip-img-${++seq}`,
      3000,
    )
    expect(imported.images).toHaveLength(1)
    expect(imported.images[0]).toMatchObject({
      id: 'zip-img-1',
      mimeType: 'image/png',
      dataUrl: PNG_1X1_DATA_URL,
      createdAt: 3000,
    })
    expect(imported.body).toBe('![diagram](terminote-img://zip-img-1)')
  })
})
