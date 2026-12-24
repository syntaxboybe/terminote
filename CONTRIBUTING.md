# Contributing to Terminote

Thank you for your interest in contributing to **Terminote**! Whether you are fixing a typo, reporting a bug, improving accessibility, or proposing a new feature, your help is welcome.

## Ways to Contribute

- **Report bugs:** Open an [issue](https://github.com/syntaxboybe/terminote/issues) with steps to reproduce, browser/OS details, and a screenshot if visual.
- **Propose features:** Open an issue describing the workflow you want to solve before investing in a large PR so we can align on design and scope.
- **Submit pull requests:** Bug fixes, accessibility improvements, tests, docs, and approved features are all welcome.

## Local Development Setup

### Prerequisites

- **Node.js 22+** and **npm**

### Setup

1. Fork the repository on GitHub and clone your fork:
   ```bash
   git clone https://github.com/<your-username>/terminote.git
   cd terminote
   ```
2. Install dependencies:
   ```bash
   npm ci
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
4. (Optional, for E2E tests) Install Playwright Chromium once:
   ```bash
   npx playwright install chromium
   ```

## Design & Coding Conventions

Terminote follows a deliberate terminal aesthetic and local-first architecture. Please keep these conventions in mind:

- **Bracketed plain-text UI:** Action buttons and menu items use uniform plain bracketed text labels (e.g. `[new]`, `[edit]`, `[preview]`, `[image]`, `[wrap]`) rather than icon glyphs.
- **Keyboard-first & accessible:**
  - New dialogs, menus, and controls should support full keyboard navigation (`Tab`, arrows, `Enter`, `Escape`) and restore focus when dismissed.
  - Keep `axe-core` accessibility audits passing with zero violations across all interactive states.
- **Local-first & offline-safe:**
  - Do not introduce remote webfonts, external CDN dependencies, or telemetry.
  - Keep `localStorage` lean; store binary/media data in `IndexedDB` (`src/imageStore.ts`).
- **Security & immutability:**
  - Escape all untrusted HTML in Markdown preview (`src/markdown.tsx`); never render raw HTML or `image/svg+xml` uploads as active markup.
  - Extract pure, immutable logic into focused helper modules (`src/*.ts`) with unit tests rather than bloating `src/App.tsx`.
- **Theme consistency:** Style new UI using existing CSS custom properties (`--panel`, `--panel-2`, `--line`, `--line-bright`, `--green`, `--green-dim`, `--text`, `--muted`, `--amber`, `--red`) so all 5 themes stay cohesive.

## Testing & Verification Checklist

Write tests alongside your changes (TDD is strongly encouraged). Before opening a pull request, run the full verification suite:

```bash
npm run version:check   # Ensures version sync with CHANGELOG.md
npm run lint            # Zero Oxlint errors (avoid introducing new warnings)
npm test                # All Vitest unit, component, and axe-core tests pass
npm run build           # TypeScript type-check + Vite production build
npm run test:e2e        # All Playwright Chromium E2E tests pass
```

## Commit & Pull Request Guidelines

- Use clear [Conventional Commits](https://www.conventionalcommits.org/) subjects:
  - `feat:` new user-facing capability
  - `fix:` bug fix
  - `docs:` documentation updates
  - `test:` test additions or updates
  - `refactor:` code cleanup without behavior change
  - `chore:` tooling, CI, or release maintenance
- Keep PRs focused on one topic with a clear description of **what** changed, **why**, and **how it was verified** (include before/after screenshots for UI changes).
- Do not bump the app version in feature/fix PRs — release versions are synced from `CHANGELOG.md` during release commits (`npm run version:sync`).

## Need Help?

Open a question or draft PR on [github.com/syntaxboybe/terminote/issues](https://github.com/syntaxboybe/terminote/issues) — happy to help you get started!
