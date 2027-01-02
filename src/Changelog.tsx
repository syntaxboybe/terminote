type ChangelogProps = { version: string }

export default function Changelog({ version }: ChangelogProps) {
  return (
    <section className="changelog-page" aria-labelledby="changelog-title">
      <header className="changelog-header">
        <p className="changelog-eyebrow">Release notes</p>
        <h1 id="changelog-title">Terminote <span>v{version}</span></h1>
        <p>What’s new in this beta release.</p>
        <a
          className="changelog-repo-link"
          href="https://github.com/syntaxboybe/terminote"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Contribute on GitHub"
        >
          [github: syntaxboybe/terminote — open source &amp; contributions welcome]
        </a>
      </header>
      <article className="changelog-release">
        <div className="changelog-release-heading">
          <h2>v{version} <span>Beta 10</span></h2>
          <time dateTime="2027-01-02">January 2, 2027</time>
        </div>
        <p>January 2, 2027 beta of Terminote: GitHub Releases APK download tracking &amp; live stats, bundled offline &amp; dynamic monospace fonts for web and mobile APK, focused TUI pane border &amp; notched pane labels on mobile, clean extensionless /download/ URL, scrollable keyboard shortcuts modal, and a cleaner folders sidebar.</p>
        <ul>
          <li>Added GitHub Releases APK download tracking &amp; stats on /download/ (live total badge, [by version] breakdown, offline localStorage fallback, deduplicated beacon for GitHub Pages clicks, native in-app update counting, Shields.io README badge, and node scripts/apk-stats.mjs CLI).</li>
          <li>Fixed dynamic font switching across web, PWA, /download/, Sketchpad, and offline Android APK by bundling 5 compact open-source Latin .woff2 presets (~111 KB: JetBrains Mono, IBM Plex Mono, Fira Code, Cascadia Code, Hack), dynamically loading Iosevka &amp; custom Google Fonts, syncing --app-font-family/--font-mono, and inheriting fonts on code/pre/kbd elements.</li>
          <li>Added focused TUI pane border &amp; floating notched pane labels ([notes], [board], [folders], [tags], [trash], [releases], [editor], [preview]) on mobile matching desktop across all 7 themes.</li>
          <li>Moved the Android APK download page to clean extensionless /download/ with automatic redirect from legacy /download.html so existing bookmarks, QR codes, and installed APKs never 404.</li>
          <li>Removed redundant FOLDERS label inside the desktop [folders] pane and fixed the Keyboard shortcuts modal cropping on shorter screens with a pinned header/[close] footer and scrollable shortcut list.</li>
        </ul>
      </article>
      <article className="changelog-release">
        <div className="changelog-release-heading">
          <h2>v0.1.0-beta.9 <span>Beta 9</span></h2>
          <time dateTime="2027-01-02">January 2, 2027</time>
        </div>
        <p>January 2, 2027 beta of Terminote: unified cross-device Import &amp; Export with full folder support, mobile touch drag &amp; drop for notes, board, and folders, folder &amp; note title duplication guards, global case- &amp; accent-insensitive Search &amp; Edit/Preview Find, Catppuccin Mocha default palette, and Android APK updater &amp; file-picker fixes.</p>
        <ul>
          <li>Unified cross-device Import &amp; Export ([export all data] &amp; [import data]) across web, mobile, and Android APK: exports one lossless + readable Markdown .zip preserving empty folders, nested subfolders, folder order, hidden folders, trashed notes, images &amp; re-editable sketches, and theme/font/radius preferences, plus per-folder [export folder], desktop [import folder], and a flat in-app Import Modal ([merge data] / [replace all]).</li>
          <li>Added full mobile touch drag &amp; drop across Notes, Mobile Kanban Board, and Folders: instant drag via [::] handles or 250ms long-press with edge auto-scroll, floating flat ghost, PINNED ↔ RECENT cross-drag, live folder drop strip ([unfiled] + folders) to file notes, Board status-tab drops, and 3-zone folder reordering/nesting (plus drop on All notes to promote to root).</li>
          <li>Added case-insensitive duplication guards for folder names (per-parent live inline errors in Create/Rename modals &amp; tree collision checks) and active note titles (per-folder live warning, 1-tap [use "Title (2)"] quick-fix, blur auto-dedupe, and automatic deduplication on folder move &amp; Trash restore).</li>
          <li>Upgraded global Search &amp; in-note Find across web and mobile to full case- &amp; accent-insensitive multi-word matching globally across all folders with relevance ranking, highlighted mobile cards, search bars in Mobile [folders] &amp; [tags], and Edit + Preview [find] with live &lt;mark&gt; highlights.</li>
          <li>Set Catppuccin Mocha as the default palette across web, /download.html, PWA manifest, and Android launch splash/system bars, and swapped mobile bottom nav order to [folders] · [notes] · [new] · [tags] · [trash].</li>
          <li>Fixed Android APK in-app updater bridge receiver binding, Android DocumentsUI/MIUI file-picker MIME filters for .zip/.json/.md, and added timeout + raw.githubusercontent.com mirror fallback + native manifest fetcher with live diagnostics.</li>
        </ul>
      </article>
      <article className="changelog-release">
        <div className="changelog-release-heading">
          <h2>v0.1.0-beta.8 <span>Beta 8</span></h2>
          <time dateTime="2027-01-01">January 1, 2027</time>
        </div>
        <p>January 1, 2027 beta of Terminote: dedicated single-pane mobile shell with bottom navigation, fullscreen mobile editor &amp; Markdown quick-insert toolbar, interactive Preview checkboxes &amp; code [copy], pinned notes, tabbed mobile Kanban board, and zero-clone npx terminote-mcp sync.</p>
        <ul>
          <li>Added a dedicated single-pane mobile workspace (&lt;= 900px) with a 5-item thumb-zone bottom bar ([notes], [folders], [new], [tags], [trash]), PINNED + RECENT cards with 1-line excerpts, dedicated Folders &amp; Tags tabs, and a flat shadowless [settings] bottom sheet (desktop split-panes remain untouched).</li>
          <li>Added fullscreen MobileEditorView with [← back], [pin]/[unpin], [present], [edit] | [preview] tabs, auto-growing 16px editor body (fixing 2-line mobile cropping), interactive-widget=resizes-content, and a sticky bottom Markdown quick-insert bar ([h2], [bold], [list], [task], [code], [done]).</li>
          <li>Added tappable task checkboxes and fenced code block [copy] buttons in Markdown Preview on both mobile and desktop, plus note pinning (pinned frontmatter &amp; MCP tool support).</li>
          <li>Added a tabbed horizontal-peek mobile Kanban board ([active], [doing], [done], [archive]) with touch-friendly status move buttons, plus desktop-style dashed SVG tree line connectors with folder icons and expand/collapse chevrons in the mobile Folders tree.</li>
          <li>Made Markdown preview and SlideDeck presentation dynamically adaptive on mobile portrait &amp; landscape screens with fluid typography, wrapping inline code/URLs and tables, contained touch scrolling for wide code/tables (without triggering slide swipes), expanded checkbox tap targets, a 2-column slide overview grid, and thumb-friendly portrait &amp; landscape HUD bars.</li>
          <li>Added an offline-first installable Android APK (com.syntaxboybe.terminote, Android 7.0+) with native Back navigation, file picker, Downloads export bridge, and theme-synced system bars, plus a dedicated /download.html page with a pure-SVG scannable QR code ([direct apk] / [download page]), SHA-256 checksum, and GitHub Releases publishing.</li>
          <li>Added a built-in zero-dependency Sketchpad ([draw]) inside desktop and mobile editors with pen, highlighter, line, arrow, rectangle, text, vector stroke eraser, theme-aware swatches, undo/redo, dot grid, and re-editable vector strokes saved alongside 2x PNGs ([edit] in Preview &amp; image strip).</li>
          <li>Added in-app mobile update confirmation ([later] / [update now], persistent topbar [update] badge, and [check for updates] in [settings]) for both Mobile PWA and the Android APK, with native SHA-256 verified in-app APK download and Android Update installer handoff.</li>
          <li>Published zero-dependency terminote-mcp on npm (npx -y terminote-mcp &amp; npx -y terminote-mcp bridge) so AI agent sync works with zero repo clone, updated the in-app [sync] helper guide, and fixed bridge sync loops &amp; deleted-note/folder persistence.</li>
        </ul>
      </article>
      <article className="changelog-release">
        <div className="changelog-release-heading">
          <h2>v0.1.0-beta.7 <span>Beta 7</span></h2>
          <time dateTime="2026-12-27">December 27, 2026</time>
        </div>
        <p>December 27 beta of Terminote: hybrid local Markdown vault &amp; AI agent MCP bridge (Antigravity, Claude Code, Codex CLI), keyboard &amp; mouse drag-to-swap pane reordering, flat shadowless popups, dynamic theme-aware brand logo &amp; favicon, rich clipboard paste adaptation, left-aligned scrollable slides with 2D overview navigation, and a full mobile responsiveness overhaul.</p>
        <ul>
          <li>Added directional pane swap/reorder shortcuts in Normal mode (&lt; / &gt; for left/right, {'{'} / {'}'} for up/down), [move pane left] / [move pane right] in [workspace] (Shift+W), and mouse drag-to-swap on pane frame labels ([folders], [notes], [editor], [preview]) with live [drop to swap] feedback—preserving each pane’s width and keeping focus on the moved pane (e.g. [notes | editor | folders]).</li>
          <li>Removed drop shadows globally across all popup modals, action menus, theme &amp; font pickers, floating tooltips, and the mobile sidebar drawer for a crisp, flat terminal aesthetic across all 7 themes.</li>
          <li>Added Hybrid Local Markdown Vault &amp; Agent MCP Bridge ([sync] / Shift+Y): sync real folder-mirrored .md files directly in Chromium via File System Access API or connect to the optional localhost SSE bridge (mcp/bridge.mjs) in Chromium &amp; Firefox for instant live updates.</li>
          <li>Added a zero-dependency Node.js MCP server (mcp/server.mjs) exposing 10 note &amp; folder tools (list, search, read, create, update, append, status, soft-trash, and folders) with copy-ready setup snippets for Antigravity, Claude Code, and Codex CLI.</li>
          <li>Left-aligned Present view slide layouts for consistent readability and added 2D Arrow/vim (h/j/k/l)/Home/End/Enter keyboard navigation inside the Slide overview grid.</li>
          <li>Added smart rich-paste conversion for copied checklists, nested bullet/numbered lists, bold/italic/strikethrough, safe links, headings, and dividers from external sites/apps, plus full terminal-styled task checkboxes, nested lists, clickable links, and horizontal rules in Preview &amp; Slides.</li>
          <li>Fixed long slides cropping behind the HUD in Present view with smooth vertical scrolling, bottom clearance, scroll reset on slide change, and scroll-aware ArrowDown/ArrowUp/j/k/PageDown/PageUp navigation.</li>
          <li>Replaced the static PNG topbar logo with a theme-aware inline SVG using live CSS palette variables (--green, --black, --green-dim, --radius) and dynamically synced the browser tab favicon and theme-color across Terminal, Catppuccin, Rosé Pine, Nord, and Dracula.</li>
          <li>Fixed overlapping [notes] and [editor] panes on mobile viewports (&lt;= 900px) so notes, editor, and split editor panes stack cleanly with zero overlap or horizontal overflow.</li>
          <li>Refactored mobile topbar (&lt;= 640px) with a full-width search row, added backdrop-dismissible sidebar drawer with [reset layout] and [shortcuts], surfaced touch-visible folder actions, and added viewport-fit=cover, 100dvh, and safe-area inset support.</li>
          <li>Improved mobile toolbars, &gt;= 36px touch targets, viewport-clamped dropdowns, 16px zoom-safe iOS inputs, touch tooltip suppression, visualViewport caret sync, and Playwright 390x844 &amp; 360x800 regression tests.</li>
        </ul>
      </article>
      <article className="changelog-release">
        <div className="changelog-release-heading">
          <h2>v0.1.0-beta.6 <span>Beta 6</span></h2>
          <time dateTime="2026-12-26">December 26, 2026</time>
        </div>
        <p>December 26 beta of Terminote: Nord &amp; Dracula color palettes, terminal prompt &amp; blinking block cursor, per-editor [x] close buttons, 2D directional split-pane focus navigation, and Normal-mode w Pane Actions menu anchored at the bottom-right.</p>
        <ul>
          <li>Added Nord (6) and Dracula (7) color palettes to [palette] (Shift+P), bringing the workspace to 7 persisted terminal themes with full keyboard selection.</li>
          <li>Replaced the default bar caret across text inputs and textareas with a blinking terminal block cursor at the typing position, paired with a fixed left ❯ prompt aligned to the active line in editor titles, bodies, and modal inputs.</li>
          <li>Added a small [x] close button flush on the upper-right top border of every editor pane frame (closing the targeted pane without stealing focus and disabling on the last remaining pane).</li>
          <li>Added Normal-mode w shortcut to open and toggle the Pane Actions menu anchored at the bottom-right corner of the focused pane (leaving note titles and toolbars clear) with updated Keyboard Shortcuts help.</li>
          <li>Fixed vertical and horizontal split-pane focus navigation with 2D spatial neighbor resolution (↑/↓/k/j between stacked editor panes, ←/→/h/l across horizontal neighbors) and kept Normal-mode editor pane navigation from trapping focus inside the title input.</li>
        </ul>
      </article>
      <article className="changelog-release">
        <div className="changelog-release-heading">
          <h2>v0.1.0-beta.5 <span>Beta 5</span></h2>
          <time dateTime="2026-12-25">December 25, 2026</time>
        </div>
        <p>December 25 beta of Terminote: single-note &amp; folder slide presentations, TUI pane frames, dynamic corner radius (default squared), fenced code blocks, real-time PWA updates, empty-by-default folders, viewport-safe tooltips, and MIT open-source release.</p>
        <ul>
          <li>Added Markdown-to-Slides presentation mode for both single notes ([present] / Shift+V) and entire folders ([present] / Shift+E in note list header, [present folder] in folder [menu]), with smart --- or #/## splitting, continuous cross-note flow, overview grid (o), browser fullscreen (f), and keyboard/swipe navigation.</li>
          <li>Added TUI pane border frames with embedded top-border labels ([folders], [notes], live [editor]/[preview], [releases]) and uniform 10px spacing across all 5 themes.</li>
          <li>Added dynamic global corner radius customization inside [palette] (default 0px squared, presets [square 0px]/[subtle 2px]/[soft 4px]/[round 8px], custom 0–16px input, arrow-key navigation, localStorage persistence, and crisp radius-aware focus outlines).</li>
          <li>Added safe HTML-escaped fenced code block rendering (``` and ~~~) across both Markdown Preview and Slides.</li>
          <li>Switched PWA service worker navigation to network-first with offline fallback and added hybrid real-time auto-updates (silent reload when idle/refocused after autosave, or [update] button while busy).</li>
          <li>Started fresh workspaces with an empty folder list + centered [add new folder] shortcut, supporting unfiled notes under [all notes] and unrestricted renaming or deletion of any folder.</li>
          <li>Replaced pane-clipped tooltips with a fixed viewport-clamped floating tooltip layer and removed the $ prefix from the empty editor heading.</li>
          <li>Published Terminote under the MIT License with open-source GitHub links in the sidebar and Changelog header, revamped README.md with logo and badges, and CONTRIBUTING.md.</li>
        </ul>
      </article>
      <article className="changelog-release">
        <div className="changelog-release-heading">
          <h2>v0.1.0-beta.3 <span>Beta 3</span></h2>
          <time dateTime="2026-12-24">December 24, 2026</time>
        </div>
        <p>December 24 beta of Terminote: recursive split panes, customizable fonts with JetBrainsMono Nerd Font default, local-first note images, adaptive dynamic tables, minimal note cards, and rock-solid folder tree hierarchy.</p>
        <ul>
          <li>Replaced legacy workspace modes with recursive binary split panes ([workspace] / Shift+W, right-click pane menu, multi-editor isolation, zoom, swap, resize, and close shortcuts).</li>
          <li>Added topbar [font] picker (Shift+O) with 7 curated local monospace presets, inline custom font family input, and JetBrainsMono Nerd Font as the default font.</li>
          <li>Added note image support via clipboard paste, [image] upload, and drag-and-drop backed by IndexedDB, with Edit-mode thumbnail strip, Preview rendering, clipboard [copy], orphan cleanup, and full JSON/ZIP/Markdown backup support.</li>
          <li>Added dynamic table support for ASCII grid (+---+), Unicode box (┌───┐), GFM pipe (|---|), and pasted HTML/TSV tables with smart auto-alignment, preserved tree indentation, auto-nowrap horizontal scroll ([wrap]/[nowrap]), and per-table Preview styles ([grid], [box], [minimal], [striped], [copy]).</li>
          <li>Simplified list view and board view note cards to show only the note title, status dot/label, and date &amp; time, removing body content previews and tag clutter.</li>
          <li>Fixed folder tree connector spacing, thickness, and dash alignment across rows and zoom levels using unified 18×36 SVG strokes and exact 36px rows, and normalized sub-folder hierarchy with multi-segment path expansion and hidden-parent descendant hiding.</li>
        </ul>
        <p className="changelog-notice">Notes are stored locally in this browser (and images in IndexedDB). This beta does not sync between devices; export JSON or ZIP backups regularly.</p>
      </article>
      <article className="changelog-release">
        <div className="changelog-release-heading">
          <h2>v0.1.0-beta.1 <span>Beta 1</span></h2>
          <time dateTime="2026-12-17">December 17, 2026</time>
        </div>
        <p>First public beta of Terminote: streamlined bracketed terminal controls, bulk note management, and full keyboard workflows.</p>
        <ul>
          <li>Replaced icon buttons, modal icons, and note file symbols with uniform bracketed plain-text labels and consistent button colors across themes.</li>
          <li>Added highlighted first-letter Shift shortcuts across topbar, sidebar, and note-list buttons (including Shift+R / Esc for releases/return), plus arrow-key and number shortcuts in the palette and IO menus.</li>
          <li>Added automatic app version syncing driven directly by the latest CHANGELOG.md release entry.</li>
          <li>Added full arrow-key tree navigation, folder menu keyboard navigation, and folder search filtering with collapsed ancestor reveal.</li>
          <li>Added bulk note selection with bulk Trash, bulk restore, and bulk permanent delete.</li>
          <li>Added kanban drag-and-drop column/card target indicators and exact card drop positioning.</li>
          <li>Replaced the note status dropdown with a Left/Right prev/next stepper focused via Shift+S, and added keyboard pane resizing ([ / ], Shift+←/→, =).</li>
          <li>Added Left/Right and y/n shortcuts in confirmation modals, shortcut hints on all modal buttons, input autofocus, and leaf-only sub-folder rename prefill.</li>
          <li>Removed pane divider gaps and duplicate borders, equalizing focused pane border brightness.</li>
        </ul>
        <p className="changelog-notice">Notes are stored locally in this browser. This beta does not sync notes between devices; export backups regularly.</p>
      </article>
      <article className="changelog-release">
        <div className="changelog-release-heading">
          <h2>v0.1.0-alpha.1 <span>Alpha 1</span></h2>
          <time dateTime="2026-12-16">December 16, 2026</time>
        </div>
        <p>First public alpha of Terminote: a local-first Markdown notes workspace.</p>
        <ul>
          <li>Create, edit, search, organize, and preview Markdown notes.</li>
          <li>Organize notes in nested folders; rename and delete complete subtrees.</li>
          <li>Recover deleted notes from Trash, and edit tags and note status.</li>
          <li>Import and export JSON backups and Markdown files, including ZIP archives.</li>
          <li>Keep edits safer with autosave feedback and cross-tab synchronization.</li>
          <li>Install as a PWA and launch the cached app shell offline after first online load.</li>
          <li>Use keyboard shortcuts, accessible dialogs, and adjustable workspace panes.</li>
        </ul>
      </article>
    </section>
  )
}
