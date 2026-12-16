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
  it('accepts valid backup and adds missing folders referenced by notes', () => {
    expect(validateBackup(validBackup([note('one', { folder: 'Projects/Work' })]))).toMatchObject({ ok: true, folders: ['Inbox', 'Projects/Work'] })
  })
  it('uses default folders when folder list and notes are empty', () => {
    expect(validateBackup(validBackup([], { folders: [] }))).toMatchObject({ ok: true, folders: ['Inbox', 'Projects', 'Archive'] })
  })
})

describe('mergeNotes', () => {
  it('keeps current note on duplicate ID and adds new notes', () => {
    const current = [note('same', { body: 'keep' })]
    const incoming = [note('same', { body: 'replace?' }), note('new')]
    expect(mergeNotes(current, incoming)).toEqual([current[0], incoming[1]])
  })
})
