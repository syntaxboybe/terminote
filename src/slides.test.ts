import { describe, expect, it } from 'vitest'
import { parseNoteToSlides } from './slides'

describe('parseNoteToSlides', () => {
  it('splits explicit --- separators, trims empty chunks, and prepends cover slide when slide 1 has no # heading', () => {
    const body = [
      '---',
      '',
      '## Problem',
      '- Slow manual deploys',
      '',
      '---',
      '',
      '## Solution',
      '- Automated pipeline',
      '',
      '---',
    ].join('\n')

    const slides = parseNoteToSlides('Deploy Automation', body, {
      tags: ['ops', 'ci'],
      status: 'Active',
    })

    expect(slides).toHaveLength(3)
    expect(slides[0]).toEqual({
      index: 0,
      kind: 'cover',
      title: 'Deploy Automation',
      markdown: '',
      meta: { tags: ['ops', 'ci'], status: 'Active' },
    })
    expect(slides[1]).toMatchObject({
      index: 1,
      kind: 'content',
      title: 'Problem',
      markdown: '## Problem\n- Slow manual deploys',
    })
    expect(slides[2]).toMatchObject({
      index: 2,
      kind: 'content',
      title: 'Solution',
      markdown: '## Solution\n- Automated pipeline',
    })
  })

  it('does not prepend a duplicate cover slide when explicit --- deck starts with a level-1 # heading', () => {
    const body = [
      '# Architecture Review',
      'Q4 platform summary',
      '---',
      '## Storage Layer',
      '- Local-first IndexedDB',
    ].join('\n')

    const slides = parseNoteToSlides('Architecture Review', body, { status: 'Active' })

    expect(slides).toHaveLength(2)
    expect(slides[0]).toMatchObject({
      index: 0,
      kind: 'cover',
      title: 'Architecture Review',
      markdown: '# Architecture Review\nQ4 platform summary',
      meta: { status: 'Active' },
    })
    expect(slides[1]).toMatchObject({
      index: 1,
      kind: 'content',
      title: 'Storage Layer',
    })
  })

  it('auto-splits on # and ## headings with a cover slide + preamble when no --- separator exists', () => {
    const body = [
      'Brief overview for stakeholders.',
      '',
      '## Goals',
      '- Ship v1',
      '',
      '## Risks',
      '- Cache invalidation',
      '### Mitigation',
      '- Network-first navigation',
    ].join('\n')

    const slides = parseNoteToSlides('Release Plan', body, { tags: ['roadmap'] })

    expect(slides).toHaveLength(3)
    expect(slides[0]).toEqual({
      index: 0,
      kind: 'cover',
      title: 'Release Plan',
      markdown: 'Brief overview for stakeholders.',
      meta: { tags: ['roadmap'] },
    })
    expect(slides[1]).toMatchObject({
      index: 1,
      kind: 'content',
      title: 'Goals',
      markdown: '## Goals\n- Ship v1',
    })
    expect(slides[2]).toMatchObject({
      index: 2,
      kind: 'content',
      title: 'Risks',
      markdown: '## Risks\n- Cache invalidation\n### Mitigation\n- Network-first navigation',
    })
  })

  it('deduplicates cover slide in heading fallback when line 1 matches note title as # heading', () => {
    const body = [
      '# release plan',
      'Intro subtitle',
      '',
      '## Milestones',
      '- Beta 4',
    ].join('\n')

    const slides = parseNoteToSlides('Release Plan', body)

    expect(slides).toHaveLength(2)
    expect(slides[0]).toMatchObject({
      index: 0,
      kind: 'cover',
      title: 'release plan',
      markdown: '# release plan\nIntro subtitle',
    })
    expect(slides[1]).toMatchObject({
      index: 1,
      kind: 'content',
      title: 'Milestones',
    })
  })

  it('ignores --- and # headings inside fenced code blocks (``` and ~~~)', () => {
    const body = [
      '## Shell Demo',
      '```bash',
      '# comment inside code block',
      '---',
      'echo "hello"',
      '```',
      '',
      '## YAML Sample',
      '~~~yaml',
      '---',
      '# yaml header',
      'key: value',
      '~~~',
    ].join('\n')

    const slides = parseNoteToSlides('Code Examples', body)

    expect(slides).toHaveLength(3)
    expect(slides[0].kind).toBe('cover')
    expect(slides[1].title).toBe('Shell Demo')
    expect(slides[1].markdown).toContain('# comment inside code block')
    expect(slides[1].markdown).toContain('---')
    expect(slides[2].title).toBe('YAML Sample')
    expect(slides[2].markdown).toContain('key: value')
  })

  it('returns a single content slide for plain notes without separators or headings, and a cover slide for empty notes', () => {
    const plain = parseNoteToSlides('Quick Idea', 'Line one\nLine two')
    expect(plain).toHaveLength(1)
    expect(plain[0]).toMatchObject({
      index: 0,
      kind: 'content',
      title: 'Quick Idea',
      markdown: '# Quick Idea\n\nLine one\nLine two',
    })

    const empty = parseNoteToSlides('', '   \n\n  ')
    expect(empty).toHaveLength(1)
    expect(empty[0]).toMatchObject({
      index: 0,
      kind: 'cover',
      title: 'Untitled note',
      markdown: '',
    })
  })
})
