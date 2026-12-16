import { describe, expect, it } from 'vitest'
import { shouldHandleGlobalShortcut } from './shortcuts'

const event = (overrides: Partial<KeyboardEvent> = {}) => ({ key: 'n', ctrlKey: false, metaKey: false, altKey: false, isComposing: false, keyCode: 0, ...overrides }) as KeyboardEvent
const target = (tagName: string, isContentEditable = false) => ({ tagName, isContentEditable }) as HTMLElement

describe('shouldHandleGlobalShortcut', () => {
  it('lets editable controls handle ordinary keys in every Vim mode', () => {
    for (const element of [target('INPUT'), target('TEXTAREA'), target('SELECT'), target('DIV', true)]) {
      expect(shouldHandleGlobalShortcut(event(), element, false)).toBe(false)
    }
    expect(shouldHandleGlobalShortcut(event(), target('BUTTON'), false)).toBe(true)
  })
  it('allows explicit search and Escape shortcuts outside modals', () => {
    expect(shouldHandleGlobalShortcut(event({ key: 'f', ctrlKey: true }), target('INPUT'), false)).toBe(true)
    expect(shouldHandleGlobalShortcut(event({ key: 'k', metaKey: true }), target('TEXTAREA'), false)).toBe(true)
    expect(shouldHandleGlobalShortcut(event({ key: 'Escape' }), target('INPUT'), false)).toBe(true)
  })
  it('ignores unrelated modifiers, IME composition, and keycode 229', () => {
    expect(shouldHandleGlobalShortcut(event({ key: 'n', ctrlKey: true }), null, false)).toBe(false)
    expect(shouldHandleGlobalShortcut(event({ key: 'n', altKey: true }), null, false)).toBe(false)
    expect(shouldHandleGlobalShortcut(event({ isComposing: true }), null, false)).toBe(false)
    expect(shouldHandleGlobalShortcut(event({ keyCode: 229 }), null, false)).toBe(false)
  })
  it('does not dispatch global shortcuts while a modal is open', () => {
    expect(shouldHandleGlobalShortcut(event(), null, true)).toBe(false)
    expect(shouldHandleGlobalShortcut(event({ key: 'f', ctrlKey: true }), null, true)).toBe(false)
  })
})
