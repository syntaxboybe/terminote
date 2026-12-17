import changelogMarkdown from '../CHANGELOG.md?raw'

export function parseLatestChangelogVersion(markdown: string): string {
  const matches = markdown.matchAll(/^##\s+\[([^\]\s]+)\]/gm)
  for (const match of matches) {
    const candidate = match[1].trim()
    if (candidate.toLowerCase() !== 'unreleased') return candidate
  }
  throw new Error('No release version heading (e.g. "## [0.1.0-beta.1]") found in CHANGELOG.md')
}

export function formatVersionChannel(version: string): string {
  const prerelease = version.split('-')[1]?.split('.')[0]?.toLowerCase()
  return prerelease || 'version'
}

export const APP_VERSION = parseLatestChangelogVersion(changelogMarkdown)
