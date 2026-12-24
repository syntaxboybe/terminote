# Note Images (Paste, Upload, Copy, Export) Design

**Date:** 2026-12-24
**Status:** Draft for review

## Goal

Enable users to attach, view, copy, remove, and back up images inside Terminote notes via clipboard paste, file upload, and drag-and-drop, while keeping `localStorage` small and Markdown text clean and editable.

## Scope

### In Scope
- IndexedDB-backed local image store (`src/imageStore.ts`) with automatic in-memory fallback when `indexedDB` is unavailable.
- Pure image validation, Markdown syntax parsing/insertion/removal, and export/import rewrite helpers (`src/noteImages.ts`).
- Editor image ingestion (`src/EditorPane.tsx`):
  - Toolbar `[image]` button next to `[find]` and `[menu]` triggering a hidden file picker.
  - Clipboard paste (`Ctrl+V`) of image files directly into the note body `<textarea>`.
  - Drag-and-drop of image files onto the editor pane (without interfering with internal note/folder drags).
- Rendering & Copy-Out:
  - Preview mode (`src/markdown.tsx`): renders `![alt](terminote-img://<id>)`, external `https://`/`http://`, and safe raster `data:image/...` URLs as React `<figure className="md-image">` elements with a `[copy]` button (never `dangerouslySetInnerHTML` for images).
  - Edit mode (`src/EditorPane.tsx`): compact `.note-images-strip` thumbnail strip below the `<textarea>` whenever a note references images, with `[copy]` and `[remove]` buttons per image.
  - Copy image out to clipboard via `navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])` (converting JPEG/WebP/GIF/AVIF to PNG via canvas when needed), with inline status feedback.
- Backup & Export (`src/backup.ts`, `src/markdownFiles.ts`, `src/App.tsx`):
  - JSON backup (`Backup` v1) gains optional `images?: Record<string, StoredImage>`, validated and restored on import (backward-compatible with older backups).
  - Markdown ZIP export (`[export markdown zip]`) bundles referenced images under `assets/<id>.<ext>` and rewrites note image links to relative `assets/` paths; `[import markdown files]` accepts `.md` and `.zip`, restoring `assets/` and inline raster data URLs into `imageStore`.
  - Single-note `[export markdown]` inlines `terminote-img://<id>` as `data:<mime>;base64,...` so standalone `.md` exports remain self-contained.
- Orphan image cleanup when removing an image, permanently deleting notes, or emptying Trash.
- Unit, component, and accessibility test coverage (`axe-core` clean).

### Out of Scope
- SVG uploads or rendering (`image/svg+xml` rejected for XSS safety).
- In-app image cropping, resizing, or annotation tools.
- Remote image proxying/caching (external `http(s)` URLs load directly in browser with `referrerPolicy="no-referrer"`).

## Architecture

### 1. Media Validation & Markdown Helpers (`src/noteImages.ts`)

Pure, immutable functions with zero React or DOM dependencies:

```ts
export const IMAGE_SCHEME = 'terminote-img://'
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024 // 10 MB

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
] as const

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number]

export type StoredImage = {
  id: string
  name: string
  mimeType: AllowedImageMimeType
  dataUrl: string
  size: number
  createdAt: number
}

export type MarkdownImageRef = {
  raw: string
  alt: string
  src: string
  imageId: string | null // set when src starts with terminote-img://
  start: number
  end: number
}
```

#### Security & Validation Rules
- `isAllowedImageMimeType(mime: string): mime is AllowedImageMimeType`: allows only `image/png`, `image/jpeg`, `image/webp`, `image/gif`, `image/avif`. Rejects `image/svg+xml` and all non-image types.
- `validateImageFile(file: Pick<File, 'type' | 'size' | 'name'>)`:
  - Checks MIME allowlist (`Unsupported image type. Use PNG, JPEG, WebP, GIF, or AVIF.`).
  - Checks `size > 0 && size <= MAX_IMAGE_BYTES` (`Image exceeds 10 MB limit.`).
- `isSafeImageSrc(src: string): boolean`:
  - Allows `terminote-img://<safe-id>` (`^[a-zA-Z0-9_-]+$`), `https://...`, `http://...`, and raster base64 data URLs matching `^data:image/(png|jpeg|webp|gif|avif);base64,[A-Za-z0-9+/=]+$`.
  - Rejects `javascript:`, `data:text/html`, `data:image/svg+xml`, relative traversal, and blank strings.
- `sanitizeImageAlt(name: string): string`: strips file extension and Markdown brackets/newlines (`[`, `]`, `\r`, `\n`), collapsing whitespace, defaulting to `'image'`.

#### Markdown Parsing & Rewriting
- `formatImageMarkdown(alt: string, imageId: string): string` → `![${sanitizeImageAlt(alt)}](terminote-img://${imageId})`.
- `insertImageMarkdown(body: string, selectionStart: number, selectionEnd: number, markdownSnippet: string)`: inserts snippet cleanly on its own line(s) at cursor/selection and returns `{ body, cursor }`.
- `extractImageRefs(body: string): MarkdownImageRef[]`: scans `![alt](src)` matches whose `src` passes `isSafeImageSrc`.
- `collectReferencedImageIds(notes: Pick<Note, 'body'>[]): Set<string>`: collects all unique `terminote-img://` IDs across notes.
- `removeImageRef(body: string, ref: Pick<MarkdownImageRef, 'start' | 'end'>): string`: removes the exact match (and collapses an extra blank line left behind) immutably.
- `rewriteImagesForInlineMarkdown(body: string, images: Record<string, StoredImage>): string`: replaces `terminote-img://<id>` with `images[id].dataUrl` when present.
- `rewriteImagesForZip(body: string, folderDepth: number, images: Record<string, StoredImage>): { body: string; assets: Array<{ path: string; bytes: Uint8Array }> }`:
  - Computes relative prefix (`'../'.repeat(folderDepth)` so `Inbox/Note.md` at depth 1 points to `../assets/<id>.<ext>`).
  - Decodes `dataUrl` base64 payload to `Uint8Array` and returns asset entries under `assets/<id>.<ext>`.
- `extractInlineDataImages(body: string, createId: () => string, now?: number): { body: string; images: StoredImage[] }`:
  - Finds safe raster `data:image/...;base64,...` Markdown images in imported `.md` files, converts them into `StoredImage` records, and rewrites the Markdown links to `terminote-img://<id>`.
- `rewriteZipAssetLinks(body: string, notePath: string, assetFiles: Map<string, Uint8Array>, createId: () => string, now?: number): { body: string; images: StoredImage[] }`:
  - Resolves relative Markdown image paths (e.g., `../assets/img-1.png`) against `notePath` inside an imported `.zip`, validates extension/size, encodes to `StoredImage`, and rewrites links to `terminote-img://<id>`.

### 2. Local Media Store (`src/imageStore.ts`)

- IndexedDB database `terminote-media` (version `1`), object store `images` with `keyPath: 'id'`.
- Automatic in-memory `Map<string, StoredImage>` fallback when `typeof indexedDB === 'undefined'` or opening IndexedDB fails (e.g., jsdom tests or strict private browsing).
- Exported async API:
  - `putImage(image: StoredImage): Promise<void>`
  - `putImages(images: StoredImage[]): Promise<void>`
  - `getImage(id: string): Promise<StoredImage | undefined>`
  - `getImages(ids: string[]): Promise<Record<string, StoredImage>>`
  - `listAllImages(): Promise<StoredImage[]>`
  - `deleteImage(id: string): Promise<void>`
  - `pruneUnusedImages(referencedIds: Set<string>): Promise<void>`
  - `clearImages(): Promise<void>`
- Helper `fileToStoredImage(file: File, id?: string, now?: number): Promise<StoredImage>`: validates via `validateImageFile`, reads via `FileReader.readAsDataURL`, and returns a `StoredImage`.

### 3. Markdown Rendering (`src/markdown.tsx`)

- Signature update (backward-compatible):
  ```ts
  export type RenderMarkdownOptions = {
    images?: Record<string, StoredImage>
    onCopyImage?: (src: string, alt: string, imageId: string | null) => void
    copiedImageKey?: string | null
  }
  export function renderMarkdown(body: string, options?: RenderMarkdownOptions): ReactNode[]
  ```
- Line-level standalone image lines (`^\s*!\[([^\]]*)\]\(([^)\s]+)\)\s*$`) render as a React `<figure className="md-image">` (never injected via `dangerouslySetInnerHTML`):
  - If `src` starts with `terminote-img://`, resolves `dataUrl` from `options.images[id]`. If missing/loading, renders a clean fallback `<span className="md-image-missing">[image unavailable: {alt}]</span>`.
  - If `src` fails `isSafeImageSrc`, renders escaped plain text (never an `<img>`).
  - Otherwise renders `<img src={resolvedSrc} alt={alt} loading="lazy" referrerPolicy="no-referrer" />` and `<figcaption>` with alt text + `[copy]` button (showing `[copied]` while `copiedImageKey === key`).
- Inline images inside text lines are also rendered safely as React nodes without raw HTML injection.

### 4. Editor Pane UX (`src/EditorPane.tsx`, `src/App.css`)

- **New props on `EditorPane`**:
  - `images: Record<string, StoredImage>` (resolved image records cached in `App` state so all open panes share them cleanly)
  - `onAddImages: (files: File[]) => Promise<{ added: StoredImage[]; errors: string[] }>`
  - `onRemoveImageFromNote: (noteId: string, ref: MarkdownImageRef) => void`
- **Toolbar `[image]` button**:
  - Placed next to `[find]` and `[menu]` in `.editor-menu-wrap` (not inside `.action-menu`, keeping the 5-button editor action menu unchanged).
  - Plain bracketed text `[image]`, `aria-label="Insert image"`, `data-tooltip="Insert image"`.
  - Triggers hidden `<input type="file" aria-label="Upload image files" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" multiple />`.
- **Paste handler (`onPaste` on `<textarea>`)**:
  - Extracts files from `event.clipboardData?.items` (and `event.clipboardData?.files` fallback) matching `file.type.startsWith('image/')`.
  - If image files are present: calls `event.preventDefault()`, invokes `onAddImages(files)`, inserts returned `terminote-img://<id>` Markdown at current `selectionStart`/`selectionEnd`, and moves cursor after inserted text.
  - If no image files are present: leaves native text paste untouched.
- **Drag-and-drop (`onDragOver`, `onDragLeave`, `onDrop` on `.body-editor-wrap` / editor)**:
  - Activates `.image-drop-active` highlight only when `event.dataTransfer.types.includes('Files')` (ignores internal note/folder drags).
  - On drop, filters dropped files; if valid images are present, prevents default, calls `onAddImages`, and inserts Markdown syntax at cursor/end.
- **Inline status feedback (`imageNotice`)**:
  - Displayed briefly inside the editor header/footer region with `role="status"` when an upload fails validation, clipboard copy succeeds/fails, etc.
- **Edit mode thumbnail strip (`.note-images-strip`)**:
  - Rendered below `.body-editor-wrap` when `!showPreview` and `extractImageRefs(note.body).length > 0`.
  - Each card shows a compact thumbnail (`<img>` or `[missing]` placeholder), truncated alt label, `[copy]` button (`aria-label="Copy image {alt}"`), and `[remove]` button (`aria-label="Remove image {alt}"`).
  - Clicking `[remove]` calls `onRemoveImageFromNote(note.id, ref)` which strips the Markdown reference from `note.body` and prunes the image from `imageStore` if no other note references it.
- **Copy image out (`copyImageToClipboard` helper in `src/noteImages.ts` / `EditorPane.tsx`)**:
  - Converts `dataUrl` (or fetched `http(s)` image blob) into a `image/png` `Blob` (directly if already `image/png`, or via offscreen `<canvas>` conversion for JPEG/WebP/GIF/AVIF).
  - Calls `navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])`.
  - On success: flips button label to `[copied]` for 1.8s.
  - On failure (unsupported ClipboardItem or cross-origin tainted canvas): shows clear inline status message (e.g., `Could not copy image to clipboard.`).

### 5. Backup, Export & Lifecycle (`src/backup.ts`, `src/App.tsx`)

- **`Backup` type (`src/backup.ts`)**:
  ```ts
  export type Backup = {
    version: 1
    exportedAt?: string
    notes: Note[]
    folders: string[]
    images?: Record<string, StoredImage>
  }
  ```
- `validateBackup`:
  - If `backup.images` is `undefined`, returns `images: {}` (100% backward-compatible with existing backups).
  - If present, validates that it is a plain object whose entries each have matching `id`, string `name`, allowed `mimeType`, safe raster `dataUrl`, numeric `size`, and numeric `createdAt`.
- **JSON Export (`exportNotes`)**: includes all `images` referenced by `notes`.
- **JSON Import (`importNotes`)**: persists validated `images` into `imageStore` and merges them into React `images` state (and prunes unused images on `replace` mode).
- **Markdown ZIP Export (`exportMarkdownZip`)**:
  - Rewrites each active note's `terminote-img://<id>` links to relative `assets/<id>.<ext>` paths based on folder depth and writes image bytes into `files['assets/<id>.<ext>']`.
- **Markdown Import (`importMarkdownFiles`)**:
  - Accepts `.md` and `.zip` (`accept=".md,.zip,text/markdown,text/plain,application/zip"`).
  - For `.md`: extracts any embedded raster `data:image/...` links via `extractInlineDataImages`, stores them in `imageStore`, and imports the rewritten note.
  - For `.zip`: unzips with `fflate`'s `unzipSync`, collects binary image files, imports every `.md` entry, rewrites relative asset paths via `rewriteZipAssetLinks`, stores extracted images in `imageStore`, and adds the notes.
- **Single-note Markdown Export (`exportMarkdownNote`)**:
  - Calls `rewriteImagesForInlineMarkdown(note.body, images)` before `noteToMarkdown(...)` so the exported `.md` file embeds its images as self-contained data URLs.
- **Orphan Pruning**:
  - Triggered after removing an image from a note, permanently deleting note(s), or emptying Trash: computes `collectReferencedImageIds(nextNotes)` and calls `pruneUnusedImages(referenced)` + updates React `images` map.

## Error Handling

- Unsupported file type (e.g., `.svg`, `.pdf`, `.exe`) → rejected before storage; user sees clear `role="status"` message in editor.
- File over 10 MB → rejected with size-limit message.
- Missing image ID (e.g., user typed a nonexistent `terminote-img://missing` or imported raw `.md` without assets) → renders `[image unavailable: ...]` placeholder instead of broken image icon or crash.
- IndexedDB unavailable / quota error → falls back to in-memory map cleanly without crashing notes autosave.
- Clipboard API missing or blocked by browser/CORS → catches error and displays non-blocking inline notice.

## Testing Plan

### Unit Tests
- `src/noteImages.test.ts`: MIME allowlist, SVG rejection, 10 MB cap, safe URL filtering, alt sanitization, Markdown insert/extract/remove, inline data-URL rewrite & extraction, ZIP relative path rewrite & import resolution.
- `src/imageStore.test.ts`: put/get/list/delete/prune/clear round-trip via in-memory fallback.
- `src/backup.test.ts`: v1 backup validation with valid `images`, invalid `images` (bad MIME, SVG, mismatched ID), and legacy backups omitting `images`.
- `src/markdown.test.tsx`: renders `terminote-img://` and `https://` images as `<figure>`/`<img>` with `[copy]`, shows unavailable placeholder for missing IDs, blocks `javascript:` and `data:image/svg+xml`.

### Component & Accessibility Tests
- `src/EditorPane.images.test.tsx`:
  - Upload via `[image]` file input inserts Markdown syntax and renders thumbnail strip.
  - Paste image into `<textarea>` inserts Markdown syntax; pasting plain text leaves native behavior untouched.
  - Drag-and-drop image file onto editor inserts Markdown syntax; rejecting invalid SVG shows status message.
  - Clicking `[remove]` on thumbnail removes Markdown tag from `note.body`.
  - Clicking `[copy]` in Edit thumbnail strip and Preview calls clipboard write and updates button label to `[copied]`.
- `src/App.accessibility.test.tsx`:
  - `[image]` button uses plain bracketed text with no icon glyphs.
  - `axe-core` reports zero violations with attached images visible in both Edit strip and Preview mode.
