# Changelog

Notable changes to Terminote are documented here. Versions follow Semantic Versioning prerelease conventions.

## [0.1.0-beta.10] - 2027-01-02

January 2, 2027 public beta release introducing unified cross-device Import & Export with full folder support, full mobile touch drag & drop across notes, Kanban board, and folders, case-insensitive folder & note title duplication guards, global case- & accent-insensitive Search & Edit/Preview Find, GitHub Releases APK download tracking & stats, bundled offline & dynamic monospace fonts across web and mobile APK, focused TUI pane border & notched labels on mobile, Catppuccin Mocha default palette, clean extensionless `/download/` URL, and mobile/desktop UI & Android APK fixes.

### Added
- **Unified Cross-Device Import & Export (`src/workspaceTransfer.ts`, `src/ImportModal.tsx`):** replaced fragmented Markdown/JSON actions with single `[export all data]` and `[import data]` flows across web, mobile, and Android APK—exporting one `.zip` archive that is both a human-readable Markdown folder tree (with explicit empty folder directories and single-storage `assets/`) and a 100% lossless workspace snapshot (`terminote-workspace.json` preserving empty folders, nested subfolders, folder order, hidden folders, trashed notes, re-editable Sketchpad vectors, and theme/font/radius preferences), plus per-folder `[export folder]`, desktop `[import folder]`, and a flat in-app Import Modal (`[merge data]` / `[replace all]` with automatic safety backup).
- **Full Mobile Touch Drag & Drop (`src/mobileDrag.ts`, `moveFolderTree`):** added Pointer Events drag & drop across mobile Notes, Mobile Kanban Board, and Folders—supporting instant drag via `[::]` handles or 250ms long-press (with 8px scroll guard, haptic feedback, flat floating ghost, and edge auto-scroll), PINNED ↔ RECENT cross-section drag, live horizontal folder drop strip (`MOVE TO: [unfiled] [folder...]`), Board status-tab drops, and 3-zone folder reordering/nesting (plus dropping on `All notes` to promote subfolders to root).
- **Folder Name & Note Title Duplication Guards (`src/uniqueness.ts`):** added case-insensitive, whitespace-normalized per-parent folder uniqueness (live inline errors disabling duplicate Create/Rename submit and case-insensitive `renameFolderTree`/`moveFolderTree` collision checks while allowing casing-only self-renames) and per-folder active note title uniqueness (live non-blocking inline warning, 1-tap `[use "Title (2)"]` quick-fix, blur auto-dedupe, and automatic title deduplication on move-to-folder and Trash restore).
- **Global Case- & Accent-Insensitive Search & Edit/Preview Find (`src/search.ts`):** upgraded global search to Unicode `NFD` accent- & case-insensitive multi-word matching across `title`, `body`, `folder`, `tags`, and `status` aliases globally across all active folders with relevance ranking (`title` > `folder`/`tag`/`status` > `body`), added highlighted search hits to mobile note cards plus case-insensitive search bars to Mobile `[folders]` and `[tags]` tabs, and enabled case/accent-insensitive `[find]` in both Edit and Preview modes across desktop and mobile.
- **Mobile APK Download Tracking & Stats (`src/apkRelease.ts`, `src/DownloadPage.tsx`, `scripts/apk-stats.mjs`):** aggregates all-time and per-version Android APK download counts from GitHub Releases in one API call with `localStorage` offline/rate-limit fallback, displays live download badge + `[by version]` breakdown on `/download/`, counts GitHub Pages `[download apk]` clicks via a session-deduped `no-cors` `keepalive` beacon (without double-counting `[github mirror]`), prefers trusted GitHub Release `mirrorUrl` for native Android in-app updates, adds a live Shields.io download badge in `README.md`, and ships `node scripts/apk-stats.mjs` (`--json` supported) for terminal stats checks.
- **Bundled Offline & Dynamic Webfonts (`src/fonts.css`, `src/fonts.ts`):** bundled 5 compact open-source Latin `.woff2` monospace presets (~111 KB total: JetBrains Mono, IBM Plex Mono, Fira Code, Cascadia Code, Hack) with `@font-face` so switching fonts applies instantly and 100% offline on web, PWA, and Android APK, plus dynamic on-demand loading for `Iosevka` (jsDelivr) and custom Google Fonts, unified `--app-font-family` / `--font-mono` syncing across app, Sketchpad, and `/download/`, and full `code, pre, kbd, samp` inheritance.
- **Mobile Focused TUI Pane Frame & Labels (`src/MobileWorkspace.tsx`, `src/MobileEditorView.tsx`, `src/mobile.css`):** wrapped mobile screens and fullscreen editor in the signature desktop-style `1px solid var(--green-dim)` focused border frame with a notched top-left pane label (`[notes]`, `[board]`, `[folders]`, `[tags]`, `[trash]`, `[releases]`, `[editor]`, `[preview]`) adapting live across all 7 themes and custom corner radius.
- **Mobile SlideDeck `[rotate]` Orientation Toggle (`src/SlideDeck.tsx`, `src/nativeBridge.ts`, `MainActivity.java`):** replaced the redundant `[fullscreen]` control on mobile/Android APK presentation HUD with `[rotate]` to switch Portrait ↔ Landscape natively in Android APK (restoring auto-rotate on exit) with CSS rotated landscape fallback on mobile browsers.
- **Handwritten Scan-to-Markdown (`[scan]`, `src/ScanModal.tsx`, `src/scanOcr.ts`, `src/ocrMarkdown.ts`):** added camera/photo capture to Markdown inside desktop and mobile editors with `[rotate 90°]`, `[enhance]` high-contrast ink filter, hybrid OCR (100% offline Android Play Services ML Kit on-device + lazy browser `tesseract.js` fallback + optional BYOK Vision AI via Gemini, OpenAI-compatible, or Local Ollama stored locally only), editable Markdown & Preview review modal, and optional original photo attachment.

### Changed
- **Default Palette → Catppuccin Mocha:** switched fresh installs on web, `/download/`, PWA manifest, and Android launch splash/system bars to `catppuccin-mocha` (`#11111b`) while preserving existing saved theme preferences.
- **Mobile Navigation & Default Start Screen:** swapped bottom nav order to `[folders]` · `[notes]` · `[new]` · `[tags]` · `[trash]`, made mobile always start on `[folders]` on launch, and routed Android hardware Back from secondary tabs back to `[folders]`.
- **Clean Extensionless `/download/` URL (`download/index.html`, `public/download.html`):** moved the Android APK download page from `/download.html` to `/download/` across the app, QR codes, PWA offline fallback, and README, while keeping an automatic redirect at `/download.html` so existing bookmarks, QR codes, and older APKs never 404.
- **Cleaner Desktop `[folders]` Sidebar & Mobile Editor Toolbar:** removed the redundant `FOLDERS` section heading text (keeping `[unhide]` and `[dir]` right-aligned) and removed the duplicate `[draw]` button from the mobile bottom Markdown toolbar (keeping `[draw]` next to `[wrap]` and `[image]`).

### Fixed
- **Android APK In-App Updater, File Picker & Manifest Diagnostics:** fixed `window.TerminoteNative` receiver binding (`GinJavaBridge` `Illegal invocation`) for `installApkUpdate` and `saveFile`, added `ClipData` URI permission grant to Android package installer intent, fixed Android `onShowFileChooser` MIME filtering so `.zip`/`.json`/`.md` files stay selectable on Android/MIUI, and added 8s timeout, `raw.githubusercontent.com` mirror fallback, native `HttpURLConnection` manifest fetcher, and exact on-screen update diagnostics.
- **Keyboard Shortcuts Modal Viewport Overflow (`src/App.css`, `src/App.tsx`):** capped `.keybind-modal` to `calc(100dvh - 40px)` with pinned header & `[close]` footer and a keyboard-focusable scrollable `.keybind-list` so shortcuts and `[close]` are never cropped on shorter screens.

## [0.1.0-beta.8] - 2027-01-01

January 1, 2027 public beta release introducing a dedicated single-pane mobile shell (`<= 900px`) with thumb-zone bottom navigation, fullscreen mobile editor with Markdown quick-insert toolbar, interactive Preview checkboxes & code block `[copy]`, note pinning (`PINNED` section + frontmatter/MCP support), tabbed horizontal-peek mobile Kanban board, flat shadowless sheets, and zero-clone `npx -y terminote-mcp` agent sync.

### Added
- **Dedicated mobile workspace shell (`<= 900px`, `MobileWorkspace`):** replaces stacked mobile panes with single-pane master-detail navigation and a fixed 5-item bottom tab bar (`[notes]`, `[folders]`, `[new]`, `[tags]`, `[trash]` with `>= 44px` touch targets and `safe-area-inset-bottom`) while leaving the desktop (`> 900px`) split-pane workspace untouched.
- **Fullscreen mobile editor & Markdown quick-insert toolbar (`MobileEditorView`):** tapping a note opens a dedicated fullscreen view (`[← back]`, `[pin]`/`[unpin]`, `[present]`, `[more]`) with `[edit] | [preview]` tabs, auto-growing `16px` body textarea (eliminating 2-line mobile cropping), `interactive-widget=resizes-content`, and a sticky bottom Markdown bar (`[h2]`, `[bold]`, `[list]`, `[task]`, `[code]`, `[done]`).
- **Interactive Preview checkboxes & fenced code `[copy]`:** task list checkboxes in Markdown Preview now toggle `- [ ]` / `- [x]` directly in note content (with subtle checked strikethrough), and fenced code blocks include a header strip with language label and `[copy]` button on both mobile and desktop.
- **Note pinning (`pinned?: boolean`) & 1-line mobile card excerpts:** pin notes into a `PINNED` section above `RECENT` on mobile, with full persistence in `localStorage`, JSON backups, Markdown frontmatter, local folder sync, and MCP vault tools (`create_note` / `update_note`).
- **Tabbed mobile Kanban board & Tags tab (`MobileBoardView`):** horizontal-peek status columns (`[active]`, `[doing]`, `[done]`, `[archive]`) with touch-friendly `[→ next]` status moves, plus dedicated `Folders` (with desktop-style dashed SVG tree line connectors, folder icons, and sibling expand/collapse chevrons) and `Tags` tabs and a flat shadowless `[settings]` bottom sheet (`[sync & agent bridge]`, `[import & export]`, `[palette]`, `[font]`, `[show hidden]`, `[release notes]`).
- **Dynamic mobile-adaptive Markdown & SlideDeck presentation:** fluid `clamp()` typography for mobile Markdown preview and slides, wrapped long inline code/URLs, wrapping + touch-scrollable tables and code blocks with zero horizontal page overflow, touch-friendly `20×20px` task checkboxes (`40px` hit target), swipe-vs-scroll guard inside horizontally scrollable code/tables, `.mobile-shell` inerting while presenting, 2-column mobile slide overview grid, thumb-friendly portrait HUD (`42px` buttons), and compact single-row landscape phone HUD.
- **Offline-first Android APK & QR Code Download Page (`/download.html`):** added a lightweight native Android WebView shell (`android/`, `com.syntaxboybe.terminote`, Android 7.0+) bundling Terminote 100% offline with hardware Back navigation, native file picker, `MediaStore.Downloads` export bridge, live theme-synced system bars, automated GitHub Releases APK workflow (`.github/workflows/build-apk.yml`), and a dedicated `/download.html` page featuring a zero-dependency scannable SVG QR code (`[direct apk]` / `[download page]`), SHA-256 verification, and 3-step install guide linked from desktop sidebar, mobile `[settings]`, and `README.md`.
- **Built-in Editor Sketchpad (`[draw]`):** zero-dependency touch/stylus/mouse drawing & diagramming modal across desktop and mobile editors featuring `[pen]`, `[mark]` highlighter, `[line]`, `[arrow]`, `[rect]`, `[text]`, vector `[erase]`, live theme-aware color swatches, `S/M/L` stroke widths, `[undo]`/`[redo]`, dot `[grid]`, and `[bg]` modes—saving 2× PNGs with re-editable vector strokes inside `terminote-img://` (with `[edit]` buttons in Preview & attached-images strips, plus full JSON backup, SlideDeck, Markdown/ZIP export, and offline APK support).
- **In-app Mobile Update Confirmation (Android APK & Mobile PWA):** detects new version or build publishes automatically on launch, resume, reconnect, and manual `[check for updates]` in mobile `[settings]`, presenting a confirmation modal (`[later]` / `[update now]`) with a persistent `[update]` header chip; inside the Android APK, `[update now]` downloads the update from trusted HTTPS origins, verifies SHA-256, and launches Android's native in-place Update installer sheet directly via a zero-dependency `ApkUpdateProvider`.
- **Zero-clone `terminote-mcp` npm CLI (`packages/terminote-mcp`):** published zero-dependency `npx -y terminote-mcp` (MCP stdio server) and `npx -y terminote-mcp bridge` (localhost SSE bridge) with updated in-app `[sync]` helper snippets and README documentation.

### Changed
- **Flat shadowless UI across all 7 themes:** removed drop shadows globally from popup modals, action menus, theme & font pickers, floating tooltips, and mobile sheets/drawers while respecting dynamic `var(--radius)` (squared `0px` default).
- **Pane reordering shortcuts & drag-to-swap:** added Normal-mode `< / >` and `{ / }` directional pane swap shortcuts, `[move pane left]` / `[move pane right]` in `[workspace]`, and mouse drag-to-swap on pane frame labels (`[folders]`, `[notes]`, `[editor]`, `[preview]`) preserving pane widths.

### Fixed
- **Bridge sync loops & deleted-note resurrection:** persisted synced notes to `localStorage` immediately in `applySyncedState`, skipped no-op `.terminote-folders.json` rewrites & SSE self-echoes, advanced `updatedAt` on trash/restore/folder mutations, and tracked deleted folders across sync.

## [0.1.0-beta.7] - 2026-12-27

December 27 public beta release introducing a dynamic theme-aware brand logo & favicon, rich clipboard paste adaptation (checklists, nested lists, links, dividers) with enhanced Markdown Preview/Slides rendering, scrollable long slides in present view, and a comprehensive mobile responsiveness overhaul with Playwright mobile regression coverage.

### Added
- **Rich clipboard paste adaptation (`src/clipboardMarkdown.ts`):** pasting rich HTML or unicode plain text from Notion, Google Docs, web apps, or Notes automatically converts checkboxes (`<input type="checkbox">`, `[aria-checked]`, `✅`/`☑️`/`☐`), nested unordered/ordered lists (`•`/`<ul>`/`<ol>`), bold/italic/strikethrough, safe links (`http:`/`https:`/`mailto:`), headings, code blocks, and horizontal dividers (`<hr>`/`_____`) into clean, compact Markdown without excessive blank gaps.
- **Task checklists, nested lists, clickable links & dividers in Preview/Slides:** `renderMarkdown` now renders semantic `<ul>`/`<ol>` lists with nested indentation, terminal-styled task checkboxes (`- [x]` / `- [ ]`), `<hr class="md-hr">` rules, `~~strikethrough~~`, and safe clickable Markdown + bare `https://` links across both Preview and Slides.

### Changed
- **Dynamic theme-aware brand logo & favicon:** replaced the static PNG header logo with a crisp inline vector SVG using live theme CSS variables (`--green`, `--black`, `--green-dim`, `--radius`), and dynamically syncs the browser tab `<link rel="icon">` SVG and `<meta name="theme-color">` across Terminal, Catppuccin (Mocha & Latte), Rosé Pine (Dark & Dawn), Nord, and Dracula.
- **Mobile topbar, drawer & touch ergonomics:** refactored narrow mobile topbars (`<= 640px`) into a 2-row layout with a full-width search bar, hid desktop-only `[ctrl k]` / `[shift s]` hints on mobile, added `[reset layout]` and `[shortcuts]` controls plus a `[close]` button and tap-outside backdrop inside the slide-over navigation drawer, surfaced touch-visible folder `[menu]` actions, raised mobile tap targets to `>= 36px`, clamped topbar dropdown menus inside narrow viewports, adopted `viewport-fit=cover`, `100dvh`, and `env(safe-area-inset-*)`, and added Playwright mobile E2E tests (`390x844` & `360x800`).

### Fixed
- **Long slide scrolling & HUD clearance in Present view:** switched `.slide-deck-viewport` to column flex scrolling with bottom clearance above `.slide-hud`, reset scroll position on slide change, and made `ArrowDown`/`ArrowUp`/`j`/`k`/`PageDown`/`PageUp` scroll overflowing slide content before advancing or retreating slides (`←`/`→`/`h`/`l`/`Space` still switch slides immediately).
- **Overlapping stacked panes on mobile (`<= 900px`):** reset `.pane-frame > [data-pane]` and `.pane-branch` flex sizing on mobile so `[notes]`, `[editor]`, and multi-split editor panes stack vertically with zero overlap or horizontal overflow.
- **Mobile toolbar wrapping, iOS input zoom & touch overlays:** collapsed empty `.editor-search-wrap` spacing, stacked `.list-heading` cleanly on narrow viewports, set `16px` mobile input/textarea font sizing to prevent iOS Safari focus zoom, suppressed stuck hover tooltips on touch pointers, and synced `CustomCaret` on `window.visualViewport` resize/scroll.

## [0.1.0-beta.6] - 2026-12-26

December 26 public beta release adding Nord & Dracula color palettes, Zellij-style terminal prompt & blinking block cursor, per-editor `[x]` frame close buttons, 2D directional split-pane keyboard focus, and a Normal-mode `w` Pane Actions menu anchored at the bottom-right of the focused pane.

### Added
- **Nord & Dracula color palettes (`[palette]` / `Shift+P`):** added official Nord (`6`, Polar Night / Frost / Snow Storm / Aurora) and Dracula (`7`, Background / Purple / Green / Yellow / Red) themes alongside Terminal, Catppuccin, and Rosé Pine, bringing the total to 7 persisted themes with full keyboard shortcuts (`1`–`7`, arrows/`j`/`k`, `Enter`).
- **Terminal prompt & blinking block cursor:** replaced the default bar caret across text inputs and textareas with a blinking terminal block cursor (`█`) at the exact typing position, paired with a fixed left `❯` chevron prompt aligned to the active line in editor titles, note bodies, and modal inputs (preserving native carets on numeric inputs and hiding cleanly on range selection or blur).
- **Upper-right `[x]` close button on editor panes:** every editor pane frame now displays a compact `[x]` button flush on the upper-right top border (mirroring `[editor]`/`[preview]` on the left) that closes the targeted pane without stealing focus from other panes and disables automatically when only one pane remains.
- **Normal-mode `w` Pane Actions menu shortcut:** pressing `w` in Normal mode opens and toggles the Pane Actions menu (`[split right]`, `[split down]`, `[zoom pane]`, `[switch to ...]`, `[close pane]`) anchored at the bottom-right corner of the focused pane so titles and headers stay unobstructed, with full `1`–`9`, arrow/`j`/`k`, `Enter`, and `Esc`/`h`/`←`/`w` controls and an updated Keyboard Shortcuts help entry.

### Fixed
- **2D directional split-pane focus navigation:** added spatial 2D pane tree neighbor resolution (`findNeighborPane`) so `↑`/`↓`/`k`/`j` move focus cleanly between vertically stacked editor panes and `←`/`→`/`h`/`l` target true horizontal neighbors instead of stepping a flat pane list.
- **Normal-mode editor pane focus trapping:** navigating into an editor pane via arrow keys, `h`/`j`/`k`/`l`, or `Shift+F` now focuses the pane container in Normal mode rather than auto-focusing `.title-input`, preventing arrow keys and pane shortcuts from being swallowed by Insert mode until you explicitly press `i`, `e`, `Enter`, or click an input.

## [0.1.0-beta.5] - 2026-12-25

December 25 public beta release introducing single-note & folder slide presentations, TUI pane border frames, dynamic global corner radius customization (default squared), fenced code blocks, real-time PWA updates, empty-by-default folders, viewport-safe tooltips, and MIT open-source licensing.

### Added
- **Slides presentation mode (`[present]` / `Shift+V` / `Shift+E`):** turn any single note (`[present]` / `Shift+V`) or all visible notes in a folder (`[present]` / `Shift+E` in note list header, `[present folder]` in folder `[menu]`) into a fullscreen terminal slide deck with smart fence-aware splitting (`---` dividers or `#`/`##` headings with cover slide), continuous cross-note navigation, overview grid (`o`), browser fullscreen (`f`), keyboard & touch-swipe controls (`←`/`→`/`↑`/`↓`/`Space`/`h`/`j`/`k`/`l`/`Home`/`End`/`Esc`), progress bar, and full theme, font, local image, and read-only dynamic table support.
- **TUI pane border frames:** every pane now renders inside a bordered terminal frame with an embedded top-border label (`[folders]`, `[notes]`, dynamic `[editor]` / `[preview]` per editor pane, and `[releases]`) with equal `10px` spacing across all 5 themes and accent focus highlighting.
- **Dynamic corner radius customization (`[palette]`):** defaults globally to crisp squared corners (`0px`) with live presets (`[square 0px]`, `[subtle 2px]`, `[soft 4px]`, `[round 8px]`), custom `0`–`16px` input, full arrow-key navigation (`↑`/`↓`/`←`/`→`/`Enter`), and `localStorage` persistence (`terminote.radius.v1`) driving `--radius`, `--radius-sm`, and `--radius-lg`.
- **Safe fenced code blocks:** renders ` ``` ` and `~~~` code blocks inside HTML-escaped `<pre class="md-code-block"><code>` elements across both Markdown Preview and Slides.
- **Hybrid real-time PWA auto-updates:** polls for new deployments every 60s, on tab refocus, and on reconnect; activates and reloads silently once autosaved and idle/refocused, or shows a non-disruptive `[update]` topbar button while actively editing, in a modal, or presenting.
- **Open-source GitHub integration, contributor guide & MIT License:** added root `LICENSE` (`Copyright (c) 2026 syntaxboybe`), `"license": "MIT"` and repository metadata in `package.json`, `[github] contribute` in the sidebar footer, repository link in the Changelog header, revamped `README.md` with app logo and badges, and `CONTRIBUTING.md`.
- **Fresh workspace folder shortcut:** added a centered `[add new folder]` button in the empty `FOLDERS` sidebar area to open the Create folder modal directly.

### Changed
- **Empty default folders & unfiled notes:** removed preset default folders (`Inbox`, `Projects`, `Archive`) so new users start with an empty folder list; notes created without folders stay unfiled under `[all notes]`, and any user-created folder can be renamed or deleted.
- **Cleaner empty editor heading:** removed the `$` prefix from the empty editor `Nothing open` heading.
- **Sharp theme-aware focus outlines:** replaced browser-default rounded `outline: auto` rings with `:focus-visible` outlines that follow `--radius` cleanly on focused folders, notes, and controls.

### Fixed
- **Fresh deployments on reload:** switched PWA service worker navigation to network-first (`cache: 'no-cache'`) with offline cache fallback and `updateViaCache: 'none'` so new GitHub Pages deploys load without getting stuck on stale cached HTML.
- **Viewport-clamped tooltips:** replaced clipped CSS pseudo-element tooltips with a fixed viewport-clamped `FloatingTooltip` layer (with automatic above/below flipping) so pane and window edges never crop tooltip labels.

## [0.1.0-beta.3] - 2026-12-24

December 24 public beta release featuring recursive split panes, customizable fonts with JetBrainsMono Nerd Font default, local-first note images, adaptive dynamic tables, cleaner note cards, and rock-solid folder tree rendering.

### Added
- **Split panes workspace:** recursive binary split-pane tiling for Folders, Note list, and multiple independent Note editors, controlled via the `[workspace]` (`Shift+W`) menu, right-click pane context menu, draggable/keyboard-resizable dividers, and Normal-mode shortcuts (`|`/`\`, `-`, `z`, `q`, `[`/`]`, `=`).
- **Font picker (`[font]`, `Shift+O`):** 7 curated local monospace presets with **JetBrainsMono Nerd Font** as the default font, an inline custom font family input, keyboard navigation (`1`–`7`, arrows/`j`/`k`, `Enter`, `Esc`), and `localStorage` persistence (`terminote.font.v1`).
- **Note image support:** paste images from clipboard (`Ctrl+V`), upload via editor `[image]` button, or drag-and-drop onto the editor; stored offline in IndexedDB (`terminote-media`, with in-memory fallback) using clean `terminote-img://<id>` Markdown links.
- **Image preview, thumbnail strip & copy-out:** compact Edit-mode `.note-images-strip` with thumbnails, `[copy]`, and `[remove]`; safe Preview `<figure>` rendering (`referrerPolicy="no-referrer"`, SVG/script blocked) with `[copy]` to clipboard; automatic orphan image cleanup on remove, permanent delete, and Empty Trash.
- **Image-aware backups & exports:** optional `images` map in v1 JSON backups, `assets/` bundling in Markdown ZIP exports, `.md` and `.zip` import restoration (extracting inline raster data URLs and relative ZIP assets), and self-contained inline data-URL single-note `.md` exports.
- **Dynamic tables:** parses ASCII grid (`+---+`), Unicode box-drawing (`┌───┐`/`╔═══╗`/`╭───╮`), and GFM pipe (`|---|` with alignments) tables while preserving cell tree/outline indentation (e.g. `    ├── Balance Sheet`).
- **Smart table paste & non-breaking Edit layout:** auto-converts pasted HTML `<table>` (web pages/spreadsheets) and TSV into aligned ASCII grid tables, re-aligns uneven pasted text tables, and auto-enables horizontal scroll (`.no-wrap`) whenever a note contains a table with a `[wrap]`/`[nowrap]` toolbar toggle.
- **Dynamic Preview table styles:** horizontally scrollable `.md-table-wrap` semantic HTML `<table>` blocks with auto-matched source styles (`grid`, `box`, `minimal`) plus a per-table `[grid]` `[box]` `[minimal]` `[striped]` switcher and `[copy]` button styled across all themes.

### Changed
- Default monospace font stack updated from `IBM Plex Mono` to `JetBrainsMono Nerd Font` (`JetBrainsMono NF` / `JetBrains Mono` fallbacks).
- Replaced legacy workspace layout modes (`horizontal` / `vertical` / `scroll`) with recursive split panes.
- Updated topbar `[io]` Markdown importer to accept both `.md` and `.zip` archives and updated Keyboard Shortcuts help modal to include `O` (`Shift+O`).
- Simplified note list cards and Kanban board cards to display only the note title, status dot/label (`Active`, `In-progress`, `Done`, `Archived`), and formatted date & time (`Dec 24 · 09:57 AM`), removing body preview snippets and `#tags` from cards and preventing hover actions from overlapping timestamps.

### Fixed
- **Folder tree connectors:** fixed uneven vertical gaps and dash/thickness mismatches across rows and browser zoom levels by removing accidental bottom padding from `.folder-row`, setting exact `36px` (`6 × 6px` dash period) row height, and unifying parent stems and child branches into matching `18 × 36` SVG strokes (`stroke-dasharray: 4 2`, `stroke-linecap: butt`).
- **Sub-folder placement & tree integrity:** normalized folder hierarchy across create, rename, drag-reorder, load, cross-tab sync, and Markdown/JSON imports so sub-folders always stay grouped directly beneath their parent and already-detached saved folders self-heal on load.
- **Multi-segment folder paths & hidden parents:** creating nested names with `/` (e.g. `2026/Q4`) now auto-creates and expands missing intermediate ancestor folders, and hiding a parent folder hides all of its descendants cleanly.

### Notes
- Notes remain stored in the current browser's `localStorage` and attached images in local `IndexedDB`; this beta does not provide cloud synchronization.
- Export JSON backups or Markdown ZIP archives regularly for recovery and moving notes with images between devices.

## [0.1.0-beta.1] - 2026-12-17

First public beta release.

### Added
- Bulk note selection (`[check]`, `x`/`Space`, or modifier-click) with bulk move to Trash, bulk restore, and bulk permanent deletion.
- Folder search filtering in the top search bar with automatic expansion of collapsed ancestor folders and a `[clear]` button.
- Full keyboard navigation and shortcut keybindings for the folders pane (`↑`/`↓`, `←`/`→`, `Enter`/`Space`, `m`, `a`, `s`, `r`, `v`, `d`, `.`) and folder `[menu]` dropdown.
- Arrow-key navigation (`↑`/`↓`, `Home`/`End`, `Enter`, `Esc`) and `1`–`5` / `1`–`4` number shortcuts for `[palette]` theme picker and `[io]` import/export menus.
- Highlighted first-letter `Shift+<key>` mnemonic shortcuts across topbar, sidebar, and note-list buttons (`F`, `M`, `W`, `H`, `P`, `I`, `N`, `A`, `T`, `U`, `D`, `R`, `E`, `C`, `L`, `B`), including `Shift+R` / `Esc` to toggle `[releases]` / `[return]`.
- Automated app version syncing from the latest `CHANGELOG.md` release heading into the UI, `package.json`, `package-lock.json`, and `README.md`, with CI verification.
- Keyboard pane resizing (`[` / `]`, `Shift+←` / `Shift+→`, and `=` to reset widths).
- Confirmation modal Left/Right (`←`/`→`, `h`/`l`) button selection, `y`/`n` shortcuts, `<kbd>` shortcut hints on all modal buttons, and input autofocus on folder modals.
- Kanban drag-and-drop visual indicators: live drag banner, active column highlight, `[drop here]` header badge, bottom drop slot, and card `before`/`after` insertion bars with exact drop positioning.
- Prev/next note status stepper (`[prev]` / `[next]`) controlled with Left/Right arrows and `Shift+S` focus shortcut.

### Changed
- Replaced icon-based buttons with uniform plain bracketed text labels (e.g. `[delete]`, `[edit]`, `[preview]`, `[ctrl k]`) and consistent non-shortcut button colors across all themes.
- Removed modal icons, note card `▤` file icons, and the empty-list `$` prefix for a simpler terminal UI.
- Replaced `6px` pane gaps and duplicate borders with a single `1px` divider (with expanded drag hit area) and equalized focused pane border brightness.

### Fixed
- Sub-folder rename modal now pre-fills only the selected sub-folder leaf name so `Enter` submits cleanly without path-separator rejection.
- Folder `[menu]` trigger stays cleanly inside row bounds without overlapping the focus outline or note count.

### Notes
- Notes remain in the current browser's local storage; this beta does not provide cloud synchronization.
- Keep separate JSON backups for recovery and moving notes between devices.

## [0.1.0-alpha.1] - 2026-12-16

First public alpha release.

### Added
- Local-first Markdown notes with search, preview, nested folders, tags, statuses, and keyboard shortcuts.
- Safe JSON backup and Markdown import/export, including ZIP archives.
- Trash with restore and permanent deletion.
- Autosave error feedback and cross-tab note synchronization.
- Installable PWA with offline app-shell caching after the first online load.
- Accessible dialogs, adjustable workspace panes, unit/component/browser tests, and GitHub Actions CI.

### Changed
- Folder tree connectors, row-click expansion, and parent-to-child connector alignment.
- Backup import/export actions consolidated into the top-bar kebab menu.

### Notes
- Notes remain in the current browser's local storage; this alpha does not provide cloud synchronization.
- Keep separate JSON backups for recovery and moving notes between devices.
