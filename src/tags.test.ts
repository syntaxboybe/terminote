import { describe, expect, it } from 'vitest'
import { normalizeTags } from './tags'

describe('normalizeTags', () => {
  it('handles typed separators, pasted text, and trailing commas', () => {
    expect(normalizeTags('work, idea')).toEqual(['work', 'idea'])
    expect(normalizeTags('work,idea,')).toEqual(['work', 'idea'])
    expect(normalizeTags('  work  ,  idea ')).toEqual(['work', 'idea'])
  })
  it('removes empty entries and duplicate tags case-insensitively', () => {
    expect(normalizeTags('work,, WORK, ,idea')).toEqual(['work', 'idea'])
  })
  it('supports deletion to an empty tag list', () => {
    expect(normalizeTags(' , , ')).toEqual([])
  })
})
