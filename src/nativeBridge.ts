import type { OcrBlock } from './ocrMarkdown'

export type NativeUpdateState = 'downloading' | 'installing' | 'permission' | 'error'
export type ScreenOrientationMode = 'portrait' | 'landscape' | 'auto'

export type TerminoteNativeApi = {
  saveFile?: (filename: string, mimeType: string, base64Data: string) => boolean
  setThemeColors?: (bgHex: string, isLight: boolean) => void
  installApkUpdate?: (apkUrl: string, expectedSha256: string) => boolean
  fetchUpdateManifest?: (manifestUrl: string) => string
  setScreenOrientation?: (mode: ScreenOrientationMode) => boolean
  captureCameraPhoto?: () => boolean
  recognizeImageText?: (base64Jpeg: string) => boolean
}

declare global {
  interface Window {
    TerminoteNative?: TerminoteNativeApi
    __terminoteHandleBack?: () => boolean
    __terminoteUpdateStatus?: (state: NativeUpdateState, detail?: string) => void
    __terminoteCameraResult?: (ok: boolean, payload: string) => void
    __terminoteOcrResult?: (ok: boolean, payload: string) => void
  }
}

export const GITHUB_PAGES_DOWNLOAD_URL = 'https://syntaxboybe.github.io/terminote/download/'
export const GITHUB_APK_LATEST_URL = 'https://github.com/syntaxboybe/terminote/releases/latest/download/terminote-android.apk'
export const GITHUB_RELEASES_URL = 'https://github.com/syntaxboybe/terminote/releases'

const backHandlers: Array<() => boolean> = []

export function isAndroidApp(): boolean {
  if (typeof window === 'undefined') return false
  return Boolean(window.TerminoteNative) || window.location.hostname === 'appassets.androidplatform.net'
}

export function getApkDownloadPageUrl(baseUrl = './'): string {
  if (isAndroidApp()) return GITHUB_PAGES_DOWNLOAD_URL
  const normalized = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
  return `${normalized}download/`
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(bytes.length, i + chunkSize))
    binary += String.fromCharCode(...chunk)
  }
  return btoa(binary)
}

export function saveDownloadedFile(filename: string, content: string | Uint8Array, mimeType: string): void {
  const nativeBridge = typeof window !== 'undefined' ? window.TerminoteNative : undefined
  if (nativeBridge && typeof nativeBridge.saveFile === 'function') {
    const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content
    nativeBridge.saveFile(filename, mimeType, bytesToBase64(bytes))
    return
  }

  const blobPart: BlobPart = typeof content === 'string'
    ? content
    : Uint8Array.from(content)
  const url = URL.createObjectURL(new Blob([blobPart], { type: mimeType }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export function syncNativeThemeColors(bgHex: string, isLight: boolean): void {
  if (typeof window === 'undefined') return
  try {
    window.TerminoteNative?.setThemeColors?.(bgHex, isLight)
  } catch {
    // Ignore native bridge errors on older WebViews.
  }
}

export function setNativeScreenOrientation(mode: ScreenOrientationMode): boolean {
  if (typeof window === 'undefined') return false
  const nativeBridge = window.TerminoteNative
  if (nativeBridge && typeof nativeBridge.setScreenOrientation === 'function') {
    try {
      return Boolean(nativeBridge.setScreenOrientation(mode))
    } catch {
      return false
    }
  }
  return false
}

export function canCaptureNativeCamera(): boolean {
  if (typeof window === 'undefined') return false
  return typeof window.TerminoteNative?.captureCameraPhoto === 'function'
}

export function captureNativeCameraPhoto(): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      reject(new Error('Camera unavailable outside browser.'))
      return
    }
    const nativeBridge = window.TerminoteNative
    if (!nativeBridge || typeof nativeBridge.captureCameraPhoto !== 'function') {
      reject(new Error('Native Android camera bridge unavailable.'))
      return
    }
    const timer = window.setTimeout(() => {
      delete window.__terminoteCameraResult
      reject(new Error('Camera capture timed out.'))
    }, 120_000)

    window.__terminoteCameraResult = (ok: boolean, payload: string) => {
      window.clearTimeout(timer)
      delete window.__terminoteCameraResult
      if (ok && payload) {
        resolve(payload)
      } else {
        reject(new Error(payload || 'Camera capture cancelled.'))
      }
    }

    try {
      const started = Boolean(nativeBridge.captureCameraPhoto())
      if (!started) {
        window.clearTimeout(timer)
        delete window.__terminoteCameraResult
        reject(new Error('Could not launch Android camera.'))
      }
    } catch (error) {
      window.clearTimeout(timer)
      delete window.__terminoteCameraResult
      reject(error instanceof Error ? error : new Error(String(error)))
    }
  })
}

export function canRecognizeNativeText(): boolean {
  if (typeof window === 'undefined') return false
  return typeof window.TerminoteNative?.recognizeImageText === 'function'
}

export function recognizeNativeImageText(base64Jpeg: string): Promise<OcrBlock[]> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      reject(new Error('Native OCR unavailable outside browser.'))
      return
    }
    const nativeBridge = window.TerminoteNative
    if (!nativeBridge || typeof nativeBridge.recognizeImageText !== 'function') {
      reject(new Error('Native Android OCR bridge unavailable.'))
      return
    }
    const timer = window.setTimeout(() => {
      delete window.__terminoteOcrResult
      reject(new Error('On-device OCR timed out.'))
    }, 45_000)

    window.__terminoteOcrResult = (ok: boolean, payload: string) => {
      window.clearTimeout(timer)
      delete window.__terminoteOcrResult
      if (!ok) {
        reject(new Error(payload || 'On-device OCR failed.'))
        return
      }
      try {
        const parsed = JSON.parse(payload) as OcrBlock[]
        resolve(Array.isArray(parsed) ? parsed : [])
      } catch {
        reject(new Error('Invalid OCR payload from Android ML Kit.'))
      }
    }

    try {
      const started = Boolean(nativeBridge.recognizeImageText(base64Jpeg))
      if (!started) {
        window.clearTimeout(timer)
        delete window.__terminoteOcrResult
        reject(new Error('Could not start on-device OCR.'))
      }
    } catch (error) {
      window.clearTimeout(timer)
      delete window.__terminoteOcrResult
      reject(error instanceof Error ? error : new Error(String(error)))
    }
  })
}

export function canInstallNativeApkUpdate(): boolean {
  if (typeof window === 'undefined') return false
  return typeof window.TerminoteNative?.installApkUpdate === 'function'
}

export function triggerNativeApkUpdate(apkUrl: string, expectedSha256 = ''): boolean {
  if (typeof window === 'undefined') return false
  const nativeBridge = window.TerminoteNative
  if (nativeBridge && typeof nativeBridge.installApkUpdate === 'function') {
    try {
      return Boolean(nativeBridge.installApkUpdate(apkUrl, expectedSha256))
    } catch {
      return false
    }
  }
  return false
}

export type NativeManifestFetchResult =
  | { ok: true; body: string }
  | { ok: false; error: string }

export function fetchNativeUpdateManifest(manifestUrl: string): NativeManifestFetchResult {
  if (typeof window === 'undefined') return { ok: false, error: 'no-window' }
  const nativeBridge = window.TerminoteNative
  if (!nativeBridge || typeof nativeBridge.fetchUpdateManifest !== 'function') {
    return { ok: false, error: 'no-native-bridge' }
  }
  try {
    const result = nativeBridge.fetchUpdateManifest(manifestUrl)
    if (typeof result !== 'string' || !result.trim()) {
      return { ok: false, error: 'empty-response' }
    }
    if (result.startsWith('ERROR:')) {
      return { ok: false, error: result.slice('ERROR:'.length).trim() || 'native-error' }
    }
    return { ok: true, body: result }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

export function subscribeNativeUpdateStatus(
  listener: (state: NativeUpdateState, detail?: string) => void,
): () => void {
  if (typeof window === 'undefined') return () => {}
  window.__terminoteUpdateStatus = listener
  return () => {
    if (window.__terminoteUpdateStatus === listener) {
      delete window.__terminoteUpdateStatus
    }
  }
}

export function registerAndroidBackHandler(handler: () => boolean): () => void {
  backHandlers.push(handler)
  if (typeof window !== 'undefined') {
    window.__terminoteHandleBack = () => {
      for (let i = backHandlers.length - 1; i >= 0; i--) {
        if (backHandlers[i]()) return true
      }
      return false
    }
  }
  return () => {
    const idx = backHandlers.lastIndexOf(handler)
    if (idx >= 0) backHandlers.splice(idx, 1)
    if (typeof window !== 'undefined' && backHandlers.length === 0) {
      delete window.__terminoteHandleBack
    }
  }
}
