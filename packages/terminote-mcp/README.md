# terminote-mcp

Zero-dependency local Markdown vault **MCP server** and **localhost live-sync bridge** for [Terminote](https://syntaxboybe.github.io/terminote/).

Connect AI coding agents (**Antigravity**, **Claude Code**, **OpenAI Codex CLI**) directly to your Terminote notes with zero cloning and zero runtime dependencies (Node.js 20+).

## Quick Start

### 1. Register MCP server in your AI agent

**Antigravity** (`~/.gemini/config/mcp_config.json`):
```json
{
  "mcpServers": {
    "terminote": {
      "command": "npx",
      "args": ["-y", "terminote-mcp", "--vault", "~/terminote-vault"]
    }
  }
}
```

**Claude Code:**
```bash
claude mcp add terminote -- npx -y terminote-mcp --vault ~/terminote-vault
```

**OpenAI Codex CLI:**
```bash
codex mcp add terminote -- npx -y terminote-mcp --vault ~/terminote-vault
```

### 2. Connect Terminote to your vault

Open [Terminote](https://syntaxboybe.github.io/terminote/) and press `Shift+Y` (or click `[sync]`):

- **Chromium (zero daemon):** Click `[connect folder]` and pick `~/terminote-vault`.
- **Instant live push / Firefox:** Start the localhost SSE bridge:
  ```bash
  npx -y terminote-mcp bridge --vault ~/terminote-vault
  ```
  Paste the printed pairing token into `[sync]` -> `[connect bridge]`.

## Exposed MCP Tools (10)

- `list_notes` — filter by folder, status, tag, or trash
- `search_notes` — keyword search across title, body, tags, and folder
- `read_note` — read full Markdown & metadata by id or title
- `create_note` — create a new note in any folder
- `update_note` — update title, body, folder, tags, status, or hidden flag
- `append_note` — append Markdown or checklist items
- `set_note_status` — set `active`, `in-progress`, `done`, or `archived`
- `trash_note` — soft-delete to `.trash/` (recoverable; no permanent delete by agents)
- `list_folders` — list folders with active note counts
- `create_folder` — create nested folder paths

## Security

- Bridge binds strictly to `127.0.0.1` only.
- 32-byte random pairing token saved with `0600` permissions in `<vault>/.terminote-bridge-token`.
- Strict CORS origin allowlist (`https://syntaxboybe.github.io`, `http://localhost:*`, `http://127.0.0.1:*`).
- Path traversal and symlink escape protection on all vault reads/writes.

## License

MIT
