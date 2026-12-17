export function parseLatestChangelogVersion(markdown: string): string
export function syncVersionFromChangelog(options?: {
  rootDir?: string
  check?: boolean
}): { version: string; changedFiles: string[] }
