# Changelog

Notable changes to Terminote are documented here. Versions follow Semantic Versioning prerelease conventions.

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
