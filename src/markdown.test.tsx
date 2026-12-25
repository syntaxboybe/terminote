// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderMarkdown } from './markdown'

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
