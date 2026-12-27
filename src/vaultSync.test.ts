// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { Note } from './backup'
import { readVaultFromDirectory, syncDirectoryVault } from './vaultSync'
import type { VaultDirHandle, VaultFileHandle } from './vaultSync'

function createMemoryDirectory(name = 'terminote-vault'): VaultDirHandle & { files: Map<string, string>; dirs: Map<string, ReturnType<typeof createMemoryDirectory>> } {
  const files = new Map<string, string>()
  const dirs = new Map<string, ReturnType<typeof createMemoryDirectory>>()

  const makeFileHandle = (fileName: string): VaultFileHandle => ({
    kind: 'file',
    name: fileName,
    getFile: async () => ({
      text: async () => files.get(fileName) ?? '',
      lastModified: Date.now(),
    }),
    createWritable: async () => {
      let draft = ''
      return {
        write: async (content: string) => { draft = content },
        close: async () => { files.set(fileName, draft) },
      }
    },
  })

  const dir: VaultDirHandle & { files: Map<string, string>; dirs: Map<string, ReturnType<typeof createMemoryDirectory>> } = {
    kind: 'directory',
    name,
    files,
    dirs,
    async *values() {
      for (const fileName of files.keys()) yield makeFileHandle(fileName)
      for (const sub of dirs.values()) yield sub
    },
    getDirectoryHandle: async (subName: string, opts?: { create?: boolean }) => {
      const existing = dirs.get(subName)
      if (existing) return existing
      if (!opts?.create) throw new Error(`Missing dir ${subName}`)
      const created = createMemoryDirectory(subName)
      dirs.set(subName, created)
      return created
    },
    getFileHandle: async (fileName: string, opts?: { create?: boolean }) => {
      if (!files.has(fileName)) {
        if (!opts?.create) throw new Error(`Missing file ${fileName}`)
        files.set(fileName, '')
      }
      return makeFileHandle(fileName)
    },
    removeEntry: async (entryName: string) => {
      files.delete(entryName)
      dirs.delete(entryName)
    },
  }
  return dir
}

describe('vaultSync (File System Access API)', () => {
  it('writes notes to nested folder .md files, merges newer external edits, and removes hard-deleted notes', async () => {
    const root = createMemoryDirectory()
    const noteA: Note = {
      id: 'n-a',
      title: 'Sprint Plan',
      body: '- [ ] Ship sync',
      folder: 'Work/Q4',
      tags: ['work'],
      status: 'active',
      createdAt: 100,
      updatedAt: 200,
    }
    const noteB: Note = {
      id: 'n-b',
      title: 'Temporary',
      body: 'delete me',
      folder: '',
      tags: [],
      status: 'active',
      createdAt: 100,
      updatedAt: 200,
    }

    const firstSync = await syncDirectoryVault(root, {
      notes: [noteA, noteB],
      folders: ['Work/Q4'],
      deletedNoteIds: [],
    })
    expect(firstSync.notes).toHaveLength(2)
    expect(root.dirs.get('Work')?.dirs.get('Q4')?.files.has('Sprint Plan.md')).toBe(true)

    // Simulate an external agent dropping a newer plain .md note into the vault
    const externalDir = await root.getDirectoryHandle('Agent', { create: true })
    const extFile = await externalDir.getFileHandle('Task.md', { create: true })
    const writer = await extFile.createWritable()
    await writer.write('# Agent Task\n\nCreated by Claude Code')
    await writer.close()

    const secondSync = await syncDirectoryVault(root, {
      notes: [noteA],
      folders: ['Work/Q4'],
      deletedNoteIds: ['n-b'],
    })
    expect(secondSync.notes.find((n) => n.id === 'n-b')).toBeUndefined()
    expect(root.files.has('Temporary.md')).toBe(false)
    const agentNote = secondSync.notes.find((n) => n.title === 'Agent Task')
    expect(agentNote?.folder).toBe('Agent')
    expect(agentNote?.body).toBe('Created by Claude Code')

    const snapshot = await readVaultFromDirectory(root)
    expect(snapshot.folders).toEqual(expect.arrayContaining(['Work', 'Work/Q4', 'Agent']))
  })
})
