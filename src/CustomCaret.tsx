import { useEffect, useRef, useState } from 'react'

type CaretState = {
  x: number
  y: number
  width: number
  height: number
  tick: number
}

const SUPPORTED_INPUT_TYPES = new Set(['text', 'search', 'url', 'email', 'password', ''])

const MIRROR_STYLE_PROPS = [
  'direction',
  'boxSizing',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderStyle',
  'fontStyle',
  'fontVariant',
  'fontWeight',
  'fontStretch',
  'fontSize',
  'fontFamily',
  'lineHeight',
  'letterSpacing',
  'textAlign',
  'textTransform',
  'textIndent',
  'tabSize',
] as const

type EditableElement = HTMLInputElement | HTMLTextAreaElement

function isSupportedEditable(el: Element | null): el is EditableElement {
  if (!el) return false
  if (el instanceof HTMLTextAreaElement) return !el.disabled && !el.readOnly
  if (el instanceof HTMLInputElement) {
    return !el.disabled && !el.readOnly && SUPPORTED_INPUT_TYPES.has((el.type || 'text').toLowerCase())
  }
  return false
}

function measureCaret(
  el: EditableElement,
  index: number,
  mirror: HTMLDivElement,
): Omit<CaretState, 'tick'> | null {
  const rect = el.getBoundingClientRect()
  const computed = window.getComputedStyle(el)
  const isTextarea = el instanceof HTMLTextAreaElement

  for (const prop of MIRROR_STYLE_PROPS) {
    mirror.style[prop] = computed[prop]
  }

  const borderLeft = parseFloat(computed.borderLeftWidth) || 0
  const borderRight = parseFloat(computed.borderRightWidth) || 0
  const borderTop = parseFloat(computed.borderTopWidth) || 0
  const borderBottom = parseFloat(computed.borderBottomWidth) || 0
  const scrollbarWidth = isTextarea ? Math.max(0, el.offsetWidth - el.clientWidth - borderLeft - borderRight) : 0

  mirror.style.position = 'fixed'
  mirror.style.left = '-99999px'
  mirror.style.top = '0'
  mirror.style.visibility = 'hidden'
  mirror.style.pointerEvents = 'none'
  mirror.style.overflow = 'hidden'

  if (isTextarea) {
    mirror.style.boxSizing = 'border-box'
    mirror.style.width = `${Math.max(0, rect.width - scrollbarWidth)}px`
    mirror.style.whiteSpace = computed.whiteSpace === 'pre' ? 'pre' : 'pre-wrap'
    mirror.style.overflowWrap = computed.overflowWrap || 'break-word'
    mirror.style.wordBreak = computed.wordBreak || 'normal'
  } else {
    mirror.style.width = 'auto'
    mirror.style.whiteSpace = 'pre'
    mirror.style.overflowWrap = 'normal'
    mirror.style.wordBreak = 'normal'
  }

  mirror.textContent = el.value.slice(0, index)
  const marker = document.createElement('span')
  marker.textContent = '\u200b'
  mirror.appendChild(marker)

  const fontSize = parseFloat(computed.fontSize) || 13
  const parsedLineHeight = parseFloat(computed.lineHeight)
  const lineHeight = Number.isFinite(parsedLineHeight) ? parsedLineHeight : fontSize * 1.4
  const height = Math.max(10, Math.round(fontSize * 1.05))
  const width = Math.max(7, Math.round(height * 0.68))

  const x = rect.left + marker.offsetLeft - el.scrollLeft
  const y = isTextarea
    ? rect.top + marker.offsetTop - el.scrollTop + Math.max(0, (lineHeight - height) / 2)
    : rect.top + Math.max(0, (rect.height - height) / 2)

  // Clip out-of-view scrolled carets in real browsers (skip when layout rect is 0x0 in jsdom)
  if (rect.width > 0 && rect.height > 0) {
    const minX = rect.left + borderLeft - 2
    const maxX = rect.right - borderRight - scrollbarWidth + 2
    const minY = rect.top + borderTop - 2
    const maxY = rect.bottom - borderBottom + 2
    if (x < minX || x > maxX || y + height < minY || y > maxY) {
      return null
    }
  }

  return { x, y, width, height }
}

export default function CustomCaret() {
  const [caret, setCaret] = useState<CaretState | null>(null)
  const activeElRef = useRef<EditableElement | null>(null)
  const mirrorRef = useRef<HTMLDivElement | null>(null)
  const tickRef = useRef(0)

  useEffect(() => {
    const mirror = document.createElement('div')
    mirror.setAttribute('aria-hidden', 'true')
    document.body.appendChild(mirror)
    mirrorRef.current = mirror

    const clearActiveAttr = () => {
      if (activeElRef.current) {
        activeElRef.current.removeAttribute('data-custom-caret')
        activeElRef.current = null
      }
    }

    const syncCaret = () => {
      const active = document.activeElement
      if (!isSupportedEditable(active)) {
        clearActiveAttr()
        setCaret(null)
        return
      }
      const start = active.selectionStart
      const end = active.selectionEnd
      if (start === null || end === null || start !== end) {
        clearActiveAttr()
        setCaret(null)
        return
      }
      if (activeElRef.current && activeElRef.current !== active) {
        activeElRef.current.removeAttribute('data-custom-caret')
      }
      activeElRef.current = active
      const measured = measureCaret(active, start, mirror)
      if (!measured) {
        active.removeAttribute('data-custom-caret')
        setCaret(null)
        return
      }
      active.setAttribute('data-custom-caret', 'active')
      tickRef.current += 1
      setCaret({ ...measured, tick: tickRef.current })
    }

    let rafId = 0
    const scheduleSync = () => {
      if (rafId) window.cancelAnimationFrame(rafId)
      rafId = window.requestAnimationFrame(() => {
        rafId = 0
        syncCaret()
      })
    }

    const handleBlur = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId)
        rafId = 0
      }
      clearActiveAttr()
      setCaret(null)
    }

    document.addEventListener('focusin', syncCaret, true)
    document.addEventListener('focusout', handleBlur, true)
    document.addEventListener('input', syncCaret, true)
    document.addEventListener('keydown', scheduleSync, true)
    document.addEventListener('keyup', syncCaret, true)
    document.addEventListener('mouseup', syncCaret, true)
    document.addEventListener('selectionchange', syncCaret)
    window.addEventListener('scroll', syncCaret, true)
    window.addEventListener('resize', syncCaret)

    syncCaret()

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
      document.removeEventListener('focusin', syncCaret, true)
      document.removeEventListener('focusout', handleBlur, true)
      document.removeEventListener('input', syncCaret, true)
      document.removeEventListener('keydown', scheduleSync, true)
      document.removeEventListener('keyup', syncCaret, true)
      document.removeEventListener('mouseup', syncCaret, true)
      document.removeEventListener('selectionchange', syncCaret)
      window.removeEventListener('scroll', syncCaret, true)
      window.removeEventListener('resize', syncCaret)
      clearActiveAttr()
      mirror.remove()
      mirrorRef.current = null
    }
  }, [])

  if (!caret) return null

  return (
    <span
      key={caret.tick}
      className="custom-caret"
      aria-hidden="true"
      style={{
        left: `${caret.x}px`,
        top: `${caret.y}px`,
        width: `${caret.width}px`,
        height: `${caret.height}px`,
      }}
    >
      <svg viewBox="0 0 8 12" width="100%" height="100%" aria-hidden="true">
        <path d="M 1.4 1.4 L 3.4 1.4 L 7 6 L 3.4 10.6 L 1.4 10.6 L 4.9 6 Z" fill="currentColor" />
      </svg>
    </span>
  )
}
