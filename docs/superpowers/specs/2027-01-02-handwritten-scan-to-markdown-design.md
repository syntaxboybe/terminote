# Handwritten Scan-to-Markdown (`[scan]`) — Design Spec

**Date:** 2027-01-02  
**Status:** Approved  
**Approach:** Hybrid OCR — Offline on-device OCR (Android ML Kit via Play Services / lazy Web Tesseract.js) + optional BYOK Vision AI (Gemini / OpenAI-compatible / Local Ollama) inside an editor `[scan]` review modal.

## Goal

Let users capture a photo of handwritten notes on paper, whiteboards, or notebooks using their phone camera (or pick/paste an image on desktop/mobile) and convert the handwriting into clean, editable GitHub-Flavored Markdown inserted directly into the active Terminote note—with optional attachment of the original photo.

## Non-Goals

- No Terminote cloud server, accounts, or hosted proxy.
- No bundling multi-megabyte offline OCR weights into the APK or Vite JS bundle.
- Never include OCR API keys in exported workspace backups (`terminote-workspace.json`).

## Architecture

### 1. Pure OCR-to-Markdown Formatter (`src/ocrMarkdown.ts`)

Converts structured OCR text blocks/lines (from Android ML Kit or Tesseract.js) or raw Vision AI responses into clean Markdown:

- `OcrLine`: `{ readonly text: string; readonly height?: number }`
- `OcrBlock`: `{ readonly lines: readonly OcrLine[] }`
- `formatOcrBlocksToMarkdown(blocks: readonly OcrBlock[]): string`:
  - Computes median line height across non-empty lines to detect headings (single-line block with height >= 1.38x median → `# ` or `## `).
  - Normalizes handwritten bullet markers (`•`, `◦`, `▪`, `–`, `—`, `*`, `-`) into `- item`.
  - Normalizes numbered lists (`1)`, `1.`, `2 -`) into `1. item`.
  - Normalizes checkbox marks (`☐`, `[ ]`, `()` / `o ` at start of task line → `- [ ] item`; `☑`, `✓`, `✔`, `[x]`, `[X]` → `- [x] item`).
  - Merges wrapped prose lines within the same paragraph block cleanly while preserving explicit list/heading line breaks.
- `cleanVisionAiMarkdown(raw: string): string`:
  - Strips accidental outer ```` ```markdown ... ``` ```` code fence wrappers and trims leading/trailing blank lines while preserving internal fenced code blocks and tables.

### 2. Hybrid OCR Engine & Config (`src/scanOcr.ts`)

- **Local-only config (`terminote.ocr-config.v1` in `localStorage`, excluded from workspace backup):**
  - `OcrProvider = 'gemini' | 'openai' | 'ollama'`
  - `OcrEngineMode = 'offline' | 'ai'`
  - `OcrConfig`: `{ readonly preferredEngine: OcrEngineMode; readonly provider: OcrProvider; readonly apiKey: string; readonly model: string; readonly endpoint: string }`
  - Defaults:
    - `gemini`: model `gemini-2.5-flash`
    - `openai`: endpoint `https://api.openai.com/v1/chat/completions`, model `gpt-4o-mini`
    - `ollama`: endpoint `http://localhost:11434/api/chat`, model `llama3.2-vision`
  - Endpoint validation: `http://` or `https://` only.
- **Image preparation (`prepareScanImage`):**
  - Client-side canvas helper supporting `rotateQuarterTurns` (`0 | 1 | 2 | 3`), `enhance` (high-contrast grayscale thresholding for faint pencil/ink on paper), and downscaling to max `1600px` JPEG (`quality: 0.86`).
- **Offline engine (`runOfflineOcr`):**
  - **Android APK:** calls `recognizeNativeImageText(base64Jpeg)` via `window.TerminoteNative.recognizeImageText` (asynchronous callback via `window.__terminoteOcrResult`), powered by unbundled `com.google.android.gms:play-services-mlkit-text-recognition:19.0.1` on-device → `formatOcrBlocksToMarkdown(blocks)`.
  - **Web / Desktop:** lazy-loads `tesseract.js` from jsDelivr CDN on first offline scan (0 bytes in bundle/APK) → `formatOcrBlocksToMarkdown(blocks)`.
- **Vision AI engine (`runVisionAiOcr`):**
  - Direct HTTPS `fetch` (with 45s timeout) to Gemini `generateContent`, OpenAI-compatible `chat/completions` (`image_url`), or Ollama `/api/chat` (`images: [base64]`).
  - Strict system prompt requesting faithful transcription into GFM Markdown (`#`, `-`, `- [ ]`, `- [x]`, `| tables |`, fenced code) with no commentary.
  - Passes output through `cleanVisionAiMarkdown()`.

### 3. Native Android Camera & ML Kit Bridge (`MainActivity.java`, `ApkUpdateProvider.java`, `android/app/build.gradle`, `src/nativeBridge.ts`)

- `android/app/build.gradle`: add `implementation 'com.google.android.gms:play-services-mlkit-text-recognition:19.0.1'` (thin Play Services client; R8 shrinks unused classes so APK stays ~0.6 MB).
- `ApkUpdateProvider.java`: allow read/write URI `content://com.syntaxboybe.terminote.apkprovider/terminote-scan.jpg` (`image/jpeg`) in app cache for native camera output.
- `MainActivity.java`:
  - `captureCameraPhoto()`: opens `MediaStore.ACTION_IMAGE_CAPTURE` with `EXTRA_OUTPUT = ApkUpdateProvider.getScanPhotoUri()`, grants read/write URI permission, reads & downscales captured photo to `<= 1600px` JPEG on background thread, deletes temp file, and invokes `window.__terminoteCameraResult(ok, dataUrlOrError)`.
  - `recognizeImageText(String base64Jpeg)`: decodes `Bitmap` on background thread, runs `TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS).process(InputImage.fromBitmap(bitmap, 0))`, serializes blocks/lines with bounding-box heights as JSON, and invokes `window.__terminoteOcrResult(ok, payloadOrError)`.
- `src/nativeBridge.ts`:
  - `canCaptureNativeCamera()`, `captureNativeCameraPhoto(): Promise<string>`
  - `canRecognizeNativeText()`, `recognizeNativeImageText(base64Jpeg: string): Promise<OcrBlock[]>`
  - Always invoke methods on `window.TerminoteNative` receiver directly (GinJavaBridge safe).

### 4. Editor Integration & Review Modal (`src/ScanModal.tsx`, `src/App.tsx`, `src/EditorPane.tsx`, `src/MobileEditorView.tsx`)

- Add `[scan]` button to desktop `EditorPane` toolbar (`[find] [wrap] [image] [draw] [scan] [present] [menu]`) and mobile `MobileEditorView` toolbar (`[wrap] [image] [draw] [scan]`).
- `ScanModal` (flat shadowless terminal modal adapting to all 7 themes & mobile screens):
  - **Capture bar:** `[take photo]` (native Android camera or `<input capture="environment">`), `[choose photo]`, plus drag-drop & paste (`Ctrl+V`).
  - **Preview & prep:** image thumbnail with `[rotate 90°]`, `[enhance]` toggle, engine tabs (`[offline]` / `[vision ai]`), `[ai settings]` collapsible panel, and `[extract markdown]` CTA with live progress/error message.
  - **Review & insert:** `[edit]` / `[preview]` tabs for the extracted Markdown (using `renderMarkdown`), `[ ] also attach original photo` checkbox, `[cancel]` and `[insert markdown]` buttons.
  - On `[insert markdown]`: if `attachPhoto` is checked, stores the compressed photo via `onAddImages([file])` and appends `![scan](terminote-img://<id>)`; inserts Markdown cleanly at the editor's saved cursor position.

## Verification & Testing Plan

- `src/ocrMarkdown.test.ts`: headings, bullets, numbered lists, checkboxes, paragraph wrapping, Vision AI code-fence stripping.
- `src/scanOcr.test.ts`: config load/save/validation, Gemini/OpenAI/Ollama request building & parsing, offline Android ML Kit dispatch, error handling, and `nativeBridge` GinJavaBridge receiver tests.
- `src/ScanModal.test.tsx`: photo upload, rotate/enhance controls, offline & Vision AI extraction mocks, editable Markdown + preview toggle, `[insert markdown]` with and without photo attachment, and `axe-core` 0 violations.
- Full verification: `oxlint`, `tsc -b`, `vite build`, `vitest run src mcp`, `playwright test`, and full Android Gradle `assembleRelease` + `apksigner.jar` verification (confirming APK size remains small).
