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
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/license-MIT-5b9b5d.svg" alt="MIT License" />
    </a>
  </p>

  <p>
    <a href="https://syntaxboybe.github.io/terminote/"><strong>Launch Live App</strong></a>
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

**Current beta:** `0.1.0-beta.4` · [Live App](https://syntaxboybe.github.io/terminote/) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md)

Terminote runs completely in your browser with zero accounts, zero servers, and zero tracking. Notes live in `localStorage`, attached images live in `IndexedDB`, and the app shell installs as an offline-ready PWA.

## Features

- **Recursive Split Panes** — Tile Folders, Note List, and multiple independent Note Editors side-by-side or stacked (`[workspace]` / `Shift+W`, right-click pane menu, zoom, swap, drag/keyboard dividers).
- **Keyboard-First Terminal UX** — Vim-inspired Normal & Insert modes, highlighted `Shift+<letter>` mnemonics on actions, arrow/`j`/`k` tree & menu navigation, and uniform bracketed text controls across all themes.
- **Themes & Typography** — 5 built-in themes (`Terminal`, `Catppuccin Mocha`, `Catppuccin Latte`, `Rosé Pine Dark`, `Rosé Pine Dawn`) plus a `[font]` (`Shift+O`) picker defaulting to **JetBrainsMono Nerd Font** with 7 local monospace presets and custom font family input.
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
| `z` / `q` / `=` | Zoom pane / close pane / reset layout |
| `[` `]` or `Shift+←/→` | Shrink / grow focused pane |
| `Shift+P` / `Shift+O` | Open `[palette]` theme picker / `[font]` picker |
| `Shift+W` / `Shift+I` | Open `[workspace]` pane menu / `[io]` import & export menu |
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
