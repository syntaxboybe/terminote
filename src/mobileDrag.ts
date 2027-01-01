import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { NoteStatus } from './backup'
import { folderParent, isFolderOrDescendant } from './folders'

export type MobileDragKind = 'note' | 'folder' | 'board-note'

export type MobileDropTarget =
  | { kind: 'note'; id: string; position: 'before' | 'after'; pinned: boolean }
  | { kind: 'note-folder'; folder: string }
  | { kind: 'board-note'; id: string; position: 'before' | 'after' }
  | { kind: 'board-status'; status: NoteStatus }
  | { kind: 'folder'; folder: string; mode: 'before' | 'after' | 'into' }
  | { kind: 'folder-root' }

export type ActiveMobileDrag = {
  kind: MobileDragKind
  id: string
  label: string
  x: number
  y: number
}

const LONG_PRESS_MS = 250
const MOVE_CANCEL_PX = 8

export function computeBinaryDropPosition(
  clientY: number,
  rect: Pick<DOMRect, 'top' | 'height'>,
): 'before' | 'after' {
  return clientY < rect.top + rect.height / 2 ? 'before' : 'after'
}

export function computeFolderDropMode(
  clientY: number,
  rect: Pick<DOMRect, 'top' | 'height'>,
  allowSiblingOrder: boolean,
): 'before' | 'after' | 'into' {
  if (!allowSiblingOrder || rect.height <= 0) return 'into'
  const ratio = (clientY - rect.top) / rect.height
  if (ratio < 0.3) return 'before'
  if (ratio > 0.7) return 'after'
  return 'into'
}

export function computeAutoScrollStep(
  clientY: number,
  containerRect: Pick<DOMRect, 'top' | 'bottom'>,
  edgePx = 64,
  maxStep = 14,
): number {
  if (edgePx <= 0 || maxStep <= 0) return 0
  const distTop = clientY - containerRect.top
  if (distTop < edgePx) {
    const ratio = Math.max(0, Math.min(1, (edgePx - distTop) / edgePx))
    return -Math.round(ratio * maxStep)
  }
  const distBottom = containerRect.bottom - clientY
  if (distBottom < edgePx) {
    const ratio = Math.max(0, Math.min(1, (edgePx - distBottom) / edgePx))
    return Math.round(ratio * maxStep)
  }
  return 0
}

function hitElementsAtPoint(x: number, y: number, selector: string): HTMLElement[] {
  if (typeof document === 'undefined') return []
  if (typeof document.elementsFromPoint === 'function') {
    try {
      const stack = document.elementsFromPoint(x, y)
      const matched: HTMLElement[] = []
      for (const el of stack) {
        const closest = el.closest<HTMLElement>(selector)
        if (closest && !matched.includes(closest)) matched.push(closest)
      }
      if (matched.length) return matched
    } catch {
      // Fall back to bounding-rect hit-testing in jsdom/older WebViews.
    }
  }
  const candidates = [...document.querySelectorAll<HTMLElement>(selector)]
  return candidates.filter((el) => {
    const rect = el.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0 && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
  })
}

function resolveDropTarget(drag: ActiveMobileDrag, x: number, y: number): MobileDropTarget | null {
  if (drag.kind === 'note') {
    const folderChips = hitElementsAtPoint(x, y, '[data-drop-note-folder]')
    if (folderChips.length) {
      const folder = folderChips[0].dataset.dropNoteFolder ?? ''
      return { kind: 'note-folder', folder }
    }
    const cards = hitElementsAtPoint(x, y, '[data-drop-note-id]')
    for (const card of cards) {
      const targetId = card.dataset.dropNoteId
      if (!targetId || targetId === drag.id) continue
      const rect = card.getBoundingClientRect()
      return {
        kind: 'note',
        id: targetId,
        position: computeBinaryDropPosition(y, rect),
        pinned: card.dataset.dropNotePinned === 'true',
      }
    }
    return null
  }

  if (drag.kind === 'board-note') {
    const statusTabs = hitElementsAtPoint(x, y, '[data-drop-board-status]')
    if (statusTabs.length) {
      const status = statusTabs[0].dataset.dropBoardStatus as NoteStatus | undefined
      if (status) return { kind: 'board-status', status }
    }
    const cards = hitElementsAtPoint(x, y, '[data-drop-board-note]')
    for (const card of cards) {
      const targetId = card.dataset.dropBoardNote
      if (!targetId || targetId === drag.id) continue
      const rect = card.getBoundingClientRect()
      return {
        kind: 'board-note',
        id: targetId,
        position: computeBinaryDropPosition(y, rect),
      }
    }
    return null
  }

  if (drag.kind === 'folder') {
    const rootHits = hitElementsAtPoint(x, y, '[data-drop-folder-root]')
    if (rootHits.length && folderParent(drag.id)) {
      return { kind: 'folder-root' }
    }
    const rows = hitElementsAtPoint(x, y, '[data-drop-folder-row]')
    for (const row of rows) {
      const targetFolder = row.dataset.dropFolderRow
      if (!targetFolder || targetFolder === drag.id) continue
      if (isFolderOrDescendant(targetFolder, drag.id)) continue
      const rect = row.getBoundingClientRect()
      const sameParent = folderParent(drag.id) === folderParent(targetFolder)
      return {
        kind: 'folder',
        folder: targetFolder,
        mode: computeFolderDropMode(y, rect, sameParent),
      }
    }
    return null
  }

  return null
}

type UseMobileDragOptions = {
  onCommit: (drag: ActiveMobileDrag, target: MobileDropTarget) => void
  scrollContainerSelector?: string
}

export function useMobileDrag({
  onCommit,
  scrollContainerSelector = '.m-main',
}: UseMobileDragOptions) {
  const [activeDrag, setActiveDrag] = useState<ActiveMobileDrag | null>(null)
  const [dropTarget, setDropTarget] = useState<MobileDropTarget | null>(null)

  const onCommitRef = useRef(onCommit)
  useEffect(() => {
    onCommitRef.current = onCommit
  }, [onCommit])

  const activeDragRef = useRef<ActiveMobileDrag | null>(null)
  const dropTargetRef = useRef<MobileDropTarget | null>(null)
  const suppressClickUntilRef = useRef(0)
  const cleanupRef = useRef<(() => void) | null>(null)

  const shouldSuppressClick = useCallback(() => Date.now() < suppressClickUntilRef.current, [])

  const startPointerTracking = useCallback((
    event: ReactPointerEvent,
    item: { kind: MobileDragKind; id: string; label: string; immediate: boolean },
  ) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return
    cleanupRef.current?.()

    const startX = event.clientX
    const startY = event.clientY
    const pointerId = event.pointerId
    let started = false
    let holdTimer: number | null = null
    let rafId: number | null = null
    let lastX = startX
    let lastY = startY

    const runAutoScroll = () => {
      if (!activeDragRef.current) {
        rafId = null
        return
      }
      const container = document.querySelector<HTMLElement>(scrollContainerSelector)
      if (container) {
        const step = computeAutoScrollStep(lastY, container.getBoundingClientRect())
        if (step !== 0) {
          container.scrollTop += step
          const updatedTarget = resolveDropTarget(activeDragRef.current, lastX, lastY)
          dropTargetRef.current = updatedTarget
          setDropTarget(updatedTarget)
        }
      }
      rafId = window.requestAnimationFrame(runAutoScroll)
    }

    const activate = () => {
      if (started) return
      started = true
      if (holdTimer !== null) {
        window.clearTimeout(holdTimer)
        holdTimer = null
      }
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try { navigator.vibrate(15) } catch { /* Ignore vibrate restrictions. */ }
      }
      const drag: ActiveMobileDrag = {
        kind: item.kind,
        id: item.id,
        label: item.label,
        x: lastX,
        y: lastY,
      }
      activeDragRef.current = drag
      setActiveDrag(drag)
      document.body.classList.add('is-touch-dragging')
      const initialTarget = resolveDropTarget(drag, lastX, lastY)
      dropTargetRef.current = initialTarget
      setDropTarget(initialTarget)
      rafId = window.requestAnimationFrame(runAutoScroll)
    }

    const cleanup = () => {
      if (holdTimer !== null) {
        window.clearTimeout(holdTimer)
        holdTimer = null
      }
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
      document.body.classList.remove('is-touch-dragging')
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
      window.removeEventListener('touchmove', onTouchMove)
      activeDragRef.current = null
      dropTargetRef.current = null
      setActiveDrag(null)
      setDropTarget(null)
      cleanupRef.current = null
    }

    const onTouchMove = (touchEvent: TouchEvent) => {
      if (started && touchEvent.cancelable) {
        touchEvent.preventDefault()
      }
    }

    const onPointerMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return
      lastX = moveEvent.clientX
      lastY = moveEvent.clientY

      if (!started) {
        const dx = lastX - startX
        const dy = lastY - startY
        if (Math.hypot(dx, dy) > MOVE_CANCEL_PX) {
          cleanup()
        }
        return
      }

      const nextDrag: ActiveMobileDrag = {
        kind: item.kind,
        id: item.id,
        label: item.label,
        x: lastX,
        y: lastY,
      }
      activeDragRef.current = nextDrag
      setActiveDrag(nextDrag)
      const nextTarget = resolveDropTarget(nextDrag, lastX, lastY)
      dropTargetRef.current = nextTarget
      setDropTarget(nextTarget)
    }

    const onPointerUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) return
      const finalDrag = activeDragRef.current
      const finalTarget = finalDrag ? resolveDropTarget(finalDrag, upEvent.clientX, upEvent.clientY) : null
      if (started) {
        suppressClickUntilRef.current = Date.now() + 350
      }
      cleanup()
      if (finalDrag && finalTarget) {
        onCommitRef.current(finalDrag, finalTarget)
      }
    }

    const onPointerCancel = (cancelEvent: PointerEvent) => {
      if (cancelEvent.pointerId !== pointerId) return
      if (started) {
        suppressClickUntilRef.current = Date.now() + 350
      }
      cleanup()
    }

    cleanupRef.current = cleanup
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    window.addEventListener('touchmove', onTouchMove, { passive: false })

    if (item.immediate) {
      event.preventDefault()
      event.stopPropagation()
      activate()
    } else {
      holdTimer = window.setTimeout(activate, LONG_PRESS_MS)
    }
  }, [scrollContainerSelector])

  useEffect(() => () => { cleanupRef.current?.() }, [])

  return {
    activeDrag,
    dropTarget,
    startPointerTracking,
    shouldSuppressClick,
  }
}
