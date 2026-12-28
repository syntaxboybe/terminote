import { execFileSync, spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const mcpBin = resolve(process.cwd(), 'packages/terminote-mcp/bin/terminote-mcp.mjs')
const bridgeBin = resolve(process.cwd(), 'packages/terminote-mcp/bin/terminote-bridge.mjs')

let vaultDir = ''

beforeEach(async () => {
  vaultDir = await mkdtemp(join(tmpdir(), 'terminote-cli-'))
})

afterEach(async () => {
  if (vaultDir) await rm(vaultDir, { recursive: true, force: true })
})

describe('terminote-mcp CLI package', () => {
  it('prints help and version cleanly', () => {
    const help = execFileSync(process.execPath, [mcpBin, '--help'], { encoding: 'utf8' })
    expect(help).toContain('terminote-mcp')
    expect(help).toContain('bridge')
    const version = execFileSync(process.execPath, [mcpBin, '--version'], { encoding: 'utf8' }).trim()
    expect(version).toMatch(/^\d+\.\d+\.\d+/)
  })

  it('runs MCP stdio server via bin entry point', async () => {
    const child = spawn(process.execPath, [mcpBin, '--vault', vaultDir], {
      stdio: ['pipe', 'pipe', 'pipe'],
    })

    const responses: Array<Record<string, unknown>> = []
    let buffer = ''
    const done = new Promise<void>((resolveDone, rejectDone) => {
      const timer = setTimeout(() => rejectDone(new Error('CLI MCP stdio timed out')), 5000)
      child.stdout.on('data', (chunk) => {
        buffer += chunk.toString('utf8')
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          if (!line.trim()) continue
          responses.push(JSON.parse(line) as Record<string, unknown>)
          if (responses.length === 2) {
            clearTimeout(timer)
            resolveDone()
          }
        }
      })
      child.on('error', rejectDone)
    })

    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } })}\n`)
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })}\n`)
    await done
    child.kill()

    expect((responses[0].result as { serverInfo?: { name?: string } })?.serverInfo?.name).toBe('terminote')
    const tools = (responses[1].result as { tools?: Array<{ name: string }> })?.tools ?? []
    expect(tools).toHaveLength(10)
  })

  it('starts localhost SSE bridge via terminote-bridge bin and responds to /api/health', async () => {
    const child = spawn(process.execPath, [bridgeBin, '--vault', vaultDir, '--port', '0'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    let output = ''
    const started = new Promise<{ url: string; token: string }>((resolveStarted, rejectStarted) => {
      const timer = setTimeout(() => rejectStarted(new Error(`Bridge startup timed out: ${output}`)), 5000)
      child.stdout.on('data', (chunk) => {
        output += chunk.toString('utf8')
        const urlMatch = output.match(/listening on (http:\/\/127\.0\.0\.1:\d+)/)
        const tokenMatch = output.match(/Pairing token: ([a-f0-9]+)/i)
        if (urlMatch && tokenMatch) {
          clearTimeout(timer)
          resolveStarted({ url: urlMatch[1], token: tokenMatch[1] })
        }
      })
      child.on('error', rejectStarted)
    })

    try {
      const { url, token } = await started
      expect(token.length).toBeGreaterThanOrEqual(32)
      const res = await fetch(`${url}/api/health`)
      expect(res.status).toBe(200)
      const body = (await res.json()) as { ok: boolean }
      expect(body.ok).toBe(true)
    } finally {
      child.kill('SIGTERM')
    }
  })
})
