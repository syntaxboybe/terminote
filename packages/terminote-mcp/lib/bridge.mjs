#!/usr/bin/env node
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { watch } from 'node:fs'
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  BRIDGE_TOKEN_FILE,
  getDefaultVaultDir,
  readVault,
  syncVaultState,
} from './vault.mjs'

export const DEFAULT_BRIDGE_PORT = 43110
export const MAX_SYNC_BODY_BYTES = 2 * 1024 * 1024

const ALLOWED_ORIGIN_RE = /^(?:https:\/\/syntaxboybe\.github\.io|http:\/\/localhost(?::\d+)?|http:\/\/127\.0\.0\.1(?::\d+)?)$/i

export function isAllowedOrigin(origin) {
  if (!origin) return true
  return ALLOWED_ORIGIN_RE.test(origin)
}

export async function ensureBridgeToken(vaultRoot) {
  await mkdir(vaultRoot, { recursive: true })
  const tokenPath = join(vaultRoot, BRIDGE_TOKEN_FILE)
  try {
    const existing = (await readFile(tokenPath, 'utf8')).trim()
    if (/^[a-f0-9]{32,}$/i.test(existing)) {
      await chmod(tokenPath, 0o600).catch(() => {})
      return existing
    }
  } catch {
    // Generate a fresh token if none exists yet.
  }
  const token = randomBytes(32).toString('hex')
  await writeFile(tokenPath, `${token}\n`, { encoding: 'utf8', mode: 0o600 })
  await chmod(tokenPath, 0o600).catch(() => {})
  return token
}

function isAuthorized(req, expectedToken) {
  const header = req.headers.authorization
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return false
  const supplied = header.slice('Bearer '.length).trim()
  const a = Buffer.from(supplied, 'utf8')
  const b = Buffer.from(expectedToken, 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  })
  res.end(body)
}

function readBodyLimited(req, limitBytes) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = []
    let total = 0
    let exceeded = false
    req.on('data', (chunk) => {
      if (exceeded) return
      total += chunk.length
      if (total > limitBytes) {
        exceeded = true
        rejectBody(Object.assign(new Error('Payload too large'), { statusCode: 413 }))
        req.resume()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (!exceeded) resolveBody(Buffer.concat(chunks).toString('utf8'))
    })
    req.on('error', (err) => {
      if (!exceeded) rejectBody(err)
    })
  })
}

export async function startBridgeServer({
  vaultRoot = getDefaultVaultDir(),
  port = DEFAULT_BRIDGE_PORT,
  watchDebounceMs = 150,
} = {}) {
  const token = await ensureBridgeToken(vaultRoot)
  const vaultName = basename(vaultRoot) || 'terminote-vault'
  let revision = 1
  let suppressWatchUntil = 0
  const sseClients = new Set()

  const broadcastChange = (increment = true) => {
    if (increment) revision += 1
    const frame = `event: vault-changed\ndata: ${JSON.stringify({ revision })}\n\n`
    for (const client of sseClients) {
      try {
        client.write(frame)
      } catch {
        sseClients.delete(client)
      }
    }
  }

  let debounceTimer = null
  const scheduleBroadcast = () => {
    if (Date.now() < suppressWatchUntil) return
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      debounceTimer = null
      broadcastChange(true)
    }, watchDebounceMs)
  }

  let watcher = null
  try {
    watcher = watch(vaultRoot, { recursive: true }, (_eventType, filename) => {
      if (!filename) {
        scheduleBroadcast()
        return
      }
      const normalized = String(filename).replace(/\\/g, '/')
      if (normalized.endsWith('.tmp') || normalized === BRIDGE_TOKEN_FILE) return
      scheduleBroadcast()
    })
    watcher.on('error', () => {
      // Ignore transient watcher errors.
    })
  } catch {
    watcher = null
  }

  const keepaliveTimer = setInterval(() => {
    for (const client of sseClients) {
      try {
        client.write(': keepalive\n\n')
      } catch {
        sseClients.delete(client)
      }
    }
  }, 25000)
  keepaliveTimer.unref?.()

  const server = createServer(async (req, res) => {
    const origin = req.headers.origin
    if (!isAllowedOrigin(origin)) {
      sendJson(res, 403, { error: 'Origin not allowed' })
      return
    }

    const corsHeaders = origin
      ? {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type',
          Vary: 'Origin',
        }
      : {}

    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders)
      res.end()
      return
    }

    const urlPath = (req.url || '/').split('?')[0]

    if (req.method === 'GET' && urlPath === '/api/health') {
      sendJson(res, 200, { ok: true, vaultName, version: '1.0.0' }, corsHeaders)
      return
    }

    if (!isAuthorized(req, token)) {
      sendJson(res, 401, { error: 'Unauthorized' }, corsHeaders)
      return
    }

    if (req.method === 'GET' && urlPath === '/api/state') {
      try {
        const { notes, folders } = await readVault(vaultRoot)
        sendJson(res, 200, { notes, folders, revision }, corsHeaders)
      } catch (error) {
        sendJson(res, 500, { error: error instanceof Error ? error.message : 'Failed to read vault' }, corsHeaders)
      }
      return
    }

    if (req.method === 'POST' && urlPath === '/api/sync') {
      try {
        const rawBody = await readBodyLimited(req, MAX_SYNC_BODY_BYTES)
        const payload = rawBody ? JSON.parse(rawBody) : {}
        suppressWatchUntil = Date.now() + 400
        const merged = await syncVaultState(vaultRoot, payload)
        if (merged.changed) {
          suppressWatchUntil = Date.now() + 400
          revision += 1
          broadcastChange(false)
        }
        sendJson(res, 200, { notes: merged.notes, folders: merged.folders, revision }, corsHeaders)
      } catch (error) {
        const status = error && typeof error === 'object' && 'statusCode' in error && typeof error.statusCode === 'number'
          ? error.statusCode
          : 400
        sendJson(res, status, { error: error instanceof Error ? error.message : 'Invalid sync payload' }, corsHeaders)
      }
      return
    }

    if (req.method === 'GET' && urlPath === '/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        ...corsHeaders,
      })
      res.write(`event: connected\ndata: ${JSON.stringify({ revision })}\n\n`)
      sseClients.add(res)
      req.on('close', () => {
        sseClients.delete(res)
      })
      return
    }

    sendJson(res, 404, { error: 'Not found' }, corsHeaders)
  })

  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen)
    server.listen(port, '127.0.0.1', () => {
      server.off('error', rejectListen)
      resolveListen(undefined)
    })
  })

  const address = server.address()
  const actualPort = typeof address === 'object' && address ? address.port : port
  const url = `http://127.0.0.1:${actualPort}`

  const close = async () => {
    if (debounceTimer) clearTimeout(debounceTimer)
    clearInterval(keepaliveTimer)
    watcher?.close()
    for (const client of sseClients) {
      try { client.end() } catch { /* ignore */ }
    }
    sseClients.clear()
    await new Promise((resolveClose) => server.close(() => resolveClose(undefined)))
  }

  return { url, port: actualPort, token, vaultRoot, close }
}

function parsePortArg(argv = process.argv.slice(2), env = process.env) {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--port' && argv[i + 1]) return Number(argv[i + 1]) || DEFAULT_BRIDGE_PORT
    if (argv[i].startsWith('--port=')) return Number(argv[i].slice('--port='.length)) || DEFAULT_BRIDGE_PORT
  }
  if (env.TERMINOTE_BRIDGE_PORT) return Number(env.TERMINOTE_BRIDGE_PORT) || DEFAULT_BRIDGE_PORT
  return DEFAULT_BRIDGE_PORT
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const vaultRoot = getDefaultVaultDir()
  const port = parsePortArg()
  startBridgeServer({ vaultRoot, port })
    .then(({ url, token }) => {
      console.log(`Terminote Bridge listening at ${url}`)
      console.log(`Vault: ${vaultRoot}`)
      console.log(`Pairing token: ${token}`)
    })
    .catch((error) => {
      console.error('Failed to start Terminote Bridge:', error)
      process.exit(1)
    })
}
