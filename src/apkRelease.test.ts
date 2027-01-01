import { describe, expect, it } from 'vitest'
import {
  aggregateApkDownloads,
  extractSha256FromRelease,
  findLatestApkRelease,
  formatApkSize,
  formatDownloadCount,
  isTrackableGitHubAssetUrl,
} from './apkRelease'
import type { GitHubReleaseResponse } from './apkRelease'

describe('apkRelease download tracking helpers', () => {
  const sampleReleases: GitHubReleaseResponse[] = [
    {
      tag_name: 'v0.1.0-beta.10',
      draft: true,
      html_url: 'https://github.com/syntaxboybe/terminote/releases/tag/v0.1.0-beta.10',
      published_at: '2027-01-03T00:00:00Z',
      assets: [{ name: 'terminote-android.apk', download_count: 99 }],
    },
    {
      tag_name: 'v0.1.0-beta.9',
      html_url: 'https://github.com/syntaxboybe/terminote/releases/tag/v0.1.0-beta.9',
      published_at: '2027-01-02T00:00:00Z',
      assets: [
        {
          name: 'terminote-android.apk',
          browser_download_url:
            'https://github.com/syntaxboybe/terminote/releases/download/v0.1.0-beta.9/terminote-android.apk',
          size: 261054,
          download_count: 14,
        },
        {
          name: 'terminote-v0.1.0-beta.9.apk',
          browser_download_url:
            'https://github.com/syntaxboybe/terminote/releases/download/v0.1.0-beta.9/terminote-v0.1.0-beta.9.apk',
          size: 261054,
          download_count: 3,
        },
        {
          name: 'SHA256SUMS.txt',
          browser_download_url:
            'https://github.com/syntaxboybe/terminote/releases/download/v0.1.0-beta.9/SHA256SUMS.txt',
          download_count: 50,
        },
      ],
    },
    {
      tag_name: 'v0.1.0-beta.8',
      html_url: 'https://github.com/syntaxboybe/terminote/releases/tag/v0.1.0-beta.8',
      published_at: '2027-01-01T00:00:00Z',
      assets: [
        {
          name: 'terminote-android.apk',
          browser_download_url:
            'https://github.com/syntaxboybe/terminote/releases/download/v0.1.0-beta.8/terminote-android.apk',
          download_count: 25,
        },
      ],
    },
    {
      tag_name: 'v0.1.0-beta.1',
      html_url: 'https://github.com/syntaxboybe/terminote/releases/tag/v0.1.0-beta.1',
      published_at: '2026-12-20T00:00:00Z',
      assets: [],
    },
  ]

  it('aggregates .apk download counts across non-draft releases while ignoring non-APK assets', () => {
    const stats = aggregateApkDownloads(sampleReleases, 1798850000000)
    expect(stats).toEqual({
      totalDownloads: 42,
      latestVersion: '0.1.0-beta.9',
      latestDownloads: 17,
      releasesWithApk: 2,
      breakdown: [
        {
          version: '0.1.0-beta.9',
          tag: 'v0.1.0-beta.9',
          downloads: 17,
          publishedAt: '2027-01-02',
          releaseUrl: 'https://github.com/syntaxboybe/terminote/releases/tag/v0.1.0-beta.9',
        },
        {
          version: 'v0.1.0-beta.8'.replace(/^v/i, ''),
          tag: 'v0.1.0-beta.8',
          downloads: 25,
          publishedAt: '2027-01-01',
          releaseUrl: 'https://github.com/syntaxboybe/terminote/releases/tag/v0.1.0-beta.8',
        },
      ],
      updatedAt: 1798850000000,
    })
  })

  it('handles empty or malformed download_count values safely', () => {
    const stats = aggregateApkDownloads(
      [
        {
          tag_name: 'v0.1.0-beta.9',
          assets: [{ name: 'terminote-android.apk', download_count: -5 }],
        },
        {
          tag_name: 'v0.1.0-beta.8',
          assets: [{ name: 'terminote-android.apk' }],
        },
      ],
      100,
    )
    expect(stats.totalDownloads).toBe(0)
    expect(stats.latestDownloads).toBe(0)
    expect(stats.releasesWithApk).toBe(2)
  })

  it('finds latest non-draft release preferring terminote-android.apk', () => {
    const found = findLatestApkRelease(sampleReleases)
    expect(found?.release.tag_name).toBe('v0.1.0-beta.9')
    expect(found?.asset.name).toBe('terminote-android.apk')
    expect(findLatestApkRelease([])).toBeNull()
  })

  it('formats download counts and validates trackable GitHub release APK URLs', () => {
    expect(formatDownloadCount(0)).toBe('0')
    expect(formatDownloadCount(1234)).toBe('1,234')
    expect(formatDownloadCount(-3)).toBe('0')
    expect(formatApkSize(261054)).toBe('255 KB')
    expect(extractSha256FromRelease({ digest: `sha256:${'a'.repeat(64)}` })).toBe('a'.repeat(64))

    expect(
      isTrackableGitHubAssetUrl(
        'https://github.com/syntaxboybe/terminote/releases/download/v0.1.0-beta.9/terminote-android.apk',
      ),
    ).toBe(true)
    expect(
      isTrackableGitHubAssetUrl('https://syntaxboybe.github.io/terminote/terminote-android.apk'),
    ).toBe(false)
    expect(isTrackableGitHubAssetUrl('https://evil.example.com/terminote-android.apk')).toBe(false)
    expect(isTrackableGitHubAssetUrl(undefined)).toBe(false)
  })
})
