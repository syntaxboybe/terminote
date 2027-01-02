import { useEffect, useMemo, useState } from 'react'
import type { ChangeEvent, CSSProperties, FormEvent, InputHTMLAttributes, ReactNode } from 'react'
import type { Note, NoteStatus } from './backup'
import BrandLogo from './BrandLogo'
import Changelog from './Changelog'
import { ensureFontLoaded, FONT_PRESETS, sanitizeCustomFontName } from './fonts'
import type { FontPreference } from './fonts'
import { hasFollowingFolderSibling, isFolderOrDescendant, normalizeFolderTree } from './folders'
import type { TableStyle } from './markdownTables'
import MobileBoardView from './MobileBoardView'
import MobileEditorView from './MobileEditorView'
import { extractNoteExcerpt } from './mobileMarkdownTools'
import { useMobileDrag } from './mobileDrag'
import { findHighlightRanges, matchesFolderSearch, normalizeSearchText } from './search'
import { formatApkSize } from './apkRelease'
import type { AvailableMobileUpdate } from './mobileUpdate'
import { getApkDownloadPageUrl, isAndroidApp, registerAndroidBackHandler } from './nativeBridge'
import type { NativeUpdateState } from './nativeBridge'
import type { MarkdownImageRef, StoredImage } from './noteImages'
import { clampRadius, MAX_RADIUS, MIN_RADIUS, RADIUS_PRESETS } from './radius'
import type { SyncMode } from './SyncModal'

export type MobileTab = 'notes' | 'folders' | 'tags' | 'trash'

type MobileScreen =
  | { kind: 'tab'; tab: MobileTab }
  | { kind: 'editor'; noteId: string; returnTab: MobileTab; initialMode: 'edit' | 'preview' }

type MobileSheet = 'none' | 'settings' | 'palette' | 'font' | 'io' | 'list-more' | { kind: 'folder-actions'; folder: string }

type ThemeOption<T extends string> = { value: T; label: string }

type MobileWorkspaceProps<T extends string> = {
  notes: Note[]
  filteredNotes: Note[]
  folders: string[]
  visibleFolders: string[]
  hiddenFolders: string[]
  expandedFolders: string[]
  showHidden: boolean
  images: Record<string, StoredImage>
  saveState: 'saved' | 'saving' | 'error'
  folderFilter: string
  query: string
  viewMode: 'list' | 'kanban'
  bulkSelecting: boolean
  activeSelectedIds: string[]
  allFilteredSelected: boolean
  theme: T
  themes: ThemeOption<T>[]
  radiusPx: number
  fontPref: FontPreference
  syncMode: SyncMode
  changelogOpen: boolean
  appVersion: string
  updateReady: boolean
  availableUpdate?: AvailableMobileUpdate | null
  updatePromptOpen?: boolean
  updateStatus?: { state: NativeUpdateState | 'checking' | 'up-to-date' | 'idle'; detail?: string }
  formatDate: (timestamp: number) => string
  formatStatusLabel: (status: NoteStatus) => string
  onApplyUpdate: () => void
  onOpenUpdatePrompt?: () => void
  onDismissUpdatePrompt?: () => void
  onCheckForUpdates?: () => void
  onSetFolderFilter: (folder: string) => void
  onSetQuery: (query: string) => void
  onSetViewMode: (mode: 'list' | 'kanban') => void
  onSetTheme: (theme: T) => void
  onSetRadiusPx: (px: number) => void
  onSetFontPref: (pref: FontPreference) => void
  onToggleShowHidden: () => void
  onSetChangelogOpen: (open: boolean) => void
  onCreateNote: (targetFolder?: string) => string
  onUpdateNote: (noteId: string, patch: Partial<Note>) => void
  onToggleNotePin: (noteId: string) => void
  onToggleNoteHidden: (noteId: string) => void
  onRequestDeleteNote: (noteId: string) => void
  onRestoreFromTrash: (noteId: string) => void
  onPermanentlyDelete: (noteId: string) => void
  onEmptyTrash: () => void
  onToggleNoteSelected: (noteId: string) => void
  onToggleSelectAllFiltered: () => void
  onClearBulkSelection: () => void
  onStartBulkSelect: () => void
  onBulkTrash: () => void
  onBulkRestore: () => void
  onBulkPermanentDelete: () => void
  onAddFolder: (parent?: string | null) => void
  onRenameFolder: (folder: string) => void
  onDeleteFolder: (folder: string) => void
  onToggleFolderHidden: (folder: string) => void
  onToggleFolderExpanded: (folder: string) => void
  onReorderNote: (sourceId: string, targetId: string, position: 'before' | 'after', pinnedOverride?: boolean) => void
  onMoveNoteToFolder: (noteId: string, folder: string) => void
  onReorderFolder: (sourceFolder: string, targetFolder: string, position: 'before' | 'after') => void
  onMoveFolderToParent: (sourceFolder: string, targetParent: string) => void
  onPresentNote: (noteId: string, tableStyles: Record<string, TableStyle>) => void
  onPresentFolder: (folder: string) => void
  onPresentFilteredNotes: () => void
  onExportMarkdown: (note: Note) => void
  onExportWorkspace: () => void
  onExportFolder: (folder: string) => void
  onImportFiles: (event: ChangeEvent<HTMLInputElement>) => void
  folderImportSupported: boolean
  onAddImages: (files: File[]) => Promise<{ added: StoredImage[]; errors: string[] }>
  onRemoveImageFromNote: (noteId: string, ref: MarkdownImageRef) => void
  onOpenSketch?: (noteId: string, options?: { editingImageId?: string; insertAt?: { start: number; end: number } }) => void
  onOpenScan?: (noteId: string, options?: { insertAt?: { start: number; end: number } }) => void
  onRetrySave: () => void
  onOpenSyncModal: () => void
}

export default function MobileWorkspace<T extends string>({
  notes,
  filteredNotes,
  folders,
  visibleFolders,
  hiddenFolders,
  expandedFolders,
  showHidden,
  images,
  saveState,
  folderFilter,
  query,
  viewMode,
  bulkSelecting,
  activeSelectedIds,
  allFilteredSelected,
  theme,
  themes,
  radiusPx,
  fontPref,
  syncMode,
  changelogOpen,
  appVersion,
  updateReady,
  availableUpdate = null,
  updatePromptOpen = false,
  updateStatus = { state: 'idle' },
  formatDate,
  formatStatusLabel,
  onApplyUpdate,
  onOpenUpdatePrompt,
  onDismissUpdatePrompt,
  onCheckForUpdates,
  onSetFolderFilter,
  onSetQuery,
  onSetViewMode,
  onSetTheme,
  onSetRadiusPx,
  onSetFontPref,
  onToggleShowHidden,
  onSetChangelogOpen,
  onCreateNote,
  onUpdateNote,
  onToggleNotePin,
  onToggleNoteHidden,
  onRequestDeleteNote,
  onRestoreFromTrash,
  onPermanentlyDelete,
  onEmptyTrash,
  onToggleNoteSelected,
  onToggleSelectAllFiltered,
  onClearBulkSelection,
  onStartBulkSelect,
  onBulkTrash,
  onBulkRestore,
  onBulkPermanentDelete,
  onAddFolder,
  onRenameFolder,
  onDeleteFolder,
  onToggleFolderHidden,
  onToggleFolderExpanded,
  onReorderNote,
  onMoveNoteToFolder,
  onReorderFolder,
  onMoveFolderToParent,
  onPresentNote,
  onPresentFolder,
  onPresentFilteredNotes,
  onExportMarkdown,
  onExportWorkspace,
  onExportFolder,
  onImportFiles,
  folderImportSupported,
  onAddImages,
  onRemoveImageFromNote,
  onOpenSketch,
  onOpenScan,
  onRetrySave,
  onOpenSyncModal,
}: MobileWorkspaceProps<T>) {
  const [screen, setScreen] = useState<MobileScreen>({ kind: 'tab', tab: 'folders' })
  const [tagFilter, setTagFilter] = useState<string | null>(null)
  const [sheet, setSheet] = useState<MobileSheet>('none')
  const [customRadiusDraft, setCustomRadiusDraft] = useState(String(radiusPx))
  const [customFontDraft, setCustomFontDraft] = useState(fontPref.kind === 'custom' ? fontPref.name : '')
  const [folderQuery, setFolderQuery] = useState('')
  const [tagQuery, setTagQuery] = useState('')

  function renderHighlighted(text: string, needle: string): ReactNode {
    const ranges = findHighlightRanges(text, needle)
    if (!ranges.length) return text
    const parts: ReactNode[] = []
    let cursor = 0
    for (const range of ranges) {
      if (range.start > cursor) parts.push(text.slice(cursor, range.start))
      parts.push(<mark key={`${range.start}-${range.end}`}>{text.slice(range.start, range.end)}</mark>)
      cursor = range.end
    }
    if (cursor < text.length) parts.push(text.slice(cursor))
    return parts
  }

  const { activeDrag, dropTarget, startPointerTracking, shouldSuppressClick } = useMobileDrag({
    onCommit: (drag, target) => {
      if (drag.kind === 'note') {
        if (target.kind === 'note') {
          const sourceNote = notes.find((item) => item.id === drag.id)
          const pinnedOverride = Boolean(sourceNote?.pinned) !== target.pinned ? target.pinned : undefined
          onReorderNote(drag.id, target.id, target.position, pinnedOverride)
        } else if (target.kind === 'note-folder') {
          onMoveNoteToFolder(drag.id, target.folder)
        }
        return
      }
      if (drag.kind === 'board-note') {
        if (target.kind === 'board-note') {
          onReorderNote(drag.id, target.id, target.position)
        } else if (target.kind === 'board-status') {
          onUpdateNote(drag.id, { status: target.status })
        }
        return
      }
      if (drag.kind === 'folder') {
        if (target.kind === 'folder-root') {
          onMoveFolderToParent(drag.id, '')
        } else if (target.kind === 'folder') {
          if (target.mode === 'into') {
            onMoveFolderToParent(drag.id, target.folder)
          } else {
            onReorderFolder(drag.id, target.folder, target.mode)
          }
        }
      }
    },
  })

  const activeTab: MobileTab = screen.kind === 'tab' ? screen.tab : screen.returnTab
  const rawEditingNote = screen.kind === 'editor' ? notes.find((item) => item.id === screen.noteId) : undefined
  const editingNote = rawEditingNote && (screen.kind === 'editor' && screen.returnTab !== 'trash' && rawEditingNote.deletedAt !== undefined)
    ? undefined
    : rawEditingNote

  useEffect(() => {
    if (sheet === 'none') return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setSheet('none')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sheet])

  const displayedNotes = useMemo(() => {
    if (!tagFilter) return filteredNotes
    const target = tagFilter.toLowerCase()
    return filteredNotes.filter((note) => note.tags.some((t) => t.toLowerCase() === target))
  }, [filteredNotes, tagFilter])

  const pinnedNotes = useMemo(
    () => (activeTab === 'trash' ? [] : displayedNotes.filter((note) => note.pinned === true)),
    [activeTab, displayedNotes],
  )
  const recentNotes = useMemo(
    () => (activeTab === 'trash' ? displayedNotes : displayedNotes.filter((note) => !note.pinned)),
    [activeTab, displayedNotes],
  )

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const note of notes) {
      if (note.deletedAt !== undefined) continue
      if (!showHidden && note.hidden) continue
      for (const tag of note.tags) {
        const clean = tag.trim()
        if (!clean) continue
        counts.set(clean, (counts.get(clean) ?? 0) + 1)
      }
    }
    return [...counts.entries()].sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
  }, [notes, showHidden])

  const activeThemeLabel = themes.find((item) => item.value === theme)?.label ?? theme
  const activeFontLabel = fontPref.kind === 'custom'
    ? fontPref.name
    : (FONT_PRESETS.find((item) => item.id === fontPref.id)?.label ?? 'JetBrainsMono Nerd Font')
  const syncBadgeLabel = syncMode === 'bridge' ? 'live' : syncMode === 'folder' ? 'folder' : 'local'
  const displayedFolders = useMemo(() => {
    if (!folderQuery.trim()) return visibleFolders
    const allowed = normalizeFolderTree(folders).filter(
      (folder) => showHidden || !hiddenFolders.some((hidden) => isFolderOrDescendant(folder, hidden)),
    )
    const matched = new Set<string>()
    for (const folder of allowed) {
      if (matchesFolderSearch(folder, folderQuery)) {
        matched.add(folder)
        const parts = folder.split('/')
        for (let i = 1; i < parts.length; i += 1) {
          matched.add(parts.slice(0, i).join('/'))
        }
      }
    }
    return allowed.filter((folder) => matched.has(folder))
  }, [folderQuery, visibleFolders, folders, showHidden, hiddenFolders])

  const displayedTags = useMemo(() => {
    const needle = normalizeSearchText(tagQuery).trim()
    if (!needle) return tagCounts
    return tagCounts.filter(([tag]) => normalizeSearchText(tag).includes(needle))
  }, [tagCounts, tagQuery])

  useEffect(() => {
    return registerAndroidBackHandler(() => {
      if (sheet !== 'none') {
        setSheet('none')
        return true
      }
      if (screen.kind === 'editor') {
        setScreen({ kind: 'tab', tab: screen.returnTab })
        return true
      }
      if (changelogOpen) {
        onSetChangelogOpen(false)
        return true
      }
      if (tagFilter) {
        setTagFilter(null)
        return true
      }
      if (screen.tab !== 'folders') {
        setScreen({ kind: 'tab', tab: 'folders' })
        if (folderFilter === 'Trash') onSetFolderFilter('All notes')
        return true
      }
      return false
    })
  }, [sheet, screen, changelogOpen, onSetChangelogOpen, tagFilter, folderFilter, onSetFolderFilter])

  function switchTab(nextTab: MobileTab) {
    onSetChangelogOpen(false)
    onClearBulkSelection()
    if (nextTab === 'trash') {
      setTagFilter(null)
      onSetFolderFilter('Trash')
    } else if (nextTab === 'notes') {
      if (folderFilter === 'Trash') onSetFolderFilter('All notes')
    }
    setScreen({ kind: 'tab', tab: nextTab })
  }

  function openNoteInEditor(note: Note, forcedMode?: 'edit' | 'preview') {
    const initialMode = forcedMode ?? (note.body.trim().length > 0 ? 'preview' : 'edit')
    setScreen({
      kind: 'editor',
      noteId: note.id,
      returnTab: activeTab,
      initialMode,
    })
  }

  function handleCreateNewNote() {
    onSetChangelogOpen(false)
    const targetFolder = folderFilter !== 'All notes' && folderFilter !== 'Trash' ? folderFilter : ''
    if (folderFilter === 'Trash') onSetFolderFilter('All notes')
    setTagFilter(null)
    const newId = onCreateNote(targetFolder)
    setScreen({
      kind: 'editor',
      noteId: newId,
      returnTab: 'notes',
      initialMode: 'edit',
    })
  }

  function openFolderInNotes(folder: string) {
    setTagFilter(null)
    onSetFolderFilter(folder)
    setScreen({ kind: 'tab', tab: 'notes' })
  }

  function openTagInNotes(tag: string) {
    if (folderFilter === 'Trash') onSetFolderFilter('All notes')
    setTagFilter(tag)
    setScreen({ kind: 'tab', tab: 'notes' })
  }

  // Fullscreen Editor view
  if (!changelogOpen && screen.kind === 'editor' && editingNote) {
    const returnLabel = screen.returnTab === 'trash'
      ? 'trash'
      : editingNote.folder
        ? (editingNote.folder.split('/').pop() || 'notes')
        : 'notes'
    return (
      <div className="m-shell">
        <MobileEditorView
          key={`${editingNote.id}:${screen.initialMode}`}
          note={editingNote}
          notes={notes}
          returnLabel={returnLabel}
          initialMode={screen.initialMode}
          images={images}
          saveState={saveState}
          formatDate={formatDate}
          formatStatusLabel={formatStatusLabel}
          onBack={() => setScreen({ kind: 'tab', tab: screen.returnTab })}
          onUpdateNote={onUpdateNote}
          onTogglePin={onToggleNotePin}
          onToggleHidden={onToggleNoteHidden}
          onPresentNote={onPresentNote}
          onExportMarkdown={onExportMarkdown}
          onDeleteNote={(id) => {
            onRequestDeleteNote(id)
          }}
          onRestoreNote={(id) => {
            onRestoreFromTrash(id)
            setScreen({ kind: 'tab', tab: 'notes' })
          }}
          onPermanentDeleteNote={(id) => {
            onPermanentlyDelete(id)
          }}
          onAddImages={onAddImages}
          onRemoveImageFromNote={onRemoveImageFromNote}
          onOpenSketch={onOpenSketch}
          onOpenScan={onOpenScan}
          onSelectTag={(tag) => openTagInNotes(tag)}
          onRetrySave={onRetrySave}
        />
      </div>
    )
  }

  const scopeTitle = activeTab === 'trash'
    ? 'Trash'
    : tagFilter
      ? `#${tagFilter}`
      : folderFilter === 'All notes'
        ? 'All notes'
        : (folderFilter.split('/').pop() || folderFilter)

  const mobilePaneLabel = changelogOpen
    ? '[releases]'
    : activeTab === 'folders'
      ? '[folders]'
      : activeTab === 'tags'
        ? '[tags]'
        : activeTab === 'trash'
          ? '[trash]'
          : viewMode === 'kanban'
            ? '[board]'
            : '[notes]'

  const mobilePaneKind = changelogOpen
    ? 'changelog'
    : activeTab === 'folders'
      ? 'sidebar'
      : 'list'

  function renderNoteCard(note: Note) {
    const isBulkSelected = activeSelectedIds.includes(note.id)
    const excerpt = extractNoteExcerpt(note.body)
    const isTrashTab = activeTab === 'trash'
    const canDragNote = !isTrashTab && !bulkSelecting
    const isDraggingThis = activeDrag?.kind === 'note' && activeDrag.id === note.id
    const dropPos = dropTarget?.kind === 'note' && dropTarget.id === note.id ? dropTarget.position : null
    return (
      <article
        key={note.id}
        data-note-id={note.id}
        data-drop-note-id={canDragNote ? note.id : undefined}
        data-drop-note-pinned={canDragNote ? String(Boolean(note.pinned)) : undefined}
        className={`m-note-card ${isBulkSelected ? 'bulk-selected' : ''} ${note.hidden ? 'hidden-note' : ''} ${isDraggingThis ? 'm-dragging' : ''} ${dropPos ? `drop-${dropPos}` : ''}`.trim()}
      >
        <div className="m-note-card-body">
          {bulkSelecting && (
            <button
              type="button"
              className={`m-bulk-check ${isBulkSelected ? 'checked' : ''}`}
              aria-label={isBulkSelected ? `Deselect ${note.title || 'Untitled note'}` : `Select ${note.title || 'Untitled note'}`}
              aria-pressed={isBulkSelected}
              onClick={() => onToggleNoteSelected(note.id)}
            >
              {isBulkSelected ? '[x]' : '[ ]'}
            </button>
          )}
          {canDragNote && (
            <button
              type="button"
              className="m-drag-handle"
              aria-label={`Drag ${note.title || 'Untitled note'}`}
              onPointerDown={(event) => startPointerTracking(event, {
                kind: 'note',
                id: note.id,
                label: note.title || 'Untitled note',
                immediate: true,
              })}
            >
              ::
            </button>
          )}
          <button
            type="button"
            className="m-note-card-main"
            onPointerDown={canDragNote ? (event) => startPointerTracking(event, {
              kind: 'note',
              id: note.id,
              label: note.title || 'Untitled note',
              immediate: false,
            }) : undefined}
            onClick={() => {
              if (shouldSuppressClick()) return
              if (bulkSelecting) onToggleNoteSelected(note.id)
              else openNoteInEditor(note)
            }}
          >
            <div className="m-note-card-top">
              <strong className="m-note-title">{renderHighlighted(note.title || 'Untitled note', query)}</strong>
              <time className="m-note-time">{formatDate(note.updatedAt)}</time>
            </div>
            {excerpt && <p className="m-note-excerpt">{renderHighlighted(excerpt, query)}</p>}
            <div className="m-note-card-meta">
              <span className="m-note-folder">{renderHighlighted(note.folder ? (note.folder.split('/').pop() || note.folder) : 'unfiled', query)}</span>
              <span className={`note-status ${note.status}`}>
                <i className={note.status} aria-hidden="true" />
                {formatStatusLabel(note.status)}
              </span>
            </div>
          </button>
        </div>
        {isTrashTab && !bulkSelecting && (
          <div className="m-trash-card-actions">
            <button type="button" aria-label={`Restore ${note.title || 'Untitled note'}`} onClick={() => onRestoreFromTrash(note.id)}>
              [restore]
            </button>
            <button type="button" className="danger" aria-label={`Delete ${note.title || 'Untitled note'} permanently`} onClick={() => onPermanentlyDelete(note.id)}>
              [delete]
            </button>
          </div>
        )}
      </article>
    )
  }

  return (
    <div className="m-shell">
      <header className="m-topbar">
        <div className="m-brand">
          <BrandLogo />
          <span>terminote</span>
        </div>
        <div className="m-topbar-actions">
          {(updateReady || availableUpdate) && (
            <button
              type="button"
              className="m-top-btn active"
              aria-label="Update available"
              onClick={() => (onOpenUpdatePrompt ? onOpenUpdatePrompt() : onApplyUpdate())}
            >
              [update]
            </button>
          )}
          <button
            type="button"
            className="m-top-btn"
            aria-label="Choose theme"
            onClick={() => {
              setCustomRadiusDraft(String(radiusPx))
              setSheet('palette')
            }}
          >
            [palette]
          </button>
          <button
            type="button"
            className="m-top-btn"
            aria-label="Workspace settings"
            onClick={() => setSheet('settings')}
          >
            [settings]
          </button>
        </div>
      </header>

      <div className={`m-pane-frame m-pane-frame-${mobilePaneKind} pane-focused`}>
        <div className="m-pane-frame-head" aria-hidden="true">
          <span className="m-pane-frame-label">{mobilePaneLabel}</span>
        </div>
        <div className="m-content">
        {changelogOpen ? (
          <div className="m-changelog-wrap">
            <div className="m-subhead">
              <button type="button" className="m-back-btn" aria-label="Back to notes" onClick={() => onSetChangelogOpen(false)}>
                [← back]
              </button>
            </div>
            <Changelog version={appVersion} />
          </div>
        ) : activeTab === 'notes' || activeTab === 'trash' ? (
          <section className="m-view m-notes-view" aria-label={activeTab === 'trash' ? 'Trash notes' : 'Notes list'}>
            <div className="m-view-head">
              <div className="m-view-title-block">
                <h1>{scopeTitle}</h1>
                <span>{`${displayedNotes.length} note${displayedNotes.length === 1 ? '' : 's'}`}</span>
              </div>
              <div className="m-view-actions">
                {activeTab === 'notes' && (
                  <button
                    type="button"
                    className={`m-tool-btn ${viewMode === 'kanban' ? 'active' : ''}`}
                    aria-label={viewMode === 'kanban' ? 'List view' : 'Board view'}
                    onClick={() => onSetViewMode(viewMode === 'kanban' ? 'list' : 'kanban')}
                  >
                    {viewMode === 'kanban' ? '[list]' : '[board]'}
                  </button>
                )}
                {activeTab === 'trash' ? (
                  <button
                    type="button"
                    className="m-tool-btn danger"
                    aria-label="Empty Trash"
                    disabled={!displayedNotes.length}
                    onClick={onEmptyTrash}
                  >
                    [empty trash]
                  </button>
                ) : (
                  <button
                    type="button"
                    className="m-tool-btn"
                    aria-label="More list actions"
                    onClick={() => setSheet('list-more')}
                  >
                    [more]
                  </button>
                )}
              </div>
            </div>

            <div className="m-search-row">
              <label className="m-search">
                <span aria-hidden="true">⌕</span>
                <input
                  type="text"
                  aria-label="Search notes"
                  value={query}
                  onChange={(event) => onSetQuery(event.target.value)}
                  placeholder="Search notes"
                />
                {query && (
                  <button type="button" className="m-search-clear" aria-label="Clear search" onClick={() => onSetQuery('')}>
                    [clear]
                  </button>
                )}
              </label>
            </div>

            {(tagFilter || (activeTab === 'notes' && folderFilter !== 'All notes')) && (
              <div className="m-filter-chips">
                {activeTab === 'notes' && folderFilter !== 'All notes' && (
                  <button
                    type="button"
                    className="m-filter-chip"
                    aria-label={`Clear folder filter ${folderFilter}`}
                    onClick={() => onSetFolderFilter('All notes')}
                  >
                    {`[folder: ${folderFilter.split('/').pop()} ×]`}
                  </button>
                )}
                {tagFilter && (
                  <button
                    type="button"
                    className="m-filter-chip"
                    aria-label={`Clear tag filter ${tagFilter}`}
                    onClick={() => setTagFilter(null)}
                  >
                    {`[#${tagFilter} ×]`}
                  </button>
                )}
              </div>
            )}

            {bulkSelecting && (
              <div className="m-bulk-bar" role="region" aria-label="Bulk note actions">
                <span>{`${activeSelectedIds.length} selected`}</span>
                <div className="m-bulk-actions">
                  <button type="button" onClick={onToggleSelectAllFiltered} disabled={!displayedNotes.length}>
                    {allFilteredSelected ? '[deselect all]' : '[select all]'}
                  </button>
                  {activeTab === 'trash' ? (
                    <>
                      <button type="button" onClick={onBulkRestore} disabled={!activeSelectedIds.length}>[restore]</button>
                      <button type="button" className="danger" onClick={onBulkPermanentDelete} disabled={!activeSelectedIds.length}>[delete]</button>
                    </>
                  ) : (
                    <button type="button" className="danger" onClick={onBulkTrash} disabled={!activeSelectedIds.length}>[trash]</button>
                  )}
                  <button type="button" onClick={onClearBulkSelection}>[done]</button>
                </div>
              </div>
            )}

            {activeTab === 'notes' && viewMode === 'kanban' ? (
              <MobileBoardView
                notes={displayedNotes}
                formatDate={formatDate}
                onOpenNote={(note) => {
                  if (!shouldSuppressClick()) openNoteInEditor(note)
                }}
                onChangeStatus={(id, nextStatus) => onUpdateNote(id, { status: nextStatus })}
                activeDrag={activeDrag}
                dropTarget={dropTarget}
                onStartDrag={startPointerTracking}
              />
            ) : (
              <div className="m-notes-list">
                {pinnedNotes.length > 0 && (
                  <div className="m-notes-group" aria-label="Pinned notes">
                    <h2 className="m-group-label">PINNED</h2>
                    {pinnedNotes.map(renderNoteCard)}
                  </div>
                )}
                {recentNotes.length > 0 && (
                  <div className="m-notes-group" aria-label={activeTab === 'trash' ? 'Trashed notes' : 'Recent notes'}>
                    {pinnedNotes.length > 0 && <h2 className="m-group-label">RECENT</h2>}
                    {recentNotes.map(renderNoteCard)}
                  </div>
                )}
                {!displayedNotes.length && (
                  <div className="m-empty-state">
                    <p>{activeTab === 'trash' ? 'Trash is empty.' : 'No notes found.'}</p>
                    {activeTab === 'notes' && (
                      <button type="button" className="primary-button" onClick={handleCreateNewNote}>
                        [create note]
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        ) : activeTab === 'folders' ? (
          <section className="m-view m-folders-view" aria-label="Folders">
            <div className="m-view-head">
              <div className="m-view-title-block">
                <h1>Folders</h1>
                <span>{`${displayedFolders.length} folder${displayedFolders.length === 1 ? '' : 's'}`}</span>
              </div>
              <div className="m-view-actions">
                <button
                  type="button"
                  className={`m-tool-btn ${showHidden ? 'active' : ''}`}
                  aria-label={showHidden ? 'Hide hidden folders' : 'Show hidden folders'}
                  onClick={onToggleShowHidden}
                >
                  {showHidden ? '[hide hidden]' : '[unhide]'}
                </button>
                <button type="button" className="m-tool-btn active" aria-label="Add folder" onClick={() => onAddFolder(null)}>
                  [new]
                </button>
              </div>
            </div>

            <label className="m-search">
              <span aria-hidden="true">⌕</span>
              <input
                type="search"
                aria-label="Search folders"
                value={folderQuery}
                onChange={(event) => setFolderQuery(event.target.value)}
                placeholder="Search folders"
              />
              {folderQuery && (
                <button type="button" className="m-search-clear" aria-label="Clear folder search" onClick={() => setFolderQuery('')}>
                  [x]
                </button>
              )}
            </label>

            <button
              type="button"
              data-drop-folder-root="true"
              className={`m-all-notes-row ${folderFilter === 'All notes' ? 'selected' : ''} ${dropTarget?.kind === 'folder-root' ? 'drop-into' : ''}`.trim()}
              onClick={() => openFolderInNotes('All notes')}
            >
              <span>{activeDrag?.kind === 'folder' ? 'All notes (drop to move to root)' : 'All notes'}</span>
              <b>{notes.filter((note) => note.deletedAt === undefined).length}</b>
            </button>

            <div className="m-folder-list">
              {displayedFolders.map((folder) => {
                const parts = folder.split('/')
                const depth = parts.length - 1
                const hasChildren = folders.some((child) => child.startsWith(`${folder}/`))
                const hasVisibleChildren = displayedFolders.some((child) => child.startsWith(`${folder}/`))
                const isExpanded = expandedFolders.includes(folder) || Boolean(folderQuery.trim())
                const count = notes.filter((note) => note.deletedAt === undefined && note.folder === folder).length
                const isDraggingThis = activeDrag?.kind === 'folder' && activeDrag.id === folder
                const folderDropMode = dropTarget?.kind === 'folder' && dropTarget.folder === folder ? dropTarget.mode : null
                return (
                  <div
                    key={folder}
                    data-drop-folder-row={folder}
                    className={`m-folder-row ${folderFilter === folder ? 'selected' : ''} ${hasChildren ? 'has-children' : ''} ${isDraggingThis ? 'm-dragging' : ''} ${folderDropMode ? `drop-${folderDropMode}` : ''}`.trim()}
                    style={{ '--folder-depth': depth } as CSSProperties}
                  >
                    {hasVisibleChildren && (
                      <svg className="m-folder-tree-parent-stem" viewBox="0 0 18 44" aria-hidden="true">
                        <path d="M 7 29 V 44" />
                      </svg>
                    )}
                    <button
                      type="button"
                      className="m-folder-main"
                      data-folder-name={folder}
                      onPointerDown={(event) => startPointerTracking(event, {
                        kind: 'folder',
                        id: folder,
                        label: parts[parts.length - 1] || folder,
                        immediate: false,
                      })}
                      onClick={() => {
                        if (shouldSuppressClick()) return
                        openFolderInNotes(folder)
                      }}
                    >
                      <span className="m-folder-tree-gutter" aria-hidden="true">
                        {Array.from({ length: depth }, (_, level) => {
                          const last = level === depth - 1
                          const branch = last ? folder : parts.slice(0, level + 2).join('/')
                          const continues = hasFollowingFolderSibling(displayedFolders, branch)
                          if (!last && !continues) return <span key={level} className="m-folder-tree-column empty" />
                          const path = last
                            ? (continues ? 'M 7 0 V 44 M 7 22 H 18' : 'M 7 0 V 22 H 18')
                            : 'M 7 0 V 44'
                          return (
                            <svg key={level} className="m-folder-tree-segment" viewBox="0 0 18 44">
                              <path d={path} />
                            </svg>
                          )
                        })}
                      </span>
                      <span className="folder-icon" aria-hidden="true" />
                      <span className="m-folder-name">{renderHighlighted(parts[parts.length - 1], folderQuery)}</span>
                    </button>
                    {hasChildren && (
                      <button
                        type="button"
                        className="m-folder-fold"
                        aria-label={isExpanded ? `Collapse ${folder}` : `Expand ${folder}`}
                        aria-expanded={isExpanded}
                        onClick={() => onToggleFolderExpanded(folder)}
                      >
                        {isExpanded ? '⌄' : '›'}
                      </button>
                    )}
                    <span className="m-folder-count">{count}</span>
                    <button
                      type="button"
                      className="m-drag-handle m-folder-drag-handle"
                      aria-label={`Drag folder ${folder}`}
                      onPointerDown={(event) => startPointerTracking(event, {
                        kind: 'folder',
                        id: folder,
                        label: parts[parts.length - 1] || folder,
                        immediate: true,
                      })}
                    >
                      ::
                    </button>
                    <button
                      type="button"
                      className="m-folder-more"
                      aria-label={`More actions for ${folder}`}
                      onClick={() => setSheet({ kind: 'folder-actions', folder })}
                    >
                      [more]
                    </button>
                  </div>
                )
              })}
              {!displayedFolders.length && (
                <div className="m-empty-state">
                  <p>{folderQuery.trim() ? 'No matching folders.' : 'No folders yet.'}</p>
                  {!folderQuery.trim() && (
                    <button type="button" className="primary-button" aria-label="Add new folder" onClick={() => onAddFolder(null)}>
                      [add new folder]
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>
        ) : (
          <section className="m-view m-tags-view" aria-label="Tags">
            <div className="m-view-head">
              <div className="m-view-title-block">
                <h1>Tags</h1>
                <span>{`${displayedTags.length} tag${displayedTags.length === 1 ? '' : 's'}`}</span>
              </div>
            </div>
            <label className="m-search">
              <span aria-hidden="true">⌕</span>
              <input
                type="search"
                aria-label="Search tags"
                value={tagQuery}
                onChange={(event) => setTagQuery(event.target.value)}
                placeholder="Search tags"
              />
              {tagQuery && (
                <button type="button" className="m-search-clear" aria-label="Clear tag search" onClick={() => setTagQuery('')}>
                  [x]
                </button>
              )}
            </label>
            <div className="m-tag-list">
              {displayedTags.map(([tag, count]) => (
                <button
                  key={tag}
                  type="button"
                  className="m-tag-row"
                  onClick={() => openTagInNotes(tag)}
                >
                  <span>#{renderHighlighted(tag, tagQuery)}</span>
                  <b>{count}</b>
                </button>
              ))}
              {!displayedTags.length && (
                <div className="m-empty-state">
                  <p>No tags yet. Add tags inside any note to group them here.</p>
                </div>
              )}
            </div>
          </section>
        )}
        </div>
      </div>

      {activeDrag?.kind === 'note' && (
        <div className="m-folder-drop-strip" role="region" aria-label="Drop note into folder">
          <span className="m-folder-drop-label">MOVE TO:</span>
          <div className="m-folder-drop-chips">
            <span
              data-drop-note-folder=""
              className={`m-folder-drop-chip ${dropTarget?.kind === 'note-folder' && dropTarget.folder === '' ? 'active' : ''}`}
            >
              [unfiled]
            </span>
            {visibleFolders.map((folder) => (
              <span
                key={folder}
                data-drop-note-folder={folder}
                className={`m-folder-drop-chip ${dropTarget?.kind === 'note-folder' && dropTarget.folder === folder ? 'active' : ''}`}
              >
                {`[${folder.split('/').pop() || folder}]`}
              </span>
            ))}
          </div>
        </div>
      )}

      {activeDrag && (
        <div
          className="m-drag-ghost"
          aria-hidden="true"
          style={{ transform: `translate3d(${Math.round(activeDrag.x + 12)}px, ${Math.round(activeDrag.y - 24)}px, 0)` }}
        >
          <span className="m-drag-ghost-tag">{activeDrag.kind === 'folder' ? 'FOLDER' : 'NOTE'}</span>
          <strong>{activeDrag.label}</strong>
        </div>
      )}

      <nav className="m-bottom-nav" aria-label="Mobile navigation">
        <button
          type="button"
          className={!changelogOpen && activeTab === 'folders' ? 'active' : undefined}
          aria-current={!changelogOpen && activeTab === 'folders' ? 'page' : undefined}
          onClick={() => switchTab('folders')}
        >
          [folders]
        </button>
        <button
          type="button"
          className={!changelogOpen && activeTab === 'notes' ? 'active' : undefined}
          aria-current={!changelogOpen && activeTab === 'notes' ? 'page' : undefined}
          onClick={() => switchTab('notes')}
        >
          [notes]
        </button>
        <button
          type="button"
          className="m-nav-new"
          aria-label="New note"
          onClick={handleCreateNewNote}
        >
          [new]
        </button>
        <button
          type="button"
          className={!changelogOpen && activeTab === 'tags' ? 'active' : undefined}
          aria-current={!changelogOpen && activeTab === 'tags' ? 'page' : undefined}
          onClick={() => switchTab('tags')}
        >
          [tags]
        </button>
        <button
          type="button"
          className={!changelogOpen && activeTab === 'trash' ? 'active' : undefined}
          aria-current={!changelogOpen && activeTab === 'trash' ? 'page' : undefined}
          onClick={() => switchTab('trash')}
        >
          [trash]
        </button>
      </nav>

      {sheet !== 'none' && (
        <div
          className="m-sheet-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSheet('none')
          }}
        >
          {sheet === 'settings' && (
            <section className="m-sheet" role="dialog" aria-modal="true" aria-label="Workspace settings">
              <div className="m-sheet-head">
                <h2>Workspace</h2>
                <button type="button" aria-label="Close settings" onClick={() => setSheet('none')}>[close]</button>
              </div>
              <div className="m-sheet-list">
                <button type="button" onClick={() => { setSheet('none'); onOpenSyncModal() }}>
                  <span>[sync &amp; agent bridge]</span>
                  <small className={syncMode !== 'browser' ? 'active' : undefined}>{syncBadgeLabel}</small>
                </button>
                <button type="button" onClick={() => setSheet('io')}>
                  <span>[import &amp; export]</span>
                </button>
                <button type="button" onClick={() => { setCustomRadiusDraft(String(radiusPx)); setSheet('palette') }}>
                  <span>[palette]</span>
                  <small>{activeThemeLabel}</small>
                </button>
                <button type="button" onClick={() => { setCustomFontDraft(fontPref.kind === 'custom' ? fontPref.name : ''); ensureFontLoaded({ kind: 'preset', id: 'iosevka' }); setSheet('font') }}>
                  <span>[font]</span>
                  <small>{activeFontLabel}</small>
                </button>
                <button type="button" onClick={() => { onToggleShowHidden(); setSheet('none') }}>
                  <span>{showHidden ? '[hide hidden items]' : '[show hidden items]'}</span>
                </button>
                <button type="button" onClick={() => { onSetChangelogOpen(!changelogOpen); setSheet('none') }}>
                  <span>{changelogOpen ? '[back to notes]' : '[release notes]'}</span>
                  <small>{`v${appVersion}`}</small>
                </button>
                {onCheckForUpdates && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (availableUpdate && onOpenUpdatePrompt) {
                          setSheet('none')
                          onOpenUpdatePrompt()
                        } else {
                          onCheckForUpdates()
                        }
                      }}
                    >
                      <span>{availableUpdate ? '[update available]' : '[check for updates]'}</span>
                      <small className={availableUpdate ? 'active' : undefined}>
                        {availableUpdate
                          ? `v${availableUpdate.version}`
                          : updateStatus.state === 'checking'
                            ? 'checking...'
                            : updateStatus.state === 'up-to-date'
                              ? 'up to date'
                              : updateStatus.state === 'error'
                                ? 'retry'
                                : `v${appVersion}`}
                      </small>
                    </button>
                    {updateStatus.state === 'error' && updateStatus.detail && (
                      <p className="m-update-diag" role="status">{updateStatus.detail}</p>
                    )}
                  </>
                )}
                <a
                  className="m-sheet-link"
                  href={getApkDownloadPageUrl(import.meta.env.BASE_URL)}
                  target={isAndroidApp() ? '_blank' : undefined}
                  rel={isAndroidApp() ? 'noopener noreferrer' : undefined}
                >
                  <span>[android apk]</span>
                  <small>{isAndroidApp() ? 'updates & qr' : 'download & qr'}</small>
                </a>
                <a className="m-sheet-link" href="https://github.com/syntaxboybe/terminote" target="_blank" rel="noopener noreferrer">
                  <span>[github]</span>
                  <small>contribute</small>
                </a>
              </div>
            </section>
          )}

          {sheet === 'palette' && (
            <section className="m-sheet" role="dialog" aria-modal="true" aria-label="Choose theme and corner radius">
              <div className="m-sheet-head">
                <h2>Palette &amp; Radius</h2>
                <button type="button" aria-label="Close palette" onClick={() => setSheet('none')}>[close]</button>
              </div>
              <div className="m-sheet-list">
                {themes.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    className={theme === item.value ? 'selected' : undefined}
                    onClick={() => { onSetTheme(item.value); setSheet('none') }}
                  >
                    <span>{`[${item.label.replace(' · ', ' ').toLowerCase()}]`}</span>
                    {theme === item.value && <small className="active">active</small>}
                  </button>
                ))}
              </div>
              <div className="m-sheet-sub">
                <div className="radius-picker-head">
                  <span>CORNER RADIUS</span>
                  <span>{`${radiusPx}px`}</span>
                </div>
                <div className="radius-presets">
                  {RADIUS_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className={radiusPx === preset.px ? 'selected' : undefined}
                      aria-pressed={radiusPx === preset.px}
                      onClick={() => { onSetRadiusPx(preset.px); setCustomRadiusDraft(String(preset.px)) }}
                    >
                      {`[${preset.label} ${preset.px}px]`}
                    </button>
                  ))}
                </div>
                <form
                  className="radius-custom-form"
                  onSubmit={(event: FormEvent<HTMLFormElement>) => {
                    event.preventDefault()
                    const next = clampRadius(customRadiusDraft)
                    onSetRadiusPx(next)
                    setCustomRadiusDraft(String(next))
                  }}
                >
                  <input
                    type="number"
                    min={MIN_RADIUS}
                    max={MAX_RADIUS}
                    step={1}
                    aria-label="Custom corner radius in pixels"
                    value={customRadiusDraft}
                    onChange={(event) => setCustomRadiusDraft(event.target.value)}
                  />
                  <button type="submit">[apply]</button>
                </form>
              </div>
            </section>
          )}

          {sheet === 'font' && (
            <section className="m-sheet" role="dialog" aria-modal="true" aria-label="Choose font">
              <div className="m-sheet-head">
                <h2>Font</h2>
                <button type="button" aria-label="Close font picker" onClick={() => setSheet('none')}>[close]</button>
              </div>
              <div className="m-sheet-list">
                {FONT_PRESETS.map((item) => {
                  const selected = fontPref.kind === 'preset' && fontPref.id === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={selected ? 'selected' : undefined}
                      style={{ fontFamily: item.stack }}
                      onClick={() => { onSetFontPref({ kind: 'preset', id: item.id }); setSheet('none') }}
                    >
                      <span>{`[${item.label.toLowerCase()}]`}</span>
                      {selected && <small className="active">active</small>}
                    </button>
                  )
                })}
              </div>
              <form
                className="font-custom-form m-sheet-sub"
                onSubmit={(event: FormEvent<HTMLFormElement>) => {
                  event.preventDefault()
                  const safe = sanitizeCustomFontName(customFontDraft)
                  if (!safe) return
                  onSetFontPref({ kind: 'custom', name: safe })
                  setCustomFontDraft(safe)
                  setSheet('none')
                }}
              >
                <input
                  type="text"
                  aria-label="Custom font family"
                  placeholder="Custom font..."
                  value={customFontDraft}
                  onChange={(event) => setCustomFontDraft(event.target.value)}
                />
                <button type="submit">[apply]</button>
              </form>
            </section>
          )}

          {sheet === 'io' && (
            <section className="m-sheet" role="dialog" aria-modal="true" aria-label="Import and export">
              <div className="m-sheet-head">
                <h2>Import &amp; Export</h2>
                <button type="button" aria-label="Close import and export" onClick={() => setSheet('none')}>[close]</button>
              </div>
              <div className="m-sheet-list">
                <button type="button" onClick={() => { onExportWorkspace(); setSheet('none') }}>
                  <span>[export all data]</span>
                </button>
                <label className="m-sheet-file">
                  <span>[import data]</span>
                  <input type="file" accept=".zip,.json,.md,application/zip,application/json,text/markdown,text/plain" multiple onChange={(e) => { onImportFiles(e); setSheet('none') }} />
                </label>
                {folderImportSupported && (
                  <label className="m-sheet-file">
                    <span>[import folder]</span>
                    <input type="file" multiple {...({ webkitdirectory: '', directory: '' } as InputHTMLAttributes<HTMLInputElement>)} onChange={(e) => { onImportFiles(e); setSheet('none') }} />
                  </label>
                )}
              </div>
            </section>
          )}

          {sheet === 'list-more' && (
            <section className="m-sheet" role="dialog" aria-modal="true" aria-label="List actions">
              <div className="m-sheet-head">
                <h2>List actions</h2>
                <button type="button" aria-label="Close list actions" onClick={() => setSheet('none')}>[close]</button>
              </div>
              <div className="m-sheet-list">
                <button
                  type="button"
                  disabled={!displayedNotes.length && !bulkSelecting}
                  onClick={() => {
                    if (bulkSelecting) onClearBulkSelection()
                    else onStartBulkSelect()
                    setSheet('none')
                  }}
                >
                  <span>{bulkSelecting ? '[exit bulk select]' : '[select notes]'}</span>
                </button>
                <button
                  type="button"
                  disabled={!displayedNotes.length}
                  onClick={() => { onPresentFilteredNotes(); setSheet('none') }}
                >
                  <span>[present notes as slides]</span>
                </button>
              </div>
            </section>
          )}

          {typeof sheet === 'object' && sheet.kind === 'folder-actions' && (
            <section className="m-sheet" role="dialog" aria-modal="true" aria-label={`Folder actions for ${sheet.folder}`}>
              <div className="m-sheet-head">
                <h2>{sheet.folder.split('/').pop() || sheet.folder}</h2>
                <button type="button" aria-label="Close folder actions" onClick={() => setSheet('none')}>[close]</button>
              </div>
              <div className="m-sheet-list">
                <button type="button" onClick={() => { onAddFolder(sheet.folder); setSheet('none') }}>
                  <span>[create sub-folder]</span>
                </button>
                <button type="button" onClick={() => {
                  const newId = onCreateNote(sheet.folder)
                  setSheet('none')
                  setScreen({ kind: 'editor', noteId: newId, returnTab: 'folders', initialMode: 'edit' })
                }}>
                  <span>[create note here]</span>
                </button>
                <button type="button" onClick={() => { onExportFolder(sheet.folder); setSheet('none') }}>
                  <span>[export folder]</span>
                </button>
                <button
                  type="button"
                  disabled={!notes.some((n) => n.deletedAt === undefined && (showHidden || !n.hidden) && n.folder === sheet.folder)}
                  onClick={() => { onPresentFolder(sheet.folder); setSheet('none') }}
                >
                  <span>[present folder]</span>
                </button>
                <button type="button" onClick={() => { onToggleFolderHidden(sheet.folder); setSheet('none') }}>
                  <span>{hiddenFolders.includes(sheet.folder) ? '[show folder]' : '[hide folder]'}</span>
                </button>
                <button type="button" onClick={() => { onRenameFolder(sheet.folder); setSheet('none') }}>
                  <span>[rename folder]</span>
                </button>
                <button type="button" className="danger" onClick={() => { onDeleteFolder(sheet.folder); setSheet('none') }}>
                  <span>[delete folder]</span>
                </button>
              </div>
            </section>
          )}
        </div>
      )}
      {updatePromptOpen && availableUpdate && (
        <div
          className="modal-backdrop m-update-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && updateStatus.state !== 'downloading') {
              onDismissUpdatePrompt?.()
            }
          }}
        >
          <section className="confirm-modal m-update-modal" role="dialog" aria-modal="true" aria-labelledby="m-update-title">
            <div className="modal-copy">
              <p className="modal-eyebrow m-update-eyebrow">update available</p>
              <h2 id="m-update-title">{`Update Terminote to v${availableUpdate.version}?`}</h2>
              <p>
                {availableUpdate.kind === 'apk'
                  ? `A newer Android build${availableUpdate.sizeBytes ? ` (${formatApkSize(availableUpdate.sizeBytes)})` : ''} is ready. Your local notes and folders stay safe on this device.`
                  : 'A newer version of Terminote is ready. Tap update to reload with the latest changes—your local notes stay safe.'}
              </p>
              {updateStatus.state === 'downloading' && (
                <p className="m-update-status" role="status">Downloading update package…</p>
              )}
              {updateStatus.state === 'installing' && (
                <p className="m-update-status" role="status">Opening Android installer…</p>
              )}
              {updateStatus.state === 'permission' && (
                <p className="m-update-status m-update-warn" role="status">
                  {updateStatus.detail || 'Enable "Install unknown apps" for Terminote, then return and tap [update now].'}
                </p>
              )}
              {updateStatus.state === 'error' && (
                <p className="m-update-status m-update-error" role="status">
                  {updateStatus.detail || 'Update failed.'}{' '}
                  <a href={availableUpdate.downloadPageUrl} target="_blank" rel="noopener noreferrer">
                    [open download page]
                  </a>
                </p>
              )}
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="modal-cancel"
                disabled={updateStatus.state === 'downloading'}
                onClick={() => onDismissUpdatePrompt?.()}
              >
                [later]
              </button>
              <button
                type="button"
                className="modal-confirm rename-submit"
                disabled={updateStatus.state === 'downloading'}
                onClick={onApplyUpdate}
              >
                {updateStatus.state === 'downloading' ? '[downloading…]' : '[update now]'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
