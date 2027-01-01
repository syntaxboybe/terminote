import { describe, expect, it } from 'vitest'
import { applyMarkdownTool, extractNoteExcerpt, toggleTaskLineAt } from './mobileMarkdownTools'

describe('mobileMarkdownTools', () => {
  it('inserts heading, bold, list, task, and code snippets at cursor or around selection', () => {
    const boldEmpty = applyMarkdownTool('Hello ', 6, 6, 'bold')
    expect(boldEmpty.body).toBe('Hello **text**')
    expect(boldEmpty.body.slice(boldEmpty.selectionStart, boldEmpty.selectionEnd)).toBe('text')

    const boldSelected = applyMarkdownTool('Hello world', 6, 11, 'bold')
    expect(boldSelected.body).toBe('Hello **world**')

    const h2MidLine = applyMarkdownTool('Intro', 5, 5, 'h2')
    expect(h2MidLine.body).toBe('Intro\n## ')

    const taskStart = applyMarkdownTool('', 0, 0, 'task')
    expect(taskStart.body).toBe('- [ ] ')

    const listAfterNewline = applyMarkdownTool('Top\n', 4, 4, 'list')
    expect(listAfterNewline.body).toBe('Top\n- ')

    const inlineCode = applyMarkdownTool('Run npm', 4, 7, 'code')
    expect(inlineCode.body).toBe('Run `npm`')

    const fencedCode = applyMarkdownTool('a\nb', 0, 3, 'code')
    expect(fencedCode.body).toBe('```\na\nb\n```')
  })

  it('toggles checked and unchecked task lines cleanly while preserving indentation', () => {
    const src = '## Checklist\n- [ ] First\n  - [x] Nested done\nPlain line'
    const toggled1 = toggleTaskLineAt(src, 1)
    expect(toggled1.split('\n')[1]).toBe('- [x] First')
    const toggled2 = toggleTaskLineAt(toggled1, 2)
    expect(toggled2.split('\n')[2]).toBe('  - [ ] Nested done')
    // Non-task line is untouched
    expect(toggleTaskLineAt(toggled2, 3)).toBe(toggled2)
  })

  it('extracts a clean 1-line excerpt skipping fences, rules, and Markdown syntax', () => {
    expect(extractNoteExcerpt('')).toBe('')
    expect(extractNoteExcerpt('```bash\nnpm run dev\n```\n\n## **Launch** [plan](https://example.com)')).toBe('Launch plan')
    expect(extractNoteExcerpt('- [x] Sketch wireframes\n- [ ] Build editor')).toBe('Sketch wireframes')
  })
})
