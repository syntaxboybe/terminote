import { useEffect, useLayoutEffect, useRef, useState } from 'react'

type TooltipState = {
  text: string
  rect: { top: number; bottom: number; left: number; right: number; width: number; height: number }
}

const VIEWPORT_MARGIN = 8
const OFFSET = 8

function computePosition(
  rect: TooltipState['rect'],
  tipWidth: number,
  tipHeight: number,
) {
  const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - tipWidth - VIEWPORT_MARGIN)
  const centeredLeft = rect.left + rect.width / 2 - tipWidth / 2
  const left = Math.max(VIEWPORT_MARGIN, Math.min(centeredLeft, maxLeft))

  const belowTop = rect.bottom + OFFSET
  const aboveTop = rect.top - tipHeight - OFFSET
  const fitsBelow = belowTop + tipHeight <= window.innerHeight - VIEWPORT_MARGIN
  const top = fitsBelow || aboveTop < VIEWPORT_MARGIN
    ? Math.min(belowTop, Math.max(VIEWPORT_MARGIN, window.innerHeight - tipHeight - VIEWPORT_MARGIN))
    : aboveTop

  return { left, top }
}

function findTooltipTarget(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof Element)) return null
  return node.closest<HTMLElement>('[data-tooltip]')
}

export default function FloatingTooltip() {
  const [tooltip, setTooltip] = useState<TooltipState | null>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const activeTargetRef = useRef<HTMLElement | null>(null)
  const lastPointerTypeRef = useRef<'mouse' | 'touch' | 'pen' | 'keyboard'>('mouse')

  useEffect(() => {
    function showFor(target: HTMLElement | null) {
      const text = target?.getAttribute('data-tooltip')?.trim()
      if (!target || !text) {
        activeTargetRef.current = null
        setTooltip(null)
        return
      }
      const r = target.getBoundingClientRect()
      activeTargetRef.current = target
      setTooltip({
        text,
        rect: { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height },
      })
    }

    function hide() {
      activeTargetRef.current = null
      setTooltip(null)
    }

    function isTouchOnlyDevice() {
      return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(hover: none)').matches
    }

    function handlePointerDown(event: PointerEvent) {
      lastPointerTypeRef.current = event.pointerType === 'touch' ? 'touch' : event.pointerType === 'pen' ? 'pen' : 'mouse'
      hide()
    }

    function handleMouseOver(event: MouseEvent) {
      if (lastPointerTypeRef.current === 'touch' || isTouchOnlyDevice()) return
      const target = findTooltipTarget(event.target)
      if (!target) return
      if (target === activeTargetRef.current) return
      showFor(target)
    }

    function handleMouseOut(event: MouseEvent) {
      if (!activeTargetRef.current) return
      const next = findTooltipTarget(event.relatedTarget)
      if (next === activeTargetRef.current) return
      if (next && lastPointerTypeRef.current !== 'touch') showFor(next)
      else hide()
    }

    function handleFocusIn(event: FocusEvent) {
      if (lastPointerTypeRef.current === 'touch') return
      const target = findTooltipTarget(event.target)
      if (!target) return
      showFor(target)
    }

    function handleFocusOut() {
      hide()
    }

    function handleKeyDown(event: KeyboardEvent) {
      lastPointerTypeRef.current = 'keyboard'
      if (event.key === 'Escape') hide()
    }

    document.addEventListener('mouseover', handleMouseOver)
    document.addEventListener('mouseout', handleMouseOut)
    document.addEventListener('focusin', handleFocusIn)
    document.addEventListener('focusout', handleFocusOut)
    document.addEventListener('pointerdown', handlePointerDown, true)
    document.addEventListener('scroll', hide, true)
    document.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', hide)
    return () => {
      document.removeEventListener('mouseover', handleMouseOver)
      document.removeEventListener('mouseout', handleMouseOut)
      document.removeEventListener('focusin', handleFocusIn)
      document.removeEventListener('focusout', handleFocusOut)
      document.removeEventListener('pointerdown', handlePointerDown, true)
      document.removeEventListener('scroll', hide, true)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', hide)
    }
  }, [])

  useLayoutEffect(() => {
    const el = tipRef.current
    if (!tooltip || !el) return
    const width = el.offsetWidth || tooltip.text.length * 6 + 14
    const height = el.offsetHeight || 22
    const { left, top } = computePosition(tooltip.rect, width, height)
    el.style.left = `${Math.round(left)}px`
    el.style.top = `${Math.round(top)}px`
  }, [tooltip])

  if (!tooltip) return null

  const initial = computePosition(tooltip.rect, tooltip.text.length * 6 + 14, 22)
  return (
    <div
      ref={tipRef}
      className="floating-tooltip"
      aria-hidden="true"
      style={{ left: `${Math.round(initial.left)}px`, top: `${Math.round(initial.top)}px` }}
    >
      {tooltip.text}
    </div>
  )
}
