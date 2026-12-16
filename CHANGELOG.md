# Changelog

Notable changes to Terminote are documented here. Versions follow Semantic Versioning prerelease conventions.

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
