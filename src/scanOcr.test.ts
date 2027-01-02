// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_OCR_CONFIG,
  isValidOcrEndpoint,
  isVisionAiConfigured,
  loadOcrConfig,
  OCR_CONFIG_KEY,
  runScanOcr,
  saveOcrConfig,
} from './scanOcr'

afterEach(() => {
  localStorage.clear()
  delete window.TerminoteNative
  vi.restoreAllMocks()
})

describe('scanOcr', () => {
  it('loads, saves, and validates local-only OCR config and endpoints', () => {
    expect(loadOcrConfig()).toEqual(DEFAULT_OCR_CONFIG)
    expect(isVisionAiConfigured(DEFAULT_OCR_CONFIG)).toBe(false)

    expect(isValidOcrEndpoint('https://api.openai.com/v1/chat/completions')).toBe(true)
    expect(isValidOcrEndpoint('http://localhost:11434/api/chat')).toBe(true)
    expect(isValidOcrEndpoint('javascript:alert(1)')).toBe(false)
    expect(isValidOcrEndpoint('')).toBe(false)

    const custom = {
      ...DEFAULT_OCR_CONFIG,
      preferredEngine: 'ai' as const,
      provider: 'gemini' as const,
      apiKey: 'AIza-demo-key',
    }
    saveOcrConfig(custom)
    expect(localStorage.getItem(OCR_CONFIG_KEY)).toContain('AIza-demo-key')
    expect(loadOcrConfig()).toEqual(custom)
    expect(isVisionAiConfigured(custom)).toBe(true)

    // Ollama works without an API key
    expect(
      isVisionAiConfigured({
        ...DEFAULT_OCR_CONFIG,
        provider: 'ollama',
        endpoint: 'http://localhost:11434/api/chat',
      }),
    ).toBe(true)
  })

  it('calls Gemini, OpenAI-compatible, and Ollama Vision AI endpoints and cleans Markdown output', async () => {
    const sampleDataUrl = 'data:image/jpeg;base64,ZmFrZQ=='

    // Gemini
    const geminiFetch = vi.fn(async (_input: RequestInfo | URL) =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: '```markdown\n# Handwritten Title\n\n- [ ] buy milk\n```' }],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    )
    const geminiResult = await runScanOcr({
      imageDataUrl: sampleDataUrl,
      engine: 'ai',
      config: { ...DEFAULT_OCR_CONFIG, provider: 'gemini', apiKey: 'test-key', model: 'gemini-2.5-flash' },
      fetchImpl: geminiFetch,
    })
    expect(geminiResult.markdown).toBe('# Handwritten Title\n\n- [ ] buy milk')
    expect(String(geminiFetch.mock.calls[0]?.[0])).toContain('generativelanguage.googleapis.com')

    // OpenAI-compatible
    const openaiFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '## Notes\n- Item A' } }],
        }),
        { status: 200 },
      ),
    )
    const openaiResult = await runScanOcr({
      imageDataUrl: sampleDataUrl,
      engine: 'ai',
      config: {
        ...DEFAULT_OCR_CONFIG,
        provider: 'openai',
        apiKey: 'sk-test',
        model: 'gpt-4o-mini',
        endpoint: 'https://api.openai.com/v1/chat/completions',
      },
      fetchImpl: openaiFetch,
    })
    expect(openaiResult.markdown).toBe('## Notes\n- Item A')

    // Local Ollama
    const ollamaFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          message: { content: '- [x] Local vision works' },
        }),
        { status: 200 },
      ),
    )
    const ollamaResult = await runScanOcr({
      imageDataUrl: sampleDataUrl,
      engine: 'ai',
      config: {
        ...DEFAULT_OCR_CONFIG,
        provider: 'ollama',
        apiKey: '',
        model: 'llama3.2-vision',
        endpoint: 'http://localhost:11434/api/chat',
      },
      fetchImpl: ollamaFetch,
    })
    expect(ollamaResult.markdown).toBe('- [x] Local vision works')
  })

  it('uses native Android ML Kit offline OCR when available and formats blocks to Markdown', async () => {
    window.TerminoteNative = {
      recognizeImageText(base64) {
        expect(base64).toBe('ZmFrZQ==')
        setTimeout(() => {
          window.__terminoteOcrResult?.(
            true,
            JSON.stringify([
              { lines: [{ text: 'Notebook Title', height: 48 }] },
              { lines: [{ text: '☐ Task one', height: 24 }, { text: '• Bullet two', height: 24 }] },
            ]),
          )
        }, 0)
        return true
      },
    }

    const result = await runScanOcr({
      imageDataUrl: 'data:image/jpeg;base64,ZmFrZQ==',
      engine: 'offline',
      config: DEFAULT_OCR_CONFIG,
    })
    expect(result.engineLabel).toContain('Android')
    expect(result.markdown).toBe('# Notebook Title\n\n- [ ] Task one\n- Bullet two')
  })
})
