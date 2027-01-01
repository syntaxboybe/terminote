// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { Note } from './backup'
import {
  applyPreviewFindHighlights,
  findHighlightRanges,
  findTextMatches,
  matchesFolderSearch,
  matchesNoteSearch,
  normalizeSearchText,
  scoreNoteSearch,
  tokenizeSearchQuery,
} from './search'

const makeNote = (id: string, overrides: Partial<Note> = {}): Note => ({
  id,
  title: 'Untitled',
  body: '',
  folder: '',
  tags: [],
  status: 'active',
  createdAt: 1,
  updatedAt: 2,
  ...overrides,
})

describe('search engine', () => {
  it('normalizes accents and casing consistently and tokenizes multi-word queries', () => {
    expect(normalizeSearchText('Café RÉSUMÉ')).toBe('cafe resume')
    expect(tokenizeSearchQuery('  ROADMAP   café  roadmap ')).toEqual(['roadmap', 'cafe'])
  })

  it('matches notes globally across title, body, folder, tags, and status aliases in any word order', () => {
    const note = makeNote('1', {
      title: 'Café Launch Plan',
      body: 'Ship offline Android APK',
      folder: 'Projects/Mobile',
      tags: ['Release'],
      status: 'in-progress',
    })
    expect(matchesNoteSearch(note, 'CAFE mobile')).toBe(true)
    expect(matchesNoteSearch(note, 'release apk')).toBe(true)
    expect(matchesNoteSearch(note, 'DOING plan')).toBe(true)
    expect(matchesNoteSearch(note, 'missing-word plan')).toBe(false)
    expect(matchesFolderSearch('Projects/Café Notes', 'cafe projects')).toBe(true)
  })

  it('ranks title matches above folder/tag matches and body-only matches', () => {
    const titleHit = makeNote('t', { title: 'Roadmap 2027', body: 'details' })
    const folderHit = makeNote('f', { title: 'Weekly', folder: 'Roadmap', body: 'details' })
    const bodyHit = makeNote('b', { title: 'Misc', body: 'mentions roadmap once' })
    expect(scoreNoteSearch(titleHit, 'ROADMAP')).toBeGreaterThan(scoreNoteSearch(folderHit, 'ROADMAP'))
    expect(scoreNoteSearch(folderHit, 'ROADMAP')).toBeGreaterThan(scoreNoteSearch(bodyHit, 'ROADMAP'))
  })

  it('finds exact UTF-16 match ranges case- and accent-insensitively', () => {
    const text = 'Visit Café and CAFE for café latte'
    const matches = findTextMatches(text, 'cafe')
    expect(matches.map((m) => text.slice(m.start, m.end))).toEqual(['Café', 'CAFE', 'café'])

    const highlights = findHighlightRanges('Mobile Roadmap for Work', 'WORK roadmap')
    expect(highlights.map((m) => 'Mobile Roadmap for Work'.slice(m.start, m.end))).toEqual(['Roadmap', 'Work'])
  })

  it('highlights Preview DOM text nodes case-insensitively, marks active match, and cleans up on clear', () => {
    const container = document.createElement('article')
    container.innerHTML = '<h2>Café Menu</h2><p>Best CAFE in town and café mocha.</p>'

    const count = applyPreviewFindHighlights(container, 'cafe', 1)
    expect(count).toBe(3)
    const marks = container.querySelectorAll('mark.find-mark')
    expect(marks).toHaveLength(3)
    expect(marks[1].classList.contains('find-mark-active')).toBe(true)
    expect(marks[0].textContent).toBe('Café')
    expect(marks[1].textContent).toBe('CAFE')

    // Clearing query restores clean text nodes without leaving <mark>
    expect(applyPreviewFindHighlights(container, '', 0)).toBe(0)
    expect(container.querySelectorAll('mark.find-mark')).toHaveLength(0)
    expect(container.textContent).toBe('Café MenuBest CAFE in town and café mocha.')
  })
})
