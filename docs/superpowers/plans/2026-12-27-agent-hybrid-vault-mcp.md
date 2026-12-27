# Hybrid Local Vault, MCP Server & Localhost Sync Bridge — Implementation Plan

**Spec:** `docs/superpowers/specs/2026-12-27-agent-hybrid-vault-mcp-design.md`

## Phase 1: Frontmatter Extension & Node Vault Engine (`src/markdownFiles.ts`, `mcp/vault.mjs`)
- Extend `noteToMarkdown` / `markdownToNote` in `src/markdownFiles.ts` with optional `hidden` and `deletedAt` frontmatter fields (omitted when falsy/undefined for backward compatibility).
- Create `mcp/vault.mjs`: pure Node 20+ filesystem vault engine (`resolveSafeVaultPath`, `readVault`, `writeVaultNote`, `deleteVaultNoteFile`, `syncVaultState`, `listNotes`, `searchNotes`, `readNote`, `createNote`, `updateNote`, `appendNote`, `setNoteStatus`, `trashNote`, `listFolders`, `createFolder`).
- Add `mcp/vault.test.ts` (TDD: round-trip, external plain `.md`, traversal/symlink rejection, collisions, rename/move, `.trash/`, concurrent `updatedAt` merge).

## Phase 2: Zero-Dependency MCP Server (`mcp/server.mjs`)
- Create `mcp/server.mjs` supporting both `Content-Length` framed and NDJSON stdio JSON-RPC 2.0 (`initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`).
- Expose all 10 tools with strict input validation and soft-trash only.
- Add `mcp/server.test.ts` testing handshake, `tools/list`, all 10 tools, and error responses.

## Phase 3: Localhost Live-Sync Bridge (`mcp/bridge.mjs`)
- Create `mcp/bridge.mjs` binding strictly to `127.0.0.1` with 32-byte hex token (`0600` in `<vault>/.terminote-bridge-token`), `crypto.timingSafeEqual` Bearer auth, strict CORS origin allowlist, 2 MB body cap, `GET /api/health`, `GET /api/state`, `POST /api/sync`, and `GET /api/events` SSE with debounced `fs.watch`.
- Add `mcp/bridge.test.ts` testing auth 401, CORS 403/200, 413 body limit, state/sync round-trip, and live SSE delivery.

## Phase 4: Browser Sync Clients (`src/vaultSync.ts`, `src/bridgeSync.ts`)
- Create `src/vaultSync.ts` (File System Access API folder sync + shared `mergeNotesAndFolders` helper).
- Create `src/bridgeSync.ts` (localhost HTTP + `fetch` ReadableStream SSE client, reconnect backoff, persisted bridge config).
- Add `src/vaultSync.test.ts` and `src/bridgeSync.test.ts`.

## Phase 5: SyncModal & App Integration (`src/SyncModal.tsx`, `src/App.tsx`, `src/App.css`, `package.json`)
- Create `src/SyncModal.tsx` (`role="dialog"`, status banner, Local Folder connect, Local Bridge URL/token/test/connect, copy-ready Antigravity / Claude Code / Codex MCP config snippets).
- Wire `[sync]` (`Shift+Y`) into topbar & mobile drawer in `src/App.tsx`, debounced push, live SSE / 2s folder pull, and explicit hard-delete tombstone tracking.
- Update `package.json` scripts (`"test": "vitest run src mcp"`, `"mcp"`, `"bridge"`).
- Add `src/SyncModal.test.tsx` including `axe-core` audit.

## Phase 6: Full Verification & Commit
- Run `oxlint`, `tsc -b`, `vite build`, Vitest (`src` + `mcp`), and Playwright E2E (`e2e/app.spec.ts` + `e2e/mobile.spec.ts`).
- Commit cleanly.
