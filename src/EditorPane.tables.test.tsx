// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import axe from 'axe-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const savedNote = {
  id: 'table-note',
  title: 'Table note',
  body: '',
  folder: 'Inbox',
  tags: [],
  status: 'active',
  createdAt: 1,
  updatedAt: 1,
}

const MESSY_ASCII_TABLE = [
  '+--+----------------+',
  '| # | Tree Node | Type |',
  '+--+----------------+',
  '| 1 | ▼ Accounting | Folder |',
  '| 2 |     ├── Balance Sheet | Report |',
  '+--+----------------+',
].join('\n')

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn()
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('dynamic table paste, auto-nowrap, preview styles, and copy', () => {
  it('adapts pasted ASCII grid tables, enables horizontal scroll, switches styles in preview, copies, and passes axe audit', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    const writeTextSpy = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextSpy },
    })

    render(<App />)

    const wrapBtn = screen.getByRole('button', { name: 'Toggle line wrap' })
    expect(wrapBtn.textContent).toBe('[wrap]')

    const bodyInput = screen.getByRole('textbox', { name: 'Note body' }) as HTMLTextAreaElement
    expect(bodyInput.className).not.toContain('no-wrap')

    fireEvent.paste(bodyInput, {
      clipboardData: {
        items: [],
        files: [],
        getData: (type: string) => (type === 'text/plain' ? MESSY_ASCII_TABLE : ''),
      },
    })

    await waitFor(() => {
      expect(bodyInput.value).toContain('| 2 |     ├── Balance Sheet | Report |')
      expect(bodyInput.value).toContain('+---+-----------------------+--------+')
    })

    // Auto-enables horizontal scroll (no-wrap) when table is present
    expect(bodyInput.className).toContain('no-wrap')
    expect(wrapBtn.textContent).toBe('[nowrap]')
    expect(screen.getByText(/Table adapted/)).toBeTruthy()

    // Manual wrap toggle overrides auto-nowrap
    fireEvent.click(wrapBtn)
    expect(wrapBtn.textContent).toBe('[wrap]')
    expect(bodyInput.className).not.toContain('no-wrap')
    fireEvent.click(wrapBtn)
    expect(wrapBtn.textContent).toBe('[nowrap]')
    expect(bodyInput.className).toContain('no-wrap')

    // Axe audit in Edit mode
    expect((await axe.run(document.body)).violations).toEqual([])

    // Preview mode renders semantic table with dynamic style switcher + copy
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    const preview = document.querySelector<HTMLElement>('.markdown-preview')!
    const table = within(preview).getByRole('table')
    expect(table.className).toContain('md-table-grid')
    expect(table.textContent).toContain('    ├── Balance Sheet')

    // Switch style dynamically: grid -> box -> minimal -> striped
    fireEvent.click(within(preview).getByRole('button', { name: 'Table style: box' }))
    expect(within(preview).getByRole('table').className).toContain('md-table-box')
    fireEvent.click(within(preview).getByRole('button', { name: 'Table style: striped' }))
    expect(within(preview).getByRole('table').className).toContain('md-table-striped')

    // Copy table text
    const copyBtn = within(preview).getByRole('button', { name: 'Copy table' })
    fireEvent.click(copyBtn)
    await waitFor(() => expect(writeTextSpy).toHaveBeenCalledTimes(1))
    expect(writeTextSpy.mock.calls[0][0]).toContain('| 2 |     ├── Balance Sheet | Report |')
    await waitFor(() => expect(copyBtn.textContent).toBe('[copied]'))

    // Axe audit in Preview mode with styled table
    expect((await axe.run(document.body)).violations).toEqual([])
  })

  it('converts copied HTML tables from clipboard into aligned ASCII grid tables', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    render(<App />)

    const bodyInput = screen.getByRole('textbox', { name: 'Note body' }) as HTMLTextAreaElement
    const htmlTable = '<table><thead><tr><th>Name</th><th>Role</th></tr></thead><tbody><tr><td>Ada</td><td>Lead</td></tr></tbody></table>'

    fireEvent.paste(bodyInput, {
      clipboardData: {
        items: [],
        files: [],
        getData: (type: string) => (type === 'text/html' ? htmlTable : 'Name\tRole\nAda\tLead'),
      },
    })

    await waitFor(() => {
      expect(bodyInput.value).toBe([
        '+------+------+',
        '| Name | Role |',
        '+------+------+',
        '| Ada  | Lead |',
        '+------+------+',
      ].join('\n'))
    })
  })

  it('converts copied rich HTML checklists, nested bullets, links, and dividers into clean Markdown and renders them in Preview', async () => {
    localStorage.setItem('terminote.notes.v1', JSON.stringify([savedNote]))
    render(<App />)

    const bodyInput = screen.getByRole('textbox', { name: 'Note body' }) as HTMLTextAreaElement
    const richHtml = `
      <div>
        <p>November 9, 2026</p>
        <div role="checkbox" aria-checked="true">Service Record</div>
        <ul>
          <li>Provide automatic generation via <a href="https://fta.dilg.gov.ph/">DILG FTA</a>.</li>
        </ul>
        <hr />
        <div role="checkbox" aria-checked="false">Pending follow-up</div>
      </div>
    `

    fireEvent.paste(bodyInput, {
      clipboardData: {
        items: [],
        files: [],
        getData: (type: string) => (type === 'text/html' ? richHtml : 'November 9, 2026\n\nService Record'),
      },
    })

    await waitFor(() => {
      expect(bodyInput.value).toContain('- [x] Service Record')
      expect(bodyInput.value).toContain('- Provide automatic generation via [DILG FTA](https://fta.dilg.gov.ph/).')
      expect(bodyInput.value).toContain('___')
      expect(bodyInput.value).toContain('- [ ] Pending follow-up')
    })
    expect(screen.getByText(/Formatting adapted/)).toBeTruthy()

    // Switch to Preview and verify rendered checkboxes, bullets, divider, clickable link, and zero axe violations
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    const preview = document.querySelector<HTMLElement>('.markdown-preview')!
    expect(preview.querySelectorAll('li.md-task-item')).toHaveLength(2)
    expect(preview.querySelector('li.md-task-item.is-checked')?.textContent).toContain('Service Record')
    expect(preview.querySelector('a')?.getAttribute('href')).toBe('https://fta.dilg.gov.ph/')
    expect(preview.querySelector('hr.md-hr')).toBeTruthy()
    expect((await axe.run(document.body)).violations).toEqual([])
  })
})
