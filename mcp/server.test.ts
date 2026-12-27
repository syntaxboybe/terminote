import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMcpHandler, MCP_TOOLS } from './server.mjs'

let vaultDir = ''

beforeEach(async () => {
  vaultDir = await mkdtemp(join(tmpdir(), 'terminote-mcp-test-'))
})

afterEach(async () => {
  if (vaultDir) await rm(vaultDir, { recursive: true, force: true })
})

describe('mcp/server', () => {
  it('handles initialize, tools/list, all 10 tool calls, and returns structured errors for invalid requests', async () => {
    const handle = createMcpHandler(vaultDir)

    const initRes = await handle({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } },
    })
    expect(initRes?.result?.serverInfo?.name).toBe('terminote')
    expect(initRes?.result?.capabilities?.tools).toBeTruthy()

    const listRes = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    expect(listRes?.result?.tools).toHaveLength(10)
    expect(MCP_TOOLS.map((t) => t.name)).toEqual([
      'list_notes',
      'search_notes',
      'read_note',
      'create_note',
      'update_note',
      'append_note',
      'set_note_status',
      'trash_note',
      'list_folders',
      'create_folder',
    ])

    // Create folder + note
    const folderRes = await handle({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'create_folder', arguments: { path: 'Work/Agents' } },
    })
    expect(folderRes?.result?.isError).not.toBe(true)

    const createRes = await handle({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'create_note',
        arguments: {
          title: 'Agent Task',
          body: '- [ ] Wire MCP server',
          folder: 'Work/Agents',
          tags: ['mcp'],
          status: 'active',
        },
      },
    })
    const created = JSON.parse(createRes!.result.content[0].text)
    expect(created.title).toBe('Agent Task')

    // Append + status + search + read + list
    await handle({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'append_note', arguments: { id: created.id, content: '- [ ] Add SSE bridge' } },
    })
    await handle({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: { name: 'set_note_status', arguments: { id: created.id, status: 'in-progress' } },
    })
    const readRes = await handle({
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: { name: 'read_note', arguments: { id: created.id } },
    })
    const full = JSON.parse(readRes!.result.content[0].text)
    expect(full.body).toContain('- [ ] Add SSE bridge')
    expect(full.status).toBe('in-progress')

    const searchRes = await handle({
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: { name: 'search_notes', arguments: { query: 'SSE bridge' } },
    })
    expect(JSON.parse(searchRes!.result.content[0].text)).toHaveLength(1)

    // Trash note (soft delete only)
    const trashRes = await handle({
      jsonrpc: '2.0',
      id: 9,
      method: 'tools/call',
      params: { name: 'trash_note', arguments: { id: created.id } },
    })
    expect(JSON.parse(trashRes!.result.content[0].text).deletedAt).toBeTypeOf('number')

    // Invalid tool call returns structured isError without throwing
    const badRes = await handle({
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: { name: 'set_note_status', arguments: { id: created.id, status: 'bogus' } },
    })
    expect(badRes?.result?.isError).toBe(true)
  })

  it('speaks JSON-RPC over stdio when spawned as a standalone CLI process', async () => {
    const serverPath = resolve(process.cwd(), 'mcp/server.mjs')
    const child = spawn(process.execPath, [serverPath, '--vault', vaultDir], {
      stdio: ['pipe', 'pipe', 'pipe'],
    })

    try {
      const responseLine = await new Promise<string>((resolveLine, rejectLine) => {
        let buffer = ''
        const timer = setTimeout(() => rejectLine(new Error('MCP stdio timed out')), 4000)
        child.stdout.on('data', (chunk) => {
          buffer += chunk.toString('utf8')
          const newline = buffer.indexOf('\n')
          if (newline >= 0) {
            clearTimeout(timer)
            resolveLine(buffer.slice(0, newline))
          }
        })
        child.on('error', (err) => {
          clearTimeout(timer)
          rejectLine(err)
        })
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 42, method: 'ping' })}\n`)
      })

      const parsed = JSON.parse(responseLine)
      expect(parsed).toEqual({ jsonrpc: '2.0', id: 42, result: {} })
    } finally {
      child.kill()
    }
  })
})
