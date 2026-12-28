#!/usr/bin/env node
import { runCli } from '../lib/cli.mjs'

await runCli(['bridge', ...process.argv.slice(2)])
