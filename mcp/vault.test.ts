import { mkdtemp, rm, symlink, writeFile, mkdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  appendNote,
  createFolder,
  createNote,
  listFolders,
  listNotes,
  readNote,
  readVault,
  resolveSafeVaultPath,
  searchNotes,
  setNoteStatus,
  syncVaultState,
  trashNote,
  updateNote,
} from './vault.mjs'

let vaultDir = ''

beforeEach(async () => {
  vaultDir = await mkdtemp(join(tmpdir(), 'terminote-vault-test-'))
})

afterEach(async () => {
  if (vaultDir) await rm(vaultDir, { recursive: true, force: true })
})

describe('mcp/vault', () => {
  it('creates, reads, lists, searches, updates, appends, changes status, and soft-trashes notes cleanly', async () => {
    const created = await createNote(vaultDir, {
      title: 'Service Record',
      body: '- [ ] Generate PDF',
      folder: 'Work/HRIS',
      tags: ['hris', 'task'],
      status: 'active',
    })

    expect(created.id).toBeTruthy()
    expect(created.folder).toBe('Work/HRIS')
    expect(created.tags).toEqual(['hris', 'task'])

    // File lives at Work/HRIS/Service Record.md
    const raw = await readFile(join(vaultDir, 'Work', 'HRIS', 'Service Record.md'), 'utf8')
    expect(raw).toContain('terminote: 1')
    expect(raw).toContain('# Service Record')
    expect(raw).toContain('- [ ] Generate PDF')

    // Ancestor folder normalized in listFolders
    const folders = await listFolders(vaultDir)
    expect(folders.map((f) => f.path)).toEqual(['Work', 'Work/HRIS'])

    // Append text
    const appended = await appendNote(vaultDir, { id: created.id, content: '- [ ] Add export' })
    expect(appended.body).toBe('- [ ] Generate PDF\n- [ ] Add export')

    // Set status
    const doneNote = await setNoteStatus(vaultDir, { id: created.id, status: 'done' })
    expect(doneNote.status).toBe('done')

    // Search
    const matches = await searchNotes(vaultDir, { query: 'export' })
    expect(matches).toHaveLength(1)
    expect(matches[0].id).toBe(created.id)

    // Rename & move folder -> relocates file and removes old file
    const moved = await updateNote(vaultDir, {
      id: created.id,
      title: 'HRIS Service Record',
      folder: 'Archive',
    })
    expect(moved.folder).toBe('Archive')
    const movedRaw = await readFile(join(vaultDir, 'Archive', 'HRIS Service Record.md'), 'utf8')
    expect(movedRaw).toContain('# HRIS Service Record')
    await expect(readFile(join(vaultDir, 'Work', 'HRIS', 'Service Record.md'), 'utf8')).rejects.toThrow()

    // Soft-trash moves file to .trash/ and excludes from default listNotes
    const trashed = await trashNote(vaultDir, { id: created.id })
    expect(typeof trashed.deletedAt).toBe('number')
    expect(await listNotes(vaultDir, {})).toHaveLength(0)
    const withTrash = await listNotes(vaultDir, { includeTrash: true })
    expect(withTrash).toHaveLength(1)
    expect(withTrash[0].id).toBe(created.id)

    // Read by id still works
    const fetched = await readNote(vaultDir, { id: created.id })
    expect(fetched.title).toBe('HRIS Service Record')
  })

  it('ingests plain external .md files without frontmatter and handles same-title filename collisions', async () => {
    await mkdir(join(vaultDir, 'External'), { recursive: true })
    await writeFile(join(vaultDir, 'External', 'plain.md'), '# External Heading\n\nBody text here', 'utf8')

    const { notes, folders } = await readVault(vaultDir)
    expect(notes).toHaveLength(1)
    expect(notes[0].title).toBe('External Heading')
    expect(notes[0].folder).toBe('External')
    expect(notes[0].body).toBe('Body text here')
    expect(folders).toContain('External')

    // Two notes with identical title in same folder do not overwrite each other
    const first = await createNote(vaultDir, { title: 'Daily', body: 'One', folder: 'Logs' })
    const second = await createNote(vaultDir, { title: 'Daily', body: 'Two', folder: 'Logs' })
    expect(first.id).not.toBe(second.id)
    const all = await listNotes(vaultDir, { folder: 'Logs' })
    expect(all).toHaveLength(2)
  })

  it('blocks path traversal, null bytes, reserved token files, and symlink escapes', async () => {
    await expect(resolveSafeVaultPath(vaultDir, '../outside.md')).rejects.toThrow()
    await expect(resolveSafeVaultPath(vaultDir, '/etc/passwd')).rejects.toThrow()
    await expect(resolveSafeVaultPath(vaultDir, 'bad\0name.md')).rejects.toThrow()
    await expect(resolveSafeVaultPath(vaultDir, '.terminote-bridge-token')).rejects.toThrow()

    // Symlink escape outside vault
    const outsideDir = await mkdtemp(join(tmpdir(), 'terminote-outside-'))
    try {
      await symlink(outsideDir, join(vaultDir, 'escape-link'))
      await expect(resolveSafeVaultPath(vaultDir, 'escape-link/pwn.md')).rejects.toThrow()
    } finally {
      await rm(outsideDir, { recursive: true, force: true })
    }
  })

  it('merges concurrent browser and disk updates by updatedAt and honors explicit deletedNoteIds', async () => {
    const a = await createNote(vaultDir, { title: 'Disk Newer', body: 'v2', folder: 'Work' })
    const b = await createNote(vaultDir, { title: 'To Hard Delete', body: 'bye', folder: 'Work' })
    await createFolder(vaultDir, { path: 'EmptyFolder' })

    const merged = await syncVaultState(vaultDir, {
      notes: [
        { ...a, body: 'stale browser', updatedAt: a.updatedAt - 1000 },
        {
          id: 'browser-new',
          title: 'From Browser',
          body: 'hello',
          folder: 'Personal',
          tags: ['sync'],
          status: 'in-progress',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      ],
      folders: ['Work', 'Personal'],
      deletedNoteIds: [b.id],
    })

    expect(merged.notes.find((n) => n.id === a.id)?.body).toBe('v2')
    expect(merged.notes.find((n) => n.id === 'browser-new')?.title).toBe('From Browser')
    expect(merged.notes.find((n) => n.id === b.id)).toBeUndefined()
    expect(merged.folders).toEqual(expect.arrayContaining(['Work', 'Personal', 'EmptyFolder']))

    const pinned = await createNote(vaultDir, { title: 'Pinned Note', body: 'Important', pinned: true })
    expect(pinned.pinned).toBe(true)
    const reloaded = await readNote(vaultDir, { id: pinned.id })
    expect(reloaded.pinned).toBe(true)
    const unpinned = await updateNote(vaultDir, { id: pinned.id, pinned: false })
    expect(unpinned.pinned).toBeUndefined()
  })
})
