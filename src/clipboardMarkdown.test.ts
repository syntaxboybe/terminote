// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { convertClipboardToMarkdown } from './clipboardMarkdown'

describe('convertClipboardToMarkdown', () => {
  it('converts rich HTML with checkboxes, nested bullets, links, bold/italic, and dividers into clean Markdown', () => {
    const html = `
      <div>
        <p>November 9, 2026</p>
        <div role="checkbox" aria-checked="true">Service Record</div>
        <ul>
          <li>Provide an automatic generation feature for employees&#39; <strong>Service Records</strong> on a per-year basis.</li>
        </ul>
        <ul class="task-list">
          <li><input type="checkbox" checked /> Foreign Travel Authority (FTA)
            <ul>
              <li>Integrate the <a href="https://fta.dilg.gov.ph/">DILG FTA portal</a> into <em>CoreHRM</em>.</li>
              <li>Ignore unsafe <a href="javascript:alert(1)">click me</a> links.</li>
            </ul>
          </li>
          <li><input type="checkbox" /> Pending item</li>
        </ul>
        <hr />
        <ol>
          <li>First step</li>
          <li>Second step</li>
        </ol>
      </div>
    `
    const result = convertClipboardToMarkdown(html, 'November 9, 2026\n\n\nService Record')
    expect(result).toBe([
      'November 9, 2026',
      '',
      '- [x] Service Record',
      '- Provide an automatic generation feature for employees\' **Service Records** on a per-year basis.',
      '- [x] Foreign Travel Authority (FTA)',
      '  - Integrate the [DILG FTA portal](https://fta.dilg.gov.ph/) into *CoreHRM*.',
      '  - Ignore unsafe click me links.',
      '- [ ] Pending item',
      '',
      '___',
      '',
      '1. First step',
      '2. Second step',
    ].join('\n'))
  })

  it('normalizes plain-text unicode checklists, bullets, and underline dividers copied from other apps', () => {
    const plain = [
      'November 9, 2026',
      '',
      '',
      '✅ Service Record',
      '• Provide an automatic generation feature.',
      '  ◦ Sub detail',
      '☐ Pending review',
      '________________________________________',
      '✅ Vacation Leave (VL) – Subject to rules.',
    ].join('\n')

    const result = convertClipboardToMarkdown('', plain)
    expect(result).toBe([
      'November 9, 2026',
      '',
      '- [x] Service Record',
      '- Provide an automatic generation feature.',
      '  - Sub detail',
      '- [ ] Pending review',
      '',
      '___',
      '',
      '- [x] Vacation Leave (VL) – Subject to rules.',
    ].join('\n'))
  })

  it('returns null for ordinary plain text so native paste stays untouched', () => {
    expect(convertClipboardToMarkdown('', 'Just a normal sentence.')).toBeNull()
    expect(convertClipboardToMarkdown('', '- already markdown\n- [x] task')).toBeNull()
  })
})
