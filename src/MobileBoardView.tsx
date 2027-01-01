import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { Note, NoteStatus } from './backup'
import type { ActiveMobileDrag, MobileDragKind, MobileDropTarget } from './mobileDrag'
import { extractNoteExcerpt } from './mobileMarkdownTools'

const BOARD_STATUSES: { value: NoteStatus; shortLabel: string; label: string }[] = [
  { value: 'active', shortLabel: 'active', label: 'Active' },
  { value: 'in-progress', shortLabel: 'doing', label: 'In-progress' },
  { value: 'done', shortLabel: 'done', label: 'Done' },
  { value: 'archived', shortLabel: 'archive', label: 'Archived' },
]

type MobileBoardViewProps = {
  notes: Note[]
  formatDate: (timestamp: number) => string
  onOpenNote: (note: Note) => void
  onChangeStatus: (noteId: string, nextStatus: NoteStatus) => void
  activeDrag?: ActiveMobileDrag | null
  dropTarget?: MobileDropTarget | null
  onStartDrag?: (
    event: ReactPointerEvent,
    item: { kind: MobileDragKind; id: string; label: string; immediate: boolean },
  ) => void
}

export default function MobileBoardView({
  notes,
  formatDate,
  onOpenNote,
  onChangeStatus,
  activeDrag = null,
  dropTarget = null,
  onStartDrag,
}: MobileBoardViewProps) {
  const [activeStatus, setActiveStatus] = useState<NoteStatus>('active')
  const trackRef = useRef<HTMLDivElement>(null)
  const columnRefs = useRef<Record<NoteStatus, HTMLElement | null>>({
    active: null,
    'in-progress': null,
    done: null,
    archived: null,
  })

  function selectStatus(status: NoteStatus) {
    setActiveStatus(status)
    const target = columnRefs.current[status]
    if (target && trackRef.current) {
      if (typeof trackRef.current.scrollTo === 'function') {
        trackRef.current.scrollTo({ left: target.offsetLeft, behavior: 'smooth' })
      }
    }
  }

  function handleTrackScroll() {
    const track = trackRef.current
    if (!track) return
    const scrollLeft = track.scrollLeft
    let closest: NoteStatus = activeStatus
    let minDiff = Number.POSITIVE_INFINITY
    for (const item of BOARD_STATUSES) {
      const col = columnRefs.current[item.value]
      if (!col) continue
      const diff = Math.abs(col.offsetLeft - scrollLeft)
      if (diff < minDiff) {
        minDiff = diff
        closest = item.value
      }
    }
    if (closest !== activeStatus) setActiveStatus(closest)
  }

  function nextStatusOf(status: NoteStatus): NoteStatus {
    const idx = BOARD_STATUSES.findIndex((item) => item.value === status)
    return BOARD_STATUSES[(idx + 1) % BOARD_STATUSES.length].value
  }

  return (
    <div className="m-board">
      <div className="m-board-tabs" role="tablist" aria-label="Board status columns">
        {BOARD_STATUSES.map((item) => {
          const count = notes.filter((n) => n.status === item.value).length
          const isDropStatus = dropTarget?.kind === 'board-status' && dropTarget.status === item.value
          return (
            <button
              key={item.value}
              type="button"
              role="tab"
              data-drop-board-status={item.value}
              aria-selected={activeStatus === item.value}
              className={`${activeStatus === item.value ? 'active' : ''} ${isDropStatus ? 'drop-into' : ''}`.trim() || undefined}
              onClick={() => selectStatus(item.value)}
            >
              {`[${item.shortLabel}]`}
              <span className="m-board-tab-count">{count}</span>
            </button>
          )
        })}
      </div>

      <div
        ref={trackRef}
        className="m-board-track"
        onScroll={handleTrackScroll}
      >
        {BOARD_STATUSES.map((item) => {
          const colNotes = notes.filter((n) => n.status === item.value)
          const targetNext = nextStatusOf(item.value)
          const targetNextLabel = BOARD_STATUSES.find((s) => s.value === targetNext)?.shortLabel ?? targetNext
          return (
            <section
              key={item.value}
              ref={(el) => { columnRefs.current[item.value] = el }}
              className="m-board-col"
              data-status={item.value}
              aria-label={`${item.label} column`}
            >
              <header className="m-board-col-head">
                <span className={`m-board-col-title ${item.value}`}>{`${item.label.toUpperCase()} · ${colNotes.length}`}</span>
              </header>
              <div className="m-board-cards">
                {colNotes.map((note) => {
                  const excerpt = extractNoteExcerpt(note.body)
                  const isDraggingThis = activeDrag?.kind === 'board-note' && activeDrag.id === note.id
                  const dropPos = dropTarget?.kind === 'board-note' && dropTarget.id === note.id ? dropTarget.position : null
                  return (
                    <article
                      key={note.id}
                      data-drop-board-note={note.id}
                      className={`m-note-card ${isDraggingThis ? 'm-dragging' : ''} ${dropPos ? `drop-${dropPos}` : ''}`.trim()}
                    >
                      <div className="m-note-card-body">
                        {onStartDrag && (
                          <button
                            type="button"
                            className="m-drag-handle"
                            aria-label={`Drag ${note.title || 'Untitled note'}`}
                            onPointerDown={(event) => onStartDrag(event, {
                              kind: 'board-note',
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
                          onPointerDown={onStartDrag ? (event) => onStartDrag(event, {
                            kind: 'board-note',
                            id: note.id,
                            label: note.title || 'Untitled note',
                            immediate: false,
                          }) : undefined}
                          onClick={() => onOpenNote(note)}
                        >
                          <div className="m-note-card-top">
                            <strong className="m-note-title">{note.title || 'Untitled note'}</strong>
                            <time className="m-note-time">{formatDate(note.updatedAt)}</time>
                          </div>
                          {excerpt && <p className="m-note-excerpt">{excerpt}</p>}
                        </button>
                      </div>
                      <div className="m-note-card-foot">
                        <span className="m-note-folder">{note.folder ? note.folder.split('/').pop() : 'unfiled'}</span>
                        <button
                          type="button"
                          className={`m-board-move ${item.value}`}
                          aria-label={`Move ${note.title || 'Untitled note'} to ${targetNextLabel}`}
                          onClick={() => onChangeStatus(note.id, targetNext)}
                        >
                          {`[→ ${targetNextLabel}]`}
                        </button>
                      </div>
                    </article>
                  )
                })}
                {!colNotes.length && <p className="m-empty-col">No notes in {item.label}.</p>}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
