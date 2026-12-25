import { describe, expect, it } from 'vitest'
import { createServiceWorker } from './pwa'

describe('PWA shell', () => {
  it('uses network-first for online navigation and falls back to cached shell offline or on server error', async () => {
    const script = createServiceWorker('/terminote/', ['index.html', 'assets/app.js', 'manifest.webmanifest'], 'v1')
    const listeners: Record<string, (event: any) => void> = {}
    const cached = new Set<string>()
    const cache = {
      addAll: async (urls: string[]) => { urls.forEach((url) => cached.add(url)) },
      match: async (request: string | Request) => String(request).includes('index.html') ? 'cached-index' : undefined,
    }
    const cacheApi = {
      open: async () => cache,
      keys: async () => ['terminote-shell-old'],
      delete: async () => true,
      match: cache.match,
    }
    let skipWaitingCalled = false
    const serviceWorker = {
      location: { origin: 'https://example.test' },
      clients: { claim: async () => undefined },
      skipWaiting: () => { skipWaitingCalled = true },
      addEventListener: (name: string, callback: (event: any) => void) => { listeners[name] = callback },
    }
    const fetchCalls: Array<{ input: unknown; init: unknown }> = []
    let nextFetch: () => Promise<unknown> = async () => ({ ok: true, body: 'fresh-index' })
    const fakeFetch = async (input: unknown, init?: unknown) => {
      fetchCalls.push({ input, init })
      return nextFetch()
    }
    new Function('self', 'caches', 'fetch', 'URL', script)(serviceWorker, cacheApi, fakeFetch, URL)
    let installPromise: Promise<unknown> | undefined
    listeners.install({ waitUntil: (promise: Promise<unknown>) => { installPromise = promise } })
    await installPromise
    expect([...cached]).toEqual(['/terminote/index.html', '/terminote/assets/app.js', '/terminote/manifest.webmanifest'])
    expect(skipWaitingCalled).toBe(false)

    // Explicit SKIP_WAITING message activates waiting worker on demand
    listeners.message({ data: { type: 'OTHER' } })
    expect(skipWaitingCalled).toBe(false)
    listeners.message({ data: { type: 'SKIP_WAITING' } })
    expect(skipWaitingCalled).toBe(true)

    // Online navigation returns fresh network response and bypasses stale HTTP cache
    let onlineResponse: unknown
    listeners.fetch({
      request: { method: 'GET', url: 'https://example.test/terminote/', mode: 'navigate' },
      respondWith: (promise: Promise<unknown>) => { onlineResponse = promise },
    })
    await expect(onlineResponse).resolves.toEqual({ ok: true, body: 'fresh-index' })
    expect(fetchCalls[0]).toEqual({ input: 'https://example.test/terminote/', init: { cache: 'no-cache' } })

    // Server error falls back to cached shell
    nextFetch = async () => ({ ok: false, status: 503 })
    let errorResponse: unknown
    listeners.fetch({
      request: { method: 'GET', url: 'https://example.test/terminote/', mode: 'navigate' },
      respondWith: (promise: Promise<unknown>) => { errorResponse = promise },
    })
    await expect(errorResponse).resolves.toBe('cached-index')

    // Offline navigation falls back to cached shell
    nextFetch = async () => { throw new Error('offline') }
    let offlineResponse: unknown
    listeners.fetch({
      request: { method: 'GET', url: 'https://example.test/terminote/', mode: 'navigate' },
      respondWith: (promise: Promise<unknown>) => { offlineResponse = promise },
    })
    await expect(offlineResponse).resolves.toBe('cached-index')
    expect(script).not.toContain('location.reload')
  })
})
