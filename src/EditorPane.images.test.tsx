// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import axe from 'axe-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { clearImages, listAllImages } from './imageStore'

const PNG_BYTES = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='),
  (char) => char.charCodeAt(0),
)

const savedNote = {
  id: 'img-note',
  title: 'Image note',
  body: 'Hello notes',
  folder: 'Inbox',
  tags: [],
  status: 'active',
  createdAt: 1,
  updatedAt: 1,
}

function makePngFile(name = 'shot.png') {
  return new File([PNG_BYTES], name, { type: 'image/png' })
}

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn()
})

afterEach(async () => {
  cleanup()
  localStorage.clear()
  await clearImages()
  vi.restoreAllMocks()
})

describe('note image upload, paste, drag-drop, copy, and removal', () => {
  it('uploads an image via [image] control, previews, copies, removes, and passes axe audit', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    const writeSpy = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { write: writeSpy },
    })
    class MockClipboardItem {
      items: Record<string, Blob>
      constructor(items: Record<string, Blob>) {
        this.items = items
      }
    }
    vi.stubGlobal('ClipboardItem', MockClipboardItem)

    render(<App />)

    expect(screen.getByRole('button', { name: 'Insert image' }).textContent).toBe('[image]')

    const fileInput = screen.getByLabelText('Upload image files') as HTMLInputElement
    fireEvent.change(fileInput, { target: { files: [makePngFile('architecture.png')] } })

    const bodyInput = screen.getByRole('textbox', { name: 'Note body' }) as HTMLTextAreaElement
    await waitFor(() => {
      expect(bodyInput.value).toMatch(/!\[architecture\]\(terminote-img:\/\/img-[a-zA-Z0-9_-]+\)/)
    })

    // Edit mode thumbnail strip renders with copy & remove
    const strip = document.querySelector<HTMLElement>('.note-images-strip')!
    expect(strip).toBeTruthy()
    const stripImg = within(strip).getByRole('img', { name: 'architecture' }) as HTMLImageElement
    expect(stripImg.src).toContain('data:image/png;base64,')

    // Axe audit in Edit mode with strip visible
    expect((await axe.run(document.body)).violations).toEqual([])

    // Copy image from Edit strip
    const copyBtn = within(strip).getByRole('button', { name: 'Copy image architecture' })
    fireEvent.click(copyBtn)
    await waitFor(() => expect(writeSpy).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(copyBtn.textContent).toBe('[copied]'))

    // Switch to Preview mode and verify rendered figure + copy + axe audit
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    const preview = document.querySelector<HTMLElement>('.markdown-preview')!
    expect(within(preview).getByRole('img', { name: 'architecture' })).toBeTruthy()
    expect((await axe.run(document.body)).violations).toEqual([])

    const previewCopyBtn = within(preview).getByRole('button', { name: 'Copy image architecture' })
    fireEvent.click(previewCopyBtn)
    await waitFor(() => expect(writeSpy).toHaveBeenCalledTimes(2))

    // Back to Edit and remove image -> strips Markdown ref and prunes store
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    const removeBtn = screen.getByRole('button', { name: 'Remove image architecture' })
    fireEvent.click(removeBtn)

    await waitFor(() => {
      expect((screen.getByRole('textbox', { name: 'Note body' }) as HTMLTextAreaElement).value).toBe('Hello notes')
    })
    expect(document.querySelector('.note-images-strip')).toBeNull()
    await waitFor(async () => {
      expect(await listAllImages()).toHaveLength(0)
    })
  })

  it('pastes clipboard image into textarea and rejects dropped SVG with an inline status notice', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    render(<App />)

    const bodyInput = screen.getByRole('textbox', { name: 'Note body' }) as HTMLTextAreaElement
    const pngFile = makePngFile('pasted.png')
    fireEvent.paste(bodyInput, {
      clipboardData: {
        files: [pngFile],
        items: [{ kind: 'file', type: 'image/png', getAsFile: () => pngFile }],
      },
    })

    await waitFor(() => {
      expect(bodyInput.value).toMatch(/!\[pasted\]\(terminote-img:\/\/img-[a-zA-Z0-9_-]+\)/)
    })

    const bodyBeforeDrop = bodyInput.value
    const svgFile = new File(['<svg></svg>'], 'evil.svg', { type: 'image/svg+xml' })
    const editorWrap = document.querySelector<HTMLElement>('.body-editor-wrap')!
    fireEvent.drop(editorWrap, {
      dataTransfer: {
        types: ['Files'],
        files: [svgFile],
      },
    })

    await waitFor(() => {
      expect(screen.getByText(/Unsupported image type/i)).toBeTruthy()
    })
    expect(bodyInput.value).toBe(bodyBeforeDrop)
  })
})
