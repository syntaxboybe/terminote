# Note Images Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Support pasting, uploading, drag-and-dropping, previewing, copying, removing, and backing up images in Terminote notes using IndexedDB storage and clean `terminote-img://<id>` Markdown links.

**Architecture:** Separate pure validation/Markdown/rewrite logic (`src/noteImages.ts`) from IndexedDB/memory persistence (`src/imageStore.ts`), render Markdown images as safe React elements (`src/markdown.tsx`), expose upload/paste/drop/strip/copy UX in `src/EditorPane.tsx`, and wire shared image state, orphan pruning, and JSON/ZIP/Markdown backup integration in `src/App.tsx` and `src/backup.ts`.

**Tech Stack:** React 19, TypeScript 7, Vite 8, fflate, Vitest 5, Testing Library, axe-core, oxlint.

## Global Constraints

- Allowed MIME types: `image/png`, `image/jpeg`, `image/webp`, `image/gif`, `image/avif` (reject `image/svg+xml`).
- Maximum image size: `10 MB` (`10 * 1024 * 1024` bytes).
- Local image scheme: `terminote-img://<id>`.
- Never render `<img>` via `dangerouslySetInnerHTML`; always use React elements with `referrerPolicy="no-referrer"` and `loading="lazy"`.
- Toolbar button uses plain bracketed label `[image]` with no icon glyphs, placed next to `[find]` and `[menu]` (not inside `.action-menu`).

---

### Task 1: Pure Image Helpers (`src/noteImages.ts`)

**Files:**
- Create: `src/noteImages.ts`
- Test: `src/noteImages.test.ts`

- [ ] **Step 1:** Write failing unit tests in `src/noteImages.test.ts` covering MIME allowlist, SVG rejection, 10 MB limit, `isSafeImageSrc`, `sanitizeImageAlt`, `formatImageMarkdown`, `insertImageMarkdown`, `extractImageRefs`, `collectReferencedImageIds`, `removeImageRef`, `rewriteImagesForInlineMarkdown`, `rewriteImagesForZip`, `extractInlineDataImages`, and `rewriteZipAssetLinks`.
- [ ] **Step 2:** Run `./node_modules/.bin/vitest run src/noteImages.test.ts` (verify RED).
- [ ] **Step 3:** Implement `src/noteImages.ts`.
- [ ] **Step 4:** Run `./node_modules/.bin/vitest run src/noteImages.test.ts` (verify GREEN).

---

### Task 2: Local Media Store (`src/imageStore.ts`)

**Files:**
- Create: `src/imageStore.ts`
- Test: `src/imageStore.test.ts`

- [ ] **Step 1:** Write failing unit tests in `src/imageStore.test.ts` covering `putImage`, `putImages`, `getImage`, `getImages`, `listAllImages`, `deleteImage`, `pruneUnusedImages`, `clearImages`, and `fileToStoredImage` (valid + rejected SVG/oversized files).
- [ ] **Step 2:** Run `./node_modules/.bin/vitest run src/imageStore.test.ts` (verify RED).
- [ ] **Step 3:** Implement `src/imageStore.ts` with IndexedDB (`terminote-media` / `images`) + automatic in-memory fallback.
- [ ] **Step 4:** Run `./node_modules/.bin/vitest run src/imageStore.test.ts` (verify GREEN).

---

### Task 3: Backup Schema & Markdown Rendering (`src/backup.ts`, `src/markdown.tsx`)

**Files:**
- Modify: `src/backup.ts`, `src/markdown.tsx`
- Test: `src/backup.test.ts`, `src/markdown.test.tsx`

- [ ] **Step 1:** Add failing tests to `src/backup.test.ts` (v1 backups with valid `images`, rejecting SVG/invalid `images`, backward compatibility without `images`) and `src/markdown.test.tsx` (rendering `terminote-img://` & `https://` images with `[copy]`, missing placeholder, blocking `javascript:` / `data:image/svg+xml`).
- [ ] **Step 2:** Run `./node_modules/.bin/vitest run src/backup.test.ts src/markdown.test.tsx` (verify RED).
- [ ] **Step 3:** Implement `images` validation in `src/backup.ts` and safe React image rendering in `src/markdown.tsx`.
- [ ] **Step 4:** Run `./node_modules/.bin/vitest run src/backup.test.ts src/markdown.test.tsx` (verify GREEN).

---

### Task 4: Editor UX, Copy-Out, App State, Export/Import & Styles

**Files:**
- Modify: `src/EditorPane.tsx`, `src/App.tsx`, `src/App.css`
- Create: `src/EditorPane.images.test.tsx`
- Modify: `src/App.accessibility.test.tsx`

- [ ] **Step 1:** Write failing tests in `src/EditorPane.images.test.tsx` (upload via `[image]`, paste image vs text, drag-drop image + SVG rejection notice, thumbnail strip `[copy]`/`[remove]`, Preview `[copy]`) and update `src/App.accessibility.test.tsx` (`[image]` plain bracketed button + `axe-core` audit with attached images in Edit and Preview).
- [ ] **Step 2:** Run `./node_modules/.bin/vitest run src/EditorPane.images.test.tsx src/App.accessibility.test.tsx` (verify RED).
- [ ] **Step 3:** Implement `EditorPane.tsx` upload/paste/drop/strip/copy UI, `App.tsx` image cache/pruning/JSON+ZIP+MD export & `.md`/`.zip` import, and `App.css` styles.
- [ ] **Step 4:** Run full verification (`oxlint`, `vitest run src`, `tsc -b`, `vite build`).
- [ ] **Step 5:** Commit implementation cleanly.
