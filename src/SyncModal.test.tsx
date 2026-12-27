// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import axe from 'axe-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn()
  localStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('SyncModal & Agent Bridge UI', () => {
  it('opens via Shift+Y or [sync] button, switches agent MCP setup tabs, copies snippets, and passes axe audit', async () => {
    const writeTextSpy = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextSpy },
    })

    render(<App />)

    // Open via Shift+Y shortcut
    fireEvent.keyDown(document, { key: 'Y', shiftKey: true })
    const dialog = screen.getByRole('dialog', { name: 'Sync & Agent Bridge' })
    expect(dialog).toBeTruthy()
    expect(screen.getByText(/Browser storage only/i)).toBeTruthy()

    // Switch setup tabs via click and ArrowRight: Antigravity -> Claude Code -> Codex CLI
    expect(dialog.textContent).toContain('mcpServers')
    const antigravityTab = screen.getByRole('tab', { name: '[antigravity]' })
    fireEvent.keyDown(antigravityTab, { key: 'ArrowRight' })
    expect(dialog.textContent).toContain('claude mcp add terminote')
    fireEvent.click(screen.getByRole('tab', { name: '[codex cli]' }))
    expect(dialog.textContent).toContain('codex mcp add terminote')

    // Copy snippet
    fireEvent.click(screen.getByRole('button', { name: 'Copy Codex CLI setup snippet' }))
    await waitFor(() => expect(writeTextSpy).toHaveBeenCalledTimes(1))
    expect(writeTextSpy.mock.calls[0][0]).toContain('codex mcp add terminote')

    // Passes accessibility audit with 0 violations
    expect((await axe.run(document.body)).violations).toEqual([])

    // Escape closes modal cleanly
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Sync & Agent Bridge' })).toBeNull()
  })

  it('connects to localhost bridge from SyncModal and syncs remote agent notes into workspace', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.endsWith('/api/sync')) {
        return new Response(JSON.stringify({
          notes: [{
            id: 'agent-note-1',
            title: 'Created by Antigravity',
            body: '- [ ] Review PR',
            folder: 'Agents',
            tags: ['mcp'],
            status: 'active',
            createdAt: 1000,
            updatedAt: 2000,
          }],
          folders: ['Agents'],
          revision: 1,
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      if (url.endsWith('/api/events')) {
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('event: connected\ndata: {"revision":1}\n\n'))
          },
        })
        return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
      }
      return new Response(JSON.stringify({ ok: true, vaultName: 'terminote-vault', version: '1.0.0' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    })

    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Sync and agent bridge' }))
    const tokenInput = screen.getByLabelText('Bridge pairing token')
    fireEvent.change(tokenInput, { target: { value: 'abc123token' } })
    fireEvent.click(screen.getByRole('button', { name: 'Connect local bridge' }))

    await waitFor(() => {
      expect(screen.getByText(/Live bridge: connected/i)).toBeTruthy()
    })

    // Close modal and verify the agent's note & folder are live in Terminote
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'Sync & Agent Bridge' })).toBeNull()
    expect(screen.getByText('Created by Antigravity')).toBeTruthy()
    expect(document.querySelector('button[data-folder-name="Agents"]')).toBeTruthy()
  })

  it('persists bridge-synced agent notes to localStorage without disappearing or triggering a sync loop', async () => {
    const localNote = {
      id: 'local-1',
      title: 'Existing Local Note',
      body: 'Local content',
      folder: '',
      tags: [],
      status: 'active',
      createdAt: 1000,
      updatedAt: 1000,
    }
    const agentNote = {
      id: 'agy-1',
      title: 'agy note',
      body: 'Written by Antigravity',
      folder: '',
      tags: [],
      status: 'active',
      createdAt: 2000,
      updatedAt: 2000,
    }
    localStorage.setItem('terminote.notes.v1', JSON.stringify([localNote]))

    let syncCalls = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.endsWith('/api/sync')) {
        syncCalls += 1
        return new Response(JSON.stringify({
          notes: [agentNote, localNote],
          folders: [],
          revision: 2,
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      if (url.endsWith('/api/events')) {
        const stream = new ReadableStream({
          start(controller) {
            // Even if an echo event for the same revision arrives, it must not cause a loop.
            controller.enqueue(new TextEncoder().encode('event: connected\ndata: {"revision":2}\n\nevent: vault-changed\ndata: {"revision":2}\n\n'))
          },
        })
        return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
      }
      return new Response(JSON.stringify({ ok: true, vaultName: 'terminote-vault', version: '1.0.0' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    })

    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Sync and agent bridge' }))
    fireEvent.change(screen.getByLabelText('Bridge pairing token'), { target: { value: 'abc123token' } })
    fireEvent.click(screen.getByRole('button', { name: 'Connect local bridge' }))

    await waitFor(() => {
      expect(screen.getByText(/Live bridge: connected/i)).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    // Wait past both the 300ms localStorage autosave debounce and 500ms sync push debounce.
    await new Promise((resolve) => setTimeout(resolve, 950))

    expect(screen.getByText('agy note')).toBeTruthy()
    expect(screen.getByText('Existing Local Note')).toBeTruthy()
    const saved = JSON.parse(localStorage.getItem('terminote.notes.v1') || '[]') as Array<{ id: string }>
    expect(saved.map((n) => n.id)).toContain('agy-1')
    expect(syncCalls).toBe(1)
  })

  it('keeps trashed and permanently deleted notes deleted across bridge sync instead of resurrecting them', async () => {
    let serverNotes = [
      {
        id: 'del-1',
        title: 'Note to delete',
        body: 'Bye',
        folder: '',
        tags: [],
        status: 'active',
        createdAt: 1000,
        updatedAt: 2000,
      },
    ]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/api/sync')) {
        const body = JSON.parse(String(init?.body || '{}')) as {
          notes?: typeof serverNotes
          deletedNoteIds?: string[]
        }
        const deletedSet = new Set(body.deletedNoteIds ?? [])
        const map = new Map(serverNotes.filter((n) => !deletedSet.has(n.id)).map((n) => [n.id, n]))
        for (const incoming of body.notes ?? []) {
          if (deletedSet.has(incoming.id)) continue
          const curr = map.get(incoming.id)
          if (!curr || incoming.updatedAt > curr.updatedAt) {
            map.set(incoming.id, incoming)
          }
        }
        serverNotes = [...map.values()]
        return new Response(JSON.stringify({ notes: serverNotes, folders: [], revision: 3 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url.endsWith('/api/events')) {
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('event: connected\ndata: {"revision":1}\n\n'))
          },
        })
        return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
      }
      return new Response(JSON.stringify({ ok: true, vaultName: 'terminote-vault', version: '1.0.0' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    })

    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Sync and agent bridge' }))
    fireEvent.change(screen.getByLabelText('Bridge pairing token'), { target: { value: 'abc123token' } })
    fireEvent.click(screen.getByRole('button', { name: 'Connect local bridge' }))
    await waitFor(() => expect(screen.getByText(/Live bridge: connected/i)).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(screen.getByText('Note to delete')).toBeTruthy()

    // Move to Trash
    fireEvent.click(screen.getByRole('button', { name: 'Move to Trash' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Move note to Trash?' })).getByRole('button', { name: 'Move to Trash' }))

    // Wait past 500ms sync push debounce and confirm it stayed trashed (did not bounce back to All notes)
    await new Promise((resolve) => setTimeout(resolve, 650))
    expect(screen.queryByText('Note to delete')).toBeNull()
    expect((serverNotes[0] as { deletedAt?: number })?.deletedAt).toBeTypeOf('number')

    // Now permanently delete from Trash
    fireEvent.click(screen.getByRole('button', { name: 'Trash' }))
    expect(screen.getByText('Note to delete')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete permanently?' })).getByRole('button', { name: 'Delete permanently' }))

    await new Promise((resolve) => setTimeout(resolve, 650))
    expect(screen.queryByText('Note to delete')).toBeNull()
    expect(serverNotes).toEqual([])
  })
})
