// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPwaUpdateMonitor } from './pwaUpdate'

type Listener = (...args: unknown[]) => void

function createFakeWorker(initialState: ServiceWorkerState = 'installed') {
  const listeners = new Map<string, Set<Listener>>()
  const messages: unknown[] = []
  return {
    state: initialState,
    messages,
    postMessage(data: unknown) {
      messages.push(data)
    },
    addEventListener(type: string, fn: Listener) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type)!.add(fn)
    },
    removeEventListener(type: string, fn: Listener) {
      listeners.get(type)?.delete(fn)
    },
    setState(next: ServiceWorkerState) {
      this.state = next
      listeners.get('statechange')?.forEach((fn) => fn())
    },
  }
}

function createFakeSwEnvironment() {
  const regListeners = new Map<string, Set<Listener>>()
  const swListeners = new Map<string, Set<Listener>>()
  const updateCalls: number[] = []
  const registration = {
    installing: null as ReturnType<typeof createFakeWorker> | null,
    waiting: null as ReturnType<typeof createFakeWorker> | null,
    update: vi.fn(async () => {
      updateCalls.push(Date.now())
    }),
    addEventListener(type: string, fn: Listener) {
      if (!regListeners.has(type)) regListeners.set(type, new Set())
      regListeners.get(type)!.add(fn)
    },
    removeEventListener(type: string, fn: Listener) {
      regListeners.get(type)?.delete(fn)
    },
    emitUpdateFound(worker: ReturnType<typeof createFakeWorker>) {
      this.installing = worker
      regListeners.get('updatefound')?.forEach((fn) => fn())
    },
  }
  const swContainer = {
    controller: {} as ServiceWorker | null,
    register: vi.fn(async () => registration),
    addEventListener(type: string, fn: Listener) {
      if (!swListeners.has(type)) swListeners.set(type, new Set())
      swListeners.get(type)!.add(fn)
    },
    removeEventListener(type: string, fn: Listener) {
      swListeners.get(type)?.delete(fn)
    },
    emitControllerChange() {
      swListeners.get('controllerchange')?.forEach((fn) => fn())
    },
  }
  return { registration, swContainer, updateCalls }
}

describe('pwaUpdate hybrid monitor', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('polls for updates, waits while busy/typing, then auto-applies once idle and safe', async () => {
    const { registration, swContainer } = createFakeSwEnvironment()
    const onUpdateReady = vi.fn()
    const onReload = vi.fn()
    let safe = false

    const monitor = createPwaUpdateMonitor({
      baseUrl: '/terminote/',
      serviceWorker: swContainer as unknown as ServiceWorkerContainer,
      pollIntervalMs: 60_000,
      idleDelayMs: 5_000,
      isSafeToAutoApply: () => safe,
      onUpdateReady,
      onReload,
    })

    await monitor.start()
    expect(swContainer.register).toHaveBeenCalledWith('/terminote/sw.js', {
      scope: '/terminote/',
      updateViaCache: 'none',
    })

    // Poll interval triggers registration.update()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(registration.update).toHaveBeenCalledTimes(1)

    // New worker finishes installing while user is busy (safe = false)
    const worker = createFakeWorker('installing')
    registration.emitUpdateFound(worker)
    registration.waiting = worker
    worker.setState('installed')

    expect(onUpdateReady).toHaveBeenCalledWith(true)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(worker.messages).toEqual([])
    expect(onReload).not.toHaveBeenCalled()

    // User finishes editing (safe = true), recent typing delays apply until idleDelayMs elapses
    safe = true
    monitor.notifyActivity()
    monitor.checkAutoApply()
    await vi.advanceTimersByTimeAsync(3_000)
    expect(worker.messages).toEqual([])

    await vi.advanceTimersByTimeAsync(2_000)
    expect(worker.messages).toEqual([{ type: 'SKIP_WAITING' }])

    // Controller change triggers reload once
    swContainer.emitControllerChange()
    swContainer.emitControllerChange()
    expect(onReload).toHaveBeenCalledTimes(1)

    monitor.stop()
  })

  it('auto-applies immediately on tab refocus when safe and update is waiting', async () => {
    const { registration, swContainer } = createFakeSwEnvironment()
    const worker = createFakeWorker('installed')
    registration.waiting = worker
    const onUpdateReady = vi.fn()
    const onReload = vi.fn()

    const monitor = createPwaUpdateMonitor({
      baseUrl: '/',
      serviceWorker: swContainer as unknown as ServiceWorkerContainer,
      pollIntervalMs: 60_000,
      idleDelayMs: 5_000,
      isSafeToAutoApply: () => true,
      onUpdateReady,
      onReload,
    })

    await monitor.start()
    expect(onUpdateReady).toHaveBeenCalledWith(true)

    // Simulate recent activity so idle timer hasn't fired yet
    monitor.notifyActivity()
    expect(worker.messages).toEqual([])

    // Tab regains focus -> applies immediately since safe
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(worker.messages).toEqual([{ type: 'SKIP_WAITING' }])

    swContainer.emitControllerChange()
    expect(onReload).toHaveBeenCalledTimes(1)
    monitor.stop()
  })

  it('allows manual applyUpdate() even when isSafeToAutoApply is false', async () => {
    const { registration, swContainer } = createFakeSwEnvironment()
    const worker = createFakeWorker('installed')
    registration.waiting = worker
    const onReload = vi.fn()

    const monitor = createPwaUpdateMonitor({
      baseUrl: '/',
      serviceWorker: swContainer as unknown as ServiceWorkerContainer,
      isSafeToAutoApply: () => false,
      onUpdateReady: vi.fn(),
      onReload,
    })

    await monitor.start()
    monitor.applyUpdate()
    expect(worker.messages).toEqual([{ type: 'SKIP_WAITING' }])

    swContainer.emitControllerChange()
    expect(onReload).toHaveBeenCalledTimes(1)
    monitor.stop()
  })

  it('does not treat initial first-time install (no controller) as an update', async () => {
    const { registration, swContainer } = createFakeSwEnvironment()
    swContainer.controller = null
    const onUpdateReady = vi.fn()

    const monitor = createPwaUpdateMonitor({
      baseUrl: '/',
      serviceWorker: swContainer as unknown as ServiceWorkerContainer,
      isSafeToAutoApply: () => true,
      onUpdateReady,
      onReload: vi.fn(),
    })

    await monitor.start()
    const worker = createFakeWorker('installing')
    registration.emitUpdateFound(worker)
    worker.setState('installed')

    expect(onUpdateReady).not.toHaveBeenCalled()
    monitor.stop()
  })
})
