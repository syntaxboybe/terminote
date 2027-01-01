import { describe, expect, it } from 'vitest'
import { strToU8, unzipSync, zipSync } from 'fflate'
import type { Note } from './backup'
import type { StoredImage } from './noteImages'
import {
  buildWorkspaceZip,
  parseImportInputs,
  parseWorkspaceZipBytes,
  summarizeImportPayload,
  WORKSPACE_MANIFEST_FILE,
} from './workspaceTransfer'

const TINY_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

const makeNote = (id: string, overrides: Partial<Note> = {}): Note => ({
  id,
  title: `Note ${id}`,
  body: `Body for ${id}`,
  folder: '',
  tags: ['tag'],
  status: 'active',
  createdAt: 100,
  updatedAt: 200,
  ...overrides,
})

const makeImage = (id: string, withSketch = false): StoredImage => ({
  id,
  name: `${id}.png`,
  mimeType: 'image/png',
  dataUrl: TINY_PNG_DATA_URL,
  size: 68,
  createdAt: 300,
  ...(withSketch
    ? {
        sketch: {
          version: 1 as const,
          width: 400,
          height: 300,
          background: 'transparent' as const,
          grid: true,
          elements: [
            {
              id: 's1',
              type: 'pen' as const,
              color: '#a6e3a1',
              width: 4,
              points: [[10, 10], [40, 40]],
            },
          ],
        },
      }
    : {}),
})

describe('workspaceTransfer', () => {
  it('round-trips full workspace ZIP with empty folders, nested subfolders, hiddenFolders, trash, sketches, and preferences', () => {
    const sketchImg = makeImage('img-sketch', true)
    const photoImg = makeImage('img-photo', false)
    const notes: Note[] = [
      makeNote('n1', { folder: 'Projects/App', pinned: true, body: 'Look ![sketch](terminote-img://img-sketch)' }),
      makeNote('n2', { folder: '', body: 'Unfiled ![pic](terminote-img://img-photo)' }),
      makeNote('n3', { folder: 'Projects', deletedAt: 999, body: 'Trashed note' }),
    ]
    const folders = ['EmptyRoot', 'Projects', 'Projects/App', 'Projects/EmptyNested/Deep', 'Private']
    const hiddenFolders = ['Private']
    const preferences = {
      theme: 'catppuccin-mocha',
      font: { kind: 'preset' as const, id: 'fira-code' as const },
      radiusPx: 4,
    }

    const zipBytes = buildWorkspaceZip({
      notes,
      folders,
      hiddenFolders,
      images: { 'img-sketch': sketchImg, 'img-photo': photoImg },
      preferences,
      exportedAt: '2027-01-01T15:00:00.000Z',
    })

    // Inspect raw ZIP entries: readable folders + empty dir entries + manifest + single asset storage
    const rawArchive = unzipSync(zipBytes)
    expect(rawArchive[WORKSPACE_MANIFEST_FILE]).toBeTruthy()
    expect(rawArchive['EmptyRoot/']).toBeInstanceOf(Uint8Array)
    expect(rawArchive['Projects/EmptyNested/Deep/']).toBeInstanceOf(Uint8Array)
    expect(rawArchive['Projects/App/Note n1.md']).toBeTruthy()
    expect(rawArchive['Note n2.md']).toBeTruthy()
    expect(rawArchive['assets/img-sketch.png']).toBeTruthy()
    expect(rawArchive['assets/img-photo.png']).toBeTruthy()

    // Parse back losslessly
    const parsed = parseWorkspaceZipBytes(zipBytes)
    expect(parsed.source).toBe('workspace-zip')
    expect(parsed.allowReplace).toBe(true)
    expect(parsed.folders).toEqual([
      'EmptyRoot',
      'Projects',
      'Projects/App',
      'Projects/EmptyNested',
      'Projects/EmptyNested/Deep',
      'Private',
    ])
    expect(parsed.hiddenFolders).toEqual(['Private'])
    expect(parsed.notes).toHaveLength(3)
    expect(parsed.notes.find((n) => n.id === 'n3')?.deletedAt).toBe(999)
    expect(parsed.images['img-sketch']?.sketch?.elements).toHaveLength(1)
    expect(parsed.images['img-sketch']?.dataUrl).toBe(TINY_PNG_DATA_URL)
    expect(parsed.preferences).toEqual(preferences)

    const summary = summarizeImportPayload(parsed)
    expect(summary).toEqual({
      totalNotes: 3,
      activeNotes: 2,
      trashedNotes: 1,
      totalFolders: 6,
      emptyFolders: 4,
      imageCount: 2,
      sketchCount: 1,
      hasPreferences: true,
    })
  })

  it('exports a single folder subtree including empty subfolders and excludes unrelated folders/notes', () => {
    const imgIn = makeImage('img-in', false)
    const imgOut = makeImage('img-out', false)
    const zipBytes = buildWorkspaceZip({
      notes: [
        makeNote('n1', { folder: 'Projects/App', body: '![in](terminote-img://img-in)' }),
        makeNote('n2', { folder: 'Personal', body: '![out](terminote-img://img-out)' }),
      ],
      folders: ['Projects', 'Projects/App', 'Projects/EmptySub', 'Personal'],
      hiddenFolders: ['Projects/EmptySub', 'Personal'],
      images: { 'img-in': imgIn, 'img-out': imgOut },
      scopeFolder: 'Projects',
    })

    const parsed = parseWorkspaceZipBytes(zipBytes)
    expect(parsed.source).toBe('folder-zip')
    expect(parsed.allowReplace).toBe(false)
    expect(parsed.folders).toEqual(['Projects', 'Projects/App', 'Projects/EmptySub'])
    expect(parsed.hiddenFolders).toEqual(['Projects/EmptySub'])
    expect(parsed.notes.map((n) => n.id)).toEqual(['n1'])
    expect(Object.keys(parsed.images)).toEqual(['img-in'])
  })

  it('imports external Markdown ZIP with empty folder entries and ignores __MACOSX and .DS_Store junk', () => {
    const externalZip = zipSync({
      'EmptyOnly/': new Uint8Array(0),
      'Work/Sub/': new Uint8Array(0),
      'Work/Plan.md': strToU8('# Plan\n\nShip it'),
      '__MACOSX/Work/._Plan.md': strToU8('garbage'),
      '.DS_Store': strToU8('junk'),
    })

    const parsed = parseWorkspaceZipBytes(externalZip, { createId: () => 'gen-1', now: 500 })
    expect(parsed.source).toBe('markdown-zip')
    expect(parsed.allowReplace).toBe(false)
    expect(parsed.folders).toEqual(['EmptyOnly', 'Work', 'Work/Sub'])
    expect(parsed.notes).toHaveLength(1)
    expect(parsed.notes[0]).toMatchObject({ title: 'Plan', folder: 'Work', body: 'Ship it' })
  })

  it('allows importing an empty-folders-only ZIP with zero notes', () => {
    const emptyFoldersZip = buildWorkspaceZip({
      notes: [],
      folders: ['Work', 'Work/Ideas'],
      hiddenFolders: [],
      images: {},
    })
    const parsed = parseWorkspaceZipBytes(emptyFoldersZip)
    expect(parsed.notes).toEqual([])
    expect(parsed.folders).toEqual(['Work', 'Work/Ideas'])
  })

  it('auto-detects legacy JSON backups and local folder imports via parseImportInputs', () => {
    const legacyJson = JSON.stringify({
      version: 1,
      notes: [makeNote('j1', { folder: 'Archive/2026' })],
      folders: ['Archive/2026', 'Empty'],
      hiddenFolders: ['Empty'],
    })
    const jsonPayload = parseImportInputs([{ name: 'backup.json', bytes: strToU8(legacyJson) }])
    expect(jsonPayload.source).toBe('json-backup')
    expect(jsonPayload.allowReplace).toBe(true)
    expect(jsonPayload.folders).toEqual(['Archive', 'Archive/2026', 'Empty'])
    expect(jsonPayload.hiddenFolders).toEqual(['Empty'])

    const folderPayload = parseImportInputs([
      { name: 'Spec.md', relativePath: 'MyNotes/Engineering/Spec.md', bytes: strToU8('# Spec\n\nHello') },
      { name: '._Spec.md', relativePath: 'MyNotes/Engineering/._Spec.md', bytes: strToU8('junk') },
    ], { createId: () => 'id-1', now: 700 })
    expect(folderPayload.source).toBe('local-folder')
    expect(folderPayload.folders).toEqual(['MyNotes', 'MyNotes/Engineering'])
    expect(folderPayload.notes).toHaveLength(1)
    expect(folderPayload.notes[0]).toMatchObject({ title: 'Spec', folder: 'MyNotes/Engineering' })
  })

  it('throws on empty archive containing zero notes and zero folders', () => {
    const emptyZip = zipSync({ '.DS_Store': strToU8('x') })
    expect(() => parseWorkspaceZipBytes(emptyZip)).toThrow(/no notes or folders/i)
  })
})
