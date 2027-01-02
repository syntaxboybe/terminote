import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import { createServiceWorker } from './src/pwa.js'
import { syncVersionFromChangelog } from './scripts/sync-version.mjs'

// https://vite.dev/config/
const isAndroidBuild = process.env.TERMINOTE_ANDROID === '1'
const base = isAndroidBuild ? './' : process.env.GITHUB_ACTIONS ? '/terminote/' : '/'
const appVersion = syncVersionFromChangelog().version
const appBuildId = process.env.TERMINOTE_BUILD_ID || new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14)

function changelogVersionPlugin(): Plugin {
  const changelogPath = resolve('CHANGELOG.md')
  return {
    name: 'terminote-changelog-version',
    buildStart() {
      syncVersionFromChangelog()
    },
    configureServer(server) {
      server.watcher.add(changelogPath)
      server.watcher.on('change', (file) => {
        if (resolve(file) === changelogPath) syncVersionFromChangelog()
      })
    },
  }
}

function pwaPlugin(): Plugin {
  return {
    name: 'terminote-pwa',
    apply: 'build',
    generateBundle(_options, bundle) {
      const publicAssets = ['manifest.webmanifest', 'terminote-logo.png', 'terminote-icon-192.png', 'terminote-icon-512.png', 'favicon.svg', 'icons.svg', 'apk-release.json']
      const assets = [...new Set(['index.html', 'download/index.html', ...Object.keys(bundle).filter((file) => file.startsWith('assets/')), ...publicAssets])].sort()
      const hash = createHash('sha256')
      for (const file of assets) {
        const output = bundle[file]
        hash.update(file)
        if (output) hash.update(output.type === 'chunk' ? output.code : output.source)
        else hash.update(readFileSync(resolve(file === 'index.html' || file === 'download/index.html' ? '.' : 'public', file)))
      }
      const worker = createServiceWorker(base, assets, hash.digest('hex').slice(0, 12))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker })
    },
  }
}

export default defineConfig({
  plugins: [react(), changelogVersionPlugin(), pwaPlugin()],
  base,
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __APP_BUILD_ID__: JSON.stringify(appBuildId),
  },
  build: {
    rollupOptions: {
      input: isAndroidBuild
        ? { main: resolve('index.html') }
        : {
            main: resolve('index.html'),
            download: resolve('download/index.html'),
          },
    },
  },
})
