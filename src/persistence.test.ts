import { describe, expect, it, vi } from 'vitest'
import { persistNotes } from './persistence'

describe('persistNotes', () => {
  it('writes serialized notes successfully', () => {
    const storage = { setItem: vi.fn() }
    expect(persistNotes(storage as unknown as Storage, 'notes', [{ id: '1' }])).toEqual({ ok: true })
    expect(storage.setItem).toHaveBeenCalledWith('notes', '[{"id":"1"}]')
  })

  it('returns storage errors and allows successful retry', () => {
    const storage = { setItem: vi.fn().mockImplementationOnce(() => { throw new DOMException('quota', 'QuotaExceededError') }) }
    expect(persistNotes(storage as unknown as Storage, 'notes', [])).toMatchObject({ ok: false })
    expect(persistNotes(storage as unknown as Storage, 'notes', [])).toEqual({ ok: true })
  })
})
