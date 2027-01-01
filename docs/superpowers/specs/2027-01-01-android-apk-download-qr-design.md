# Android Offline APK & QR Download Page — Design Spec

**Date:** 2027-01-01  
**Target Version:** `0.1.0-beta.8`+  
**Repository:** `syntaxboybe/terminote`  
**Live Download URL:** `https://syntaxboybe.github.io/terminote/download.html`

## 1. Goal & Scope

Deliver an installable, offline-first Android APK for Terminote (`com.syntaxboybe.terminote`) paired with a dedicated, shareable Mobile APK Download page featuring a zero-dependency scannable SVG QR code, automated CI/CD release publishing via GitHub Releases, and in-app discovery links.

### In Scope
1. **Minimal Native Android WebView Shell (`android/`):** Gradle project (Java 21, `minSdk 24` / Android 7.0+, `compileSdk`/`targetSdk 36`) bundling Terminote's static Vite production build (`dist/`) inside APK assets and serving it over `WebViewAssetLoader` (`https://appassets.androidplatform.net/assets/www/index.html`) for 100% offline operation.
2. **Native Android Integration (`MainActivity.java`):**
   - Hardware Back button integration with the web app (dispatches `Escape` / navigates web history before exiting the activity).
   - Native file chooser (`onShowFileChooser`) for image attachments and backup imports.
   - Native download/export bridge (`window.TerminoteNative.saveFile(filename, mimeType, base64)`) so Markdown and backup exports save cleanly into Android `Downloads` via `MediaStore`.
   - External links (`http://` / `https://` outside `appassets.androidplatform.net`) open in the system browser.
   - Status bar and navigation bar tint synced with the active Terminote theme (`window.TerminoteNative.setThemeColors(bgHex, isLight)`).
   - Launcher icons generated from `public/terminote-icon-512.png`.
3. **Dedicated APK Download Page (`download.html` + `src/DownloadPage.tsx` + `src/qr.ts`):**
   - Multi-page Vite entry served alongside `index.html` at `/download.html`.
   - Pure-SVG ISO/IEC 18004 QR Code encoder (`src/qr.ts`, zero npm runtime dependencies, zero third-party API calls) with a toggle between `[direct apk]` (`releases/latest/download/terminote-android.apk`) and `[download page]` (`download.html`).
   - Displays current version, Android 7.0+ compatibility badge, offline-first badge, file size, copyable SHA-256 checksum, primary `[download apk]` button, `[all releases]` link, `[open web app]` link, and a 3-step Android sideload install guide.
   - Hydrates live latest-release metadata (version, asset URL, byte size, SHA-256 digest) from the GitHub Releases API with graceful fallback to baked `public/apk-release.json`.
   - Respects persisted user theme, font, and corner radius (`localStorage`) in Terminote's flat, shadowless terminal aesthetic.
4. **In-App & Docs Entry Points:**
   - Desktop sidebar footer: `[android apk]` link next to `[releases]` and `[github]`.
   - Mobile `[settings]` bottom sheet: `[android apk]` link next to `[release notes]`.
   - `README.md`: Android APK download badge and link to `download.html`.
5. **Local Build Script & GitHub Actions Release Workflow:**
   - `scripts/build-apk.mjs`: builds Vite with relative base (`TERMINOTE_ANDROID=1`), syncs `dist/` to `android/app/src/main/assets/www/`, invokes Gradle `assembleRelease` (or signed fallback when keystore env vars are absent), verifies via `apksigner verify`, outputs `release/terminote-android.apk` + `release/SHA256SUMS.txt` (gitignored), and updates `public/apk-release.json`.
   - `.github/workflows/build-apk.yml`: builds signed `terminote-android.apk` and `terminote-v<version>.apk` + `SHA256SUMS.txt` on version tags (`v*`) or manual `workflow_dispatch`, attaching them to GitHub Releases.

### Out of Scope
- Google Play Store listing / AAB publishing (direct signed APK sideload via GitHub Releases is the distribution channel).
- iOS IPA / Xcode wrapper.
- Native Android widgets or background sync services (existing local-first storage + localhost bridge remain unchanged).

---

## 2. Architecture & Data Flow

### 2.1 Web Build for Android vs GitHub Pages
- `vite.config.ts` selects `base`:
  - `TERMINOTE_ANDROID=1` → `base = './'` (relative asset URLs so `WebViewAssetLoader` serves every JS/CSS/font/icon offline from `https://appassets.androidplatform.net/assets/www/`).
  - `GITHUB_ACTIONS=true` (non-Android) → `base = '/terminote/'`.
  - Local dev/preview → `base = '/'`.
- `vite.config.ts` `build.rollupOptions.input` declares two HTML entries:
  - `main: resolve('index.html')`
  - `download: resolve('download.html')`
- Service worker registration (`src/main.tsx`) skips registration when running inside Android WebView (`window.location.hostname === 'appassets.androidplatform.net'`), since assets are already bundled inside the APK.

### 2.2 Android Native WebView Shell (`android/`)
```
android/
├── build.gradle
├── settings.gradle
├── gradle.properties
├── gradlew / gradlew.bat / gradle/wrapper/*
└── app/
    ├── build.gradle
    ├── proguard-rules.pro
    └── src/main/
        ├── AndroidManifest.xml
        ├── java/com/syntaxboybe/terminote/MainActivity.java
        ├── res/
        │   ├── mipmap-*/ic_launcher.png (generated from public/terminote-icon-512.png)
        │   ├── values/strings.xml
        │   └── values/themes.xml
        └── assets/www/   (gitignored; populated by scripts/build-apk.mjs from dist/)
```

- **Origin & Storage:** `WebViewAssetLoader` mounts `AssetsPathHandler` at `/assets/`. `MainActivity` loads `https://appassets.androidplatform.net/assets/www/index.html`. This gives Terminote a real HTTPS origin so `localStorage`, `IndexedDB` (note images), `crypto.subtle`, and ES module scripts all operate identically to desktop browsers, completely offline.
- **Native Bridge (`TerminoteNative`):**
  - `saveFile(filename, mimeType, base64)`: decodes base64 bytes and saves via `MediaStore.Downloads` (API 29+) or app external Downloads directory (API 24–28), showing a brief Android Toast confirmation (`Saved <filename> to Downloads`).
  - `setThemeColors(bgHex, isLight)`: updates Android window status bar & navigation bar background color and light/dark icon appearance (`WindowInsetsControllerCompat`).
- **Web Bridge Helper (`src/nativeBridge.ts`):**
  - Safe optional wrapper around `window.TerminoteNative`.
  - Used by file download helpers (`downloadBlob` / Markdown & backup export) so downloads work seamlessly both in web browsers (`<a download>`) and inside the Android APK (`TerminoteNative.saveFile`).
  - Used by theme application so Android system bars match all 7 Terminote palettes live.
- **Hardware Back Navigation:**
  - `OnBackPressedCallback` evaluates a lightweight JS hook (`window.__terminoteHandleBack?.()`) that closes open modals/sheets, exits SlideDeck presentation, or navigates from fullscreen mobile editor back to the Notes list; if nothing handled it (already on top-level tab), calls `finish()`.

### 2.3 Signing Strategy
- Release signing reads `ANDROID_KEYSTORE_PATH` (or `ANDROID_KEYSTORE_BASE64` in CI), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
- When release keystore credentials are not supplied (e.g., local test builds or first CI run before configuring secrets), `android/app/build.gradle` signs the release build with the Android debug keystore (or generates an ephemeral signing keystore in `.android/debug.keystore`) so the output APK is always properly signed, verified by `apksigner verify`, and immediately installable on Android devices.

### 2.4 Pure-SVG QR Code Engine (`src/qr.ts`)
- Implements ISO/IEC 18004 QR Code (Byte mode, Error Correction Level M, Versions 1–10 covering up to 213 UTF-8 bytes — plenty for GitHub Release & GitHub Pages URLs).
- Architecture:
  1. GF(256) arithmetic (`0x11D` primitive polynomial) + Reed-Solomon generator/remainder polynomial division.
  2. Data codeword encoding (mode indicator `0100`, character count, UTF-8 byte stream, terminator, `0xEC`/`0x11` pad bytes, block interleaving per version/EC-M table).
  3. Matrix placement (finder patterns + separators, alignment patterns, timing patterns, dark module, data zigzag).
  4. All 8 ISO mask patterns evaluated with standard penalty rules (runs, 2×2 blocks, finder-like patterns, balance) to pick the optimal mask, followed by 15-bit BCH format info placement.
  5. Renders a crisp `<svg>` (or matrix data structure `boolean[][]`) with a 4-module white quiet zone and sharp `<rect>` modules.
- Zero external libraries or network calls.

### 2.5 Mobile APK Download Page (`download.html` + `src/DownloadPage.tsx`)
- Standalone React entry (`src/downloadMain.tsx`) loading `App.css`, `theme-overrides.css`, `mobile.css`, and `download.css`, applying saved theme, font, and corner radius from `localStorage`.
- Layout (responsive 2-column on desktop, stacked 1-column on mobile `<= 760px`, zero horizontal overflow):
  - Header bar: theme-aware Terminote SVG logo + `terminote` brand + `[open web app]` link.
  - Left column: Version & `Android 7.0+ · Offline-First` pills, headline (`Terminote for Android`), primary `[download apk]` CTA button, `[all releases]` link, SHA-256 verification bar with `[copy sha256]` button, and 3-step Android install guide.
  - Right column: High-contrast scannable QR code frame with mode toggle `[direct apk]` / `[this page]`, displaying the exact encoded URL below the QR code.
- Live release hydration:
  - Initializes immediately from `public/apk-release.json` (version, APK URL, release URL, size bytes, SHA-256).
  - Non-blocking `fetch('https://api.github.com/repos/syntaxboybe/terminote/releases/latest')` updates version, exact `.apk` download URL, size, and SHA-256 (if present in release body/asset metadata) without breaking offline rendering.

---

## 3. Error Handling & Edge Cases

- **Offline download page load:** GitHub API fetch fails silently and renders baked `public/apk-release.json` metadata with zero errors.
- **QR input too long (> 213 bytes):** `encodeQrMatrix` throws a descriptive error; `DownloadPage` falls back gracefully to encoding the shorter release page URL.
- **Android WebView export/download:** If `TerminoteNative.saveFile` throws (e.g., storage error), JS helper logs error and surfaces existing UI notice instead of crashing.
- **Android file picker cancelled:** `onShowFileChooser` always invokes `filePathCallback.onReceiveValue(null)` on cancellation so subsequent file picks never lock up.
- **Android APK build without keystore secrets:** Falls back to signed APK build with a clear console notice reminding maintainers how to configure permanent release signing secrets.

---

## 4. Testing & Verification Plan

1. **Unit Tests (`vitest`):**
   - `src/qr.test.ts`: validates version auto-selection, matrix dimensions (`21 + 4*(v-1)`), 7×7 finder patterns at all 3 corners, deterministic output, UTF-8 URL encoding, and valid `<svg>` output.
   - `src/DownloadPage.test.tsx`: validates version/metadata rendering, `[download apk]` href, `[direct apk]` vs `[this page]` QR mode switching, `[copy sha256]`, GitHub API hydration fallback, and `axe-core` 0 violations.
   - `src/nativeBridge.test.ts`: validates browser fallback vs `window.TerminoteNative` saveFile & theme color sync calls.
2. **Playwright E2E Tests (`e2e/download.spec.ts`):**
   - Loads `/download.html` on desktop (`1280×800`) and mobile (`390×844` & `360×800`).
   - Verifies `[download apk]` link, rendered QR `<svg>` with module `<rect>`s, toggle between QR targets, copy SHA-256, and `<= 1px` horizontal overflow.
3. **Real Android APK Build Verification:**
   - Run `node scripts/build-apk.mjs` locally with Java 21 + Android SDK 36.
   - Verify generated `release/terminote-android.apk` exists, is non-empty, passes `apksigner verify --verbose`, and contains bundled `assets/www/index.html`.
4. **Full Regression Suite:**
   - `oxlint`, `tsc -b`, `vite build`, `vitest run src mcp`, and `playwright test` all pass with zero errors.
