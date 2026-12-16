import { describe, expect, it } from 'vitest'
import { createServiceWorker } from './pwa'

describe('PWA shell', () => {
  it('caches app shell under base path and serves cached navigation offline', async () => {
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
    const serviceWorker = {
      location: { origin: 'https://example.test' },
      clients: { claim: async () => undefined },
      addEventListener: (name: string, callback: (event: any) => void) => { listeners[name] = callback },
    }
    new Function('self', 'caches', 'fetch', 'URL', script)(serviceWorker, cacheApi, async () => { throw new Error('offline') }, URL)
    let installPromise: Promise<unknown> | undefined
    listeners.install({ waitUntil: (promise: Promise<unknown>) => { installPromise = promise } })
    await installPromise
    expect([...cached]).toEqual(['/terminote/index.html', '/terminote/assets/app.js', '/terminote/manifest.webmanifest'])

    let response: unknown
    listeners.fetch({
      request: { method: 'GET', url: 'https://example.test/terminote/', mode: 'navigate' },
      respondWith: (promise: Promise<unknown>) => { response = promise },
    })
    await expect(response).resolves.toBe('cached-index')
    expect(script).not.toContain('skipWaiting')
    expect(script).not.toContain('location.reload')
  })

})
