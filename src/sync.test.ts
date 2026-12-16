import { describe, expect, it } from 'vitest'
import { mergeConcurrentNotes } from './sync'
import type { Note } from './backup'

const note = (id: string, body: string, updatedAt = 1): Note => ({ id, title: id, body, folder: 'Inbox', tags: [], status: 'active', createdAt: 1, updatedAt })

describe('mergeConcurrentNotes', () => {
  it('combines edits to different notes and preserves new notes', () => {
    const base = [note('a', 'base'), note('b', 'base')]
    const local = [note('a', 'local', 2), base[1], note('new-local', 'local')]
    const remote = [base[0], note('b', 'remote', 3), note('new-remote', 'remote')]
    expect(mergeConcurrentNotes(base, local, remote).notes).toEqual([
      note('a', 'local', 2), note('b', 'remote', 3), note('new-local', 'local'), note('new-remote', 'remote'),
    ])
  })

  it('keeps both versions of concurrent edits to one note', () => {
    const result = mergeConcurrentNotes([note('a', 'base')], [note('a', 'local', 2)], [note('a', 'remote', 3)])
    expect(result.changed).toBe(true)
    expect(result.notes).toHaveLength(2)
    expect(result.notes[0].body).toBe('remote')
    expect(result.notes[1].body).toBe('local')
    expect(result.notes[1].title).toContain('conflict copy')
  })

  it('propagates deletions when other side has not edited that note', () => {
    expect(mergeConcurrentNotes([note('a', 'base')], [], [note('a', 'base')]).notes).toEqual([])
    expect(mergeConcurrentNotes([note('a', 'base')], [note('a', 'base')], []).notes).toEqual([])
  })

  it('does not silently discard edit concurrent with deletion', () => {
    const result = mergeConcurrentNotes([note('a', 'base')], [note('a', 'edit', 2)], [])
    expect(result.notes).toEqual([note('a', 'edit', 2)])
  })
})
