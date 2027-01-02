#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { syncVersionFromChangelog } from './sync-version.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ANDROID_DIR = resolve(ROOT, 'android')
const WWW_DIR = resolve(ANDROID_DIR, 'app/src/main/assets/www')
const DIST_DIR = resolve(ROOT, 'dist')
const RELEASE_DIR = resolve(ROOT, 'release')
const APK_MANIFEST_PATH = resolve(ROOT, 'public/apk-release.json')

export function deriveVersionCode(version) {
  const match = version.match(/^(\d+)\.(\d+)\.(\d+)(?:-[a-zA-Z]+\.(\d+))?/)
  if (!match) return 1
  const major = Number(match[1])
  const minor = Number(match[2])
  const patch = Number(match[3])
  const pre = match[4] ? Number(match[4]) : 99
  return Math.max(1, major * 1_000_000 + minor * 10_000 + patch * 100 + pre)
}

function findApksigner(sdkRoot) {
  const buildToolsDir = resolve(sdkRoot, 'build-tools')
  if (!existsSync(buildToolsDir)) return null
  const versions = readdirSync(buildToolsDir).sort().reverse()
  for (const ver of versions) {
    const jar = resolve(buildToolsDir, ver, 'lib/apksigner.jar')
    if (existsSync(jar)) return { cmd: 'java', prefixArgs: ['-jar', jar] }
    const candidate = resolve(buildToolsDir, ver, process.platform === 'win32' ? 'apksigner.bat' : 'apksigner')
    if (existsSync(candidate)) return { cmd: candidate, prefixArgs: [] }
  }
  return null
}

function main() {
  const { version } = syncVersionFromChangelog()
  const versionCode = deriveVersionCode(version)
  const buildId = process.env.TERMINOTE_BUILD_ID || new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14)
  const sdkRoot = process.env.ANDROID_SDK_ROOT || process.env.ANDROID_HOME || '/opt/android-sdk'

  if (!existsSync(sdkRoot)) {
    throw new Error(`Android SDK not found at ${sdkRoot}. Set ANDROID_SDK_ROOT or ANDROID_HOME.`)
  }

  console.log(`[apk] Building Terminote web bundle v${version} (versionCode=${versionCode}, buildId=${buildId}) for Android...`)
  const viteBin = resolve(ROOT, 'node_modules/.bin/vite')
  execFileSync(viteBin, ['build'], {
    cwd: ROOT,
    stdio: 'inherit',
    env: {
      ...process.env,
      TERMINOTE_ANDROID: '1',
      TERMINOTE_BUILD_ID: buildId,
    },
  })

  console.log(`[apk] Syncing dist/ -> android/app/src/main/assets/www/...`)
  rmSync(WWW_DIR, { recursive: true, force: true })
  mkdirSync(WWW_DIR, { recursive: true })
  cpSync(DIST_DIR, WWW_DIR, { recursive: true })
  // Strip web-only PWA/download/static PNG assets not needed inside offline Android WebView
  for (const webOnly of [
    'sw.js',
    'download',
    'download.html',
    'manifest.webmanifest',
    'apk-release.json',
    'terminote-logo.png',
    'terminote-icon-192.png',
    'terminote-icon-512.png',
  ]) {
    rmSync(resolve(WWW_DIR, webOnly), { recursive: true, force: true })
  }

  const gradlew = resolve(ANDROID_DIR, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew')
  if (!existsSync(gradlew)) {
    throw new Error(`Gradle wrapper not found at ${gradlew}.`)
  }

  const hasReleaseKeystore = Boolean(process.env.ANDROID_KEYSTORE_PATH && existsSync(process.env.ANDROID_KEYSTORE_PATH))
  if (!hasReleaseKeystore) {
    console.log('[apk] ANDROID_KEYSTORE_PATH not set — signing release APK with local debug keystore (installable on Android).')
  }

  console.log('[apk] Running Gradle assembleRelease...')
  execFileSync(
    gradlew,
    ['assembleRelease', `-PterminoteVersion=${version}`, `-PterminoteVersionCode=${versionCode}`, '--no-daemon'],
    {
      cwd: ANDROID_DIR,
      stdio: 'inherit',
      env: {
        ...process.env,
        ANDROID_HOME: sdkRoot,
        ANDROID_SDK_ROOT: sdkRoot,
      },
    },
  )

  const builtApk = resolve(ANDROID_DIR, 'app/build/outputs/apk/release/app-release.apk')
  if (!existsSync(builtApk)) {
    throw new Error(`Expected APK not found at ${builtApk}`)
  }

  mkdirSync(RELEASE_DIR, { recursive: true })
  const latestApk = resolve(RELEASE_DIR, 'terminote-android.apk')
  const versionedApk = resolve(RELEASE_DIR, `terminote-v${version}.apk`)
  copyFileSync(builtApk, latestApk)
  copyFileSync(builtApk, versionedApk)

  const apksigner = findApksigner(sdkRoot)
  if (apksigner) {
    console.log(`[apk] Verifying APK signature via ${apksigner.cmd} ${apksigner.prefixArgs.join(' ')}...`)
    execFileSync(apksigner.cmd, [...apksigner.prefixArgs, 'verify', '--print-certs', latestApk], { stdio: 'inherit' })
  }

  const apkBytes = readFileSync(latestApk)
  const sha256 = createHash('sha256').update(apkBytes).digest('hex')
  const sizeBytes = statSync(latestApk).size

  writeFileSync(
    resolve(RELEASE_DIR, 'SHA256SUMS.txt'),
    `${sha256}  terminote-android.apk\n${sha256}  terminote-v${version}.apk\n`,
  )

  const existingManifest = existsSync(APK_MANIFEST_PATH)
    ? JSON.parse(readFileSync(APK_MANIFEST_PATH, 'utf8'))
    : {}
  const nextManifest = {
    version,
    buildId,
    packageId: 'com.syntaxboybe.terminote',
    minAndroid: 'Android 7.0+ (API 24)',
    fileName: 'terminote-android.apk',
    apkUrl: 'https://syntaxboybe.github.io/terminote/terminote-android.apk',
    mirrorUrl: 'https://github.com/syntaxboybe/terminote/releases/latest/download/terminote-android.apk',
    releaseUrl: existingManifest.releaseUrl || 'https://github.com/syntaxboybe/terminote/releases',
    sizeBytes,
    sha256,
    publishedAt: new Date().toISOString().slice(0, 10),
  }
  writeFileSync(APK_MANIFEST_PATH, `${JSON.stringify(nextManifest, null, 2)}\n`)

  console.log(`[apk] Built ${latestApk} (${(sizeBytes / (1024 * 1024)).toFixed(2)} MB)`)
  console.log(`[apk] SHA-256: ${sha256}`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
