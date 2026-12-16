export function shouldHandleGlobalShortcut(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'isComposing' | 'keyCode'>,
  target: Element | null,
  modalOpen: boolean,
) {
  if (event.isComposing || event.keyCode === 229 || modalOpen) return false
  const key = event.key.toLowerCase()
  const searchShortcut = (event.ctrlKey || event.metaKey) && (key === 'f' || key === 'k')
  if (searchShortcut || event.key === 'Escape') return true
  if (event.ctrlKey || event.metaKey || event.altKey) return false
  if (!target) return true
  const element = target as HTMLElement
  return !['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName) && !element.isContentEditable
}
