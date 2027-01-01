# Mobile In-App Update Confirmation — Design Spec

**Date:** 2027-01-01  
**Target Version:** `0.1.0-beta.8`+  
**Repository:** `syntaxboybe/terminote`

## 1. Goal & Scope

Prompt mobile users (both inside the offline-first Android APK and on Mobile Web/PWA) with an explicit in-app confirmation modal whenever a new Terminote release or publish build is available, allowing them to tap `[update now]` or defer with `[later]` while keeping all local notes intact.

### In Scope
1. **Build Fingerprint (`__APP_BUILD_ID__` + `public/apk-release.json`):**
   - `vite.config.ts` defines `__APP_BUILD_ID__` (from `TERMINOTE_BUILD_ID` env or generated build timestamp).
   - `scripts/build-apk.mjs` generates a fresh `buildId` (`YYYYMMDD-HHMMSS`), passes it to Vite via `TERMINOTE_BUILD_ID` so the APK embeds that exact `APP_BUILD_ID`, and writes the matching `buildId` into `public/apk-release.json`.
   - `src/version.ts` exports `APP_BUILD_ID`.
2. **Mobile Update Checker (`src/mobileUpdate.ts`):**
   - `isNewerApkRelease(currentVersion, currentBuildId, remote)`: detects updates whenever `remote.version !== currentVersion` OR `(remote.buildId && currentBuildId && remote.buildId !== currentBuildId)`.
   - `checkForApkUpdate(options)`: fetches cache-busted `https://syntaxboybe.github.io/terminote/apk-release.json?t=<now>`, validates `apkUrl` against trusted origins (`https://syntaxboybe.github.io/terminote/` or `https://github.com/syntaxboybe/terminote/`), and returns structured update info or `null` (silent no-op when offline or up to date).
   - Session dismiss helper (`isUpdateDismissed` / `dismissUpdateKey`) using `sessionStorage` so tapping `[later]` suppresses the modal for the current session without hiding the persistent `[update]` badge.
3. **Unified Mobile Update UI (`src/MobileWorkspace.tsx`, `src/mobile.css`, `src/App.tsx`):**
   - On **Mobile Web / PWA (`!isAndroidApp()`, `<= 900px`)**: `App.tsx` disables silent idle auto-apply on mobile so waiting Service Worker updates surface the explicit confirmation dialog inside `MobileWorkspace`. Tapping `[update now]` invokes `updateMonitorRef.current?.applyUpdate()`.
   - On **Android APK (`isAndroidApp()`)**: `App.tsx` polls `checkForApkUpdate` on mount, `visibilitychange` (resume), `online`, and every 5 minutes. When a newer build is detected, `MobileWorkspace` displays the update confirmation dialog.
   - **Update Confirmation Dialog (`role="dialog"`, `aria-modal="true"`):**
     - Flat, shadowless Terminote dialog matching active theme & `var(--radius)`.
     - Displays `UPDATE AVAILABLE`, target version (`vX.Y.Z`), reassuring copy (`Your local notes stay safe on this device.`), live download/install status (`Downloading update…`, permission prompt guidance, or browser fallback link on error), `[later]`, and `[update now]` (`>= 44px` tap targets).
   - **Persistent Re-entry & Manual Check:**
     - Compact `[update]` button in mobile topbar whenever an update is available (even after tapping `[later]`).
     - `[check for updates]` / `[update available]` item inside the mobile `[settings]` bottom sheet showing live feedback (`Up to date`, `Checking…`, or opening the update confirmation dialog).
4. **Native Android In-App APK Downloader & Installer (`android/`):**
   - `AndroidManifest.xml`: adds `<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />` and `<provider android:name=".ApkUpdateProvider" android:authorities="com.syntaxboybe.terminote.apkprovider" android:exported="false" android:grantUriPermissions="true" />`.
   - `ApkUpdateProvider.java`: tiny zero-dependency `ContentProvider` serving ONLY `getCacheDir()/updates/terminote-update.apk` (strict path check, read-only `ParcelFileDescriptor`, MIME `application/vnd.android.package-archive`) so APK stays `< 250 KB` with zero AndroidX dependencies.
   - `MainActivity.java`: adds `@JavascriptInterface installApkUpdate(String apkUrl, String expectedSha256)` on `TerminoteNativeBridge`:
     - Enforces strict URL allowlist (`https://syntaxboybe.github.io/terminote/` or `https://github.com/syntaxboybe/terminote/`).
     - Downloads APK on a background thread into `getCacheDir()/updates/terminote-update.apk` (max 25 MB safety cap).
     - Verifies SHA-256 checksum when `expectedSha256` is non-empty; aborts and reports error on mismatch.
     - Checks `getPackageManager().canRequestPackageInstalls()` on API 26+: if disabled, opens `Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES` for `package:com.syntaxboybe.terminote` and reports `'permission'` status; if enabled, fires `Intent.ACTION_VIEW` with `content://com.syntaxboybe.terminote.apkprovider/terminote-update.apk` (`FLAG_GRANT_READ_URI_PERMISSION | FLAG_ACTIVITY_NEW_TASK`) to open Android's native **Update app** sheet.
     - Reports live states (`'downloading' | 'installing' | 'permission' | 'error'`) back to JS via `window.__terminoteUpdateStatus?.(state, detail)`.
   - `src/nativeBridge.ts`: wraps `window.TerminoteNative?.installApkUpdate(apkUrl, sha256)` and `subscribeNativeUpdateStatus(cb)` with clean browser fallback (`window.open(downloadUrl, '_blank', 'noopener,noreferrer')`).

### Out of Scope
- Silent background APK installation without user confirmation (Android OS requires user consent on non-system apps).
- Play Store in-app updates SDK.

---

## 2. Error Handling & Edge Cases

- **Offline launch/resume:** `checkForApkUpdate` catches network failures silently and does not show error popups (manual `[check for updates]` shows `"Offline — couldn't check for updates."`).
- **Untrusted URL in remote manifest:** Rejected by both JS (`mobileUpdate.ts`) and native Java (`MainActivity.java`) strict HTTPS prefix allowlist.
- **SHA-256 mismatch during native download:** Partial/corrupted file is deleted immediately and UI reports an error with an `[open download page]` fallback button.
- **Android "Install unknown apps" permission not granted yet:** Opens Android's per-app toggle directly and tells the user to return and tap `[update now]` again.
- **Android hardware Back while update dialog is open:** Closes update dialog cleanly instead of exiting the app.

---

## 3. Testing & Verification Plan

1. **Unit Tests (`vitest`):**
   - `src/mobileUpdate.test.ts`: version bump detection, same-version `buildId` bump detection, up-to-date no-op, untrusted URL rejection, offline error handling, and session dismiss helpers.
   - `src/MobileWorkspace.test.tsx`: update confirmation modal display, `[later]` dismiss → persistent `[update]` topbar button → re-open modal, `[update now]` invokes callback, `[check for updates]` in settings, and `axe-core` 0 violations.
2. **Playwright E2E (`e2e/mobile.spec.ts`):**
   - Simulated update on mobile (`390×844`) shows confirmation modal, `[later]` leaves `[update]` topbar chip, tapping `[update]` reopens modal, zero horizontal overflow.
3. **Real Android APK Build & Verification:**
   - Run `node scripts/build-apk.mjs`, verify `ApkUpdateProvider` + `installApkUpdate` compile cleanly with R8, verify via `apksigner.jar`, and confirm APK stays `< 250 KB`.
4. **Full Regression Suite:**
   - `oxlint`, `tsc -b`, `vite build`, `vitest run src mcp`, `playwright test`.
