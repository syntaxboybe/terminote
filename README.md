<div align="center">
  <img src="public/terminote-icon-192.png" alt="Terminote logo" width="96" height="96" />
  <h1>Terminote</h1>
  <p><strong>A keyboard-first, local-first Markdown notes workspace built for terminal lovers.</strong></p>

  <p>
    <a href="https://github.com/syntaxboybe/terminote/actions/workflows/ci.yml">
      <img src="https://github.com/syntaxboybe/terminote/actions/workflows/ci.yml/badge.svg" alt="CI" />
    </a>
    <a href="https://github.com/syntaxboybe/terminote/actions/workflows/deploy-pages.yml">
      <img src="https://github.com/syntaxboybe/terminote/actions/workflows/deploy-pages.yml/badge.svg" alt="Deploy to GitHub Pages" />
    </a>
    <a href="https://github.com/syntaxboybe/terminote/releases">
      <img src="https://img.shields.io/github/v/tag/syntaxboybe/terminote?include_prereleases&label=version&color=5b9b5d" alt="Latest version" />
    </a>
    <a href="https://github.com/syntaxboybe/terminote/issues">
      <img src="https://img.shields.io/github/issues/syntaxboybe/terminote?color=e4bb73" alt="Open issues" />
    </a>
    <a href="CONTRIBUTING.md">
      <img src="https://img.shields.io/badge/PRs-welcome-9be28f.svg" alt="PRs Welcome" />
    </a>
    <a href="https://syntaxboybe.github.io/terminote/download.html">
      <img src="https://img.shields.io/badge/Android-APK%20%2B%20QR-9be28f.svg" alt="Download Android APK" />
    </a>
    <a href="https://github.com/syntaxboybe/terminote/releases">
      <img src="https://img.shields.io/github/downloads/syntaxboybe/terminote/total?label=APK%20downloads&color=9be28f" alt="Android APK Downloads" />
    </a>
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/license-MIT-5b9b5d.svg" alt="MIT License" />
    </a>
  </p>

  <p>
    <a href="https://syntaxboybe.github.io/terminote/"><strong>Launch Live App</strong></a>
    &nbsp;·&nbsp;
    <a href="https://syntaxboybe.github.io/terminote/download.html"><strong>Android APK &amp; QR</strong></a>
    &nbsp;·&nbsp;
    <a href="#features">Features</a>
    &nbsp;·&nbsp;
    <a href="#keyboard-shortcuts">Shortcuts</a>
    &nbsp;·&nbsp;
    <a href="#quick-start">Quick Start</a>
    &nbsp;·&nbsp;
    <a href="CONTRIBUTING.md">Contributing</a>
    &nbsp;·&nbsp;
    <a href="CHANGELOG.md">Changelog</a>
  </p>
</div>

---

**Current beta:** `0.1.0-beta.9` · [Live App](https://syntaxboybe.github.io/terminote/) · [Android APK & QR](https://syntaxboybe.github.io/terminote/download.html) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md)

Terminote runs completely in your browser with zero accounts, zero servers, and zero tracking. Notes live in `localStorage`, attached images live in `IndexedDB`, and the app shell installs as an offline-ready PWA.

## Features

- **Recursive Split Panes** — Tile Folders, Note List, and multiple independent Note Editors side-by-side or stacked (`[workspace]` / `Shift+W`, `w` pane actions menu, zoom, `< / >` & `{ / }` directional swap, mouse drag-to-swap pane labels, and drag/keyboard dividers).
- **Hybrid Local Vault & AI Agent Sync (MCP)** — Sync real Markdown files to `~/terminote-vault/` via Chromium File System Access API (`[sync]` / `Shift+Y`) or optional localhost SSE bridge (`npx -y terminote-mcp bridge`), and connect **Antigravity**, **Claude Code**, or **OpenAI Codex CLI** via `npx -y terminote-mcp` with zero repo clone required.
- **Slides Presentation Mode** — Present a single note (`Shift+V`) or an entire folder (`Shift+E`) as left-aligned scrollable slides with a 2D keyboard-navigable overview grid (`g`).
- **Keyboard-First Terminal UX** — Vim-inspired Normal & Insert modes, blinking block cursor + `❯` prompt, highlighted `Shift+<letter>` mnemonics on actions, arrow/`j`/`k` tree & menu navigation, and flat shadowless controls across all themes.
- **Themes, Radius & Typography** — 7 built-in themes (`Terminal`, `Catppuccin Mocha`, `Catppuccin Latte`, `Rosé Pine Dark`, `Rosé Pine Dawn`, `Nord`, `Dracula`), dynamic theme-aware SVG logo & favicon, customizable corner radius (default squared `0px`), and a `[font]` (`Shift+O`) picker defaulting to **JetBrainsMono Nerd Font**.
- **Local-First Note Images** — Paste screenshots (`Ctrl+V`), upload via `[image]`, or drag-and-drop raster images (`PNG`, `JPEG`, `WebP`, `GIF`, `AVIF`) stored offline in `IndexedDB` (`terminote-img://<id>`), with Edit thumbnail strip, Preview rendering, clipboard `[copy]`, orphan cleanup, and full JSON/ZIP/Markdown backup support.
- **Dynamic Adaptive Tables** — Automatically adapts ASCII grid (`+---+`), Unicode box-drawing (`┌───┐`), GFM pipe (`|---|`), and pasted HTML/spreadsheet (TSV) tables while preserving cell tree indentation (`    ├── Balance Sheet`), enabling auto-nowrap horizontal scroll (`[wrap]`/`[nowrap]`) in Edit mode and per-table `[grid]` / `[box]` / `[minimal]` / `[striped]` + `[copy]` styles in Preview.
- **Nested Folders, List & Kanban Board** — Multi-level folder tree with drag-and-drop subtree reordering, bulk selection/Trash/restore, minimal title/status/timestamp cards, live search with collapsed ancestor reveal, and cross-tab sync.
- **Portable Backups & Offline PWA** — Export/import versioned JSON backups, Markdown ZIP archives (with `assets/` images), and standalone `.md` files with Terminote front matter.

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Esc` / `i` | Enter Normal mode / Enter Insert mode (focus editor) |
| `/` or `Ctrl+K` | Focus global note & folder search |
| `Shift+F` / `h` `l` | Cycle or move focus between panes |
| `\|` or `\` / `-` | Split focused pane right / down |
| `z` / `q` / `w` / `=` | Zoom pane / close pane / pane actions menu / reset layout |
| `[` `]` or `Shift+←/→` | Shrink / grow focused pane |
| `<` `>` / `{` `}` / drag label | Swap/move focused pane left/right · up/down |
| `Shift+P` / `Shift+O` | Open `[palette]` theme & radius picker / `[font]` picker |
| `Shift+W` / `Shift+I` / `Shift+Y` | Open `[workspace]` / `[io]` import-export / `[sync]` agent bridge |
| `Shift+V` / `Shift+E` | Present current note / Present folder notes as slides |
| `Shift+N` / `Shift+D` | Create new note / Create new folder |
| `Shift+L` / `Shift+B` | Switch to List view / Kanban Board view |
| `Shift+C` or `x` | Toggle bulk note selection |
| `Shift+S` | Focus note status stepper (`←` / `→` to change) |
| `Shift+R` / `Shift+H` or `?` | Toggle release notes / Open keyboard shortcuts help |

## Quick Start

### Prerequisites

- **Node.js 22+** and **npm**

### Run Locally

```bash
git clone https://github.com/syntaxboybe/terminote.git
cd terminote
npm ci
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`).

### Build & Preview Production

```bash
npm run build
npm run preview
```

## Sync & AI Agent Integration (MCP)

Terminote supports a **Hybrid Local Markdown Vault** (`~/terminote-vault/`) so AI agents (**Antigravity**, **Claude Code**, **OpenAI Codex CLI**) can read, search, create, update, append, organize, and soft-trash notes directly — **no repo clone required** (Node.js 20+).

Open Terminote and press `Shift+Y` (or click `[sync]`):

### Option 1 — Local Folder Vault (Chromium · zero daemon)
1. Click `[connect folder]` and select `~/terminote-vault/`.
2. Terminote reads and writes real folder-mirrored `.md` files directly (auto-syncs every 2s and on tab focus).

### Option 2 — Localhost Live Bridge (Chromium + Firefox · instant SSE)
1. Start the zero-dependency localhost bridge in any terminal:
   ```bash
   npx -y terminote-mcp bridge --vault ~/terminote-vault
   ```
2. Copy the printed pairing token into `[sync]` (`Shift+Y`) -> `[connect bridge]`.
3. Every agent write pushes live to Terminote over Server-Sent Events (`127.0.0.1`-only, 32-byte `0600` pairing token, strict CORS allowlist).

### Connect Your AI Agent (10 MCP Tools)

- **Antigravity** (`~/.gemini/config/mcp_config.json`):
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
- **Claude Code:**
  ```bash
  claude mcp add terminote -- npx -y terminote-mcp --vault ~/terminote-vault
  ```
- **OpenAI Codex CLI:**
  ```bash
  codex mcp add terminote -- npx -y terminote-mcp --vault ~/terminote-vault
  ```

> Use the same `--vault` path across Terminote and your agent config. Agents can only **soft-delete** notes into `.trash/` (never permanently delete).

## Storage, Backups & Offline PWA

- **Local-only persistence:** Notes, folders, theme, pane layout, and font preferences live in `localStorage`. Attached images live in `IndexedDB` (`terminote-media`). There is no cloud synchronization; export backups regularly via `[io]` (`Shift+I`).
- **Offline PWA:** After the first successful online load, the service worker caches the app shell for offline startup. Updates wait until existing tabs close so in-progress edits are never interrupted.
- **Trash retention:** Trashed notes remain recoverable until permanently deleted or emptied via `[empty trash]` (`Shift+E`), and are preserved in JSON backups and cross-tab sync.
- **Markdown export/import format:**
  - Single-note `[export markdown]` embeds attached images inline as self-contained raster data URLs.
  - `[export markdown zip]` mirrors folder structure (`folder/subfolder/title.md`) and bundles referenced images in `assets/`.
  - `[import markdown files]` accepts `.md` and `.zip` files and preserves Terminote JSON-encoded front matter:

```markdown
---
terminote: 1
id: "note-id"
title: "Note title"
folder: "Projects/Research"
tags: ["work"]
status: "active"
createdAt: 1700000000000
updatedAt: 1700000000000
---

# Note title

Markdown body
```

## Testing & CI

```bash
npm run version:check   # Verify CHANGELOG.md version matches package.json & README.md
npm run lint            # Run Oxlint
npm test                # Run Vitest unit, component, and axe-core accessibility tests
npm run build           # TypeScript check (tsc -b) + Vite production build
npm run test:e2e        # Run Playwright Chromium end-to-end tests
```

> Install Playwright Chromium once before running browser tests: `npx playwright install chromium`

GitHub Actions automatically runs version sync verification, unit/component tests, lint, production build, and Playwright E2E tests on every push to `main` and every pull request. Production deployments to GitHub Pages run from `main`.

## Project Structure

```text
terminote/
├── src/
│   ├── App.tsx                  # Workspace shell, panes, keyboard navigation, menus
│   ├── EditorPane.tsx           # Isolated Markdown editor, search overlay, images, tables
│   ├── markdown.tsx             # Safe Markdown preview renderer (images + dynamic tables)
│   ├── markdownTables.ts        # ASCII/Unicode/GFM/HTML/TSV table parser & formatter
│   ├── noteImages.ts            # Image MIME/size validation & Markdown/ZIP rewrites
│   ├── imageStore.ts            # IndexedDB media store with in-memory fallback
│   ├── folders.ts               # Immutable folder tree normalization & subtree ops
│   ├── paneTree.ts              # Recursive binary split-pane tree operations
│   ├── fonts.ts                 # Monospace font presets & preference persistence
│   ├── backup.ts / sync.ts      # Backup validation & cross-tab concurrent note merge
│   ├── markdownFiles.ts         # Front-matter serialization & safe archive paths
│   ├── Changelog.tsx            # In-app release notes view
│   └── *.test.ts(x)             # Unit, component, and axe-core accessibility tests
├── mcp/                         # Zero-dependency vault engine, stdio MCP server & SSE bridge
├── packages/terminote-mcp/      # Publishable `terminote-mcp` npm CLI package (npx)
├── e2e/                         # Playwright end-to-end browser tests
├── scripts/sync-version.mjs     # Syncs latest CHANGELOG.md release into manifests
├── docs/superpowers/            # Feature design specs and implementation plans
└── public/                      # PWA manifest, icons, and logo assets
```

## Contributing

Contributions are welcome — bug reports, feature suggestions, documentation improvements, tests, and pull requests!

Please read **[CONTRIBUTING.md](CONTRIBUTING.md)** for setup instructions, UI/architecture conventions, testing guidelines, and pull request expectations.

- Report a bug or request a feature: [GitHub Issues](https://github.com/syntaxboybe/terminote/issues)
- Browse release history: [CHANGELOG.md](CHANGELOG.md)

## License

Terminote is open-source software licensed under the [MIT License](LICENSE).
