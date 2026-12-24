# Terminote

**Current beta:** `0.1.0-beta.3` · [Changelog](CHANGELOG.md) · [GitHub](https://github.com/syntaxboybe/terminote)

## Open source & contributing

Terminote is open source and welcomes contributions — bug reports, feature ideas, docs, and pull requests are all open on [github.com/syntaxboybe/terminote](https://github.com/syntaxboybe/terminote).

1. Fork and clone `https://github.com/syntaxboybe/terminote.git`
2. Run `npm ci` and `npm run dev`
3. Before opening a PR, verify `npm run lint`, `npm test`, `npm run build`, and `npm run test:e2e`

## Install and offline use

Terminote can be installed as a standalone web app on browsers that support PWA installation. After the first successful online load and service-worker installation, the app shell is cached for offline startup. Updates wait for existing tabs to close; the app does not force a reload, so pending edits are not interrupted. Offline availability depends on a successful first install and browser storage policy.

Notes live only in this browser's local storage. There is no cloud synchronization and local storage is not a guaranteed backup; export JSON backups regularly and store them separately.

## Tests and CI

- `npm test` — deterministic unit and component tests (Vitest + jsdom).
- `npm run test:e2e` — browser tests (Playwright Chromium); builds and serves production app first. Install browser once with `npx playwright install chromium`.
- `npm run lint` — Oxlint.
- `npm run build` — TypeScript check and production build.

GitHub Actions runs build, lint, unit/component tests, and browser tests on pull requests and pushes to `main`; it never deploys from the CI workflow. Lint errors fail the job; warnings are reported but non-fatal. Current known warnings are React `set-state-in-effect` findings around persistence/content synchronization and missing dependencies in long-lived event-handler effects. They remain visible for follow-up cleanup.

## Markdown preview

Terminote preview supports headings (`#` through `###`), unordered list items (`- `), blockquotes (`> `), paragraphs, line breaks, and inline bold (`**text**`), italic (`*text*`), and code (`` `text` ``). Raw HTML is displayed as text; it is not rendered as markup.

## Trash retention

Deleted notes stay in Trash until manually restored or permanently deleted. Trash contents remain part of Terminote JSON backups and cross-tab synchronization; there is no automatic expiration.

## Markdown files

Export one note from its editor actions, or export all active notes as a ZIP. ZIP paths mirror folder paths (`folder/subfolder/title.md`); unsafe filename characters are replaced with `_`, Unicode is retained, and same-folder name collisions receive ` (2)`, ` (3)`, etc. Import accepts one or more `.md` files. Notes with Terminote front matter retain ID when unique, title, folder, tags, status, and timestamps; colliding IDs are regenerated. Plain Markdown uses its first `# heading` as title, or the filename if no H1 exists; imported notes go to the currently selected existing folder, otherwise Inbox.

Terminote Markdown front matter uses YAML-like delimiters with JSON-encoded values (safe to parse without a YAML dependency):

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

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
