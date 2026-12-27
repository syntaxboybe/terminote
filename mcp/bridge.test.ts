import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { startBridgeServer } from './bridge.mjs'
import { BRIDGE_TOKEN_FILE, createNote } from './vault.mjs'

let vaultDir = ''
let bridge: Awaited<ReturnType<typeof startBridgeServer>> | null = null

beforeEach(async () => {
  vaultDir = await mkdtemp(join(tmpdir(), 'terminote-bridge-test-'))
})

afterEach(async () => {
  if (bridge) {
    await bridge.close()
    bridge = null
  }
  if (vaultDir) await rm(vaultDir, { recursive: true, force: true })
})

describe('mcp/bridge', () => {
  it('enforces Bearer token auth, CORS allowlist, 2 MB limit, and syncs state cleanly', async () => {
    bridge = await startBridgeServer({ vaultRoot: vaultDir, port: 0 })
    expect(bridge.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
    expect(bridge.token).toMatch(/^[a-f0-9]{64}$/)

    // Token file created with owner-only permissions (0600 on POSIX)
    const tokenStat = await stat(join(vaultDir, BRIDGE_TOKEN_FILE))
    expect(tokenStat.mode & 0o077).toBe(0)

    // Allowed origin passes health check
    const healthRes = await fetch(`${bridge.url}/api/health`, {
      headers: { Origin: 'https://syntaxboybe.github.io' },
    })
    expect(healthRes.status).toBe(200)
    expect(healthRes.headers.get('access-control-allow-origin')).toBe('https://syntaxboybe.github.io')
    expect((await healthRes.json()).ok).toBe(true)

    // Disallowed origin rejected with 403
    const badOrigin = await fetch(`${bridge.url}/api/health`, {
      headers: { Origin: 'https://evil.example' },
    })
    expect(badOrigin.status).toBe(403)

    // Missing or wrong Bearer token rejected with 401
    expect((await fetch(`${bridge.url}/api/state`)).status).toBe(401)
    expect(
      (await fetch(`${bridge.url}/api/state`, { headers: { Authorization: 'Bearer wrong' } })).status,
    ).toBe(401)

    // Valid Bearer token reads state and syncs notes/folders
    const syncRes = await fetch(`${bridge.url}/api/sync`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${bridge.token}`,
        'Content-Type': 'application/json',
        Origin: 'http://localhost:5173',
      },
      body: JSON.stringify({
        notes: [
          {
            id: 'note-sync-1',
            title: 'Bridge Note',
            body: 'Synced via localhost bridge',
            folder: 'Work',
            tags: ['bridge'],
            status: 'active',
            createdAt: 1000,
            updatedAt: 2000,
          },
        ],
        folders: ['Work'],
      }),
    })
    expect(syncRes.status).toBe(200)
    const merged = await syncRes.json()
    expect(merged.notes).toHaveLength(1)
    expect(merged.notes[0].title).toBe('Bridge Note')
    expect(merged.folders).toEqual(['Work'])

    // Oversized payload rejected with 413
    const hugeBody = JSON.stringify({ notes: [{ id: 'x', body: 'a'.repeat(2_200_000) }], folders: [] })
    const bigRes = await fetch(`${bridge.url}/api/sync`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${bridge.token}`,
        'Content-Type': 'application/json',
      },
      body: hugeBody,
    })
    expect(bigRes.status).toBe(413)
  })

  it('pushes vault-changed SSE events when an agent creates a note on disk', async () => {
    bridge = await startBridgeServer({ vaultRoot: vaultDir, port: 0, watchDebounceMs: 40 })

    const controller = new AbortController()
    const sseRes = await fetch(`${bridge.url}/api/events`, {
      headers: {
        Authorization: `Bearer ${bridge.token}`,
        Accept: 'text/event-stream',
      },
      signal: controller.signal,
    })
    expect(sseRes.status).toBe(200)
    const reader = sseRes.body!.getReader()
    const decoder = new TextDecoder()

    // Trigger an external agent note write on disk
    await createNote(vaultDir, { title: 'Live Agent Task', body: '- [ ] Check SSE', folder: 'Inbox' })

    let received = ''
    const deadline = Date.now() + 3000
    while (Date.now() < deadline && !received.includes('event: vault-changed')) {
      const { value, done } = await reader.read()
      if (done) break
      received += decoder.decode(value, { stream: true })
    }
    controller.abort()

    expect(received).toContain('event: vault-changed')
  })
})
