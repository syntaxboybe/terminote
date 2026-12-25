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
          <h2>v{version} <span>Beta 5</span></h2>
          <time dateTime="2026-12-25">December 25, 2026</time>
        </div>
        <p>Fifth public beta of Terminote: Markdown-to-Slides presentation mode, fenced code blocks, hybrid real-time PWA updates, and MIT license.</p>
        <ul>
          <li>Added Markdown-to-Slides presentation mode ([present] toolbar button and Shift+V) with smart --- or #/## heading splitting, cover slide, overview grid (o), browser fullscreen (f), full keyboard/swipe navigation, and active theme/font/image/table support.</li>
          <li>Added safe HTML-escaped fenced code block rendering (``` and ~~~) across both Markdown Preview and Slides.</li>
          <li>Switched PWA service worker navigation to network-first with offline fallback and added hybrid real-time auto-updates (silent reload when idle/refocused after autosave, or [update] button while busy).</li>
          <li>Published Terminote under the MIT License with root LICENSE file, manifest metadata, and README badge.</li>
        </ul>
      </article>
      <article className="changelog-release">
        <div className="changelog-release-heading">
          <h2>v0.1.0-beta.4 <span>Beta 4</span></h2>
          <time dateTime="2026-12-25">December 25, 2026</time>
        </div>
        <p>Fourth public beta of Terminote: clean empty-by-default folder workspace, open-source repository integration, and viewport-safe tooltips.</p>
        <ul>
          <li>Started fresh workspaces with an empty folder list instead of preset default folders, allowing unfiled notes under [all notes] and unrestricted renaming or deletion of any folder.</li>
          <li>Added a centered [add new folder] shortcut in the empty FOLDERS sidebar area for quick folder creation on fresh workspaces.</li>
          <li>Added open-source GitHub links in the sidebar footer and Changelog header, revamped README.md with logo and badges, and published CONTRIBUTING.md.</li>
          <li>Replaced pane-clipped tooltips with a fixed viewport-clamped floating tooltip layer that flips cleanly near screen edges, and removed the $ prefix from the empty editor heading.</li>
        </ul>
      </article>
      <article className="changelog-release">
        <div className="changelog-release-heading">
          <h2>v0.1.0-beta.3 <span>Beta 3</span></h2>
          <time dateTime="2026-12-24">December 24, 2026</time>
        </div>
        <p>Third public beta of Terminote: cleaner note &amp; board cards, crisp zoom-safe folder tree connectors, and rock-solid sub-folder hierarchy.</p>
        <ul>
          <li>Simplified list view and board view note cards to show only the note title, status dot/label, and date &amp; time, removing body content previews and tag clutter.</li>
          <li>Fixed folder tree connector spacing, thickness, and dash alignment across rows and browser zoom levels using unified 18×36 SVG strokes and exact 36px rows.</li>
          <li>Fixed sub-folder placement so created, renamed, reordered, imported, and previously detached sub-folders stay grouped directly beneath their parent folder.</li>
          <li>Auto-created missing intermediate ancestors for multi-segment folder paths (e.g. 2026/Q4) and hid descendant folders automatically when a parent folder is hidden.</li>
        </ul>
      </article>
      <article className="changelog-release">
        <div className="changelog-release-heading">
          <h2>v0.1.0-beta.2 <span>Beta 2</span></h2>
          <time dateTime="2026-12-24">December 24, 2026</time>
        </div>
        <p>Second public beta of Terminote: recursive split panes, customizable fonts with JetBrainsMono Nerd Font default, local-first note images, and dynamic tables.</p>
        <ul>
          <li>Replaced legacy workspace modes with recursive binary split panes ([workspace] / Shift+W, right-click pane menu, multi-editor isolation, zoom, swap, resize, and close shortcuts).</li>
          <li>Added topbar [font] picker (Shift+O) with 7 curated local monospace presets, inline custom font family input, and JetBrainsMono Nerd Font as the default font.</li>
          <li>Added note image support via clipboard paste, [image] upload, and drag-and-drop backed by IndexedDB, with Edit-mode thumbnail strip, Preview rendering, clipboard [copy], orphan cleanup, and full JSON/ZIP/Markdown backup support.</li>
          <li>Added dynamic table support for ASCII grid (+---+), Unicode box (┌───┐), GFM pipe (|---|), and pasted HTML/TSV tables with smart auto-alignment, preserved tree indentation, auto-nowrap horizontal scroll ([wrap]/[nowrap]), and per-table Preview styles ([grid], [box], [minimal], [striped], [copy]).</li>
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
