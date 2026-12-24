import {
  dataUrlToBytes,
  isAllowedImageMimeType,
  mimeTypeFromExtension,
  validateImageFile,
} from './noteImages'
import type { AllowedImageMimeType, StoredImage } from './noteImages'

const DB_NAME = 'terminote-media'
const DB_VERSION = 1
const STORE_NAME = 'images'

const memoryStore = new Map<string, StoredImage>()
let dbPromise: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const request = indexedDB.open(DB_NAME, DB_VERSION)
        request.onupgradeneeded = () => {
          const db = request.result
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: 'id' })
          }
        }
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => resolve(null)
      } catch {
        resolve(null)
      }
    })
  }
  return dbPromise
}

function runTransaction<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode)
    const store = tx.objectStore(STORE_NAME)
    const request = work(store)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

export async function putImage(image: StoredImage): Promise<void> {
  memoryStore.set(image.id, image)
  const db = await openDb()
  if (!db) return
  try {
    await runTransaction(db, 'readwrite', (store) => store.put(image))
  } catch {
    // Keep memoryStore copy available when IndexedDB write fails.
  }
}

export async function putImages(images: StoredImage[]): Promise<void> {
  if (!images.length) return
  for (const image of images) memoryStore.set(image.id, image)
  const db = await openDb()
  if (!db) return
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      for (const image of images) store.put(image)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB batch write failed'))
    })
  } catch {
    // Memory fallback already updated.
  }
}

export async function getImage(id: string): Promise<StoredImage | undefined> {
  const cached = memoryStore.get(id)
  if (cached) return cached
  const db = await openDb()
  if (!db) return undefined
  try {
    const record = await runTransaction<StoredImage | undefined>(db, 'readonly', (store) => store.get(id))
    if (record) memoryStore.set(record.id, record)
    return record
  } catch {
    return undefined
  }
}

export async function getImages(ids: string[]): Promise<Record<string, StoredImage>> {
  const result: Record<string, StoredImage> = {}
  const entries = await Promise.all(ids.map(async (id) => [id, await getImage(id)] as const))
  for (const [id, image] of entries) {
    if (image) result[id] = image
  }
  return result
}

export async function listAllImages(): Promise<StoredImage[]> {
  const db = await openDb()
  if (!db) return [...memoryStore.values()]
  try {
    const records = await runTransaction<StoredImage[]>(db, 'readonly', (store) => store.getAll())
    for (const record of records) memoryStore.set(record.id, record)
    return records
  } catch {
    return [...memoryStore.values()]
  }
}

export async function deleteImage(id: string): Promise<void> {
  memoryStore.delete(id)
  const db = await openDb()
  if (!db) return
  try {
    await runTransaction(db, 'readwrite', (store) => store.delete(id))
  } catch {
    // Ignore storage errors on cleanup.
  }
}

export async function pruneUnusedImages(referencedIds: Set<string>): Promise<void> {
  const all = await listAllImages()
  const stale = all.filter((img) => !referencedIds.has(img.id))
  await Promise.all(stale.map((img) => deleteImage(img.id)))
}

export async function clearImages(): Promise<void> {
  memoryStore.clear()
  const db = await openDb()
  if (!db) return
  try {
    await runTransaction(db, 'readwrite', (store) => store.clear())
  } catch {
    // Ignore cleanup errors.
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Could not read image file.'))
    reader.readAsDataURL(file)
  })
}

export async function fileToStoredImage(
  file: File,
  id = `img-${crypto.randomUUID()}`,
  now = Date.now(),
): Promise<StoredImage> {
  const validation = validateImageFile(file)
  if (!validation.ok) throw new Error(validation.error)
  const rawMime = file.type || mimeTypeFromExtension(file.name) || ''
  if (!isAllowedImageMimeType(rawMime)) {
    throw new Error('Unsupported image type. Use PNG, JPEG, WebP, GIF, or AVIF.')
  }
  const mimeType: AllowedImageMimeType = rawMime
  const dataUrl = await readFileAsDataUrl(file)
  return {
    id,
    name: file.name || `pasted-image.${mimeType.split('/')[1]}`,
    mimeType,
    dataUrl,
    size: file.size,
    createdAt: now,
  }
}

async function convertImageToPngBlob(src: string): Promise<Blob> {
  if (src.startsWith('data:image/png;base64,')) {
    const bytes = dataUrlToBytes(src)
    if (bytes) {
      const buffer = new ArrayBuffer(bytes.byteLength)
      new Uint8Array(buffer).set(bytes)
      return new Blob([buffer], { type: 'image/png' })
    }
  }
  const img = new Image()
  if (!src.startsWith('data:')) img.crossOrigin = 'anonymous'
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error('Could not load image for copying.'))
    img.src = src
  })
  const canvas = document.createElement('canvas')
  canvas.width = img.naturalWidth || img.width || 1
  canvas.height = img.naturalHeight || img.height || 1
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable for image copy.')
  ctx.drawImage(img, 0, 0)
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Could not encode PNG for clipboard.'))
    }, 'image/png')
  })
}

export async function copyImageToClipboard(src: string): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    throw new Error('Clipboard image copy is not supported in this browser.')
  }
  const pngBlob = await convertImageToPngBlob(src)
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])
}
