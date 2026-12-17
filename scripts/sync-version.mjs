import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export function parseLatestChangelogVersion(markdown) {
  const matches = markdown.matchAll(/^##\s+\[([^\]\s]+)\]/gm)
  for (const match of matches) {
    const candidate = match[1].trim()
    if (candidate.toLowerCase() !== 'unreleased') return candidate
  }
  throw new Error('No release version heading (e.g. "## [0.1.0-beta.1]") found in CHANGELOG.md')
}

function formatVersionChannel(version) {
  const prerelease = version.split('-')[1]?.split('.')[0]?.toLowerCase()
  return prerelease || 'version'
}

export function syncVersionFromChangelog({ rootDir = process.cwd(), check = false } = {}) {
  const changelogPath = resolve(rootDir, 'CHANGELOG.md')
  const changelog = readFileSync(changelogPath, 'utf8')
  const version = parseLatestChangelogVersion(changelog)
  const changedFiles = []

  const pkgPath = resolve(rootDir, 'package.json')
  const pkgRaw = readFileSync(pkgPath, 'utf8')
  const pkg = JSON.parse(pkgRaw)
  if (pkg.version !== version) {
    changedFiles.push('package.json')
    if (!check) {
      const updated = pkgRaw.replace(/^(\s*"version"\s*:\s*)"[^"]*"/m, `$1"${version}"`)
      writeFileSync(pkgPath, updated, 'utf8')
    }
  }

  const lockPath = resolve(rootDir, 'package-lock.json')
  if (existsSync(lockPath)) {
    const lockRaw = readFileSync(lockPath, 'utf8')
    const lock = JSON.parse(lockRaw)
    const rootMismatch = lock.version !== version
    const rootPkgMismatch = lock.packages?.['']?.version !== version
    if (rootMismatch || rootPkgMismatch) {
      changedFiles.push('package-lock.json')
      if (!check) {
        let count = 0
        const updated = lockRaw.replace(/^(\s*"version"\s*:\s*)"[^"]*"/gm, (match, prefix) => {
          count += 1
          return count <= 2 ? `${prefix}"${version}"` : match
        })
        writeFileSync(lockPath, updated, 'utf8')
      }
    }
  }

  const readmePath = resolve(rootDir, 'README.md')
  if (existsSync(readmePath)) {
    const readmeRaw = readFileSync(readmePath, 'utf8')
    const channel = formatVersionChannel(version)
    const updated = readmeRaw.replace(
      /^\*\*Current [^:*]+:\*\* `[^`]+`/m,
      `**Current ${channel}:** \`${version}\``,
    )
    if (updated !== readmeRaw) {
      changedFiles.push('README.md')
      if (!check) writeFileSync(readmePath, updated, 'utf8')
    }
  }

  return { version, changedFiles }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const check = process.argv.includes('--check')
  const { version, changedFiles } = syncVersionFromChangelog({ check })
  if (check && changedFiles.length > 0) {
    console.error(`Version drift detected (CHANGELOG.md is ${version}): ${changedFiles.join(', ')}`)
    process.exit(1)
  }
  if (changedFiles.length > 0) {
    console.log(`Synced version ${version} to: ${changedFiles.join(', ')}`)
  } else {
    console.log(`Version ${version} is already in sync.`)
  }
}
