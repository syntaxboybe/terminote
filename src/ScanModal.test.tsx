// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import axe from 'axe-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ScanModal from './ScanModal'

afterEach(() => {
  cleanup()
  localStorage.clear()
  delete window.TerminoteNative
  vi.restoreAllMocks()
})

describe('ScanModal (Handwritten Scan-to-Markdown)', () => {
  it('captures via Android native camera, extracts offline ML Kit Markdown, allows editing & preview, inserts with optional photo, and passes axe audit', async () => {
    const sampleDataUrl = 'data:image/jpeg;base64,ZmFrZQ=='
    window.TerminoteNative = {
      captureCameraPhoto() {
        setTimeout(() => window.__terminoteCameraResult?.(true, sampleDataUrl), 0)
        return true
      },
      recognizeImageText() {
        setTimeout(
          () =>
            window.__terminoteOcrResult?.(
              true,
              JSON.stringify([
                { lines: [{ text: 'Notebook Heading', height: 44 }] },
                { lines: [{ text: '☐ First handwritten task', height: 24 }] },
              ]),
            ),
          0,
        )
        return true
      },
    }

    const onInsert = vi.fn(async () => undefined)
    const onCancel = vi.fn()

    render(
      <ScanModal
        prepareImageImpl={async (src) => src}
        onInsert={onInsert}
        onCancel={onCancel}
      />,
    )

    expect(screen.getByRole('dialog', { name: 'Scan handwritten note to Markdown' })).toBeTruthy()

    // Take photo via Android native camera bridge
    fireEvent.click(screen.getByRole('button', { name: 'Take photo with camera' }))
    await waitFor(() => expect(screen.getByRole('img', { name: 'Captured note preview' })).toBeTruthy())

    // Rotate & enhance toggles work cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Rotate photo 90 degrees' }))
    fireEvent.click(screen.getByRole('button', { name: 'Toggle high-contrast enhance' }))

    // Extract Markdown via offline Android ML Kit
    fireEvent.click(screen.getByRole('button', { name: 'Extract Markdown from photo' }))
    const editor = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Extracted Markdown' })
    expect(editor.value).toBe('# Notebook Heading\n\n- [ ] First handwritten task')

    // User can edit extracted Markdown & preview it
    fireEvent.change(editor, { target: { value: '# Notebook Heading\n\n- [ ] First edited task' } })
    fireEvent.click(screen.getByRole('tab', { name: '[preview]' }))
    expect(screen.getByRole('heading', { name: 'Notebook Heading' })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: '[edit]' }))

    // Check optional attach photo checkbox and pass axe audit
    const attachCheckbox = screen.getByRole<HTMLInputElement>('checkbox', { name: /also attach original photo/i })
    fireEvent.click(attachCheckbox)
    expect(attachCheckbox.checked).toBe(true)
    expect((await axe.run(document.body)).violations).toEqual([])

    // Insert Markdown + photo
    fireEvent.click(screen.getByRole('button', { name: 'Insert Markdown into note' }))
    await waitFor(() => expect(onInsert).toHaveBeenCalledTimes(1))
    expect(onInsert).toHaveBeenCalledWith({
      markdown: '# Notebook Heading\n\n- [ ] First edited task',
      photoDataUrl: sampleDataUrl,
    })
  })

  it('configures Vision AI (Gemini) in [ai settings], saves locally, and transcribes handwriting via Vision AI', async () => {
    const sampleDataUrl = 'data:image/jpeg;base64,ZmFrZQ=='
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '## Whiteboard\n- [x] Ship scan feature' }] } }],
        }),
        { status: 200 },
      ),
    )

    render(
      <ScanModal
        initialPhotoDataUrl={sampleDataUrl}
        prepareImageImpl={async (src) => src}
        fetchImpl={fetchMock}
        onInsert={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'AI OCR settings' }))
    const keyInput = screen.getByLabelText('API key')
    fireEvent.change(keyInput, { target: { value: 'AIza-demo-key' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save AI settings' }))

    // Switch engine to [vision ai] and extract
    fireEvent.click(screen.getByRole('tab', { name: '[vision ai]' }))
    fireEvent.click(screen.getByRole('button', { name: 'Extract Markdown from photo' }))

    const editor = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Extracted Markdown' })
    expect(editor.value).toBe('## Whiteboard\n- [x] Ship scan feature')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
