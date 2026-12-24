# Dynamic Tables Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Support ASCII grid (`+---+`), Unicode box-drawing (`┌───┐`/`╔═══╗`/`╭───╮`), GFM pipe (`|---|`), and pasted HTML/TSV tables in Terminote with smart alignment on paste, non-breaking horizontal scroll in Edit mode, and responsive dynamically-styled HTML tables in Preview mode.

**Architecture:** Build a pure, dependency-free table parser/formatter/clipboard converter (`src/markdownTables.ts`), upgrade `src/markdown.tsx` to a block-aware loop rendering semantic `<table>` blocks with per-table dynamic style controls (`grid`/`box`/`minimal`/`striped`) + `[copy]`, and wire auto-nowrap (`[wrap]`/`[nowrap]` toggle), smart table paste, and theme-reactive table CSS into `src/EditorPane.tsx` and `src/App.css`.

**Tech Stack:** React 19, TypeScript 7, Vite 8, Vitest 5, Testing Library, axe-core, oxlint.

## Global Constraints

- Preserve leading tree/outline indentation inside table cells (e.g., `    ├── Balance Sheet`) in both Edit re-alignment and Preview rendering (`white-space: pre`).
- Escape all untrusted HTML in table cells (no raw script/HTML injection); parse clipboard HTML via inert `DOMParser` text extraction only.
- Plain bracketed toolbar labels (`[wrap]`/`[nowrap]`, `[grid]`/`[box]`/`[minimal]`/`[striped]`, `[copy]`), no icon glyphs, placed outside `.action-menu`.
- All 4 dynamic styles use existing CSS theme tokens so all 5 themes adapt automatically.

---

### Task 1: Pure Table Engine (`src/markdownTables.ts`)

**Files:**
- Create: `src/markdownTables.ts`
- Test: `src/markdownTables.test.ts`

- [ ] **Step 1:** Write failing unit tests in `src/markdownTables.test.ts` covering ASCII grid (exact tree-node example), Unicode box, GFM pipe + alignments, `hasMarkdownTable`, indentation preservation, uneven table re-alignment, HTML `<table>` paste conversion (including `colspan` & `<script>` stripping), TSV paste conversion, and non-table text returning `null`.
- [ ] **Step 2:** Run `./node_modules/.bin/vitest run src/markdownTables.test.ts` (verify RED).
- [ ] **Step 3:** Implement `src/markdownTables.ts`.
- [ ] **Step 4:** Run `./node_modules/.bin/vitest run src/markdownTables.test.ts` (verify GREEN).

---

### Task 2: Block-Aware Markdown Preview (`src/markdown.tsx`)

**Files:**
- Modify: `src/markdown.tsx`
- Test: `src/markdown.test.tsx`

- [ ] **Step 1:** Add failing tests in `src/markdown.test.tsx` for ASCII grid, Unicode box, and GFM tables rendering semantic `<table>`, default style classes (`md-table-grid`, `md-table-box`, `md-table-minimal`), dynamic style override, preserved tree indentation, and HTML/script escaping inside cells.
- [ ] **Step 2:** Run `./node_modules/.bin/vitest run src/markdown.test.tsx` (verify RED).
- [ ] **Step 3:** Upgrade `src/markdown.tsx` to block loop calling `parseTableAt`, rendering `.md-table-block` with style switcher bar (`[grid]`/`[box]`/`[minimal]`/`[striped]` + `[copy]`) and `.md-table-wrap > table.md-table`.
- [ ] **Step 4:** Run `./node_modules/.bin/vitest run src/markdown.test.tsx` (verify GREEN).

---

### Task 3: Editor Auto-Nowrap, Smart Paste, Dynamic Style Switcher & Styles (`src/EditorPane.tsx`, `src/App.css`)

**Files:**
- Modify: `src/EditorPane.tsx`, `src/App.css`
- Create: `src/EditorPane.tables.test.tsx`
- Modify: `src/App.accessibility.test.tsx`

- [ ] **Step 1:** Write failing tests in `src/EditorPane.tables.test.tsx` (pasting ASCII grid & HTML `<table>` adapts and auto-enables `.no-wrap`, `[nowrap]`/`[wrap]` toggle, Preview dynamic style switcher + `[copy]`, `axe-core` audit in Edit & Preview) and update `src/App.accessibility.test.tsx` for `[wrap]` button.
- [ ] **Step 2:** Run `./node_modules/.bin/vitest run src/EditorPane.tables.test.tsx src/App.accessibility.test.tsx` (verify RED).
- [ ] **Step 3:** Implement auto-nowrap, `[wrap]`/`[nowrap]` toggle, smart table paste, per-table style state & copy in `src/EditorPane.tsx` and 4 theme-reactive table styles + `.no-wrap` CSS in `src/App.css`.
- [ ] **Step 4:** Run full verification (`oxlint`, `vitest run src`, `tsc -b`, `vite build`).
- [ ] **Step 5:** Commit implementation cleanly.
