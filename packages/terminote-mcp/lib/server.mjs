#!/usr/bin/env node
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  appendNote,
  createFolder,
  createNote,
  getDefaultVaultDir,
  listFolders,
  listNotes,
  NOTE_STATUSES,
  readNote,
  searchNotes,
  setNoteStatus,
  trashNote,
  updateNote,
} from './vault.mjs'

export const MCP_PROTOCOL_VERSION = '2024-11-05'

export const MCP_TOOLS = [
  {
    name: 'list_notes',
    description: 'List notes in the Terminote vault with optional folder, status, or tag filters.',
    inputSchema: {
      type: 'object',
      properties: {
        folder: { type: 'string', description: 'Optional folder path filter (e.g. "Work/HRIS").' },
        status: { type: 'string', enum: NOTE_STATUSES, description: 'Optional status filter.' },
        tag: { type: 'string', description: 'Optional tag filter.' },
        includeTrash: { type: 'boolean', description: 'Include soft-deleted notes in Trash.' },
        includeHidden: { type: 'boolean', description: 'Include hidden notes.' },
        limit: { type: 'number', description: 'Maximum number of notes to return (default 100).' },
      },
    },
  },
  {
    name: 'search_notes',
    description: 'Search Terminote notes by keyword across title, body, tags, and folder.',
    inputSchema: {
      type: 'object',
      required: ['query'],
      properties: {
        query: { type: 'string', description: 'Search text.' },
        folder: { type: 'string', description: 'Optional folder path to narrow search.' },
        includeTrash: { type: 'boolean', description: 'Include soft-deleted notes.' },
        limit: { type: 'number', description: 'Maximum matches to return (default 30).' },
      },
    },
  },
  {
    name: 'read_note',
    description: 'Read the full Markdown content and metadata of a Terminote note by id or title.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Exact note ID.' },
        title: { type: 'string', description: 'Exact or partial note title.' },
      },
    },
  },
  {
    name: 'create_note',
    description: 'Create a new Markdown note or task inside the Terminote vault.',
    inputSchema: {
      type: 'object',
      required: ['title'],
      properties: {
        title: { type: 'string', description: 'Note title.' },
        body: { type: 'string', description: 'Markdown body content.' },
        folder: { type: 'string', description: 'Optional folder path (e.g. "Work/HRIS"). Empty for unfiled.' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Optional tags array.' },
        status: { type: 'string', enum: NOTE_STATUSES, description: 'Initial status (default "active").' },
        pinned: { type: 'boolean', description: 'Whether the note is pinned.' },
      },
    },
  },
  {
    name: 'update_note',
    description: 'Update an existing Terminote note (title, body, folder, tags, status, or hidden flag).',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', description: 'ID of the note to update.' },
        title: { type: 'string', description: 'Updated title.' },
        body: { type: 'string', description: 'Updated full Markdown body.' },
        folder: { type: 'string', description: 'Updated folder path (empty string moves to unfiled).' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Updated tags array.' },
        status: { type: 'string', enum: NOTE_STATUSES, description: 'Updated status.' },
        pinned: { type: 'boolean', description: 'Whether the note is pinned.' },
        hidden: { type: 'boolean', description: 'Whether the note is hidden.' },
      },
    },
  },
  {
    name: 'append_note',
    description: 'Append Markdown text or checklist items to the end of an existing Terminote note.',
    inputSchema: {
      type: 'object',
      required: ['id', 'content'],
      properties: {
        id: { type: 'string', description: 'ID of the target note.' },
        content: { type: 'string', description: 'Markdown text to append.' },
        separator: { type: 'string', description: 'Separator inserted before appended content (default "\\n").' },
      },
    },
  },
  {
    name: 'set_note_status',
    description: 'Update the workflow status of a Terminote note.',
    inputSchema: {
      type: 'object',
      required: ['id', 'status'],
      properties: {
        id: { type: 'string', description: 'Note ID.' },
        status: { type: 'string', enum: NOTE_STATUSES, description: 'Target status.' },
      },
    },
  },
  {
    name: 'trash_note',
    description: 'Move a Terminote note to Trash (soft-delete only, recoverable in Terminote).',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', description: 'Note ID to move to Trash.' },
      },
    },
  },
  {
    name: 'list_folders',
    description: 'List all folders in the Terminote vault along with active note counts.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'create_folder',
    description: 'Create a folder (and any missing parent folders) in the Terminote vault.',
    inputSchema: {
      type: 'object',
      required: ['path'],
      properties: {
        path: { type: 'string', description: 'Folder path (e.g. "Work/HRIS").' },
      },
    },
  },
]

function toolSuccess(data) {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
  }
}

function toolError(message) {
  return {
    isError: true,
    content: [{ type: 'text', text: message }],
  }
}

export function createMcpHandler(vaultRoot) {
  return async function handleJsonRpcMessage(message) {
    if (!message || typeof message !== 'object') {
      return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } }
    }

    const { id, method, params } = message
    const isNotification = id === undefined

    if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
      return null
    }

    if (method === 'ping') {
      return isNotification ? null : { jsonrpc: '2.0', id, result: {} }
    }

    if (method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params?.protocolVersion || MCP_PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: 'terminote', version: '1.0.0' },
        },
      }
    }

    if (method === 'tools/list') {
      return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } }
    }

    if (method === 'tools/call') {
      const name = params?.name
      const args = (params?.arguments && typeof params.arguments === 'object') ? params.arguments : {}
      try {
        let data
        switch (name) {
          case 'list_notes':
            data = await listNotes(vaultRoot, args)
            break
          case 'search_notes':
            data = await searchNotes(vaultRoot, args)
            break
          case 'read_note':
            data = await readNote(vaultRoot, args)
            break
          case 'create_note':
            data = await createNote(vaultRoot, args)
            break
          case 'update_note':
            data = await updateNote(vaultRoot, args)
            break
          case 'append_note':
            data = await appendNote(vaultRoot, args)
            break
          case 'set_note_status':
            data = await setNoteStatus(vaultRoot, args)
            break
          case 'trash_note':
            data = await trashNote(vaultRoot, args)
            break
          case 'list_folders':
            data = await listFolders(vaultRoot)
            break
          case 'create_folder':
            data = await createFolder(vaultRoot, args)
            break
          default:
            return { jsonrpc: '2.0', id, result: toolError(`Unknown tool: ${String(name)}`) }
        }
        return { jsonrpc: '2.0', id, result: toolSuccess(data) }
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error)
        return { jsonrpc: '2.0', id, result: toolError(msg) }
      }
    }

    if (isNotification) return null
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${String(method)}` },
    }
  }
}

export function startStdioServer(vaultRoot = getDefaultVaultDir()) {
  const handle = createMcpHandler(vaultRoot)
  let buffer = Buffer.alloc(0)
  let framingMode = 'ndjson'

  const writeResponse = (response) => {
    if (!response) return
    const json = JSON.stringify(response)
    if (framingMode === 'content-length') {
      const len = Buffer.byteLength(json, 'utf8')
      process.stdout.write(`Content-Length: ${len}\r\n\r\n${json}`)
    } else {
      process.stdout.write(`${json}\n`)
    }
  }

  const dispatchPayload = (rawJson) => {
    let parsed
    try {
      parsed = JSON.parse(rawJson)
    } catch {
      writeResponse({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
      return
    }
    Promise.resolve(handle(parsed))
      .then((response) => writeResponse(response))
      .catch((error) => {
        const msg = error instanceof Error ? error.message : String(error)
        writeResponse({ jsonrpc: '2.0', id: parsed?.id ?? null, error: { code: -32603, message: msg } })
      })
  }

  process.stdin.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)])

    while (buffer.length > 0) {
      const asText = buffer.toString('utf8')
      if (/^Content-Length:/i.test(asText)) {
        framingMode = 'content-length'
        const headerEnd = buffer.indexOf('\r\n\r\n')
        if (headerEnd < 0) return
        const header = buffer.slice(0, headerEnd).toString('utf8')
        const lenMatch = header.match(/Content-Length:\s*(\d+)/i)
        if (!lenMatch) {
          buffer = buffer.slice(headerEnd + 4)
          continue
        }
        const contentLen = Number(lenMatch[1])
        const bodyStart = headerEnd + 4
        if (buffer.length < bodyStart + contentLen) return
        const body = buffer.slice(bodyStart, bodyStart + contentLen).toString('utf8')
        buffer = buffer.slice(bodyStart + contentLen)
        dispatchPayload(body)
        continue
      }

      const newlineIdx = buffer.indexOf(0x0a)
      if (newlineIdx < 0) return
      const line = buffer.slice(0, newlineIdx).toString('utf8').trim()
      buffer = buffer.slice(newlineIdx + 1)
      if (line) dispatchPayload(line)
    }
  })
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  startStdioServer(getDefaultVaultDir())
}
