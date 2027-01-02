import { describe, expect, it } from 'vitest'
import { cleanVisionAiMarkdown, formatOcrBlocksToMarkdown } from './ocrMarkdown'
import type { OcrBlock } from './ocrMarkdown'

describe('ocrMarkdown', () => {
  it('detects headings from larger line heights and formats bullets, numbered items, checkboxes, and paragraphs', () => {
    const blocks: OcrBlock[] = [
      { lines: [{ text: 'Sprint Planning', height: 46 }] },
      {
        lines: [
          { text: '• Review architecture notes', height: 26 },
          { text: '☐ Ship handwritten scanner', height: 25 },
          { text: '☑ Fix mobile rotation', height: 26 },
          { text: '1) Update release notes', height: 25 },
        ],
      },
      {
        lines: [
          { text: 'Follow up with team next week', height: 26 },
          { text: 'about offline sync benchmarks.', height: 26 },
        ],
      },
    ]

    expect(formatOcrBlocksToMarkdown(blocks)).toBe(
      [
        '# Sprint Planning',
        '',
        '- Review architecture notes',
        '- [ ] Ship handwritten scanner',
        '- [x] Fix mobile rotation',
        '1. Update release notes',
        '',
        'Follow up with team next week about offline sync benchmarks.',
      ].join('\n'),
    )
  })

  it('normalizes hyphenated line breaks and bracketed checkboxes while ignoring blank blocks', () => {
    const blocks: OcrBlock[] = [
      { lines: [{ text: '   ', height: 20 }] },
      {
        lines: [
          { text: '[ ] draft hand-', height: 24 },
          { text: 'written notes', height: 24 },
        ],
      },
      {
        lines: [
          { text: '[X] verify APK build', height: 24 },
          { text: '* capture photo', height: 24 },
        ],
      },
    ]

    expect(formatOcrBlocksToMarkdown(blocks)).toBe(
      ['- [ ] draft handwritten notes', '', '- [x] verify APK build', '- capture photo'].join('\n'),
    )
  })

  it('cleans Vision AI markdown wrappers without stripping internal fenced code blocks', () => {
    const wrapped = [
      '```markdown',
      '# Meeting Notes',
      '',
      '```ts',
      'const ok = true',
      '```',
      '```',
    ].join('\n')
    expect(cleanVisionAiMarkdown(wrapped)).toBe(['# Meeting Notes', '', '```ts', 'const ok = true', '```'].join('\n'))
    expect(cleanVisionAiMarkdown('  # Plain heading\n\n- item 1  \n')).toBe('# Plain heading\n\n- item 1')
  })
})
