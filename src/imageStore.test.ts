// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import {
  clearImages,
  deleteImage,
  fileToStoredImage,
  getImage,
  getImages,
  listAllImages,
  pruneUnusedImages,
  putImage,
  putImages,
} from './imageStore'
import type { StoredImage } from './noteImages'

const PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

const makeImage = (id: string, name = `${id}.png`): StoredImage => ({
  id,
  name,
  mimeType: 'image/png',
  dataUrl: PNG_DATA_URL,
  size: 68,
  createdAt: 1000,
})

afterEach(async () => {
  await clearImages()
})

describe('imageStore', () => {
  it('stores, reads, lists, and deletes images', async () => {
    const img1 = makeImage('img-1')
    const img2 = makeImage('img-2')

    await putImage(img1)
    expect(await getImage('img-1')).toEqual(img1)

    await putImages([img2])
    expect(await getImages(['img-1', 'img-2', 'missing'])).toEqual({
      'img-1': img1,
      'img-2': img2,
    })
    expect((await listAllImages()).map((img) => img.id).sort()).toEqual(['img-1', 'img-2'])

    await deleteImage('img-1')
    expect(await getImage('img-1')).toBeUndefined()
  })

  it('prunes unreferenced images while keeping referenced ones', async () => {
    await putImages([makeImage('keep-1'), makeImage('drop-1'), makeImage('keep-2')])
    await pruneUnusedImages(new Set(['keep-1', 'keep-2']))
    expect((await listAllImages()).map((img) => img.id).sort()).toEqual(['keep-1', 'keep-2'])
  })

  it('converts valid image File into StoredImage and rejects SVG files', async () => {
    const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='), (c) => c.charCodeAt(0))
    const pngFile = new File([bytes], 'screenshot.png', { type: 'image/png' })
    const stored = await fileToStoredImage(pngFile, 'img-shot', 5000)

    expect(stored).toMatchObject({
      id: 'img-shot',
      name: 'screenshot.png',
      mimeType: 'image/png',
      size: bytes.length,
      createdAt: 5000,
    })
    expect(stored.dataUrl.startsWith('data:image/png;base64,')).toBe(true)

    const svgFile = new File(['<svg></svg>'], 'bad.svg', { type: 'image/svg+xml' })
    await expect(fileToStoredImage(svgFile)).rejects.toThrow(/Unsupported image type/)
  })
})
