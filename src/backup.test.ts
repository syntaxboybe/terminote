import { describe, expect, it } from 'vitest'
import { mergeNotes, validateBackup } from './backup'
import type { Note } from './backup'

const note = (id: string, overrides: Partial<Note> = {}): Note => ({
  id, title: 'Title', body: 'Body', folder: 'Inbox', tags: [], status: 'active', createdAt: 1, updatedAt: 2, ...overrides,
})
const validBackup = (notes: unknown[] = [note('one')], fields: Record<string, unknown> = {}) => ({ version: 1, notes, folders: ['Inbox'], ...fields })

describe('validateBackup', () => {
  it('rejects malformed JSON', () => {
    expect(() => JSON.parse('{')).toThrow()
  })
  it('rejects invalid notes and unsupported versions', () => {
    expect(validateBackup(validBackup([{}])).ok).toBe(false)
    expect(validateBackup(validBackup([note('one', { status: 'unknown' as Note['status'] })])).ok).toBe(false)
    expect(validateBackup(validBackup([note('one')], { version: 2 })).ok).toBe(false)
  })
  it('rejects duplicate IDs and malformed folders', () => {
    expect(validateBackup(validBackup([note('same'), note('same')])).ok).toBe(false)
    expect(validateBackup(validBackup([note('one')], { folders: [null] })).ok).toBe(false)
  })
  it('accepts valid backup and expands ancestor folders referenced by notes', () => {
    expect(validateBackup(validBackup([note('one', { folder: 'Projects/Work' })]))).toMatchObject({
      ok: true,
      folders: ['Inbox', 'Projects', 'Projects/Work'],
      hiddenFolders: [],
    })
  })
  it('preserves hiddenFolders and sanitizes portable workspace preferences', () => {
    const res = validateBackup(validBackup([note('one')], {
      folders: ['Inbox', 'Private/Deep', 'Empty'],
      hiddenFolders: ['Private', 'NonExistent'],
      preferences: {
        theme: 'dracula',
        font: { kind: 'preset', id: 'fira-code' },
        radiusPx: 4,
      },
    }))
    expect(res).toMatchObject({
      ok: true,
      folders: ['Inbox', 'Private', 'Private/Deep', 'Empty'],
      hiddenFolders: ['Private'],
      preferences: {
        theme: 'dracula',
        font: { kind: 'preset', id: 'fira-code' },
        radiusPx: 4,
      },
    })
    expect(validateBackup(validBackup([note('one')], { hiddenFolders: 'bad' })).ok).toBe(false)
  })
  it('keeps folders empty when backup has no folders and accepts unfiled notes', () => {
    expect(validateBackup(validBackup([], { folders: [] }))).toMatchObject({ ok: true, folders: [], images: {} })
    expect(validateBackup(validBackup([note('unfiled', { folder: '' })], { folders: [] }))).toMatchObject({ ok: true, folders: [], images: {} })
  })
  it('validates optional images map and rejects invalid or SVG images', () => {
    const pngDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
    const goodImages = {
      'img-1': { id: 'img-1', name: 'shot.png', mimeType: 'image/png', dataUrl: pngDataUrl, size: 68, createdAt: 10 },
    }
    expect(validateBackup(validBackup([note('one')], { images: goodImages }))).toMatchObject({
      ok: true,
      images: goodImages,
    })
    expect(validateBackup(validBackup([note('one')], { images: 'bad' })).ok).toBe(false)
    expect(validateBackup(validBackup([note('one')], {
      images: { 'img-1': { ...goodImages['img-1'], mimeType: 'image/svg+xml' } },
    })).ok).toBe(false)
    expect(validateBackup(validBackup([note('one')], {
      images: { 'img-1': { ...goodImages['img-1'], id: 'wrong-id' } },
    })).ok).toBe(false)
    expect(validateBackup(validBackup([note('one')], {
      images: { 'img-1': { ...goodImages['img-1'], dataUrl: 'javascript:alert(1)' } },
    })).ok).toBe(false)
  })
})

describe('mergeNotes', () => {
  it('keeps current note on duplicate ID and adds new notes', () => {
    const current = [note('same', { body: 'keep' })]
    const incoming = [note('same', { body: 'replace?' }), note('new')]
    expect(mergeNotes(current, incoming)).toEqual([current[0], incoming[1]])
  })
})
