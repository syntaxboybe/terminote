// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  normalizeBridgeUrl,
  subscribeBridgeEvents,
  syncBridgeState,
} from './bridgeSync'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('bridgeSync', () => {
  it('accepts only loopback localhost / 127.0.0.1 URLs and rejects remote hosts', () => {
    expect(normalizeBridgeUrl('http://127.0.0.1:43110/')).toBe('http://127.0.0.1:43110')
    expect(normalizeBridgeUrl('http://localhost:43110')).toBe('http://localhost:43110')
    expect(() => normalizeBridgeUrl('https://evil.example')).toThrow(/loopback/i)
    expect(() => normalizeBridgeUrl('http://192.168.1.5:43110')).toThrow(/loopback/i)
  })

  it('sends Bearer Authorization header on sync and receives SSE vault-changed events over fetch stream', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const headers = new Headers(init?.headers)
      expect(headers.get('Authorization')).toBe('Bearer secret-token')

      if (url.endsWith('/api/sync')) {
        return new Response(JSON.stringify({ notes: [], folders: ['Work'], revision: 2 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }

      if (url.endsWith('/api/events')) {
        const encoder = new TextEncoder()
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode('event: connected\ndata: {"revision":2}\n\n'))
            controller.enqueue(encoder.encode('event: vault-changed\ndata: {"revision":3}\n\n'))
            controller.close()
          },
        })
        return new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        })
      }

      return new Response('Not found', { status: 404 })
    })

    const synced = await syncBridgeState('http://127.0.0.1:43110', 'secret-token', {
      notes: [],
      folders: [],
      deletedNoteIds: [],
    })
    expect(synced.folders).toEqual(['Work'])

    const onChange = vi.fn()
    const statuses: string[] = []
    const sub = subscribeBridgeEvents('http://127.0.0.1:43110', 'secret-token', {
      onChange,
      onStatus: (status) => statuses.push(status),
    })

    await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith(3))
    expect(statuses).toContain('connected')
    sub.close()
    expect(fetchSpy).toHaveBeenCalled()
  })
})
