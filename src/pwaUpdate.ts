export type PwaUpdateMonitorOptions = {
  baseUrl: string
  serviceWorker?: ServiceWorkerContainer
  pollIntervalMs?: number
  idleDelayMs?: number
  isSafeToAutoApply: () => boolean
  onUpdateReady: (ready: boolean) => void
  onReload?: () => void
}

export type PwaUpdateMonitor = {
  start: () => Promise<void>
  stop: () => void
  applyUpdate: () => void
  notifyActivity: () => void
  checkAutoApply: () => void
}

export function createPwaUpdateMonitor(options: PwaUpdateMonitorOptions): PwaUpdateMonitor {
  const {
    baseUrl,
    pollIntervalMs = 60_000,
    idleDelayMs = 5_000,
    isSafeToAutoApply,
    onUpdateReady,
    onReload = () => window.location.reload(),
  } = options

  const sw = options.serviceWorker ?? (typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined)
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`

  let registration: ServiceWorkerRegistration | null = null
  let waitingWorker: ServiceWorker | null = null
  let installingWorker: ServiceWorker | null = null
  let applying = false
  let reloading = false
  let stopped = false
  let hadController = false
  let lastActivityAt = Date.now()
  let idleTimer: number | null = null
  let pollTimer: number | null = null

  function clearIdleTimer() {
    if (idleTimer !== null) {
      window.clearTimeout(idleTimer)
      idleTimer = null
    }
  }

  function applyUpdate() {
    if (stopped || applying || !waitingWorker) return
    applying = true
    clearIdleTimer()
    waitingWorker.postMessage({ type: 'SKIP_WAITING' })
  }

  function scheduleIdleAutoApply() {
    clearIdleTimer()
    if (stopped || applying || !waitingWorker || !isSafeToAutoApply()) return
    const elapsed = Date.now() - lastActivityAt
    const remaining = Math.max(0, idleDelayMs - elapsed)
    idleTimer = window.setTimeout(() => {
      idleTimer = null
      if (!stopped && !applying && waitingWorker && isSafeToAutoApply()) {
        applyUpdate()
      }
    }, remaining)
  }

  function markUpdateWaiting(worker: ServiceWorker) {
    if (stopped || waitingWorker === worker) return
    waitingWorker = worker
    onUpdateReady(true)
    scheduleIdleAutoApply()
  }

  function checkForUpdate() {
    if (stopped || !registration) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return
    registration.update().catch(() => { /* Offline or transient network error; retry next cycle. */ })
  }

  function handleInstallingStateChange() {
    if (!installingWorker || !sw) return
    if (installingWorker.state === 'installed' && sw.controller) {
      markUpdateWaiting(registration?.waiting ?? installingWorker)
    }
  }

  function trackInstalling(worker: ServiceWorker | null) {
    if (installingWorker) {
      installingWorker.removeEventListener('statechange', handleInstallingStateChange)
    }
    installingWorker = worker
    if (installingWorker) {
      installingWorker.addEventListener('statechange', handleInstallingStateChange)
    }
  }

  function handleUpdateFound() {
    if (!registration) return
    trackInstalling(registration.installing)
  }

  function handleControllerChange() {
    if (stopped || reloading || !hadController) return
    reloading = true
    onReload()
  }

  function handleVisibilityChange() {
    if (stopped || document.visibilityState !== 'visible') return
    if (waitingWorker && isSafeToAutoApply()) {
      applyUpdate()
      return
    }
    checkForUpdate()
  }

  function handleOnline() {
    checkForUpdate()
  }

  function notifyActivity() {
    lastActivityAt = Date.now()
    if (waitingWorker && !applying) {
      scheduleIdleAutoApply()
    }
  }

  function checkAutoApply() {
    if (waitingWorker && !applying) {
      scheduleIdleAutoApply()
    }
  }

  async function start() {
    if (stopped || !sw) return
    hadController = Boolean(sw.controller)
    sw.addEventListener('controllerchange', handleControllerChange)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    document.addEventListener('keydown', notifyActivity, { passive: true })
    document.addEventListener('input', notifyActivity, { passive: true })
    document.addEventListener('pointerdown', notifyActivity, { passive: true })
    window.addEventListener('online', handleOnline)

    try {
      registration = await sw.register(`${normalizedBase}sw.js`, {
        scope: normalizedBase,
        updateViaCache: 'none',
      })
    } catch (error: unknown) {
      console.error('Terminote offline support could not register.', error)
      return
    }

    if (stopped || !registration) return

    registration.addEventListener('updatefound', handleUpdateFound)
    if (registration.waiting && sw.controller) {
      markUpdateWaiting(registration.waiting)
    } else if (registration.installing) {
      trackInstalling(registration.installing)
    }

    pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') checkForUpdate()
    }, pollIntervalMs)
  }

  function stop() {
    stopped = true
    clearIdleTimer()
    if (pollTimer !== null) {
      window.clearInterval(pollTimer)
      pollTimer = null
    }
    if (installingWorker) {
      installingWorker.removeEventListener('statechange', handleInstallingStateChange)
      installingWorker = null
    }
    if (registration) {
      registration.removeEventListener('updatefound', handleUpdateFound)
    }
    if (sw) {
      sw.removeEventListener('controllerchange', handleControllerChange)
    }
    document.removeEventListener('visibilitychange', handleVisibilityChange)
    document.removeEventListener('keydown', notifyActivity)
    document.removeEventListener('input', notifyActivity)
    document.removeEventListener('pointerdown', notifyActivity)
    window.removeEventListener('online', handleOnline)
  }

  return {
    start,
    stop,
    applyUpdate,
    notifyActivity,
    checkAutoApply,
  }
}
