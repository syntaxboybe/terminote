# Hybrid Local Markdown Vault, MCP Server & Localhost Sync Bridge

**Date:** 2026-12-27
**Status:** Approved design — ready for spec review

## 1. Overview & Goals

Enable AI coding agents (**Antigravity**, **Claude Code**, and **OpenAI Codex CLI**) to read, search, create, update, append, organize, and soft-trash notes directly in Terminote while keeping Terminote 100% local-first, offline-capable, and hostable as a static app on GitHub Pages (`https://syntaxboybe.github.io/terminote/`) and localhost.

### Core Requirements
- **Single source of truth on disk:** A local Markdown vault folder (default `~/terminote-vault/`, overridable via `TERMINOTE_VAULT_DIR` or `--vault <path>`) storing real `.md` files mirroring Terminote's folder tree.
- **Universal agent integration via MCP:** A zero-dependency Node 20+ stdio JSON-RPC 2.0 MCP server (`mcp/server.mjs`) usable by Antigravity, Claude Code, and Codex CLI without installing external MCP SDK packages.
- **Hybrid browser sync (works on GitHub Pages HTTPS + localhost across Chromium and Firefox):**
  1. **Local Folder Sync** (Chromium File System Access API — zero daemon required).
  2. **Localhost Live Bridge** (`127.0.0.1:43110` HTTP + SSE — works in both Chromium and Firefox with instant real-time push when agents write to the vault).
  3. **Browser Storage Fallback** (`localStorage` always preserved seamlessly when disconnected or offline).
- **Agent safety boundary:** Full CRUD and organization tools with **soft-delete to Trash only** (`trash_note`) — agents cannot permanently hard-delete notes.

---

## 2. Vault On-Disk Format & Merge Semantics

### Directory Layout
```text
~/terminote-vault/
├── .terminote-folders.json        # Ordered folder list (including empty folders)
├── .terminote-bridge-token        # 32-byte random hex token (mode 0600, created by bridge)
├── Quick capture.md               # Unfiled note (folder: "")
├── Work/
│   └── HRIS/
│       └── Service Record.md      # Note in folder "Work/HRIS"
└── .trash/
    └── Old Draft--a1b2c3d4.md     # Soft-deleted note (has deletedAt timestamp)
```

### Markdown File Format
Reuses and extends Terminote's `terminote: 1` frontmatter format (`src/markdownFiles.ts`):

```markdown
---
terminote: 1
id: "note-uuid"
title: "Service Record"
folder: "Work/HRIS"
tags: ["hris", "task"]
status: "active"
createdAt: 1735300000000
updatedAt: 1735300050000
hidden: false
deletedAt: null
---

# Service Record

- [ ] Generate annual service record PDF
```

- `hidden` and `deletedAt` are serialized only when truthy / defined (keeping files clean and 100% backward-compatible with existing `.md` exports and `src/markdownFiles.ts`).
- External `.md` files without `terminote: 1` frontmatter are still readable:
  - `id`: deterministic stable ID derived from relative path (until saved with frontmatter).
  - `folder`: derived from relative parent directory (empty string at vault root).
  - `title`: `# H1` heading if present, else filename stem.
  - `createdAt` / `updatedAt`: file `mtimeMs`.
- **File naming & collision avoidance:** Filenames derive from `safeFileSegment(note.title || 'Untitled note') + '.md'`. When two notes share a folder and title, append `--<id-prefix>.md`. When a note's `title`, `folder`, or `deletedAt` changes, the vault writes the new target path atomically (`.tmp` + `rename`) and removes the previous path for that `id`.

### Path Safety
- Every vault path passes through `resolveSafeVaultPath(vaultRoot, relativePath)`:
  - Rejects null bytes, absolute paths, `..` traversal segments, and reserved dot-files (`.terminote-bridge-token`).
  - Resolves real parent directory and asserts the target stays strictly within `vaultRoot + path.sep` (blocking symlink escapes).

### Conflict Resolution & Deletion Semantics
- **Note merge (`mergeVaultState`):** Uses per-note `updatedAt` last-write-wins (matching Terminote's `mergeConcurrentNotes` behavior):
  - Notes present on only one side are preserved unless explicitly marked deleted or superseded by a tombstoned state.
  - When a note exists on both sides, the copy with the higher `updatedAt` wins (preserving `deletedAt` when moved to Trash and clearing `deletedAt` when restored with a newer `updatedAt`).
  - To prevent resurrected hard-deleted notes during two-way sync, browser sync sends the list of note IDs currently present + known `syncedIds` (or tombstones in `.terminote-folders.json` / sync payload) so explicit browser permanent deletion removes the file from disk rather than re-importing it on the next poll.
- **Folder merge:** Union of normalized folder trees (`normalizeFolderTree`) from `.terminote-folders.json` and all note `folder` fields.

---

## 3. Terminote MCP Server (`mcp/server.mjs` & `mcp/vault.mjs`)

### Protocol & Packaging
- **Files:**
  - `mcp/vault.mjs` — pure Node filesystem vault engine (read/write/merge/search/trash/folders/path safety).
  - `mcp/server.mjs` — executable Node 20+ stdio MCP server (`Content-Length` framed and newline-delimited JSON-RPC 2.0 compatible with Antigravity, Claude Code, and OpenAI Codex CLI).
  - `mcp/bridge.mjs` — executable Node 20+ localhost sync HTTP + SSE server.
- **Zero external dependencies:** Uses only Node built-in modules (`node:fs/promises`, `node:fs`, `node:path`, `node:os`, `node:crypto`, `node:http`, `node:readline`).
- **Configuration:** Vault path resolves from `--vault <path>` CLI flag → `TERMINOTE_VAULT_DIR` env var → `~/terminote-vault`.

### MCP Tool Surface (10 Tools)

| Tool | Arguments | Behavior |
|---|---|---|
| `list_notes` | `folder?`, `status?`, `tag?`, `includeTrash?`, `includeHidden?`, `limit?` | Returns note summaries (`id`, `title`, `folder`, `status`, `tags`, `updatedAt`, `deletedAt`, `hidden`). |
| `search_notes` | `query` (required), `folder?`, `includeTrash?`, `limit?` | Case-insensitive substring search across title, body, tags, and folder; returns matching summaries + snippet. |
| `read_note` | `id?`, `title?` (at least one required) | Reads full note (`id`, `title`, `body`, `folder`, `tags`, `status`, `createdAt`, `updatedAt`, `hidden`, `deletedAt`). |
| `create_note` | `title` (required), `body?`, `folder?`, `tags?`, `status?` | Creates note in vault (auto-creating ancestor folders via `normalizeFolderTree`), writes `.md` file atomically, returns created note. |
| `update_note` | `id` (required), `title?`, `body?`, `folder?`, `tags?`, `status?`, `hidden?` | Patches specified fields immutably, bumps `updatedAt`, relocates `.md` file if title/folder changed, returns updated note. |
| `append_note` | `id` (required), `content` (required), `separator?` (default `"\n"`) | Appends text/checklist lines to an existing note's body and bumps `updatedAt`. |
| `set_note_status` | `id` (required), `status` (`active` \| `in-progress` \| `done` \| `archived`) | Updates note status and bumps `updatedAt`. |
| `trash_note` | `id` (required) | Soft-deletes note by setting `deletedAt = Date.now()` and moving file into `.trash/`. Recoverable in Terminote Trash. |
| `list_folders` | *(none)* | Returns ordered, normalized folder paths with active note counts. |
| `create_folder` | `path` (required) | Creates folder (and missing ancestor folders for nested paths like `Work/HRIS`) and persists to `.terminote-folders.json`. |

### Error Handling
- Unknown tool names, missing required arguments, invalid statuses, nonexistent note IDs, and invalid folder paths return structured JSON-RPC / MCP `isError: true` responses with concise actionable messages — never crashing the stdio server.

---

## 4. Localhost Live-Sync Bridge (`mcp/bridge.mjs`)

### Runtime & CLI
- Started via `node mcp/bridge.mjs [--port 43110] [--vault ~/terminote-vault]` (and package script `bridge`).
- On startup, ensures `<vault>` exists, loads or creates `<vault>/.terminote-bridge-token` (`0600`), prints the bound URL (`http://127.0.0.1:43110`) and token to stdout, and starts a debounced (150ms) recursive file watcher on `<vault>`.

### Security Boundaries
1. **Loopback only:** Server explicitly listens on `127.0.0.1` only.
2. **Bearer token auth:** Every `/api/*` endpoint except `GET /api/health` requires `Authorization: Bearer <token>`, validated with `crypto.timingSafeEqual`. Tokens are **never** accepted in URL query parameters.
3. **Strict CORS origin allowlist:** Only origins matching `https://syntaxboybe.github.io`, `http://localhost:<port>`, or `http://127.0.0.1:<port>` receive `Access-Control-Allow-Origin` and `Access-Control-Allow-Headers: Authorization, Content-Type`. Requests from disallowed origins are rejected with `403`.
4. **Payload limit:** `POST /api/sync` enforces a 2 MB UTF-8 body cap (`413 Payload Too Large` on exceed).

### HTTP & SSE API
- `GET /api/health` → `200 { ok: true, vaultName, version }` (unauthenticated ping).
- `GET /api/state` → `200 { notes, folders, revision }` (authenticated full snapshot).
- `POST /api/sync` → body `{ notes, folders, deletedNoteIds? }` → merges into vault, removes explicitly hard-deleted IDs if listed, writes changed files atomically, returns `200 { notes, folders, revision }`.
- `GET /api/events` → authenticated `text/event-stream` (`fetch` ReadableStream on client so `Authorization` header works cleanly without query params). Sends `event: vault-changed` with `{ revision }` whenever disk files change from external agents; emits `: keepalive\n\n` every 25s.

---

## 5. Terminote Web UI Integration

### New Modules
- `src/vaultSync.ts` — Chromium File System Access API client (`showDirectoryPicker`, recursive `.md` scan, atomic write/delete, `.terminote-folders.json` sync, merge helper).
- `src/bridgeSync.ts` — Localhost bridge HTTP + `fetch`-based SSE stream client with Bearer auth, exponential reconnect backoff (1s → 2s → 4s → 8s cap), clean abort on disconnect, and persisted config (`terminote.bridge.v1` storing `{ url, token, enabled }` in `localStorage`).
- `src/SyncModal.tsx` — Accessible `role="dialog"` modal (`Sync & Agent Bridge`) with:
  1. **Status banner:** Current mode (`Browser only`, `Local folder: <name>`, or `Live bridge: connected / reconnecting`) + last synced timestamp + manual `[sync now]` and `[disconnect]` actions.
  2. **Local Folder section (Chromium):** `[connect folder]` button (shows clear note when `showDirectoryPicker` is unavailable in Firefox/Safari, guiding users to Local Bridge).
  3. **Local Bridge section (Chromium + Firefox):** Bridge URL input (default `http://127.0.0.1:43110`), pairing token input (password-masked with `[show]` toggle), `[connect bridge]` / `[test]` buttons, inline error feedback.
  4. **Agent Setup section:** Tabbed or stacked copy-ready setup snippets (`[copy]`) for:
     - **Antigravity** (MCP server JSON entry)
     - **Claude Code** (`claude mcp add terminote ...`)
     - **Codex CLI** (`codex mcp add terminote ...`)
     - **Bridge start command** (`node mcp/bridge.mjs`)

### Topbar & Mobile Integration (`src/App.tsx`)
- Add topbar **`[sync]`** button (`Shift+Y` mnemonic on `y` or `s`? `Shift+S` is taken by Status, so highlight **`y`** in `[s`**`y`**`nc]` → `Shift+Y`!), showing live indicator when connected (`[sync: folder]` / `[sync: live]`).
- Also expose `[sync]` inside `.mobile-sidebar-tools` for mobile viewports (`<= 900px`).
- Existing menus (`.backup-menu`, `.theme-menu`, `.font-menu`, `.folder-menu`, `.editor-menu-wrap`) remain untouched so existing menu-item counts and accessibility tests stay 100% green.
- **Sync loop:**
  - Local Folder mode: pushes debounced edits (500ms) to disk; pulls disk changes every 2s and on `window` `focus` / `visibilitychange`.
  - Local Bridge mode: pushes debounced edits (500ms) via `POST /api/sync`; pulls immediately whenever SSE `vault-changed` arrives and on reconnect.
  - Zero data loss: `localStorage` remains continuously updated as the offline mirror.

---

## 6. Testing & Verification Plan

1. **Vault engine (`mcp/vault.test.ts`):**
   - Round-trip `.md` serialization with frontmatter (`hidden`, `deletedAt`, `tags`, `status`, nested folders).
   - Plain `.md` ingestion without frontmatter.
   - Path traversal (`../`, null bytes, absolute paths, symlink escape) rejection.
   - Filename collision handling, note rename/move relocation, atomic write, and `.trash/` soft-delete.
   - Concurrent `updatedAt` merge semantics.
2. **MCP server (`mcp/server.test.ts`):**
   - `initialize`, `tools/list`, and all 10 `tools/call` handlers end-to-end against a temp vault directory.
   - Validation errors on bad arguments, unknown tools, and missing IDs.
3. **Localhost bridge (`mcp/bridge.test.ts`):**
   - Binds to `127.0.0.1` ephemeral port (`0` in tests), verifies `401` without/wrong token, `403` on disallowed `Origin`, `200` on allowed origins (`https://syntaxboybe.github.io`, `http://localhost:5173`).
   - `GET /api/state`, `POST /api/sync` round-trip, and `GET /api/events` SSE notification triggered by an external MCP/disk write.
4. **Browser sync clients & UI (`src/vaultSync.test.ts`, `src/bridgeSync.test.ts`, `src/SyncModal.test.tsx`):**
   - Mocked File System Access directory handles (read, write, move, delete, merge).
   - Mocked `fetch` + SSE `ReadableStream` push + reconnect/abort.
   - `SyncModal` interactions, snippet copy, `Shift+Y` open/Escape close, and `axe-core` 0 violations.
5. **Full repo checks:** update `package.json` `"test"` script to `vitest run src mcp` so CI executes MCP/bridge tests alongside frontend tests; `oxlint`, `tsc -b`, `vite build`, all Vitest suites, and all desktop + mobile Playwright E2E tests must pass.
