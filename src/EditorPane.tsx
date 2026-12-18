import { useEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import type { Note, NoteStatus } from './backup'
import { renderMarkdown } from './markdown'
import { normalizeTags } from './tags'

const NOTE_STATUSES: NoteStatus[] = ['active', 'in-progress', 'done', 'archived']

export type EditorPaneHandle = {
  focusBody: () => void
  focusEditor: () => void
  openFind: () => void
  focusStatus: () => void
  setPreview: (value: boolean | ((current: boolean) => boolean)) => void
  closeMenus: () => void
}

type EditorPaneProps = {
  paneId: string
  note: Note | undefined
  isFocused: boolean
  saveState: 'saved' | 'saving' | 'error'
  formatDate: (timestamp: number) => string
  formatStatusLabel: (status: NoteStatus) => string
  highlightMatches: (text: string, query: string) => ReactNode
  onFocusPane: (paneId: string) => void
  onEnterInsertMode: () => void
  onEnterNormalMode: () => void
  onUpdateNote: (noteId: string, patch: Partial<Note>) => void
  onDeleteNote: (noteId: string) => void
  onToggleNoteHidden: (noteId: string) => void
  onExportMarkdown: (note: Note) => void
  onCreateNote: () => void
  onRetrySave: () => void
  onContextMenu: (event: ReactMouseEvent<HTMLElement>, paneId: string) => void
  registerHandle: (paneId: string, handle: EditorPaneHandle | null) => void
}

export default function EditorPane({
  paneId,
  note,
  isFocused,
  saveState,
  formatDate,
  formatStatusLabel,
  highlightMatches,
  onFocusPane,
  onEnterInsertMode,
  onEnterNormalMode,
  onUpdateNote,
  onDeleteNote,
  onToggleNoteHidden,
  onExportMarkdown,
  onCreateNote,
  onRetrySave,
  onContextMenu,
  registerHandle,
}: EditorPaneProps) {
  const [showPreview, setShowPreview] = useState(false)
  const [contentSearchOpen, setContentSearchOpen] = useState(false)
  const [contentQuery, setContentQuery] = useState('')
  const [matchState, setMatchState] = useState<{ key: string; index: number }>({ key: '', index: 0 })
  const [tagsEdit, setTagsEdit] = useState<{ noteId: string; base: string; value: string } | null>(null)
  const [editorMenuOpen, setEditorMenuOpen] = useState(false)

  const paneRef = useRef<HTMLElement>(null)
  const contentSearchRef = useRef<HTMLInputElement>(null)
  const statusStepperRef = useRef<HTMLDivElement>(null)
  const bodyInputRef = useRef<HTMLTextAreaElement>(null)
  const bodyHighlightRef = useRef<HTMLDivElement>(null)

  const noteTagsText = note ? note.tags.join(', ') : ''
  const tagsDraft = note && tagsEdit && tagsEdit.noteId === note.id && tagsEdit.base === noteTagsText
    ? tagsEdit.value
    : noteTagsText

  const matchKey = `${note?.id ?? ''}:${contentQuery}`
  const contentMatchIndex = matchState.key === matchKey ? matchState.index : 0

  const contentMatches = useMemo(() => {
    if (!note || !contentQuery) return []
    const escaped = contentQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return [...note.body.matchAll(new RegExp(escaped, 'gi'))]
  }, [note, contentQuery])

  useEffect(() => {
    if (!contentSearchOpen || !contentQuery || !note) return
    const index = note.body.toLocaleLowerCase().indexOf(contentQuery.toLocaleLowerCase())
    if (index < 0 || !bodyInputRef.current) return
    bodyInputRef.current.setSelectionRange(index, index + contentQuery.length)
  }, [contentSearchOpen, contentQuery, note])

  useEffect(() => {
    registerHandle(paneId, {
      focusBody: () => {
        window.setTimeout(() => bodyInputRef.current?.focus(), 0)
      },
      focusEditor: () => {
        window.setTimeout(() => {
          const target = paneRef.current?.querySelector<HTMLElement>('.body-input, .title-input')
          ;(target || paneRef.current)?.focus()
        }, 0)
      },
      openFind: () => {
        setContentSearchOpen(true)
        window.setTimeout(() => contentSearchRef.current?.focus(), 0)
      },
      focusStatus: () => {
        statusStepperRef.current?.focus()
      },
      setPreview: (value) => {
        setShowPreview(value)
      },
      closeMenus: () => {
        setEditorMenuOpen(false)
      },
    })
    return () => registerHandle(paneId, null)
  }, [paneId, registerHandle])

  function commitTags(value = tagsDraft) {
    if (!note) return
    const tags = normalizeTags(value)
    onUpdateNote(note.id, { tags })
    setTagsEdit(null)
  }

  function stepStatus(direction: -1 | 1) {
    if (!note) return
    const index = NOTE_STATUSES.indexOf(note.status)
    const next = NOTE_STATUSES[(index + direction + NOTE_STATUSES.length) % NOTE_STATUSES.length]
    onUpdateNote(note.id, { status: next })
  }

  function jumpToContentMatch(direction = 1) {
    if (!note || !contentMatches.length || !bodyInputRef.current) return
    const nextIndex = (contentMatchIndex + direction + contentMatches.length) % contentMatches.length
    const start = contentMatches[nextIndex].index ?? 0
    bodyInputRef.current.setSelectionRange(start, start + contentQuery.length)
    const line = note.body.slice(0, start).split('\n').length
    bodyInputRef.current.scrollTop = Math.max(0, (line - 3) * 13 * 1.8)
    setMatchState({ key: matchKey, index: nextIndex })
    onEnterNormalMode()
  }

  return (
    <section
      ref={paneRef}
      className={`editor ${isFocused ? 'pane-focused' : ''}`}
      data-pane="editor"
      data-pane-id={paneId}
      tabIndex={-1}
      onFocus={() => onFocusPane(paneId)}
      onMouseDown={() => onFocusPane(paneId)}
      onContextMenu={(event) => onContextMenu(event, paneId)}
    >
      {note ? (
        <>
          <div className="editor-toolbar">
            <div className="editor-search-wrap">
              {contentSearchOpen && (
                <>
                  <span>⌕</span>
                  <input
                    aria-label="Find in note"
                    ref={contentSearchRef}
                    onFocus={onEnterInsertMode}
                    value={contentQuery}
                    onChange={(event) => setContentQuery(event.target.value)}
                    placeholder="Find in note"
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        setContentSearchOpen(false)
                        setContentQuery('')
                      }
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        jumpToContentMatch(event.shiftKey ? -1 : 1)
                      }
                    }}
                  />
                  <span className="match-count">
                    {contentMatches.length ? `${contentMatchIndex + 1}/${contentMatches.length}` : '0/0'}
                  </span>
                  <button className="find-nav-button" onClick={() => jumpToContentMatch(-1)} aria-label="Previous match">[prev]</button>
                  <button className="find-nav-button" onClick={() => jumpToContentMatch(1)} aria-label="Next match">[next]</button>
                  <kbd>Ctrl F</kbd>
                </>
              )}
            </div>
            <div className="editor-menu-wrap">
              <button
                className="editor-find-button"
                data-tooltip="Find in note"
                aria-label="Find in note"
                onClick={() => {
                  setContentSearchOpen(true)
                  window.setTimeout(() => contentSearchRef.current?.focus(), 0)
                }}
              >
                [find]
              </button>
              <button
                className="kebab-button"
                aria-label="Open editor actions"
                aria-expanded={editorMenuOpen}
                onClick={() => setEditorMenuOpen((value) => !value)}
              >
                [menu]
              </button>
              {editorMenuOpen && (
                <div className="action-menu">
                  <button aria-label="Export note as Markdown" onClick={() => { onExportMarkdown(note); setEditorMenuOpen(false) }}>[export markdown]</button>
                  <button aria-label="Focus editor" onClick={() => { onFocusPane(paneId); setEditorMenuOpen(false) }}>[focus editor]</button>
                  <button aria-label={showPreview ? 'Edit note' : 'Preview note'} onClick={() => { setShowPreview((value) => !value); setEditorMenuOpen(false) }}>{showPreview ? '[edit note]' : '[preview note]'}</button>
                  <button aria-label={note.hidden ? 'Unhide note' : 'Hide note'} onClick={() => { onToggleNoteHidden(note.id); setEditorMenuOpen(false) }}>{note.hidden ? '[unhide note]' : '[hide note]'}</button>
                  <button className="danger" aria-label="Delete note" onClick={() => { onDeleteNote(note.id); setEditorMenuOpen(false) }}>[delete note]</button>
                </div>
              )}
            </div>
          </div>
          <input
            className="title-input"
            aria-label="Note title"
            onFocus={onEnterInsertMode}
            value={note.title}
            onChange={(event) => onUpdateNote(note.id, { title: event.target.value })}
            placeholder="Untitled note"
          />
          <div className="tag-row">
            <span>Tags</span>
            <input
              aria-label="Tags, comma separated"
              value={tagsDraft}
              onFocus={onEnterInsertMode}
              onChange={(event) => setTagsEdit({ noteId: note.id, base: noteTagsText, value: event.target.value })}
              onBlur={() => commitTags()}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  commitTags()
                  event.currentTarget.blur()
                }
              }}
              placeholder="work, idea"
            />
            <div className="status-control">
              <kbd className="status-keybind">[shift s]</kbd>
              <div
                ref={statusStepperRef}
                className="status-stepper"
                role="group"
                aria-label="Note status"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowLeft') {
                    event.preventDefault()
                    event.stopPropagation()
                    stepStatus(-1)
                  } else if (event.key === 'ArrowRight') {
                    event.preventDefault()
                    event.stopPropagation()
                    stepStatus(1)
                  }
                }}
              >
                <button type="button" className="status-step-button" aria-label="Previous status" onClick={() => stepStatus(-1)}>[prev]</button>
                <span className={`status-value ${note.status}`} aria-live="polite">{formatStatusLabel(note.status)}</span>
                <button type="button" className="status-step-button" aria-label="Next status" onClick={() => stepStatus(1)}>[next]</button>
              </div>
            </div>
          </div>
          {showPreview ? (
            <article className="markdown-preview">{renderMarkdown(note.body)}</article>
          ) : (
            <div className="body-editor-wrap">
              {contentQuery && (
                <div ref={bodyHighlightRef} className="body-highlight" aria-hidden="true">
                  {highlightMatches(note.body || 'Write in Markdown…', contentQuery)}
                </div>
              )}
              <textarea
                aria-label="Note body"
                ref={bodyInputRef}
                className={`body-input ${contentQuery ? 'search-overlay-input' : ''}`}
                onScroll={(event) => {
                  if (bodyHighlightRef.current) {
                    bodyHighlightRef.current.scrollTop = event.currentTarget.scrollTop
                    bodyHighlightRef.current.scrollLeft = event.currentTarget.scrollLeft
                  }
                }}
                onFocus={onEnterInsertMode}
                value={note.body}
                onChange={(event) => onUpdateNote(note.id, { body: event.target.value })}
                placeholder="Write in Markdown…"
                spellCheck
              />
            </div>
          )}
          <footer className="editor-footer">
            <span className={`save-status ${saveState === 'saving' ? 'saving' : saveState === 'error' ? 'save-error' : ''}`} role="status">
              {saveState === 'saving' ? 'Saving…' : saveState === 'error' ? (
                <>
                  Not saved — storage failed. <button className="text-button" aria-label="Retry" onClick={onRetrySave}>[retry]</button> or export notes.
                </>
              ) : 'Autosaved'}
            </span> · {formatDate(note.updatedAt)}
          </footer>
        </>
      ) : (
        <div className="empty-editor">
          <h1>Nothing open</h1>
          <p>Select another note or create a new one.</p>
          <button className="primary-button" aria-label="New note" onClick={onCreateNote}>[new note]</button>
        </div>
      )}
    </section>
  )
}
