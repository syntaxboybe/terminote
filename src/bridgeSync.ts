import type { Note } from './backup'

export const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:43110'
export const BRIDGE_CONFIG_KEY = 'terminote.bridge.v1'

export type BridgeConfig = {
  url: string
  token: string
  enabled: boolean
}

export type BridgeStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error'

export function normalizeBridgeUrl(raw: string): string {
  let parsed: URL
  try {
    parsed = new URL(raw.trim() || DEFAULT_BRIDGE_URL)
  } catch {
    throw new Error('Bridge URL must be a valid http://127.0.0.1:<port> or http://localhost:<port> URL.')
  }
  if (parsed.protocol !== 'http:' || (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost')) {
    throw new Error('Bridge URL must point to loopback http://127.0.0.1 or http://localhost only.')
  }
  return parsed.origin
}

export function loadBridgeConfig(): BridgeConfig {
  try {
    const raw = localStorage.getItem(BRIDGE_CONFIG_KEY)
    if (!raw) return { url: DEFAULT_BRIDGE_URL, token: '', enabled: false }
    const parsed = JSON.parse(raw) as Partial<BridgeConfig>
    const url = typeof parsed.url === 'string' && parsed.url.trim() ? normalizeBridgeUrl(parsed.url) : DEFAULT_BRIDGE_URL
    return {
      url,
      token: typeof parsed.token === 'string' ? parsed.token.trim() : '',
      enabled: parsed.enabled === true,
    }
  } catch {
    return { url: DEFAULT_BRIDGE_URL, token: '', enabled: false }
  }
}

export function saveBridgeConfig(config: BridgeConfig): void {
  const safe: BridgeConfig = {
    url: normalizeBridgeUrl(config.url),
    token: config.token.trim(),
    enabled: Boolean(config.enabled),
  }
  localStorage.setItem(BRIDGE_CONFIG_KEY, JSON.stringify(safe))
}

export async function checkBridgeHealth(rawUrl: string): Promise<{ ok: boolean; vaultName: string; version: string }> {
  const base = normalizeBridgeUrl(rawUrl)
  const response = await fetch(`${base}/api/health`, { cache: 'no-store' })
  if (!response.ok) throw new Error(`Bridge health check failed (${response.status}).`)
  return (await response.json()) as { ok: boolean; vaultName: string; version: string }
}

export async function fetchBridgeState(
  rawUrl: string,
  token: string,
): Promise<{ notes: Note[]; folders: string[]; revision: number }> {
  const base = normalizeBridgeUrl(rawUrl)
  const response = await fetch(`${base}/api/state`, {
    headers: { Authorization: `Bearer ${token.trim()}` },
    cache: 'no-store',
  })
  if (response.status === 401) throw new Error('Invalid pairing token.')
  if (!response.ok) throw new Error(`Bridge state fetch failed (${response.status}).`)
  return (await response.json()) as { notes: Note[]; folders: string[]; revision: number }
}

export async function syncBridgeState(
  rawUrl: string,
  token: string,
  payload: { notes: Note[]; folders: string[]; deletedNoteIds?: string[]; deletedFolders?: string[] },
): Promise<{ notes: Note[]; folders: string[]; revision: number }> {
  const base = normalizeBridgeUrl(rawUrl)
  const response = await fetch(`${base}/api/sync`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token.trim()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    cache: 'no-store',
  })
  if (response.status === 401) throw new Error('Invalid pairing token.')
  if (!response.ok) throw new Error(`Bridge sync failed (${response.status}).`)
  return (await response.json()) as { notes: Note[]; folders: string[]; revision: number }
}

export function subscribeBridgeEvents(
  rawUrl: string,
  token: string,
  handlers: {
    onChange: (revision: number) => void
    onStatus?: (status: BridgeStatus, message?: string) => void
  },
): { close: () => void } {
  const base = normalizeBridgeUrl(rawUrl)
  let closed = false
  let controller: AbortController | null = null
  let reconnectTimer: number | null = null
  let backoffMs = 1000

  const scheduleReconnect = (reason?: string) => {
    if (closed) return
    handlers.onStatus?.('reconnecting', reason)
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null
      void connect()
    }, backoffMs)
    backoffMs = Math.min(8000, backoffMs * 2)
  }

  const connect = async () => {
    if (closed) return
    handlers.onStatus?.('connecting')
    controller = new AbortController()
    try {
      const response = await fetch(`${base}/api/events`, {
        headers: {
          Authorization: `Bearer ${token.trim()}`,
          Accept: 'text/event-stream',
        },
        cache: 'no-store',
        signal: controller.signal,
      })
      if (response.status === 401) {
        handlers.onStatus?.('error', 'Invalid pairing token.')
        return
      }
      if (!response.ok || !response.body) {
        scheduleReconnect(`Bridge unavailable (${response.status})`)
        return
      }
      backoffMs = 1000
      handlers.onStatus?.('connected')

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (!closed) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let splitIdx = buffer.indexOf('\n\n')
        while (splitIdx >= 0) {
          const frame = buffer.slice(0, splitIdx)
          buffer = buffer.slice(splitIdx + 2)
          let eventName = ''
          let dataLine = ''
          for (const line of frame.split('\n')) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim()
            else if (line.startsWith('data:')) dataLine += line.slice(5).trim()
          }
          if (eventName === 'vault-changed') {
            try {
              const parsed = JSON.parse(dataLine || '{}') as { revision?: number }
              handlers.onChange(typeof parsed.revision === 'number' ? parsed.revision : Date.now())
            } catch {
              handlers.onChange(Date.now())
            }
          }
          splitIdx = buffer.indexOf('\n\n')
        }
      }
      if (!closed) scheduleReconnect('Stream ended')
    } catch (error) {
      if (closed) return
      const msg = error instanceof Error ? error.message : 'Connection lost'
      scheduleReconnect(msg)
    }
  }

  void connect()

  return {
    close: () => {
      closed = true
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer)
      controller?.abort()
    },
  }
}
