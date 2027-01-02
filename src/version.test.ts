import { describe, expect, it } from 'vitest'
import { APP_VERSION, formatVersionChannel, parseLatestChangelogVersion } from './version'

describe('changelog version parser', () => {
  it('derives APP_VERSION directly from CHANGELOG.md', () => {
    expect(APP_VERSION).toBe('0.1.0-beta.10')
  })

  it('extracts the latest release version from changelog headings', () => {
    const md = [
      '# Changelog',
      '',
      '## [0.2.0-beta.2] - 2026-12-20',
      '- Newer release',
      '',
      '## [0.1.0-beta.1] - 2026-12-17',
      '- Older release',
    ].join('\n')

    expect(parseLatestChangelogVersion(md)).toBe('0.2.0-beta.2')
  })

  it('skips [Unreleased] headings and returns the first released version', () => {
    const md = [
      '# Changelog',
      '',
      '## [Unreleased]',
      '- Pending work',
      '',
      '## [1.0.0] - 2027-01-01',
      '- Stable release',
    ].join('\n')

    expect(parseLatestChangelogVersion(md)).toBe('1.0.0')
  })

  it('throws when no release version heading exists', () => {
    expect(() => parseLatestChangelogVersion('# Changelog\n\n## [Unreleased]\n')).toThrow(/No release version heading/)
  })

  it('derives human-readable release channel from prerelease identifiers', () => {
    expect(formatVersionChannel('0.1.0-alpha.1')).toBe('alpha')
    expect(formatVersionChannel('0.1.0-beta.1')).toBe('beta')
    expect(formatVersionChannel('1.0.0-rc.1')).toBe('rc')
    expect(formatVersionChannel('1.0.0')).toBe('version')
  })
})
