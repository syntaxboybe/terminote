# Handwritten Scan-to-Markdown (`[scan]`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `[scan]` camera/photo-to-Markdown workflow in desktop and mobile editors with hybrid OCR (offline Android ML Kit / lazy Web Tesseract.js + optional BYOK Gemini/OpenAI/Ollama Vision AI) and an editable Markdown review modal.

**Architecture:** Build pure Markdown formatting in `src/ocrMarkdown.ts`, hybrid OCR engine dispatch & config persistence in `src/scanOcr.ts`, native Android camera capture + unbundled Play Services ML Kit text recognition in `MainActivity.java`/`ApkUpdateProvider.java`/`src/nativeBridge.ts`, and a flat shadowless `src/ScanModal.tsx` wired into `EditorPane.tsx`, `MobileEditorView.tsx`, and `App.tsx`.

**Tech Stack:** TypeScript, React 19, Vite 8, Vitest + Testing Library + axe-core, Playwright, Android SDK 36 + Gradle 8.11 + Google Play Services ML Kit Text Recognition (`19.0.1`).

## Global Constraints

- Never run `npm`; use direct local binaries (`./node_modules/.bin/oxlint`, `./node_modules/.bin/tsc`, `./node_modules/.bin/vite`, `./node_modules/.bin/vitest`, `XDG_CONFIG_HOME=/tmp XDG_CACHE_HOME=/tmp ./node_modules/.bin/playwright test`).
- Zero new npm runtime dependencies; keep JS bundle and Android APK lean.
- Never include `terminote.ocr-config.v1` API keys in exported workspace backups.
- Flat terminal aesthetic: zero box-shadows, dynamic theme tokens across all 7 palettes.
- Always invoke `window.TerminoteNative` methods on the bridge object receiver directly (GinJavaBridge safe).

---

### Task 1: Pure OCR-to-Markdown Formatter (`src/ocrMarkdown.ts`)

**Files:**
- Create: `src/ocrMarkdown.ts`
- Create: `src/ocrMarkdown.test.ts`

**Interfaces:**
- Produces:
  - `OcrLine`, `OcrBlock`
  - `formatOcrBlocksToMarkdown(blocks: readonly OcrBlock[]): string`
  - `cleanVisionAiMarkdown(raw: string): string`

- [ ] **Step 1: Write failing tests in `src/ocrMarkdown.test.ts`** covering heading detection by line height, bullet/numbered/checkbox normalization, paragraph line joining, and Vision AI markdown fence stripping.
- [ ] **Step 2: Run `./node_modules/.bin/vitest run src/ocrMarkdown.test.ts` (verify RED).**
- [ ] **Step 3: Implement `src/ocrMarkdown.ts` with immutable pure functions.**
- [ ] **Step 4: Run `./node_modules/.bin/vitest run src/ocrMarkdown.test.ts` (verify GREEN).**

---

### Task 2: Native Bridge Extensions (`src/nativeBridge.ts`) & Hybrid OCR Engine (`src/scanOcr.ts`)

**Files:**
- Modify: `src/nativeBridge.ts`
- Modify: `src/nativeBridge.test.ts`
- Create: `src/scanOcr.ts`
- Create: `src/scanOcr.test.ts`

**Interfaces:**
- Consumes: `OcrBlock`, `formatOcrBlocksToMarkdown`, `cleanVisionAiMarkdown` from `./ocrMarkdown`.
- Produces:
  - In `src/nativeBridge.ts`: `canCaptureNativeCamera()`, `captureNativeCameraPhoto()`, `canRecognizeNativeText()`, `recognizeNativeImageText(base64Jpeg)`.
  - In `src/scanOcr.ts`: `OCR_CONFIG_KEY`, `OcrConfig`, `OcrEngineMode`, `OcrProvider`, `DEFAULT_OCR_CONFIG`, `loadOcrConfig()`, `saveOcrConfig()`, `isVisionAiConfigured()`, `isValidOcrEndpoint()`, `prepareScanImage()`, `runVisionAiOcr()`, `runOfflineOcr()`, `runScanOcr()`.

- [ ] **Step 1: Write failing tests in `src/nativeBridge.test.ts` and `src/scanOcr.test.ts`** covering GinJavaBridge receiver binding for `captureCameraPhoto` and `recognizeImageText`, config persistence/validation, Gemini/OpenAI/Ollama request building & response parsing, and offline ML Kit dispatch.
- [ ] **Step 2: Run `./node_modules/.bin/vitest run src/nativeBridge.test.ts src/scanOcr.test.ts` (verify RED).**
- [ ] **Step 3: Implement native bridge helpers in `src/nativeBridge.ts` and hybrid OCR engine in `src/scanOcr.ts`.**
- [ ] **Step 4: Run `./node_modules/.bin/vitest run src/nativeBridge.test.ts src/scanOcr.test.ts` (verify GREEN).**

---

### Task 3: Android Native Camera & Play Services ML Kit (`android/`)

**Files:**
- Modify: `android/app/build.gradle`
- Modify: `android/app/src/main/java/com/syntaxboybe/terminote/ApkUpdateProvider.java`
- Modify: `android/app/src/main/java/com/syntaxboybe/terminote/MainActivity.java`

**Interfaces:**
- Produces:
  - `@JavascriptInterface captureCameraPhoto()` → invokes `window.__terminoteCameraResult(ok, dataUrlOrError)`
  - `@JavascriptInterface recognizeImageText(base64Jpeg)` → invokes `window.__terminoteOcrResult(ok, jsonOrError)`

- [ ] **Step 1: Add unbundled `com.google.android.gms:play-services-mlkit-text-recognition:19.0.1` to `android/app/build.gradle`.**
- [ ] **Step 2: Extend `ApkUpdateProvider.java` to support writable cache URI `terminote-scan.jpg` (`image/jpeg`).**
- [ ] **Step 3: Implement `captureCameraPhoto` (with `REQ_CAMERA_CAPTURE`, downscaling `<= 1600px`, temp cleanup) and `recognizeImageText` (ML Kit `TextRecognition` JSON serializer) in `MainActivity.java`.**
- [ ] **Step 4: Compile Android Java via `(cd android && ./gradlew :app:compileReleaseJavaWithJavac)` to verify clean build.**

---

### Task 4: Scan Review Modal (`src/ScanModal.tsx`) & Editor Wiring (`EditorPane.tsx`, `MobileEditorView.tsx`, `App.tsx`, CSS)

**Files:**
- Create: `src/ScanModal.tsx`
- Create: `src/ScanModal.test.tsx`
- Modify: `src/EditorPane.tsx`
- Modify: `src/MobileEditorView.tsx`
- Modify: `src/App.tsx`
- Modify: `src/App.css`
- Modify: `src/mobile.css`

**Interfaces:**
- Consumes: `runScanOcr`, `prepareScanImage`, `loadOcrConfig`, `saveOcrConfig`, `isVisionAiConfigured` from `./scanOcr`; `canCaptureNativeCamera`, `captureNativeCameraPhoto` from `./nativeBridge`; `renderMarkdown` from `./markdown`.
- Produces: `ScanModal` dialog triggered by `[scan]` in desktop `EditorPane` and mobile `MobileEditorView`, inserting extracted Markdown (and optional photo attachment) into the active note at cursor position.

- [ ] **Step 1: Write failing component & accessibility tests in `src/ScanModal.test.tsx`** covering photo upload, rotate/enhance buttons, offline & Vision AI extraction, editable Markdown + preview tab, `[insert markdown]` with and without `[also attach photo]`, and `axe-core` 0 violations.
- [ ] **Step 2: Run `./node_modules/.bin/vitest run src/ScanModal.test.tsx` (verify RED).**
- [ ] **Step 3: Implement `src/ScanModal.tsx`, add flat terminal styles in `src/App.css` / `src/mobile.css`, and wire `[scan]` in `EditorPane.tsx`, `MobileEditorView.tsx`, and `App.tsx`.**
- [ ] **Step 4: Run `./node_modules/.bin/vitest run src/ScanModal.test.tsx` (verify GREEN).**

---

### Task 5: Full Verification & Android APK Build Check

**Files:**
- Verify all unit tests, Playwright E2E, lint, typecheck, build, and Android APK size/signature.

- [ ] **Step 1: Run full web + E2E suite:**
  ```bash
  ./node_modules/.bin/oxlint \
    && ./node_modules/.bin/tsc -b \
    && ./node_modules/.bin/vite build \
    && ./node_modules/.bin/vitest run src mcp \
    && XDG_CONFIG_HOME=/tmp XDG_CACHE_HOME=/tmp ./node_modules/.bin/playwright test
  ```
- [ ] **Step 2: Build Android APK via `node scripts/build-apk.mjs` and verify signature + final APK size.**
