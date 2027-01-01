// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderMarkdown } from './markdown'

afterEach(cleanup)

describe('renderMarkdown fenced code blocks', () => {
  it('renders ``` and ~~~ fenced code blocks preserving indentation and escaping HTML', () => {
    const md = [
      '```ts',
      'const greeting = "<script>alert(1)</script>"',
      '  console.log(greeting)',
      '```',
      '',
      '~~~bash',
      '# comment not heading',
      'echo ok',
      '~~~',
    ].join('\n')

    const { container } = render(<article>{renderMarkdown(md)}</article>)
    const blocks = container.querySelectorAll('pre.md-code-block')
    expect(blocks).toHaveLength(2)
    expect(blocks[0].getAttribute('data-lang')).toBe('ts')
    expect(blocks[0].querySelector('code')?.textContent).toBe(
      'const greeting = "<script>alert(1)</script>"\n  console.log(greeting)',
    )
    expect(container.querySelector('script')).toBeNull()
    expect(blocks[1].getAttribute('data-lang')).toBe('bash')
    expect(blocks[1].querySelector('code')?.textContent).toBe('# comment not heading\necho ok')
    expect(container.querySelector('h1')).toBeNull()
  })

  it('handles unclosed fenced code blocks gracefully until EOF', () => {
    const md = '```json\n{"a": 1}\n'
    const { container } = render(<article>{renderMarkdown(md)}</article>)
    const block = container.querySelector('pre.md-code-block')
    expect(block).toBeTruthy()
    expect(block?.querySelector('code')?.textContent).toBe('{"a": 1}\n')
  })
})

describe('renderMarkdown lists, task checklists, links, and dividers', () => {
  it('renders task checklists, nested bullet & ordered lists, horizontal rules, strikethrough, and safe links', () => {
    const md = [
      'November 9, 2026',
      '',
      '- [x] Service Record',
      '  - Visit [DILG FTA](https://fta.dilg.gov.ph/) or (https://fta.dilg.gov.ph/)',
      '  - Unsafe [xss](javascript:alert(1)) stays plain text',
      '- [ ] Pending ~~old~~ item',
      '',
      '___',
      '',
      '1. Step one',
      '2. Step two',
    ].join('\n')

    const { container } = render(<article>{renderMarkdown(md)}</article>)

    // Task items render inside semantic <ul> with checked/unchecked states
    const taskItems = container.querySelectorAll('ul.md-list li.md-task-item')
    expect(taskItems).toHaveLength(2)
    expect(taskItems[0].className).toContain('is-checked')
    expect(taskItems[0].textContent).toContain('Service Record')
    expect(taskItems[1].className).not.toContain('is-checked')
    expect(taskItems[1].querySelector('del')?.textContent).toBe('old')

    // Nested bullet list rendered cleanly with safe links (no javascript: href)
    const links = [...container.querySelectorAll('a')]
    expect(links).toHaveLength(2)
    expect(links[0].getAttribute('href')).toBe('https://fta.dilg.gov.ph/')
    expect(links[0].textContent).toBe('DILG FTA')
    expect(links[1].getAttribute('href')).toBe('https://fta.dilg.gov.ph/')
    expect(container.querySelector('a[href^="javascript:"]')).toBeNull()

    // Horizontal rule & ordered list
    expect(container.querySelector('hr.md-hr')).toBeTruthy()
    const orderedItems = container.querySelectorAll('ol.md-list-ordered > li')
    expect(orderedItems).toHaveLength(2)
    expect(orderedItems[0].textContent).toBe('Step one')
  })

  it('supports interactive checkbox toggles and code block [copy] buttons when callbacks are provided', () => {
    const onToggleTaskLine = vi.fn()
    const onCopyCode = vi.fn()
    const md = '- [x] Sketch wireframes\n- [ ] Build editor\n\n```bash\nnpm run dev\n```'
    render(
      <div>
        {renderMarkdown(md, { onToggleTaskLine, onCopyCode, copiedCodeKey: null })}
      </div>,
    )

    const uncheckedBox = screen.getByRole('checkbox', { name: 'Check Build editor' })
    expect(uncheckedBox.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(uncheckedBox)
    expect(onToggleTaskLine).toHaveBeenCalledWith(1)

    const copyBtn = screen.getByRole('button', { name: 'Copy code' })
    fireEvent.click(copyBtn)
    expect(onCopyCode).toHaveBeenCalledWith('npm run dev', 'code-3')
  })
})
