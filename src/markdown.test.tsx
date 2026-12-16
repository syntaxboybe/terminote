import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { renderMarkdown } from './markdown'

const render = (input: string) => renderToStaticMarkup(<>{renderMarkdown(input)}</>)

describe('renderMarkdown', () => {
  it('renders blockquotes semantically', () => {
    expect(render('> quoted text')).toBe('<blockquote>quoted text</blockquote>')
  })
  it('renders supported inline formatting', () => {
    expect(render('**bold** and *italic* with `code`')).toBe('<p><strong>bold</strong> and <em>italic</em> with <code>code</code></p>')
  })
  it('preserves literal angle brackets as text', () => {
    expect(render('a < b > c')).toBe('<p>a &lt; b &gt; c</p>')
  })
  it('does not create active markup from untrusted HTML', () => {
    const output = render('<img src=x onerror=alert(1)> <script>alert(1)</script>')
    expect(output).not.toContain('<img')
    expect(output).not.toContain('<script')
    expect(output).toContain('&lt;img')
    expect(output).toContain('&lt;script')
  })
})
