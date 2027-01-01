import { describe, expect, it } from 'vitest'
import { markdownToNote, noteToMarkdown, safeFileSegment, uniqueArchivePath } from './markdownFiles'
import type { Note } from './backup'

const note: Note = { id: 'id-1', title: '研发 Notes', body: 'Line one\n\n**bold**', folder: 'Projects/研发', tags: ['work', 'idea'], status: 'in-progress', createdAt: 123, updatedAt: 456 }

describe('Markdown file interchange', () => {
  it('round-trips Terminote note metadata and body including pinned flag', () => {
    expect(markdownToNote(noteToMarkdown(note), 'ignored.md', 'fallback-id', 'Inbox')).toEqual(note)
    const pinnedNote: Note = { ...note, pinned: true }
    expect(markdownToNote(noteToMarkdown(pinnedNote), 'ignored.md', 'fallback-id', 'Inbox')).toEqual(pinnedNote)
  })
  it('imports ordinary Markdown by first H1 and uses fallback folder', () => {
    expect(markdownToNote('# Hello, world\n\nText', 'file.md', 'generated-id', 'Projects')).toMatchObject({ title: 'Hello, world', body: 'Text', folder: 'Projects', id: 'generated-id' })
  })
  it('uses filename title when Markdown has no H1', () => {
    expect(markdownToNote('Plain text', 'my_note.md', 'id', 'Inbox')).toMatchObject({ title: 'my note', body: 'Plain text' })
  })
  it('sanitizes path separators while preserving Unicode', () => {
    expect(safeFileSegment('../a/b\u0000')).toBe('__a_b_')
    expect(safeFileSegment('研发')).toBe('研发')
  })
  it('suffixes duplicate archive paths case-insensitively', () => {
    const used = new Set<string>()
    expect(uniqueArchivePath('Folder/Note.md', used)).toBe('Folder/Note.md')
    expect(uniqueArchivePath('Folder/note.md', used)).toBe('Folder/note (2).md')
    expect(uniqueArchivePath('Folder/Note.md', used)).toBe('Folder/Note (3).md')
  })
})
