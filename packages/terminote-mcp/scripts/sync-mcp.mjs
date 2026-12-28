#!/usr/bin/env node
import { copyFile, mkdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const pkgRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = resolve(pkgRoot, '..', '..')
const srcDir = join(repoRoot, 'mcp')
const libDir = join(pkgRoot, 'lib')

await mkdir(libDir, { recursive: true })
for (const file of ['vault.mjs', 'server.mjs', 'bridge.mjs']) {
  await copyFile(join(srcDir, file), join(libDir, file))
}
await copyFile(join(repoRoot, 'LICENSE'), join(pkgRoot, 'LICENSE'))
