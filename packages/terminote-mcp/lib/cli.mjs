import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getDefaultVaultDir } from './vault.mjs'
import { startStdioServer } from './server.mjs'
import { DEFAULT_BRIDGE_PORT, startBridgeServer } from './bridge.mjs'

const pkgJsonPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json')
const pkgVersion = JSON.parse(readFileSync(pkgJsonPath, 'utf8')).version || '0.1.0'

function printHelp() {
  console.log(`terminote-mcp v${pkgVersion}

Zero-dependency local Markdown vault MCP server & live-sync bridge for Terminote.

Usage:
  terminote-mcp [--vault <dir>]                   Start MCP stdio server (default)
  terminote-mcp server [--vault <dir>]            Start MCP stdio server
  terminote-mcp bridge [--vault <dir>] [--port N] Start localhost live-sync SSE bridge
  terminote-mcp --version                         Print version
  terminote-mcp --help                            Show this help

Options:
  --vault <dir>   Path to Markdown vault (default: ~/terminote-vault or $TERMINOTE_VAULT_DIR)
  --port <num>    Bridge port on 127.0.0.1 (default: ${DEFAULT_BRIDGE_PORT} or $TERMINOTE_BRIDGE_PORT)`)
}

function parsePort(argv, env = process.env) {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--port' && argv[i + 1]) return Number(argv[i + 1])
    if (argv[i].startsWith('--port=')) return Number(argv[i].slice('--port='.length))
  }
  if (env.TERMINOTE_BRIDGE_PORT) return Number(env.TERMINOTE_BRIDGE_PORT)
  return DEFAULT_BRIDGE_PORT
}

export async function runCli(argv = process.argv.slice(2)) {
  const [first, ...rest] = argv

  if (first === '--help' || first === '-h' || first === 'help') {
    printHelp()
    return
  }

  if (first === '--version' || first === '-v') {
    console.log(pkgVersion)
    return
  }

  if (first === 'bridge') {
    if (rest.includes('--help') || rest.includes('-h')) {
      printHelp()
      return
    }
    const vaultRoot = getDefaultVaultDir(rest)
    const rawPort = parsePort(rest)
    const port = Number.isInteger(rawPort) && rawPort >= 0 && rawPort <= 65535 ? rawPort : DEFAULT_BRIDGE_PORT
    const bridge = await startBridgeServer({ vaultRoot, port })
    console.log(`Terminote Local Bridge v${pkgVersion} listening on ${bridge.url}`)
    console.log(`Vault: ${bridge.vaultRoot}`)
    console.log(`Pairing token: ${bridge.token}`)
    const shutdown = () => {
      bridge.close().finally(() => process.exit(0))
    }
    process.on('SIGINT', shutdown)
    process.on('SIGTERM', shutdown)
    return
  }

  const serverArgs = first === 'server' ? rest : argv
  if (serverArgs.includes('--help') || serverArgs.includes('-h')) {
    printHelp()
    return
  }
  startStdioServer(getDefaultVaultDir(serverArgs))
}
