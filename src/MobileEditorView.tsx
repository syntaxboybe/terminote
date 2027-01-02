import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, ClipboardEvent } from 'react'
import type { Note, NoteStatus } from './backup'
import { convertClipboardToMarkdown } from './clipboardMarkdown'
import { copyImageToClipboard } from './imageStore'
import { renderMarkdown } from './markdown'
import { findDuplicateNoteTitle, makeUniqueNoteTitle } from './uniqueness'
import { applyPreviewFindHighlights, clearPreviewFindHighlights, findTextMatches } from './search'
import { convertClipboardToTable, hasMarkdownTable } from './markdownTables'
import type { TableStyle } from './markdownTables'
import { applyMarkdownTool, toggleTaskLineAt } from './mobileMarkdownTools'
import type { MarkdownToolAction } from './mobileMarkdownTools'
import { extractImageRefs, formatImageMarkdown, insertImageMarkdown } from './noteImages'
import type { MarkdownImageRef, StoredImage } from './noteImages'
import { normalizeTags } from './tags'

const NOTE_STATUSES: NoteStatus[] = ['active', 'in-progress', 'done', 'archived']

type MobileEditorViewProps = {
  note: Note
  notes?: Note[]
  returnLabel: string
  initialMode: 'edit' | 'preview'
  images: Record<string, StoredImage>
  saveState: 'saved' | 'saving' | 'error'
  formatDate: (timestamp: number) => string
  formatStatusLabel: (status: NoteStatus) => string
  onBack: () => void
  onUpdateNote: (noteId: string, patch: Partial<Note>) => void
  onTogglePin: (noteId: string) => void
  onToggleHidden: (noteId: string) => void
  onPresentNote: (noteId: string, tableStyles: Record<string, TableStyle>) => void
  onExportMarkdown: (note: Note) => void
  onDeleteNote: (noteId: string) => void
  onRestoreNote: (noteId: string) => void
  onPermanentDeleteNote: (noteId: string) => void
  onAddImages: (files: File[]) => Promise<{ added: StoredImage[]; errors: string[] }>
  onRemoveImageFromNote: (noteId: string, ref: MarkdownImageRef) => void
  onOpenSketch?: (noteId: string, options?: { editingImageId?: string; insertAt?: { start: number; end: number } }) => void
  onOpenScan?: (noteId: string, options?: { insertAt?: { start: number; end: number } }) => void
  onSelectTag: (tag: string) => void
  onRetrySave: () => void
}

export default function MobileEditorView({
  note,
  notes,
  returnLabel,
  initialMode,
  images,
  saveState,
  formatDate,
  formatStatusLabel,
  onBack,
  onUpdateNote,
  onTogglePin,
  onToggleHidden,
  onPresentNote,
  onExportMarkdown,
  onDeleteNote,
  onRestoreNote,
  onPermanentDeleteNote,
  onAddImages,
  onRemoveImageFromNote,
  onOpenSketch,
  onOpenScan,
  onSelectTag,
  onRetrySave,
}: MobileEditorViewProps) {
  const [mode, setMode] = useState<'edit' | 'preview'>(initialMode)
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findIndex, setFindIndex] = useState(0)
  const [wrapMode, setWrapMode] = useState<'auto' | 'wrap' | 'nowrap'>('auto')
  const [moreOpen, setMoreOpen] = useState(false)
  const [tagsEdit, setTagsEdit] = useState<{ noteId: string; base: string; value: string } | null>(null)
  const [tableStyles, setTableStyles] = useState<Record<string, TableStyle>>({})
  const [copiedCodeKey, setCopiedCodeKey] = useState<string | null>(null)
  const [copiedTableKey, setCopiedTableKey] = useState<string | null>(null)
  const [copiedImageKey, setCopiedImageKey] = useState<string | null>(null)
  const [imageNotice, setImageNotice] = useState<string | null>(null)

  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const previewRef = useRef<HTMLElement>(null)
  const findInputRef = useRef<HTMLInputElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)

  const isTrashed = note.deletedAt !== undefined
  const noteTagsText = note.tags.join(', ')
  const tagsDraft = tagsEdit && tagsEdit.noteId === note.id && tagsEdit.base === noteTagsText
    ? tagsEdit.value
    : noteTagsText

  const imageRefs = useMemo(() => extractImageRefs(note.body), [note.body])
  const hasTables = useMemo(() => hasMarkdownTable(note.body), [note.body])
  const noWrap = wrapMode === 'nowrap' || (wrapMode === 'auto' && hasTables)

  const findMatches = useMemo(() => {
    if (!findQuery) return []
    return findTextMatches(note.body, findQuery)
  }, [note.body, findQuery])
  const [previewMatchCount, setPreviewMatchCount] = useState(0)
  const effectiveFindCount = mode === 'preview' ? previewMatchCount : findMatches.length

  useEffect(() => {
    if (mode !== 'preview') return
    const previewEl = previewRef.current
    if (!previewEl) return
    const count = findOpen && findQuery
      ? applyPreviewFindHighlights(previewEl, findQuery, findIndex)
      : (clearPreviewFindHighlights(previewEl), 0)
    setPreviewMatchCount(count)
    return () => clearPreviewFindHighlights(previewEl)
  }, [mode, findOpen, findQuery, findIndex, note.body, note.id])

  useLayoutEffect(() => {
    const textarea = bodyRef.current
    if (!textarea || mode !== 'edit') return
    const syncHeight = () => {
      textarea.style.height = '0px'
      textarea.style.height = `${Math.max(260, textarea.scrollHeight)}px`
    }
    syncHeight()
    window.addEventListener('resize', syncHeight)
    return () => window.removeEventListener('resize', syncHeight)
  }, [note.id, note.body, mode, noWrap])

  useEffect(() => {
    if (!moreOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setMoreOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [moreOpen])

  function commitTags() {
    if (!tagsEdit || tagsEdit.noteId !== note.id) return
    onUpdateNote(note.id, { tags: normalizeTags(tagsEdit.value) })
    setTagsEdit(null)
  }

  function stepStatus(delta: -1 | 1) {
    const currentIdx = NOTE_STATUSES.indexOf(note.status)
    const nextIdx = (currentIdx + delta + NOTE_STATUSES.length) % NOTE_STATUSES.length
    onUpdateNote(note.id, { status: NOTE_STATUSES[nextIdx] })
  }

  function handleMarkdownTool(action: MarkdownToolAction) {
    const textarea = bodyRef.current
    const selStart = textarea ? textarea.selectionStart : note.body.length
    const selEnd = textarea ? textarea.selectionEnd : note.body.length
    const result = applyMarkdownTool(note.body, selStart, selEnd, action)
    onUpdateNote(note.id, { body: result.body })
    window.requestAnimationFrame(() => {
      if (!bodyRef.current) return
      bodyRef.current.focus()
      bodyRef.current.setSelectionRange(result.selectionStart, result.selectionEnd)
    })
  }

  function jumpToFindMatch(nextIdx: number) {
    if (mode === 'preview') {
      if (!previewMatchCount) return
      const bounded = ((nextIdx % previewMatchCount) + previewMatchCount) % previewMatchCount
      setFindIndex(bounded)
      return
    }
    if (!findMatches.length) return
    const bounded = ((nextIdx % findMatches.length) + findMatches.length) % findMatches.length
    setFindIndex(bounded)
    const match = findMatches[bounded]
    if (match && bodyRef.current) {
      bodyRef.current.focus()
      bodyRef.current.setSelectionRange(match.start, match.end)
    }
  }

  async function ingestImages(files: File[]) {
    const { added, errors } = await onAddImages(files)
    if (errors.length) {
      setImageNotice(errors[0])
      window.setTimeout(() => setImageNotice(null), 4000)
    }
    if (!added.length) return
    const snippets = added.map((img) => formatImageMarkdown(img.name, img.id)).join('\n')
    const textarea = bodyRef.current
    const start = textarea ? textarea.selectionStart : note.body.length
    const end = textarea ? textarea.selectionEnd : note.body.length
    const { body } = insertImageMarkdown(note.body, start, end, snippets)
    onUpdateNote(note.id, { body })
  }

  function handleImageInputChange(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])]
    event.target.value = ''
    if (files.length) void ingestImages(files)
  }

  function handleBodyPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const items = [...(event.clipboardData?.items ?? [])]
    const imageFiles: File[] = []
    for (const item of items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile()
        if (file) imageFiles.push(file)
      }
    }
    if (imageFiles.length) {
      event.preventDefault()
      void ingestImages(imageFiles)
      return
    }
    const html = event.clipboardData?.getData('text/html') ?? ''
    const plain = event.clipboardData?.getData('text/plain') ?? ''
    const tableMd = convertClipboardToTable(html, plain)
    const converted = tableMd ?? convertClipboardToMarkdown(html, plain)
    if (!converted) return
    event.preventDefault()
    const el = event.currentTarget
    const nextBody = `${note.body.slice(0, el.selectionStart)}${converted}${note.body.slice(el.selectionEnd)}`
    const nextCursor = el.selectionStart + converted.length
    onUpdateNote(note.id, { body: nextBody })
    window.requestAnimationFrame(() => {
      bodyRef.current?.setSelectionRange(nextCursor, nextCursor)
    })
  }

  async function handleCopyText(text: string, key: string, setter: (v: string | null | ((c: string | null) => string | null)) => void) {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text)
      setter(key)
      window.setTimeout(() => setter((curr) => (curr === key ? null : curr)), 1600)
    } catch {
      // Ignore clipboard failure.
    }
  }

  async function handleCopyImage(src: string, _alt: string, key: string) {
    try {
      await copyImageToClipboard(src)
      setCopiedImageKey(key)
      window.setTimeout(() => setCopiedImageKey((curr) => (curr === key ? null : curr)), 1600)
    } catch {
      // Ignore clipboard failure.
    }
  }

  const saveLabel = saveState === 'saving'
    ? 'Saving...'
    : saveState === 'error'
      ? 'Save failed — tap to retry'
      : `Autosaved · ${formatDate(note.updatedAt)}`

  return (
    <section className="m-editor" aria-label="Note editor">
      <header className="m-editor-top">
        <button
          type="button"
          className="m-back-btn"
          aria-label={`Back to ${returnLabel}`}
          onClick={onBack}
        >
          {`[← ${returnLabel.toLowerCase()}]`}
        </button>
        <div className="m-editor-top-actions">
          {!isTrashed && (
            <button
              type="button"
              className={`m-top-btn ${note.pinned ? 'active' : ''}`}
              aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
              aria-pressed={Boolean(note.pinned)}
              onClick={() => onTogglePin(note.id)}
            >
              {note.pinned ? '[unpin]' : '[pin]'}
            </button>
          )}
          {!isTrashed && (
            <button
              type="button"
              className="m-top-btn"
              aria-label="Present note"
              onClick={() => onPresentNote(note.id, tableStyles)}
            >
              [present]
            </button>
          )}
          <button
            type="button"
            className="m-top-btn"
            aria-label="More note actions"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen(true)}
          >
            [more]
          </button>
        </div>
      </header>

      <div className="m-pane-frame m-pane-frame-editor pane-focused">
        <div className="m-pane-frame-head" aria-hidden="true">
          <span className="m-pane-frame-label">{mode === 'preview' ? '[preview]' : '[editor]'}</span>
        </div>
        <div className="m-editor-scroll">
        <div className="m-editor-head">
          {mode === 'edit' ? (
            <>
              {(() => {
                const duplicateNote = notes ? findDuplicateNoteTitle(notes, note.title, note.folder, note.id) : null
                const suggestedTitle = duplicateNote && notes ? makeUniqueNoteTitle(notes, note.title, note.folder, note.id) : null
                return (
                  <>
                    <input
                      className={`m-title-input ${duplicateNote ? 'is-duplicate' : ''}`.trim()}
                      aria-label="Note title"
                      aria-invalid={duplicateNote ? 'true' : undefined}
                      value={note.title}
                      onBlur={() => {
                        if (suggestedTitle && suggestedTitle !== note.title) {
                          onUpdateNote(note.id, { title: suggestedTitle })
                        }
                      }}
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
              <div className="m-meta-row">
                <label className="m-tags-field">
                  <span>tags:</span>
                  <input
                    aria-label="Note tags"
                    value={tagsDraft}
                    onChange={(event) => setTagsEdit({ noteId: note.id, base: noteTagsText, value: event.target.value })}
                    onBlur={commitTags}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        commitTags()
                        event.currentTarget.blur()
                      }
                    }}
                    placeholder="work, idea"
                  />
                </label>
                <div className="status-stepper m-status-stepper" role="group" aria-label="Note status">
                  <button type="button" className="status-step-button" aria-label="Previous status" onClick={() => stepStatus(-1)}>[prev]</button>
                  <span className={`status-value ${note.status}`}>{formatStatusLabel(note.status)}</span>
                  <button type="button" className="status-step-button" aria-label="Next status" onClick={() => stepStatus(1)}>[next]</button>
                </div>
              </div>
            </>
          ) : (
            <>
              <h1 className="m-preview-title">{note.title || 'Untitled note'}</h1>
              <div className="m-preview-meta">
                <div className="m-tag-chips">
                  {note.tags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className="m-tag-chip"
                      aria-label={`Filter by tag ${tag}`}
                      onClick={() => onSelectTag(tag)}
                    >
                      {`#${tag}`}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className={`m-status-pill ${note.status}`}
                  aria-label={`Status: ${formatStatusLabel(note.status)}. Tap to cycle status`}
                  onClick={() => stepStatus(1)}
                >
                  {`[${formatStatusLabel(note.status).toLowerCase()}]`}
                </button>
              </div>
            </>
          )}
        </div>

        <div className="m-mode-bar">
          <div className="m-mode-tabs" role="tablist" aria-label="Editor mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'edit'}
              className={mode === 'edit' ? 'active' : undefined}
              onClick={() => setMode('edit')}
            >
              [edit]
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'preview'}
              className={mode === 'preview' ? 'active' : undefined}
              onClick={() => setMode('preview')}
            >
              [preview]
            </button>
          </div>
          <button
            type="button"
            className={`m-mode-find-btn ${findOpen ? 'active' : ''}`.trim()}
            aria-label="Find in note"
            onClick={() => {
              setFindOpen((open) => !open)
              window.setTimeout(() => findInputRef.current?.focus(), 0)
            }}
          >
            [find]
          </button>
        </div>

        {findOpen && (
          <div className="m-find-bar">
            <input
              ref={findInputRef}
              type="text"
              aria-label="Find in note"
              value={findQuery}
              onChange={(event) => {
                setFindQuery(event.target.value)
                setFindIndex(0)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setFindOpen(false)
                  setFindQuery('')
                } else if (event.key === 'Enter') {
                  event.preventDefault()
                  jumpToFindMatch(findIndex + (event.shiftKey ? -1 : 1))
                }
              }}
              placeholder="Find in note..."
            />
            <span className="m-find-count">
              {effectiveFindCount ? `${(findIndex % effectiveFindCount) + 1}/${effectiveFindCount}` : '0/0'}
            </span>
            <button type="button" aria-label="Previous match" onClick={() => jumpToFindMatch(findIndex - 1)}>[prev]</button>
            <button type="button" aria-label="Next match" onClick={() => jumpToFindMatch(findIndex + 1)}>[next]</button>
            <button type="button" aria-label="Close find" onClick={() => { setFindOpen(false); setFindQuery('') }}>[x]</button>
          </div>
        )}

        {mode === 'edit' ? (
          <div className="m-edit-panel">
            <div className="m-edit-tools">
              <button
                type="button"
                className={noWrap ? 'active' : undefined}
                aria-label={noWrap ? 'Enable line wrap' : 'Disable line wrap'}
                onClick={() => setWrapMode((curr) => (curr === 'nowrap' || (curr === 'auto' && hasTables) ? 'wrap' : 'nowrap'))}
              >
                {noWrap ? '[nowrap]' : '[wrap]'}
              </button>
              <button
                type="button"
                aria-label="Insert image"
                onClick={() => imageInputRef.current?.click()}
              >
                [image]
              </button>
              {onOpenSketch && (
                <button
                  type="button"
                  aria-label="Draw sketch"
                  onClick={() => {
                    const el = bodyRef.current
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
                  aria-label="Scan handwritten note"
                  onClick={() => {
                    const el = bodyRef.current
                    const insertAt = el ? { start: el.selectionStart, end: el.selectionEnd } : undefined
                    onOpenScan(note.id, { insertAt })
                  }}
                >
                  [scan]
                </button>
              )}
              <input
                ref={imageInputRef}
                type="file"
                className="sr-only-file-input"
                aria-label="Upload image to note"
                accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                multiple
                onChange={handleImageInputChange}
              />
            </div>

            {imageNotice && <p className="m-editor-notice" role="status">{imageNotice}</p>}

            <textarea
              ref={bodyRef}
              aria-label="Note body"
              className={`m-body-input ${noWrap ? 'no-wrap' : ''}`}
              wrap={noWrap ? 'off' : 'soft'}
              value={note.body}
              onChange={(event) => onUpdateNote(note.id, { body: event.target.value })}
              onPaste={handleBodyPaste}
              placeholder="Write in Markdown…"
              spellCheck
            />

            {imageRefs.length > 0 && (
              <div className="note-images-strip" aria-label="Attached images">
                {imageRefs.map((ref) => {
                  const resolvedSrc = ref.imageId ? images[ref.imageId]?.dataUrl ?? null : ref.src
                  const label = ref.alt.trim() || 'image'
                  const copyKey = `m-img-${ref.start}-${ref.src}`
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
                            <button type="button" onClick={() => void handleCopyImage(resolvedSrc, label, copyKey)}>
                              {copiedImageKey === copyKey ? '[copied]' : '[copy]'}
                            </button>
                          )}
                          <button type="button" className="danger" onClick={() => onRemoveImageFromNote(note.id, ref)}>
                            [remove]
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        ) : (
          <article ref={previewRef} className="markdown-preview m-preview-body">
            {note.body.trim() ? (
              renderMarkdown(note.body, {
                images,
                onCopyImage: (src, alt, key) => { void handleCopyImage(src, alt, key) },
                onEditImage: onOpenSketch ? (imageId) => onOpenSketch(note.id, { editingImageId: imageId }) : undefined,
                copiedImageKey,
                tableStyles,
                onChangeTableStyle: (tableKey, style) => setTableStyles((curr) => ({ ...curr, [tableKey]: style })),
                onCopyTable: (text, key) => { void handleCopyText(text, key, setCopiedTableKey) },
                copiedTableKey,
                onToggleTaskLine: (lineIndex) => onUpdateNote(note.id, { body: toggleTaskLineAt(note.body, lineIndex) }),
                onCopyCode: (text, key) => { void handleCopyText(text, key, setCopiedCodeKey) },
                copiedCodeKey,
              })
            ) : (
              <p className="m-empty-preview">Empty note. Tap [edit] to start writing.</p>
            )}
          </article>
        )}

        <footer className="m-editor-footer">
          {saveState === 'error' ? (
            <button type="button" className="save-status save-error" onClick={onRetrySave}>{saveLabel}</button>
          ) : (
            <span className={`save-status ${saveState === 'saving' ? 'saving' : ''}`}>{saveLabel}</span>
          )}
        </footer>
        </div>
      </div>

      {mode === 'edit' && (
        <div className="m-md-bar" role="toolbar" aria-label="Markdown formatting">
          <button type="button" aria-label="Insert heading" onClick={() => handleMarkdownTool('h2')}>[h2]</button>
          <button type="button" aria-label="Insert bold" onClick={() => handleMarkdownTool('bold')}>[bold]</button>
          <button type="button" aria-label="Insert bullet list" onClick={() => handleMarkdownTool('list')}>[list]</button>
          <button type="button" aria-label="Insert task checkbox" onClick={() => handleMarkdownTool('task')}>[task]</button>
          <button type="button" aria-label="Insert code" onClick={() => handleMarkdownTool('code')}>[code]</button>
          <button
            type="button"
            className="m-md-done"
            aria-label="Done editing"
            onClick={() => {
              ;(document.activeElement as HTMLElement | null)?.blur()
              setMode('preview')
            }}
          >
            [done]
          </button>
        </div>
      )}

      {moreOpen && (
        <div
          className="m-sheet-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setMoreOpen(false)
          }}
        >
          <section className="m-sheet" role="dialog" aria-modal="true" aria-label="Note actions">
            <div className="m-sheet-head">
              <h2>Note actions</h2>
              <button type="button" aria-label="Close note actions" onClick={() => setMoreOpen(false)}>[close]</button>
            </div>
            <div className="m-sheet-list">
              {!isTrashed && (
                <>
                  <button type="button" onClick={() => { onTogglePin(note.id); setMoreOpen(false) }}>
                    <span>{note.pinned ? '[unpin note]' : '[pin note]'}</span>
                  </button>
                  <button type="button" onClick={() => { onExportMarkdown(note); setMoreOpen(false) }}>
                    <span>[export markdown]</span>
                  </button>
                  <button type="button" onClick={() => { onToggleHidden(note.id); setMoreOpen(false) }}>
                    <span>{note.hidden ? '[show note]' : '[hide note]'}</span>
                  </button>
                  <button type="button" className="danger" onClick={() => { setMoreOpen(false); onDeleteNote(note.id) }}>
                    <span>[move to trash]</span>
                  </button>
                </>
              )}
              {isTrashed && (
                <>
                  <button type="button" onClick={() => { setMoreOpen(false); onRestoreNote(note.id) }}>
                    <span>[restore note]</span>
                  </button>
                  <button type="button" className="danger" onClick={() => { setMoreOpen(false); onPermanentDeleteNote(note.id) }}>
                    <span>[delete permanently]</span>
                  </button>
                </>
              )}
            </div>
          </section>
        </div>
      )}
    </section>
  )
}
