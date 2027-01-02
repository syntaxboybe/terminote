import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { renderMarkdown } from './markdown'
import type { TableStyle } from './markdownTables'
import { isAndroidApp, setNativeScreenOrientation } from './nativeBridge'
import type { StoredImage } from './noteImages'
import { parseNotesToDeck } from './slides'

const MOBILE_DECK_MEDIA_QUERY = '(max-width: 900px), (max-height: 500px) and (pointer: coarse)'

function detectMobileDeck(): boolean {
  if (isAndroidApp()) return true
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia(MOBILE_DECK_MEDIA_QUERY).matches
}

function detectViewportOrientation(): 'portrait' | 'landscape' {
  if (typeof window === 'undefined') return 'portrait'
  return window.innerWidth > window.innerHeight ? 'landscape' : 'portrait'
}

export type SlideDeckNote = {
  id: string
  title: string
  body: string
  tags: string[]
  statusLabel: string
}

export type SlideDeckProps = {
  deckTitle: string
  notes: SlideDeckNote[]
  images: Record<string, StoredImage>
  tableStylesByNoteId?: Record<string, Record<string, TableStyle>>
  onClose: () => void
}

function formatSlideNumber(num: number): string {
  return String(num).padStart(2, '0')
}

export default function SlideDeck({
  deckTitle,
  notes,
  images,
  tableStylesByNoteId,
  onClose,
}: SlideDeckProps) {
  const displayTitle = deckTitle.trim() || 'Untitled note'
  const isMultiNote = notes.length > 1
  const slides = useMemo(
    () =>
      parseNotesToDeck(
        displayTitle,
        notes.map((note) => ({
          id: note.id,
          title: note.title,
          body: note.body,
          tags: note.tags,
          status: note.statusLabel,
        })),
      ),
    [displayTitle, notes],
  )

  const [activeIndex, setActiveIndex] = useState(0)
  const [gridOpen, setGridOpen] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(typeof document !== 'undefined' && document.fullscreenElement))
  const [isMobileDeck, setIsMobileDeck] = useState(() => detectMobileDeck())
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>(() => detectViewportOrientation())
  const [cssRotated, setCssRotated] = useState(false)

  const deckRef = useRef<HTMLElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null)
  const orientationLockedRef = useRef(false)

  const safeIndex = Math.max(0, Math.min(slides.length - 1, activeIndex))
  const currentSlide = slides[safeIndex]
  const progressPercent = ((safeIndex + 1) / Math.max(1, slides.length)) * 100
  const showRotateControl = isMobileDeck || cssRotated

  const goToSlide = useCallback((target: number) => {
    setActiveIndex(Math.max(0, Math.min(slides.length - 1, target)))
  }, [slides.length])

  const resetOrientationLock = useCallback(() => {
    if (!orientationLockedRef.current) return
    orientationLockedRef.current = false
    setNativeScreenOrientation('auto')
    try {
      const screenOrientation = typeof screen !== 'undefined'
        ? (screen.orientation as ScreenOrientation & { unlock?: () => void })
        : undefined
      screenOrientation?.unlock?.()
    } catch {
      // Ignore orientation unlock errors.
    }
  }, [])

  const exitDeck = useCallback(() => {
    resetOrientationLock()
    if (typeof document !== 'undefined' && document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      document.exitFullscreen().catch(() => { /* Ignore fullscreen exit error. */ })
    }
    onClose()
  }, [onClose, resetOrientationLock])

  const toggleRotate = useCallback(() => {
    const nextMode: 'portrait' | 'landscape' = orientation === 'landscape' ? 'portrait' : 'landscape'
    if (setNativeScreenOrientation(nextMode)) {
      orientationLockedRef.current = true
      setCssRotated(false)
      setOrientation(nextMode)
      return
    }

    const screenOrientation = typeof screen !== 'undefined'
      ? (screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> })
      : undefined
    if (screenOrientation && typeof screenOrientation.lock === 'function') {
      orientationLockedRef.current = true
      setOrientation(nextMode)
      screenOrientation.lock(nextMode).then(() => {
        setCssRotated(false)
      }).catch(() => {
        orientationLockedRef.current = false
        setCssRotated(nextMode === 'landscape')
      })
      return
    }

    setCssRotated(nextMode === 'landscape')
    setOrientation(nextMode)
  }, [orientation])

  const toggleFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return
    if (document.fullscreenElement) {
      if (typeof document.exitFullscreen === 'function') {
        document.exitFullscreen().catch(() => { /* Ignore fullscreen exit error. */ })
      }
      return
    }
    const target = deckRef.current
    if (target && typeof target.requestFullscreen === 'function') {
      target.requestFullscreen().catch(() => { /* Fullscreen unsupported or rejected. */ })
    }
  }, [])

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null
    const topbar = document.querySelector<HTMLElement>('.topbar')
    const workspace = document.querySelector<HTMLElement>('.workspace')
    const mobileShell = document.querySelector<HTMLElement>('.mobile-shell')
    const oldTopbarInert = topbar?.inert ?? false
    const oldWorkspaceInert = workspace?.inert ?? false
    const oldMobileShellInert = mobileShell?.inert ?? false
    if (topbar) topbar.inert = true
    if (workspace) workspace.inert = true
    if (mobileShell) mobileShell.inert = true
    deckRef.current?.focus()

    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement))
    }
    const handleViewportChange = () => {
      setIsMobileDeck(detectMobileDeck())
      if (!orientationLockedRef.current) {
        setOrientation(detectViewportOrientation())
      }
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    window.addEventListener('resize', handleViewportChange)
    window.addEventListener('orientationchange', handleViewportChange)

    return () => {
      resetOrientationLock()
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
      window.removeEventListener('resize', handleViewportChange)
      window.removeEventListener('orientationchange', handleViewportChange)
      if (topbar) topbar.inert = oldTopbarInert
      if (workspace) workspace.inert = oldWorkspaceInert
      if (mobileShell) mobileShell.inert = oldMobileShellInert
      if (previousFocus?.isConnected) previousFocus.focus()
    }
  }, [resetOrientationLock])

  useEffect(() => {
    if (viewportRef.current) viewportRef.current.scrollTop = 0
  }, [safeIndex, gridOpen])

  useEffect(() => {
    if (!gridOpen) return
    const cards = deckRef.current?.querySelectorAll<HTMLButtonElement>('.slide-overview-card')
    const target = cards?.[safeIndex] ?? cards?.[0]
    target?.focus()
    target?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [gridOpen, safeIndex])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return

      const key = event.key
      const lower = key.length === 1 ? key.toLowerCase() : key

      if (key === 'Tab') {
        const deck = deckRef.current
        if (!deck) return
        const focusable = [
          ...deck.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex]:not([tabindex="-1"])'),
        ].filter((el) => el !== deck && !el.closest('[hidden]') && getComputedStyle(el).visibility !== 'hidden')
        if (!focusable.length) {
          event.preventDefault()
          deck.focus()
          return
        }
        const active = document.activeElement
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (event.shiftKey && (active === first || active === deck || !deck.contains(active))) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && (active === last || !deck.contains(active))) {
          event.preventDefault()
          first.focus()
        }
        return
      }

      if (key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (gridOpen) {
          setGridOpen(false)
          deckRef.current?.focus()
        } else {
          exitDeck()
        }
        return
      }

      if (lower === 'o') {
        event.preventDefault()
        event.stopPropagation()
        setGridOpen((open) => !open)
        return
      }

      if (lower === 'f' && !showRotateControl) {
        event.preventDefault()
        event.stopPropagation()
        toggleFullscreen()
        return
      }

      if (lower === 'r' && showRotateControl) {
        event.preventDefault()
        event.stopPropagation()
        toggleRotate()
        return
      }

      if (gridOpen) {
        const cards = [...(deckRef.current?.querySelectorAll<HTMLButtonElement>('.slide-overview-card') ?? [])]
        if (!cards.length) return
        const activeCardIdx = cards.indexOf(document.activeElement as HTMLButtonElement)
        const currentIdx = activeCardIdx >= 0 ? activeCardIdx : safeIndex

        if (key === 'Enter' || key === ' ') {
          if (document.activeElement instanceof HTMLButtonElement && activeCardIdx < 0) return
          event.preventDefault()
          event.stopPropagation()
          goToSlide(currentIdx)
          setGridOpen(false)
          deckRef.current?.focus()
          return
        }

        const isNavKey =
          key === 'ArrowRight' || key === 'ArrowLeft' || key === 'ArrowDown' || key === 'ArrowUp'
          || key === 'Home' || key === 'End'
          || lower === 'h' || lower === 'j' || lower === 'k' || lower === 'l'
        if (!isNavKey) return

        event.preventDefault()
        event.stopPropagation()

        const firstRect = cards[0].getBoundingClientRect()
        const cols = firstRect.width > 0
          ? Math.max(1, cards.filter((card) => Math.abs(card.getBoundingClientRect().top - firstRect.top) <= 4).length)
          : 1

        let nextIdx = currentIdx
        if (key === 'ArrowRight' || lower === 'l') nextIdx = Math.min(cards.length - 1, currentIdx + 1)
        else if (key === 'ArrowLeft' || lower === 'h') nextIdx = Math.max(0, currentIdx - 1)
        else if (key === 'ArrowDown' || lower === 'j') nextIdx = Math.min(cards.length - 1, currentIdx + cols)
        else if (key === 'ArrowUp' || lower === 'k') nextIdx = Math.max(0, currentIdx - cols)
        else if (key === 'Home') nextIdx = 0
        else if (key === 'End') nextIdx = cards.length - 1

        cards[nextIdx]?.focus()
        cards[nextIdx]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
        return
      }

      if (key === ' ' && document.activeElement instanceof HTMLButtonElement) {
        return
      }

      if (key === 'ArrowRight' || key === ' ' || lower === 'l') {
        event.preventDefault()
        event.stopPropagation()
        goToSlide(safeIndex + 1)
        return
      }

      if (key === 'ArrowLeft' || key === 'Backspace' || lower === 'h') {
        event.preventDefault()
        event.stopPropagation()
        goToSlide(safeIndex - 1)
        return
      }

      if (key === 'ArrowDown' || key === 'PageDown' || lower === 'j') {
        event.preventDefault()
        event.stopPropagation()
        const viewport = viewportRef.current
        if (viewport) {
          const remainingDown = viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop
          if (remainingDown > 2) {
            const step = key === 'PageDown' ? Math.max(120, Math.round(viewport.clientHeight * 0.8)) : 96
            viewport.scrollTop = Math.min(viewport.scrollHeight - viewport.clientHeight, viewport.scrollTop + step)
            return
          }
        }
        goToSlide(safeIndex + 1)
        return
      }

      if (key === 'ArrowUp' || key === 'PageUp' || lower === 'k') {
        event.preventDefault()
        event.stopPropagation()
        const viewport = viewportRef.current
        if (viewport && viewport.scrollTop > 2) {
          const step = key === 'PageUp' ? Math.max(120, Math.round(viewport.clientHeight * 0.8)) : 96
          viewport.scrollTop = Math.max(0, viewport.scrollTop - step)
          return
        }
        goToSlide(safeIndex - 1)
        return
      }

      if (key === 'Home') {
        event.preventDefault()
        event.stopPropagation()
        goToSlide(0)
        return
      }

      if (key === 'End') {
        event.preventDefault()
        event.stopPropagation()
        goToSlide(slides.length - 1)
      }
    }

    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [exitDeck, goToSlide, gridOpen, safeIndex, showRotateControl, slides.length, toggleFullscreen, toggleRotate])

  function isInsideHorizontallyScrollable(target: EventTarget | null): boolean {
    let el = target instanceof HTMLElement ? target : null
    const boundary = deckRef.current
    while (el && el !== boundary) {
      if (
        (el.matches('.md-code-block, .md-table-wrap, .md-code-wrap') || getComputedStyle(el).overflowX === 'auto' || getComputedStyle(el).overflowX === 'scroll')
        && el.scrollWidth > el.clientWidth + 2
      ) {
        return true
      }
      el = el.parentElement
    }
    return false
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (event.pointerType === 'mouse' || gridOpen) return
    if (isInsideHorizontallyScrollable(event.target)) {
      swipeStartRef.current = null
      return
    }
    swipeStartRef.current = { x: event.clientX, y: event.clientY }
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLElement>) {
    const start = swipeStartRef.current
    swipeStartRef.current = null
    if (!start || gridOpen) return
    const rawDx = event.clientX - start.x
    const rawDy = event.clientY - start.y
    const dx = cssRotated ? rawDy : rawDx
    const dy = cssRotated ? -rawDx : rawDy
    if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      goToSlide(dx < 0 ? safeIndex + 1 : safeIndex - 1)
    }
  }

  const coverHasH1 = currentSlide.kind === 'cover' && currentSlide.markdown.startsWith('# ')
  const slideMetaTags = currentSlide.meta?.tags ?? []
  const slideMetaStatus = currentSlide.meta?.status
  const activeTableStyles = (currentSlide.noteId ? tableStylesByNoteId?.[currentSlide.noteId] : undefined) ?? {}
  const hudLabel = isMultiNote && currentSlide.noteTitle ? `${displayTitle} · ${currentSlide.noteTitle}` : displayTitle

  return (
    <section
      ref={deckRef}
      className={`slide-deck ${cssRotated ? 'slide-rotated' : ''}`.trim()}
      role="dialog"
      aria-modal="true"
      aria-label={`Presenting: ${displayTitle}`}
      tabIndex={-1}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      <div ref={viewportRef} className="slide-deck-viewport">
        {gridOpen ? (
          <div className="slide-overview" role="region" aria-label="Slide overview">
            <div className="slide-overview-head">
              <h2>Slide overview</h2>
              <span>{slides.length} slide{slides.length === 1 ? '' : 's'}</span>
            </div>
            <div className="slide-overview-grid">
              {slides.map((slide) => (
                <button
                  key={slide.index}
                  type="button"
                  className={`slide-overview-card ${slide.index === safeIndex ? 'active' : ''}`}
                  aria-label={`Slide ${slide.index + 1}: ${slide.title}`}
                  aria-current={slide.index === safeIndex ? 'true' : undefined}
                  onClick={() => {
                    goToSlide(slide.index)
                    setGridOpen(false)
                    deckRef.current?.focus()
                  }}
                >
                  <span className="slide-overview-meta">
                    <span>{formatSlideNumber(slide.index + 1)}</span>
                    <span>{isMultiNote && slide.noteTitle ? slide.noteTitle : slide.kind}</span>
                  </span>
                  <strong>{slide.title}</strong>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <article className={`slide-canvas slide-kind-${currentSlide.kind}`}>
            {currentSlide.kind === 'cover' ? (
              <div className="slide-cover">
                {!coverHasH1 && <h1 className="slide-cover-title">{currentSlide.title}</h1>}
                {currentSlide.markdown && (
                  <div className="slide-markdown markdown-preview">
                    {renderMarkdown(currentSlide.markdown, { images, tableStyles: activeTableStyles })}
                  </div>
                )}
                {(slideMetaStatus || slideMetaTags.length > 0) && (
                  <div className="slide-cover-meta">
                    {slideMetaStatus && <span className="slide-cover-status">{slideMetaStatus}</span>}
                    {slideMetaTags.length > 0 && (
                      <span className="slide-cover-tags">{slideMetaTags.map((tag) => `#${tag}`).join(' ')}</span>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="slide-markdown markdown-preview">
                {renderMarkdown(currentSlide.markdown, { images, tableStyles: activeTableStyles })}
              </div>
            )}
          </article>
        )}
      </div>

      <footer className="slide-hud">
        <div className="slide-hud-info">
          <span className="slide-hud-title">{hudLabel}</span>
          <span className="slide-hud-counter" aria-live="polite">
            {`${formatSlideNumber(safeIndex + 1)} / ${formatSlideNumber(slides.length)}`}
          </span>
        </div>
        <div className="slide-hud-controls">
          <button
            type="button"
            data-tooltip="Previous slide (← / k)"
            aria-label="Previous slide"
            disabled={safeIndex === 0}
            onClick={() => goToSlide(safeIndex - 1)}
          >
            [prev]
          </button>
          <button
            type="button"
            data-tooltip="Next slide (→ / Space / j)"
            aria-label="Next slide"
            disabled={safeIndex >= slides.length - 1}
            onClick={() => goToSlide(safeIndex + 1)}
          >
            [next]
          </button>
          <button
            type="button"
            className={gridOpen ? 'active' : undefined}
            data-tooltip="Slide overview (o)"
            aria-label="Toggle slide overview"
            aria-pressed={gridOpen}
            onClick={() => setGridOpen((open) => !open)}
          >
            [grid]
          </button>
          {showRotateControl ? (
            <button
              type="button"
              className={orientation === 'landscape' ? 'active' : undefined}
              data-tooltip="Rotate orientation (r)"
              aria-label="Rotate orientation"
              aria-pressed={orientation === 'landscape'}
              onClick={toggleRotate}
            >
              [rotate]
            </button>
          ) : (
            <button
              type="button"
              className={isFullscreen ? 'active' : undefined}
              data-tooltip="Toggle fullscreen (f)"
              aria-label="Toggle fullscreen"
              aria-pressed={isFullscreen}
              onClick={toggleFullscreen}
            >
              [fullscreen]
            </button>
          )}
          <button
            type="button"
            data-tooltip="Exit presentation (Esc)"
            aria-label="Exit presentation"
            onClick={exitDeck}
          >
            [exit]
          </button>
        </div>
      </footer>
      <div className="slide-progress" aria-hidden="true">
        <div className="slide-progress-fill" style={{ width: `${progressPercent}%` }} />
      </div>
    </section>
  )
}
