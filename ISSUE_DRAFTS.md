# Terminote — GitHub issue drafts

Source-inspection findings; reproduction steps below need browser verification. Build passes; lint currently reports five warnings. Priorities are suggested, not assigned GitHub labels.

## 1. Validate backups and confirm destructive imports

Suggested labels: `bug`, `priority: high`

### Problem
`src/App.tsx` → `importNotes` validates only that `backup.notes` is an array. Invalid note objects reach rendering. Valid imports replace existing notes without confirmation.

### Reproduction
1. Create a note containing important text.
2. Import a JSON file containing `{"notes":[{}]}`.
3. Observe rendering fail when missing note fields are accessed.
4. Separately, import a valid backup with a different note set; existing notes are replaced without confirmation.

### Expected behavior
Invalid backups leave current data untouched. Replacement requires explicit consent.

### Acceptance criteria
- [ ] Validate backup version, note fields/types, supported statuses, unique IDs, and folder data before changing state.
- [ ] Define handling of missing folders and notes referencing unknown folders.
- [ ] Invalid files show actionable errors without changing stored or in-memory notes.
- [ ] Offer merge or replace; define duplicate-ID behavior for merge.
- [ ] Replacement requires confirmation and provides a recovery snapshot/download.
- [ ] Tests cover malformed JSON, structurally invalid notes, unsupported versions, duplicate IDs, merge, replacement, and cancellation.

## 2. Protect pending autosaves and report storage failures

Suggested labels: `bug`, `priority: high`

### Problem
`src/App.tsx` → notes persistence effect delays writes by 300 ms. Closing/reloading before the timer runs can discard changes. Storage exceptions are not handled.

### Reproduction
1. Create a note and wait until saved.
2. Edit its body and immediately reload, before 300 ms elapses.
3. Check whether the final edit survives.
4. In a test, make `localStorage.setItem` throw a quota error and edit again.

### Expected behavior
Pending edits are protected where browser lifecycle permits. Failed writes are clearly distinguished from successful saves.

### Acceptance criteria
- [ ] Flush latest pending state on supported page lifecycle transitions; document limits such as abrupt process termination.
- [ ] Catch storage write errors without crashing the app.
- [ ] Show persistent unsaved/error status and allow exporting in-memory notes.
- [ ] Never display “Autosaved” for a failed write.
- [ ] Tests cover debounce, lifecycle flush, quota failure, and successful retry.

## 3. Prevent stale tabs from overwriting newer notes

Suggested labels: `bug`, `priority: high`

### Problem
`src/App.tsx` loads a snapshot per tab and persists the entire notes array. There is no cross-tab synchronization or conflict detection.

### Reproduction
1. Create a note, then open Terminote in two tabs on the same origin.
2. In tab A, create another note and wait for autosave.
3. In tab B, edit the original note and wait for autosave.
4. Reload tab A; the new note can be missing because B saved its stale snapshot.

### Expected behavior
Saving one tab does not silently discard another tab's changes.

### Acceptance criteria
- [ ] Synchronize changes across tabs, including additions, edits, deletions, and folder changes.
- [ ] Detect stale writes using revisions or an equivalent concurrency mechanism.
- [ ] Preserve both versions or request resolution for concurrent edits to the same note.
- [ ] Synchronization does not create write loops or resurrect deleted notes.
- [ ] Browser tests cover two-tab edits to different notes and conflicting edits to the same note.

## 4. Preserve folder descendants when renaming or deleting parents

Suggested labels: `bug`, `priority: medium`

### Problem
`src/App.tsx` → `submitRename` and `deleteFolder` operate on exact paths only. Descendant paths and associated state can retain a parent that no longer exists.

### Reproduction
1. Create `Projects/Research` and add a note there.
2. Rename `Projects` to `Work`.
3. Reload; `Projects/Research` no longer has a visible parent and can disappear from the sidebar.
4. Repeat with deletion of `Projects` instead of rename.

### Expected behavior
Folder operations preserve a valid, navigable hierarchy and never strand notes.

### Acceptance criteria
- [ ] Renaming a parent updates all descendant folder and note paths.
- [ ] Update expanded/hidden folder state and current filter consistently.
- [ ] Check destination collisions across the whole subtree before mutation.
- [ ] Define parent-deletion behavior explicitly: move descendant notes to Inbox or reparent descendants.
- [ ] Confirmation describes the full affected subtree and note count.
- [ ] Tests cover nested descendants, hidden folders, collisions, and reload after operations.

## 5. Preserve separators while editing comma-separated tags

Suggested labels: `bug`, `priority: medium`

### Problem
`src/App.tsx` → tag input parses, trims, and filters empty tags on every keystroke. Its controlled value immediately removes trailing commas.

### Reproduction
1. Open a note and focus its body first to enter Insert mode.
2. Focus Tags and type `work,`.
3. Observe the comma disappear.
4. Type `idea`; it appends to the first tag instead of starting a second.

### Expected behavior
Typing `work, idea` creates two tags without requiring paste or cursor tricks.

### Acceptance criteria
- [ ] Preserve editable draft text until a defined commit action, such as blur or Enter.
- [ ] Normalize whitespace and empty entries on commit.
- [ ] Define duplicate-tag handling.
- [ ] Switching notes commits or safely preserves the current tag draft.
- [ ] Tests cover typing, paste, deletion, trailing separators, and note switching.

## 6. Stop global shortcuts from hijacking form controls

Suggested labels: `bug`, `priority: medium`

### Problem
`src/App.tsx` → `handleGlobalKey` allows typing in form controls only in Insert mode. Tags and status controls do not set Insert mode on focus.

### Reproduction
1. Open a note and press Escape to enter Normal mode.
2. Click Tags and type `n` or `d`.
3. Observe new-note or delete action instead of text entry.
4. From Normal mode, focus the status select and use arrow keys; global navigation can intercept them.

### Expected behavior
Focused native form controls retain normal editing behavior without triggering unrelated actions.

### Acceptance criteria
- [ ] Guard global shortcuts for inputs, textareas, selects, and contenteditable elements consistently.
- [ ] Preserve explicitly supported shortcuts such as Escape and search without breaking native editing.
- [ ] Ignore unrelated modifier-key combinations and IME composition.
- [ ] Modal fields remain editable and do not trigger background shortcuts.
- [ ] Browser tests cover Tags, status, modal inputs, normal-mode navigation, and IME handling.

## 7. Render Markdown blockquotes correctly

Suggested labels: `bug`, `priority: medium`

### Problem
`src/App.tsx` → `renderMarkdown` escapes `>` to `&gt;` before checking `startsWith('> ')`. The blockquote branch cannot match ordinary input.

### Reproduction
1. Enter `> quoted text` in a note.
2. Switch to Preview.
3. Observe ordinary paragraph text rather than a blockquote.

### Expected behavior
Standard Markdown blockquote syntax renders as a blockquote.

### Acceptance criteria
- [ ] `> quoted text` renders as a semantic blockquote.
- [ ] Parsing/rendering continues to treat untrusted HTML safely.
- [ ] Document supported Markdown syntax; consider a maintained parser instead of additional regex rules.
- [ ] Tests cover blockquotes, inline formatting, literal angle brackets, and HTML injection attempts.

## 8. Add recoverable trash and restore

Suggested labels: `enhancement`

### Current gap
Confirmed note deletion permanently removes the note from app state. There is no in-app restore path.

### User scenario
Delete the wrong note, then recover it without importing an old full backup.

### Acceptance criteria
- [ ] Deleted notes enter a dedicated Trash view rather than disappearing permanently.
- [ ] Restore preserves body, title, tags, status, and timestamps where appropriate.
- [ ] If the original folder no longer exists, restore to Inbox with clear feedback.
- [ ] Permanent deletion and Empty Trash require explicit confirmation.
- [ ] State retention policy clearly; automatic expiration is optional.
- [ ] Backup/import and cross-tab synchronization account for trashed notes.
- [ ] Tests cover delete, restore, missing original folder, and permanent deletion.

## 9. Support Markdown file import and export

Suggested labels: `enhancement`

### Current gap
JSON backups support app restoration, but there is no Markdown file import/export workflow.

### User scenario
Move notes between Terminote, a text editor, and other Markdown applications without converting proprietary backup JSON manually.

### Acceptance criteria
- [ ] Export an individual note as `.md`.
- [ ] Export multiple notes as a ZIP with documented folder mapping.
- [ ] Import `.md` files with predictable title and destination-folder behavior.
- [ ] Define metadata preservation, using documented front matter if appropriate.
- [ ] Handle duplicate names, Unicode, path separators, and unsafe archive paths safely.
- [ ] Preserve existing JSON backup functionality.
- [ ] Tests cover round trips and filename collisions.

## 10. Improve modal focus and keyboard accessibility

Suggested labels: `enhancement`, `accessibility`

### Current gap
Dialogs lack complete focus management. Confirmation selection is tracked visually rather than through actual button focus. Editing controls, import, and resize handles need an accessibility pass.

### Reproduction / audit steps
1. Open a confirmation using keyboard navigation.
2. Inspect actual focus and try Tab/Shift+Tab.
3. Close the dialog and check whether focus returns to its trigger.
4. Try reaching import and resizing panes without a pointer.
5. Inspect editor control names with a screen reader or accessibility tree.

### Acceptance criteria
- [ ] Each dialog receives initial focus, traps focus while open, and restores focus when closed.
- [ ] Background content is non-interactive while a modal is open.
- [ ] Escape closes appropriate dialogs; destructive actions default to Cancel.
- [ ] Visual focus and actual focused element agree.
- [ ] Title, body, tags, status, and search controls have accessible names.
- [ ] Import is keyboard reachable and operable.
- [ ] Resize handles expose appropriate separator semantics and keyboard controls.
- [ ] Automated accessibility checks plus manual keyboard smoke tests pass.

## 11. Make Terminote installable and available offline

Suggested labels: `enhancement`

### Current gap
No app manifest or service worker is present. Local note storage does not guarantee the application can start offline.

### User scenario
Install Terminote as a standalone app and open/edit notes without a network connection after an initial online visit.

### Acceptance criteria
- [ ] Provide a web manifest, suitable icons, and correct start URL/scope.
- [ ] Cache the app shell for reliable offline startup after installation/initial load.
- [ ] Respect the GitHub Pages deployment base path.
- [ ] Updates do not force reloads that discard pending edits.
- [ ] Clearly distinguish local-only storage from cloud synchronization or guaranteed backups.
- [ ] Tests cover offline reload, standalone launch where supported, and app upgrades.

## 12. Add regression tests and pull-request CI

Suggested labels: `enhancement`, `testing`

### Current gap
`package.json` has no test script. `.github/workflows/deploy-pages.yml` builds and deploys on main but does not run lint or tests on pull requests.

### Developer scenario
Catch persistence and interaction regressions before they reach the deployed notes app.

### Acceptance criteria
- [ ] Add documented unit/component and browser test commands.
- [ ] Run build, lint, and tests on pull requests without deploying previews to production.
- [ ] Cover backup validation, persistence failures, folder hierarchy, tag editing, and keyboard behavior.
- [ ] Include a two-tab persistence regression test.
- [ ] Fix or explicitly document existing lint warnings and choose a clear CI warning policy.
- [ ] Keep tests deterministic and isolated from real user storage.

## 13. Replace template README with Terminote documentation

Suggested labels: `documentation`

### Current gap
`README.md` describes the React/Vite starter rather than Terminote.

### Reader scenario
A new user or contributor needs to understand the app, where notes live, how to back them up, and how to develop it.

### Acceptance criteria
- [ ] Explain Terminote's purpose and implemented features.
- [ ] Include a screenshot and verified deployment link, if available.
- [ ] Document keyboard modes, shortcuts, folders, board view, and themes.
- [ ] Explain browser-local storage, origin/device limitations, and data-loss risks.
- [ ] Document backup/import behavior accurately, including replacement semantics until changed.
- [ ] Include development, build, lint, test (when available), and deployment instructions.
- [ ] Distinguish implemented features from roadmap items.
