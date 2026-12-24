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
  it('renders local terminote-img and external https images safely with copy control', () => {
    const pngDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
    const output = renderToStaticMarkup(
      <>
        {renderMarkdown('![diagram](terminote-img://img-1)\n![remote](https://example.com/a.png)\n![missing](terminote-img://gone)', {
          images: {
            'img-1': { id: 'img-1', name: 'diagram.png', mimeType: 'image/png', dataUrl: pngDataUrl, size: 68, createdAt: 1 },
          },
          onCopyImage: () => {},
        })}
      </>,
    )
    expect(output).toContain(`src="${pngDataUrl}"`)
    expect(output).toContain('alt="diagram"')
    expect(output).toContain('src="https://example.com/a.png"')
    expect(output).toMatch(/referrerpolicy="no-referrer"/i)
    expect(output).toContain('[copy]')
    expect(output).toContain('[image unavailable: missing]')
  })
  it('blocks unsafe image schemes such as javascript and svg data URLs', () => {
    const output = render('![xss](javascript:alert(1))\n![svg](data:image/svg+xml;base64,PHN2Zz4=)')
    expect(output).not.toContain('<img')
    expect(output).toContain('javascript:alert(1)')
  })
  it('renders ASCII grid, Unicode box, and GFM tables with default styles, preserved tree indentation, and escaped HTML', () => {
    const asciiGrid = [
      '+---+-----------------------+--------+',
      '| # | Tree Node             | Status |',
      '+---+-----------------------+--------+',
      '| 1 | ▼ Accounting          | Active |',
      '| 2 |     ├── Balance Sheet | <img onerror=alert(1)> |',
      '+---+-----------------------+--------+',
    ].join('\n')
    const asciiHtml = renderToStaticMarkup(
      <>
        {renderMarkdown(asciiGrid, {
          onChangeTableStyle: () => {},
          onCopyTable: () => {},
        })}
      </>,
    )
    expect(asciiHtml).toContain('class="md-table md-table-grid"')
    expect(asciiHtml).toContain('<th scope="col" class="align-left">Tree Node</th>')
    expect(asciiHtml).toContain('>    ├── Balance Sheet</td>')
    expect(asciiHtml).toContain('&lt;img onerror=alert(1)&gt;')
    expect(asciiHtml).not.toContain('<img')
    expect(asciiHtml).toContain('[grid]')
    expect(asciiHtml).toContain('[box]')
    expect(asciiHtml).toContain('[minimal]')
    expect(asciiHtml).toContain('[striped]')
    expect(asciiHtml).toContain('[copy]')

    const unicodeHtml = render([
      '┌───┬──────┐',
      '│ A │ B    │',
      '├───┼──────┤',
      '│ 1 │ two  │',
      '└───┴──────┘',
    ].join('\n'))
    expect(unicodeHtml).toContain('class="md-table md-table-box"')

    const gfmHtml = renderToStaticMarkup(
      <>
        {renderMarkdown('| Left | Right |\n| :--- | ---: |\n| a | 42 |', {
          tableStyles: { 'table-0': 'striped' },
        })}
      </>,
    )
    expect(gfmHtml).toContain('class="md-table md-table-striped"')
    expect(gfmHtml).toContain('class="align-right"')
  })
})
