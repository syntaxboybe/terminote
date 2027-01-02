import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, ClipboardEvent, DragEvent, MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import type { Note, NoteStatus } from './backup'
import { copyImageToClipboard } from './imageStore'
import { renderMarkdown } from './markdown'
import { findDuplicateNoteTitle, makeUniqueNoteTitle } from './uniqueness'
import { applyPreviewFindHighlights, clearPreviewFindHighlights, findTextMatches } from './search'
import { convertClipboardToTable, hasMarkdownTable } from './markdownTables'
import type { TableStyle } from './markdownTables'
import { convertClipboardToMarkdown } from './clipboardMarkdown'
import { toggleTaskLineAt } from './mobileMarkdownTools'
import { extractImageRefs, formatImageMarkdown, insertImageMarkdown } from './noteImages'
import type { MarkdownImageRef, StoredImage } from './noteImages'
import { normalizeTags } from './tags'

const NOTE_STATUSES: NoteStatus[] = ['active', 'in-progress', 'done', 'archived']

export type EditorPaneHandle = {
  focusBody: () => void
  focusEditor: () => void
  openFind: () => void
  focusStatus: () => void
  setPreview: (value: boolean | ((current: boolean) => boolean)) => void
  getTableStyles: () => Record<string, TableStyle>
  closeMenus: () => void
}

type EditorPaneProps = {
  paneId: string
  note: Note | undefined
  notes?: Note[]
  images: Record<string, StoredImage>
  isFocused: boolean
  saveState: 'saved' | 'saving' | 'error'
  formatDate: (timestamp: number) => string
  formatStatusLabel: (status: NoteStatus) => string
  highlightMatches: (text: string, query: string) => ReactNode
  onFocusPane: (paneId: string) => void
  onEnterInsertMode: () => void
  onEnterNormalMode: () => void
  onUpdateNote: (noteId: string, patch: Partial<Note>) => void
  onAddImages: (files: File[]) => Promise<{ added: StoredImage[]; errors: string[] }>
  onRemoveImageFromNote: (noteId: string, ref: MarkdownImageRef) => void
  onOpenSketch?: (noteId: string, options?: { editingImageId?: string; insertAt?: { start: number; end: number } }) => void
  onOpenScan?: (noteId: string, options?: { insertAt?: { start: number; end: number } }) => void
  onDeleteNote: (noteId: string) => void
  onToggleNoteHidden: (noteId: string) => void
  onExportMarkdown: (note: Note) => void
  onPresentNote?: (noteId: string, tableStyles: Record<string, TableStyle>) => void
  onPreviewChange?: (paneId: string, preview: boolean) => void
  onCreateNote: () => void
  onRetrySave: () => void
  onContextMenu: (event: ReactMouseEvent<HTMLElement>, paneId: string) => void
  registerHandle: (paneId: string, handle: EditorPaneHandle | null) => void
}

export default function EditorPane({
  paneId,
  note,
  notes,
  images,
  isFocused,
  saveState,
  formatDate,
  formatStatusLabel,
  highlightMatches,
  onFocusPane,
  onEnterInsertMode,
  onEnterNormalMode,
  onUpdateNote,
  onAddImages,
  onRemoveImageFromNote,
  onOpenSketch,
  onOpenScan,
  onDeleteNote,
  onToggleNoteHidden,
  onExportMarkdown,
  onPresentNote,
  onPreviewChange,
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
  const [imageDropActive, setImageDropActive] = useState(false)
  const [imageNotice, setImageNotice] = useState<string | null>(null)
  const [copiedImageKey, setCopiedImageKey] = useState<string | null>(null)
  const [wrapMode, setWrapMode] = useState<'auto' | 'wrap' | 'nowrap'>('auto')
  const [tableStyles, setTableStyles] = useState<Record<string, TableStyle>>({})
  const [copiedTableKey, setCopiedTableKey] = useState<string | null>(null)
  const [copiedCodeKey, setCopiedCodeKey] = useState<string | null>(null)

  const paneRef = useRef<HTMLElement>(null)
  const contentSearchRef = useRef<HTMLInputElement>(null)
  const statusStepperRef = useRef<HTMLDivElement>(null)
  const bodyInputRef = useRef<HTMLTextAreaElement>(null)
  const bodyHighlightRef = useRef<HTMLDivElement>(null)
  const previewRef = useRef<HTMLElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const noteTableStylesRef = useRef<Record<string, TableStyle>>({})

  const noteTagsText = note ? note.tags.join(', ') : ''
  const tagsDraft = note && tagsEdit && tagsEdit.noteId === note.id && tagsEdit.base === noteTagsText
    ? tagsEdit.value
    : noteTagsText

  const matchKey = `${note?.id ?? ''}:${contentQuery}`
  const contentMatchIndex = matchState.key === matchKey ? matchState.index : 0

  const contentMatches = useMemo(() => {
    if (!note || !contentQuery) return []
    return findTextMatches(note.body, contentQuery)
  }, [note, contentQuery])
  const [previewMatchCount, setPreviewMatchCount] = useState(0)
  const effectiveMatchCount = showPreview ? previewMatchCount : contentMatches.length

  const imageRefs = useMemo(() => (note ? extractImageRefs(note.body) : []), [note])
  const hasTables = useMemo(() => (note ? hasMarkdownTable(note.body) : false), [note])
  const noWrap = wrapMode === 'nowrap' || (wrapMode === 'auto' && hasTables)

  useLayoutEffect(() => {
    const textarea = bodyInputRef.current
    if (!textarea) return
    const syncMobileHeight = () => {
      const isMobile = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 900px)').matches
      if (!isMobile) {
        textarea.style.height = ''
        return
      }
      textarea.style.height = '0px'
      textarea.style.height = `${Math.max(260, textarea.scrollHeight)}px`
    }
    syncMobileHeight()
    window.addEventListener('resize', syncMobileHeight)
    return () => window.removeEventListener('resize', syncMobileHeight)
  }, [note?.id, note?.body, showPreview, noWrap])

  const noteTableStyles = useMemo(() => {
    if (!note) return {}
    const prefix = `${note.id}:`
    const scoped: Record<string, TableStyle> = {}
    for (const [key, style] of Object.entries(tableStyles)) {
      if (key.startsWith(prefix)) scoped[key.slice(prefix.length)] = style
    }
    return scoped
  }, [note, tableStyles])

  useEffect(() => {
    if (!imageNotice) return
    const timer = window.setTimeout(() => setImageNotice(null), 4000)
    return () => window.clearTimeout(timer)
  }, [imageNotice])

  useEffect(() => {
    if (!copiedImageKey) return
    const timer = window.setTimeout(() => setCopiedImageKey(null), 1800)
    return () => window.clearTimeout(timer)
  }, [copiedImageKey])

  useEffect(() => {
    if (!copiedTableKey) return
    const timer = window.setTimeout(() => setCopiedTableKey(null), 1800)
    return () => window.clearTimeout(timer)
  }, [copiedTableKey])

  function showImageNotice(message: string) {
    setImageNotice(message)
  }

  async function ingestImageFiles(files: File[]) {
    if (!note || !files.length) return
    const { added, errors } = await onAddImages(files)
    if (errors.length) showImageNotice(errors[0])
    if (!added.length) return
    const snippet = added.map((img) => formatImageMarkdown(img.name, img.id)).join('\n')
    const textarea = bodyInputRef.current
    const start = textarea ? textarea.selectionStart : note.body.length
    const end = textarea ? textarea.selectionEnd : note.body.length
    const { body, cursor } = insertImageMarkdown(note.body, start, end, snippet)
    onUpdateNote(note.id, { body })
    window.setTimeout(() => {
      bodyInputRef.current?.setSelectionRange(cursor, cursor)
    }, 0)
  }

  function handleImageInputChange(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])]
    event.target.value = ''
    if (files.length) void ingestImageFiles(files)
  }

  function handleBodyPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const items = [...(event.clipboardData?.items ?? [])]
    const itemFiles = items
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((file): file is File => file !== null)
    const fallbackFiles = [...(event.clipboardData?.files ?? [])].filter((file) => file.type.startsWith('image/'))
    const files = itemFiles.length ? itemFiles : fallbackFiles
    if (files.length) {
      event.preventDefault()
      void ingestImageFiles(files)
      return
    }
    if (!note) return
    const html = event.clipboardData?.getData('text/html') ?? ''
    const plain = event.clipboardData?.getData('text/plain') ?? ''
    const adaptedTable = convertClipboardToTable(html, plain)
    if (adaptedTable) {
      event.preventDefault()
      const textarea = bodyInputRef.current
      const start = textarea ? textarea.selectionStart : note.body.length
      const end = textarea ? textarea.selectionEnd : note.body.length
      const { body, cursor } = insertImageMarkdown(note.body, start, end, adaptedTable)
      onUpdateNote(note.id, { body })
      showImageNotice('Table adapted')
      window.setTimeout(() => {
        bodyInputRef.current?.setSelectionRange(cursor, cursor)
      }, 0)
      return
    }
    const adaptedMarkdown = convertClipboardToMarkdown(html, plain)
    if (!adaptedMarkdown) return
    event.preventDefault()
    const textarea = bodyInputRef.current
    const start = textarea ? textarea.selectionStart : note.body.length
    const end = textarea ? textarea.selectionEnd : note.body.length
    const nextBody = `${note.body.slice(0, start)}${adaptedMarkdown}${note.body.slice(end)}`
    const cursor = start + adaptedMarkdown.length
    onUpdateNote(note.id, { body: nextBody })
    showImageNotice('Formatting adapted')
    window.setTimeout(() => {
      bodyInputRef.current?.setSelectionRange(cursor, cursor)
    }, 0)
  }

  function hasDraggedFiles(event: DragEvent<HTMLElement>): boolean {
    return [...(event.dataTransfer?.types ?? [])].includes('Files')
  }

  function handleEditorDragOver(event: DragEvent<HTMLDivElement>) {
    if (!hasDraggedFiles(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setImageDropActive(true)
  }

  function handleEditorDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setImageDropActive(false)
    }
  }

  function handleEditorDrop(event: DragEvent<HTMLDivElement>) {
    if (!hasDraggedFiles(event)) return
    event.preventDefault()
    event.stopPropagation()
    setImageDropActive(false)
    const files = [...(event.dataTransfer?.files ?? [])]
    if (files.length) void ingestImageFiles(files)
  }

  async function handleCopyImage(resolvedSrc: string, _alt: string, key: string) {
    try {
      await copyImageToClipboard(resolvedSrc)
      setCopiedImageKey(key)
    } catch (error) {
      showImageNotice(error instanceof Error ? error.message : 'Could not copy image to clipboard.')
    }
  }

  async function handleCopyCode(text: string, key: string) {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text)
      setCopiedCodeKey(key)
      window.setTimeout(() => setCopiedCodeKey((current) => (current === key ? null : current)), 1600)
    } catch {
      // Ignore clipboard failure.
    }
  }

  function handleChangeTableStyle(tableKey: string, style: TableStyle) {
    if (!note) return
    setTableStyles((current) => ({ ...current, [`${note.id}:${tableKey}`]: style }))
  }

  async function handleCopyTable(formattedText: string, tableKey: string) {
    try {
      if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
        throw new Error('Clipboard copy is not supported in this browser.')
      }
      await navigator.clipboard.writeText(formattedText)
      setCopiedTableKey(tableKey)
    } catch (error) {
      showImageNotice(error instanceof Error ? error.message : 'Could not copy table to clipboard.')
    }
  }

  useEffect(() => {
    if (!showPreview) return
    const previewEl = previewRef.current
    if (!previewEl) return
    const count = contentSearchOpen && contentQuery
      ? applyPreviewFindHighlights(previewEl, contentQuery, contentMatchIndex)
      : (clearPreviewFindHighlights(previewEl), 0)
    setPreviewMatchCount(count)
    return () => clearPreviewFindHighlights(previewEl)
  }, [showPreview, contentSearchOpen, contentQuery, contentMatchIndex, note?.body, note?.id])

  useEffect(() => {
    if (!contentSearchOpen || !contentQuery || !note || showPreview) return
    const first = contentMatches[0]
    if (!first || !bodyInputRef.current) return
    bodyInputRef.current.setSelectionRange(first.start, first.end)
  }, [contentSearchOpen, contentQuery, note, showPreview, contentMatches])

  useEffect(() => {
    noteTableStylesRef.current = noteTableStyles
  }, [noteTableStyles])

  useEffect(() => {
    onPreviewChange?.(paneId, showPreview)
  }, [paneId, showPreview, onPreviewChange])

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
      getTableStyles: () => noteTableStylesRef.current,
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
    if (!note) return
    if (showPreview) {
      if (!previewMatchCount) return
      const nextIndex = (contentMatchIndex + direction + previewMatchCount) % previewMatchCount
      setMatchState({ key: matchKey, index: nextIndex })
      return
    }
    if (!contentMatches.length || !bodyInputRef.current) return
    const nextIndex = (contentMatchIndex + direction + contentMatches.length) % contentMatches.length
    const match = contentMatches[nextIndex]
    bodyInputRef.current.setSelectionRange(match.start, match.end)
    const line = note.body.slice(0, match.start).split('\n').length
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
                    {effectiveMatchCount ? `${(contentMatchIndex % effectiveMatchCount) + 1}/${effectiveMatchCount}` : '0/0'}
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
                type="button"
                className={`editor-wrap-button ${noWrap ? 'active' : ''}`}
                data-tooltip={noWrap ? 'Line wrap off (horizontal scroll)' : 'Line wrap on'}
                aria-label="Toggle line wrap"
                aria-pressed={noWrap}
                onClick={() => setWrapMode(noWrap ? 'wrap' : 'nowrap')}
              >
                {noWrap ? '[nowrap]' : '[wrap]'}
              </button>
              <button
                type="button"
                className="editor-image-button"
                data-tooltip="Insert image"
                aria-label="Insert image"
                onClick={() => imageInputRef.current?.click()}
              >
                [image]
              </button>
              {onOpenSketch && (
                <button
                  type="button"
                  className="editor-image-button"
                  data-tooltip="Draw sketch"
                  aria-label="Draw sketch"
                  onClick={() => {
                    const el = bodyInputRef.current
                    const insertAt = el ? { start: el.selectionStart, end: el.selectionEnd } : undefined
                    onOpenSketch(note.id, { insertAt })
                  }}
                >
                  [draw]
                </button>
              )}
              {onOpenScan && (
                <button
                  type="button"
                  className="editor-image-button"
                  data-tooltip="Scan handwritten note to Markdown"
                  aria-label="Scan handwritten note"
                  onClick={() => {
                    const el = bodyInputRef.current
                    const insertAt = el ? { start: el.selectionStart, end: el.selectionEnd } : undefined
                    onOpenScan(note.id, { insertAt })
                  }}
                >
                  [scan]
                </button>
              )}
              <input
                ref={imageInputRef}
                className="sr-only-file-input"
                type="file"
                aria-label="Upload image files"
                accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                multiple
                onChange={handleImageInputChange}
              />
              <button
                type="button"
                className="editor-present-button"
                data-tooltip="Present as slides (Shift+V)"
                aria-label="Present as slides"
                onClick={() => onPresentNote?.(note.id, noteTableStyles)}
              >
                [present]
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
          {(() => {
            const duplicateNote = notes ? findDuplicateNoteTitle(notes, note.title, note.folder, note.id) : null
            const suggestedTitle = duplicateNote && notes ? makeUniqueNoteTitle(notes, note.title, note.folder, note.id) : null
            return (
              <>
                <input
                  className={`title-input ${duplicateNote ? 'is-duplicate' : ''}`.trim()}
                  aria-label="Note title"
                  aria-invalid={duplicateNote ? 'true' : undefined}
                  onFocus={onEnterInsertMode}
                  onBlur={() => {
                    if (suggestedTitle && suggestedTitle !== note.title) {
                      onUpdateNote(note.id, { title: suggestedTitle })
                    }
                  }}
                  value={note.title}
                  onChange={(event) => onUpdateNote(note.id, { title: event.target.value })}
                  placeholder="Untitled note"
                />
                {duplicateNote && suggestedTitle && (
                  <div className="title-dup-banner" role="alert">
                    <span>Duplicate title in this folder.</span>
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => onUpdateNote(note.id, { title: suggestedTitle })}
                    >
                      {`[use "${suggestedTitle}"]`}
                    </button>
                  </div>
                )}
              </>
            )
          })()}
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
            <article ref={previewRef} className="markdown-preview">
              {renderMarkdown(note.body, {
                images,
                onCopyImage: (src, alt, key) => { void handleCopyImage(src, alt, key) },
                onEditImage: onOpenSketch ? (imageId) => onOpenSketch(note.id, { editingImageId: imageId }) : undefined,
                copiedImageKey,
                tableStyles: noteTableStyles,
                onChangeTableStyle: handleChangeTableStyle,
                onCopyTable: (text, key) => { void handleCopyTable(text, key) },
                copiedTableKey,
                onToggleTaskLine: (lineIndex) => onUpdateNote(note.id, { body: toggleTaskLineAt(note.body, lineIndex) }),
                onCopyCode: (text, key) => { void handleCopyCode(text, key) },
                copiedCodeKey,
              })}
            </article>
          ) : (
            <>
              <div
                className={`body-editor-wrap ${imageDropActive ? 'image-drop-active' : ''}`}
                onDragOver={handleEditorDragOver}
                onDragLeave={handleEditorDragLeave}
                onDrop={handleEditorDrop}
              >
                {contentQuery && (
                  <div ref={bodyHighlightRef} className={`body-highlight ${noWrap ? 'no-wrap' : ''}`} aria-hidden="true">
                    {highlightMatches(note.body || 'Write in Markdown…', contentQuery)}
                  </div>
                )}
                <textarea
                  aria-label="Note body"
                  ref={bodyInputRef}
                  className={`body-input ${contentQuery ? 'search-overlay-input' : ''} ${noWrap ? 'no-wrap' : ''}`}
                  wrap={noWrap ? 'off' : 'soft'}
                  onScroll={(event) => {
                    if (bodyHighlightRef.current) {
                      bodyHighlightRef.current.scrollTop = event.currentTarget.scrollTop
                      bodyHighlightRef.current.scrollLeft = event.currentTarget.scrollLeft
                    }
                  }}
                  onFocus={onEnterInsertMode}
                  onPaste={handleBodyPaste}
                  value={note.body}
                  onChange={(event) => onUpdateNote(note.id, { body: event.target.value })}
                  placeholder="Write in Markdown…"
                  spellCheck
                />
              </div>
              {imageRefs.length > 0 && (
                <div className="note-images-strip" aria-label="Attached images">
                  {imageRefs.map((ref) => {
                    const resolvedSrc = ref.imageId ? images[ref.imageId]?.dataUrl ?? null : ref.src
                    const label = ref.alt.trim() || 'image'
                    const copyKey = `strip-${ref.start}-${ref.src}`
                    return (
                      <div key={copyKey} className="note-image-card">
                        {resolvedSrc ? (
                          <img src={resolvedSrc} alt={label} loading="lazy" referrerPolicy="no-referrer" />
                        ) : (
                          <span className="note-image-missing">[missing]</span>
                        )}
                        <div className="note-image-card-meta">
                          <span className="note-image-name">{label}</span>
                          <div className="note-image-actions">
                            {ref.imageId && images[ref.imageId]?.sketch && onOpenSketch && (
                              <button
                                type="button"
                                aria-label={`Edit sketch ${label}`}
                                onClick={() => onOpenSketch(note.id, { editingImageId: ref.imageId ?? undefined })}
                              >
                                [edit]
                              </button>
                            )}
                            {resolvedSrc && (
                              <button
                                type="button"
                                aria-label={`Copy image ${label}`}
                                onClick={() => { void handleCopyImage(resolvedSrc, label, copyKey) }}
                              >
                                {copiedImageKey === copyKey ? '[copied]' : '[copy]'}
                              </button>
                            )}
                            <button
                              type="button"
                              className="danger"
                              aria-label={`Remove image ${label}`}
                              onClick={() => onRemoveImageFromNote(note.id, ref)}
                            >
                              [remove]
                            </button>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </>
          )}
          <footer className="editor-footer">
            <span className={`save-status ${saveState === 'saving' ? 'saving' : saveState === 'error' ? 'save-error' : ''}`} role="status">
              {saveState === 'saving' ? 'Saving…' : saveState === 'error' ? (
                <>
                  Not saved — storage failed. <button className="text-button" aria-label="Retry" onClick={onRetrySave}>[retry]</button> or export notes.
                </>
              ) : 'Autosaved'}
            </span> · {formatDate(note.updatedAt)}
            {imageNotice && <span className="image-notice" role="status"> · {imageNotice}</span>}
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
