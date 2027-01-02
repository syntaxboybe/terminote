import { canRecognizeNativeText, recognizeNativeImageText } from './nativeBridge'
import { cleanVisionAiMarkdown, formatOcrBlocksToMarkdown } from './ocrMarkdown'
import type { OcrBlock } from './ocrMarkdown'

export const OCR_CONFIG_KEY = 'terminote.ocr-config.v1'

export type OcrEngineMode = 'offline' | 'ai'
export type OcrProvider = 'gemini' | 'openai' | 'ollama'

export type OcrConfig = {
  readonly preferredEngine: OcrEngineMode
  readonly provider: OcrProvider
  readonly apiKey: string
  readonly model: string
  readonly endpoint: string
}

export const PROVIDER_DEFAULTS: Record<OcrProvider, { model: string; endpoint: string; label: string }> = {
  gemini: {
    model: 'gemini-2.5-flash',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
    label: 'Gemini (Google AI Studio)',
  },
  openai: {
    model: 'gpt-4o-mini',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    label: 'OpenAI-Compatible',
  },
  ollama: {
    model: 'llama3.2-vision',
    endpoint: 'http://localhost:11434/api/chat',
    label: 'Local Ollama',
  },
}

export const DEFAULT_OCR_CONFIG: OcrConfig = {
  preferredEngine: 'offline',
  provider: 'gemini',
  apiKey: '',
  model: PROVIDER_DEFAULTS.gemini.model,
  endpoint: PROVIDER_DEFAULTS.gemini.endpoint,
}

const VISION_SYSTEM_PROMPT = [
  'You are an accurate handwriting-to-Markdown transcriber.',
  'Transcribe ALL handwritten or printed text in the image into clean GitHub-Flavored Markdown.',
  'Preserve structure faithfully: use # / ## for headings, - for bullets, 1. for numbered lists, - [ ] / - [x] for checkboxes, | col | for tables, and fenced code blocks for code.',
  'Output ONLY the Markdown text with zero commentary, greetings, or outer markdown fences.',
].join(' ')

const TESSERACT_CDN_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js'
const VISION_TIMEOUT_MS = 45_000

export function isValidOcrEndpoint(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed) return false
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

export function isVisionAiConfigured(config: OcrConfig): boolean {
  if (config.provider === 'ollama') {
    return isValidOcrEndpoint(config.endpoint) && Boolean(config.model.trim())
  }
  if (config.provider === 'openai') {
    return Boolean(config.apiKey.trim()) && isValidOcrEndpoint(config.endpoint) && Boolean(config.model.trim())
  }
  return Boolean(config.apiKey.trim()) && Boolean(config.model.trim())
}

export function loadOcrConfig(storage: Pick<Storage, 'getItem'> = localStorage): OcrConfig {
  try {
    const raw = storage.getItem(OCR_CONFIG_KEY)
    if (!raw) return DEFAULT_OCR_CONFIG
    const parsed = JSON.parse(raw) as Partial<OcrConfig>
    const provider: OcrProvider =
      parsed.provider === 'gemini' || parsed.provider === 'openai' || parsed.provider === 'ollama'
        ? parsed.provider
        : DEFAULT_OCR_CONFIG.provider
    const defaults = PROVIDER_DEFAULTS[provider]
    return {
      preferredEngine: parsed.preferredEngine === 'ai' ? 'ai' : 'offline',
      provider,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
      model: typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model.trim() : defaults.model,
      endpoint:
        typeof parsed.endpoint === 'string' && parsed.endpoint.trim() ? parsed.endpoint.trim() : defaults.endpoint,
    }
  } catch {
    return DEFAULT_OCR_CONFIG
  }
}

export function saveOcrConfig(config: OcrConfig, storage: Pick<Storage, 'setItem'> = localStorage): void {
  try {
    storage.setItem(OCR_CONFIG_KEY, JSON.stringify(config))
  } catch {
    // Ignore storage quota or restricted-storage errors.
  }
}

function splitDataUrl(dataUrl: string): { mimeType: string; base64: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/)
  if (!match) throw new Error('Invalid image data URL.')
  return { mimeType: match[1], base64: match[2] }
}

export async function prepareScanImage(
  sourceDataUrl: string,
  options: { rotateQuarterTurns?: number; enhance?: boolean; maxDimension?: number } = {},
): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return sourceDataUrl
  const turns = ((options.rotateQuarterTurns ?? 0) % 4 + 4) % 4
  const enhance = Boolean(options.enhance)
  const maxDimension = options.maxDimension ?? 1600

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('Could not decode captured photo.'))
    el.src = sourceDataUrl
  })

  const naturalW = img.naturalWidth || img.width || 1
  const naturalH = img.naturalHeight || img.height || 1
  const scale = Math.min(1, maxDimension / Math.max(naturalW, naturalH))
  const scaledW = Math.max(1, Math.round(naturalW * scale))
  const scaledH = Math.max(1, Math.round(naturalH * scale))
  const swapAxes = turns === 1 || turns === 3
  const outW = swapAxes ? scaledH : scaledW
  const outH = swapAxes ? scaledW : scaledH

  const canvas = document.createElement('canvas')
  canvas.width = outW
  canvas.height = outH
  const ctx = canvas.getContext('2d')
  if (!ctx) return sourceDataUrl

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, outW, outH)
  ctx.save()
  ctx.translate(outW / 2, outH / 2)
  ctx.rotate((turns * Math.PI) / 2)
  ctx.drawImage(img, -scaledW / 2, -scaledH / 2, scaledW, scaledH)
  ctx.restore()

  if (enhance) {
    const imgData = ctx.getImageData(0, 0, outW, outH)
    const d = imgData.data
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
      // High-contrast ink-on-paper stretch
      const stretched = Math.max(0, Math.min(255, Math.round((lum - 128) * 1.65 + 136)))
      d[i] = stretched
      d[i + 1] = stretched
      d[i + 2] = stretched
    }
    ctx.putImageData(imgData, 0, 0)
  }

  return canvas.toDataURL('image/jpeg', 0.86)
}

type TesseractStatic = {
  recognize: (
    image: string,
    lang: string,
    opts?: { logger?: (m: { status?: string; progress?: number }) => void },
  ) => Promise<{
    data: {
      text?: string
      blocks?: Array<{
        paragraphs?: Array<{
          lines?: Array<{ text?: string; bbox?: { y0: number; y1: number } }>
        }>
      }>
    }
  }>
}

let tesseractPromise: Promise<TesseractStatic> | null = null

function loadWebTesseract(): Promise<TesseractStatic> {
  const win = window as unknown as { Tesseract?: TesseractStatic }
  if (win.Tesseract) return Promise.resolve(win.Tesseract)
  if (tesseractPromise) return tesseractPromise

  tesseractPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = TESSERACT_CDN_URL
    script.async = true
    script.onload = () => {
      if (win.Tesseract) resolve(win.Tesseract)
      else reject(new Error('Tesseract.js loaded without global export.'))
    }
    script.onerror = () => {
      tesseractPromise = null
      reject(new Error('Could not load browser OCR engine (check internet connection or use Android APK offline OCR).'))
    }
    document.head.appendChild(script)
  })
  return tesseractPromise
}

export async function runOfflineOcr(
  imageDataUrl: string,
  onProgress?: (status: string) => void,
): Promise<{ markdown: string; engineLabel: string }> {
  const { base64 } = splitDataUrl(imageDataUrl)

  if (canRecognizeNativeText()) {
    onProgress?.('Scanning on-device with Android ML Kit…')
    const blocks = await recognizeNativeImageText(base64)
    const markdown = formatOcrBlocksToMarkdown(blocks)
    if (!markdown) throw new Error('No readable text detected. Try rotating, enhancing, or using Vision AI.')
    return { markdown, engineLabel: 'Android ML Kit (offline)' }
  }

  onProgress?.('Loading browser OCR engine…')
  const tesseract = await loadWebTesseract()
  const result = await tesseract.recognize(imageDataUrl, 'eng', {
    logger: (info) => {
      if (info.status === 'recognizing text' && typeof info.progress === 'number') {
        onProgress?.(`Recognizing text… ${Math.round(info.progress * 100)}%`)
      }
    },
  })

  const blocks: OcrBlock[] = []
  for (const block of result.data.blocks ?? []) {
    for (const para of block.paragraphs ?? []) {
      const lines = (para.lines ?? [])
        .map((line) => ({
          text: line.text ?? '',
          height: line.bbox ? Math.max(0, line.bbox.y1 - line.bbox.y0) : undefined,
        }))
        .filter((line) => line.text.trim().length > 0)
      if (lines.length > 0) blocks.push({ lines })
    }
  }

  const markdown =
    blocks.length > 0
      ? formatOcrBlocksToMarkdown(blocks)
      : (result.data.text ?? '').trim()

  if (!markdown) throw new Error('No readable text detected. Try rotating, enhancing, or using Vision AI.')
  return { markdown, engineLabel: 'Browser OCR (offline)' }
}

async function fetchJsonWithTimeout(
  fetcher: typeof fetch,
  url: string,
  init: RequestInit,
): Promise<unknown> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller ? globalThis.setTimeout(() => controller.abort(), VISION_TIMEOUT_MS) : null
  try {
    const res = await fetcher(url, {
      ...init,
      ...(controller ? { signal: controller.signal } : {}),
    })
    if (!res.ok) {
      let detail = `HTTP ${res.status}`
      try {
        const text = await res.text()
        if (text) detail = `${detail}: ${text.slice(0, 160)}`
      } catch {
        // Ignore body parse failure.
      }
      throw new Error(detail)
    }
    return await res.json()
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Vision AI request timed out.')
    }
    throw error
  } finally {
    if (timer !== null) globalThis.clearTimeout(timer)
  }
}

export async function runVisionAiOcr(
  imageDataUrl: string,
  config: OcrConfig,
  fetchImpl: typeof fetch = fetch,
  onProgress?: (status: string) => void,
): Promise<{ markdown: string; engineLabel: string }> {
  if (!isVisionAiConfigured(config)) {
    throw new Error('Configure a Gemini/OpenAI API key or Local Ollama endpoint in [ai settings] first.')
  }
  const { mimeType, base64 } = splitDataUrl(imageDataUrl)
  const model = config.model.trim() || PROVIDER_DEFAULTS[config.provider].model

  onProgress?.(`Transcribing handwriting via ${PROVIDER_DEFAULTS[config.provider].label}…`)

  if (config.provider === 'gemini') {
    const base = (config.endpoint.trim() || PROVIDER_DEFAULTS.gemini.endpoint).replace(/\/+$/, '')
    if (!isValidOcrEndpoint(base)) throw new Error('Invalid Gemini endpoint URL.')
    const url = `${base}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.apiKey.trim())}`
    const data = (await fetchJsonWithTimeout(fetchImpl, url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: VISION_SYSTEM_PROMPT },
              { inline_data: { mime_type: mimeType, data: base64 } },
            ],
          },
        ],
        generationConfig: { temperature: 0.1 },
      }),
    })) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }

    const rawText = (data.candidates?.[0]?.content?.parts ?? [])
      .map((part) => part.text ?? '')
      .join('\n')
    const markdown = cleanVisionAiMarkdown(rawText)
    if (!markdown) throw new Error('Vision AI returned empty text.')
    return { markdown, engineLabel: `Gemini (${model})` }
  }

  if (config.provider === 'openai') {
    const endpoint = config.endpoint.trim() || PROVIDER_DEFAULTS.openai.endpoint
    if (!isValidOcrEndpoint(endpoint)) throw new Error('Invalid OpenAI-compatible endpoint URL.')
    const data = (await fetchJsonWithTimeout(fetchImpl, endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        messages: [
          { role: 'system', content: VISION_SYSTEM_PROMPT },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Transcribe this handwritten page into clean Markdown.' },
              { type: 'image_url', image_url: { url: imageDataUrl } },
            ],
          },
        ],
      }),
    })) as { choices?: Array<{ message?: { content?: string } }> }

    const markdown = cleanVisionAiMarkdown(data.choices?.[0]?.message?.content ?? '')
    if (!markdown) throw new Error('Vision AI returned empty text.')
    return { markdown, engineLabel: `Vision AI (${model})` }
  }

  // Local Ollama
  const endpoint = config.endpoint.trim() || PROVIDER_DEFAULTS.ollama.endpoint
  if (!isValidOcrEndpoint(endpoint)) throw new Error('Invalid Ollama endpoint URL.')
  const data = (await fetchJsonWithTimeout(fetchImpl, endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      messages: [
        { role: 'system', content: VISION_SYSTEM_PROMPT },
        {
          role: 'user',
          content: 'Transcribe this handwritten page into clean Markdown.',
          images: [base64],
        },
      ],
    }),
  })) as { message?: { content?: string } }

  const markdown = cleanVisionAiMarkdown(data.message?.content ?? '')
  if (!markdown) throw new Error('Ollama returned empty text.')
  return { markdown, engineLabel: `Ollama (${model})` }
}

export async function runScanOcr(options: {
  imageDataUrl: string
  engine: OcrEngineMode
  config: OcrConfig
  fetchImpl?: typeof fetch
  onProgress?: (status: string) => void
}): Promise<{ markdown: string; engineLabel: string }> {
  if (options.engine === 'ai') {
    return runVisionAiOcr(options.imageDataUrl, options.config, options.fetchImpl ?? fetch, options.onProgress)
  }
  return runOfflineOcr(options.imageDataUrl, options.onProgress)
}
