import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, CSSProperties, DragEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import './App.css'
import './theme-overrides.css'
import './theme-picker-overrides.css'
import { mergeNotes, validateBackup } from './backup'
import type { Backup, Note, NoteStatus } from './backup'
import { persistNotes } from './persistence'
import { mergeConcurrentNotes } from './sync'
import { deleteFolderTree, hasFollowingFolderSibling, isFolderOrDescendant, renameFolderTree } from './folders'
import { normalizeTags } from './tags'
import { shouldHandleGlobalShortcut } from './shortcuts'
import { markdownToNote, noteToMarkdown, safeFileSegment, uniqueArchivePath } from './markdownFiles'
import { strToU8, zipSync } from 'fflate'
import { renderMarkdown } from './markdown'
import { moveNoteToTrash, permanentlyDeleteNote, restoreNote } from './trash'
import Changelog from './Changelog'

type ViewMode = 'list' | 'kanban'

const STORAGE_KEY = 'terminote.notes.v1'
const FOLDER_KEY = 'terminote.folders.v1'
const THEME_KEY = 'terminote.theme.v1'
const LAYOUT_KEY = 'terminote.layout.v1'
const WORKSPACE_MODE_KEY = 'terminote.workspace-mode.v1'
const HIDDEN_FOLDERS_KEY = 'terminote.hidden-folders.v1'

type Theme = 'terminal' | 'catppuccin-mocha' | 'catppuccin-latte' | 'rose-pine' | 'rose-pine-dawn'

const themes: { value: Theme; label: string }[] = [
  { value: 'terminal', label: 'Terminal' },
  { value: 'catppuccin-mocha', label: 'Catppuccin · Mocha' },
  { value: 'catppuccin-latte', label: 'Catppuccin · Latte' },
  { value: 'rose-pine', label: 'Rosé Pine · Dark' },
  { value: 'rose-pine-dawn', label: 'Rosé Pine · Dawn' },
]

function loadTheme(): Theme {
  const saved = localStorage.getItem(THEME_KEY) as Theme | null
  return themes.some((theme) => theme.value === saved) ? saved as Theme : 'terminal'
}

function loadWorkspaceMode(): 'horizontal' | 'vertical' | 'scroll' {
  const saved = localStorage.getItem(WORKSPACE_MODE_KEY)
  return saved === 'vertical' || saved === 'scroll' ? saved : 'horizontal'
}

function loadLayout() {
  try {
    const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}')
    return { sidebar: Number(saved.sidebar) || 225, list: Number(saved.list) || 345 }
  } catch {
    return { sidebar: 225, list: 345 }
  }
}

const starterNotes: Note[] = []

function loadNotes(): Note[] {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved ? JSON.parse(saved) : starterNotes
  } catch {
    return starterNotes
  }
}

function loadFolders(): string[] {
  try {
    const saved = localStorage.getItem(FOLDER_KEY)
    return saved ? JSON.parse(saved) : ['Inbox', 'Projects', 'Archive']
  } catch {
    return ['Inbox', 'Projects', 'Archive']
  }
}

function loadHiddenFolders(): string[] {
  try { return JSON.parse(localStorage.getItem(HIDDEN_FOLDERS_KEY) || '[]') } catch { return [] }
}

function formatDate(timestamp: number) {
  const date = new Date(timestamp)
  const today = new Date()
  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

function plainPreview(body: string) {
  return body.replace(/[#*_>`~-]/g, '').replace(/\n+/g, ' ').trim()
}

function highlightMatches(text: string, query: string): ReactNode {
  const terms = query.trim().split(/\s+/).filter(Boolean).map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (!terms.length) return text
  const pattern = terms.join('|')
  const parts = text.split(new RegExp(`(${pattern})`, 'gi'))
  const matcher = new RegExp(`^(?:${pattern})$`, 'i')
  return parts.map((part, index) => matcher.test(part) ? <mark key={`${part}-${index}`}>{part}</mark> : part)
}

function App() {
  const [notes, setNotes] = useState<Note[]>(loadNotes)
  const noteBaselineRef = useRef<Note[]>(loadNotes())
  const [folders, setFolders] = useState<string[]>(loadFolders)
  const [selectedId, setSelectedId] = useState<string>(() => loadNotes()[0]?.id ?? '')
  const [folderFilter, setFolderFilter] = useState('All notes')
  const [query, setQuery] = useState('')
  const [contentSearchOpen, setContentSearchOpen] = useState(false)
  const [contentMatchIndex, setContentMatchIndex] = useState(0)
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved')
  const [contentQuery, setContentQuery] = useState('')
  const [tagsDraft, setTagsDraft] = useState(() => loadNotes()[0]?.tags.join(', ') ?? '')
  const tagsDraftRef = useRef(tagsDraft)
  const tagsDraftNoteIdRef = useRef(loadNotes()[0]?.id ?? '')
  const [showPreview, setShowPreview] = useState(false)
  const [mobileNav, setMobileNav] = useState(false)
  const [theme, setTheme] = useState<Theme>(loadTheme)
  const [viewMode, setViewMode] = useState<ViewMode>('list')
  const [workspaceMode, setWorkspaceMode] = useState(loadWorkspaceMode)
  const [paneFocus, setPaneFocus] = useState<'sidebar' | 'list' | 'editor'>('list')
  const [hiddenFolders, setHiddenFolders] = useState<string[]>(loadHiddenFolders)
  const [expandedFolders, setExpandedFolders] = useState<string[]>(() => loadFolders())
  const [showHidden, setShowHidden] = useState(false)
  const [layout, setLayout] = useState(loadLayout)
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null)
  const [draggedFolder, setDraggedFolder] = useState<string | null>(null)
  const [noteDropTarget, setNoteDropTarget] = useState<{ id: string; position: 'before' | 'after' } | null>(null)
  const [folderDropTarget, setFolderDropTarget] = useState<{ name: string; position: 'before' | 'after' } | null>(null)
  const [confirmation, setConfirmation] = useState<{ title: string; message: string; confirmLabel: string; onConfirm: () => void } | null>(null)
  const [renameTarget, setRenameTarget] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [newFolderOpen, setNewFolderOpen] = useState(false)
  const [newFolderParent, setNewFolderParent] = useState<string | null>(null)
  const [newFolderValue, setNewFolderValue] = useState('')
  const [themeMenuOpen, setThemeMenuOpen] = useState(false)
  const [backupMenuOpen, setBackupMenuOpen] = useState(false)
  const [editorMenuOpen, setEditorMenuOpen] = useState(false)
  const [folderMenuOpen, setFolderMenuOpen] = useState<string | null>(null)
  const [keybindHelp, setKeybindHelp] = useState(false)
  const [changelogOpen, setChangelogOpen] = useState(false)
  const [vimMode, setVimMode] = useState<'normal' | 'insert'>('normal')
  const searchInputRef = useRef<HTMLInputElement>(null)
  const contentSearchRef = useRef<HTMLInputElement>(null)
  const bodyInputRef = useRef<HTMLTextAreaElement>(null)
  const bodyHighlightRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setSaveState('saving')
    const save = () => {
      let remote: Note[] = []
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
        if (Array.isArray(saved)) remote = saved
      } catch { /* Invalid old storage will be replaced by current valid state. */ }
      const merged = mergeConcurrentNotes(noteBaselineRef.current, notes, remote)
      const result = persistNotes(localStorage, STORAGE_KEY, merged.notes)
      if (result.ok) {
        noteBaselineRef.current = merged.notes
        if (JSON.stringify(merged.notes) !== JSON.stringify(notes)) setNotes(merged.notes)
      }
      setSaveState(result.ok ? 'saved' : 'error')
    }
    const saveTimer = window.setTimeout(save, 300)
    const flush = () => {
      window.clearTimeout(saveTimer)
      save()
    }
    window.addEventListener('pagehide', flush)
    window.addEventListener('beforeunload', flush)
    const flushWhenHidden = () => { if (document.visibilityState === 'hidden') flush() }
    document.addEventListener('visibilitychange', flushWhenHidden)
    return () => {
      window.clearTimeout(saveTimer)
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('beforeunload', flush)
      document.removeEventListener('visibilitychange', flushWhenHidden)
    }
  }, [notes])
  useEffect(() => {
    const syncFromOtherTab = (event: StorageEvent) => {
      if (event.key === FOLDER_KEY && event.newValue) {
        try {
          const incoming: unknown = JSON.parse(event.newValue)
          if (Array.isArray(incoming) && incoming.every((folder) => typeof folder === 'string')) setFolders(incoming)
        } catch { /* Ignore malformed cross-tab folder updates. */ }
        return
      }
      if (event.key !== STORAGE_KEY || !event.newValue) return
      try {
        const remote: unknown = JSON.parse(event.newValue)
        if (!Array.isArray(remote)) return
        const baseline = noteBaselineRef.current
        noteBaselineRef.current = remote as Note[]
        setNotes((local) => mergeConcurrentNotes(baseline, local, remote as Note[]).notes)
      } catch { /* Ignore malformed cross-tab updates; local state remains available. */ }
    }
    window.addEventListener('storage', syncFromOtherTab)
    return () => window.removeEventListener('storage', syncFromOtherTab)
  }, [])
  useEffect(() => localStorage.setItem(FOLDER_KEY, JSON.stringify(folders)), [folders])
  useEffect(() => localStorage.setItem(THEME_KEY, theme), [theme])
  useEffect(() => localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout)), [layout])
  useEffect(() => localStorage.setItem(WORKSPACE_MODE_KEY, workspaceMode), [workspaceMode])
  useEffect(() => localStorage.setItem(HIDDEN_FOLDERS_KEY, JSON.stringify(hiddenFolders)), [hiddenFolders])
  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInputRef.current?.focus()
        searchInputRef.current?.select()
      }
    }
    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [])

  const selected = notes.find((note) => note.id === selectedId)
  const modalOpen = Boolean(confirmation || renameTarget || newFolderOpen || keybindHelp)
  const modalStateRef = useRef({ confirmation, renameTarget, newFolderOpen, keybindHelp })
  modalStateRef.current = { confirmation, renameTarget, newFolderOpen, keybindHelp }
  useEffect(() => {
    if (!modalOpen) return
    const previousFocus = document.activeElement as HTMLElement | null
    const topbar = document.querySelector<HTMLElement>('.topbar')
    const workspace = document.querySelector<HTMLElement>('.workspace')
    const oldTopbarInert = topbar?.inert ?? false
    const oldWorkspaceInert = workspace?.inert ?? false
    if (topbar) topbar.inert = true
    if (workspace) workspace.inert = true
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')
    const focusable = () => [...(dialog?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])') ?? [])].filter((element) => !element.closest('[hidden]') && getComputedStyle(element).visibility !== 'hidden')
    const first = dialog?.querySelector<HTMLElement>('.modal-cancel') ?? focusable()[0]
    first?.focus()
    const handleModalKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        const current = modalStateRef.current
        if (current.confirmation) setConfirmation(null)
        else if (current.renameTarget) setRenameTarget(null)
        else if (current.newFolderOpen) setNewFolderOpen(false)
        else if (current.keybindHelp) setKeybindHelp(false)
        return
      }
      if (event.key !== 'Tab') return
      const elements = focusable()
      if (!elements.length) { event.preventDefault(); dialog?.focus(); return }
      const current = document.activeElement
      const firstElement = elements[0]
      const lastElement = elements[elements.length - 1]
      if (event.shiftKey && (current === firstElement || !dialog?.contains(current))) { event.preventDefault(); lastElement.focus() }
      else if (!event.shiftKey && (current === lastElement || !dialog?.contains(current))) { event.preventDefault(); firstElement.focus() }
    }
    document.addEventListener('keydown', handleModalKey, true)
    return () => {
      document.removeEventListener('keydown', handleModalKey, true)
      if (topbar) topbar.inert = oldTopbarInert
      if (workspace) workspace.inert = oldWorkspaceInert
      if (previousFocus?.isConnected) previousFocus.focus()
    }
  }, [modalOpen])
  const contentMatches = selected && contentQuery ? [...selected.body.matchAll(new RegExp(contentQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'))] : []

  function jumpToContentMatch(direction = 1) {
    if (!selected || !contentMatches.length || !bodyInputRef.current) return
    const nextIndex = (contentMatchIndex + direction + contentMatches.length) % contentMatches.length
    const start = contentMatches[nextIndex].index ?? 0
    bodyInputRef.current.setSelectionRange(start, start + contentQuery.length)
    const line = selected.body.slice(0, start).split('\n').length
    bodyInputRef.current.scrollTop = Math.max(0, (line - 3) * 13 * 1.8)
    setContentMatchIndex(nextIndex)
    setVimMode('normal')
  }

  useEffect(() => {
    setContentMatchIndex(0)
  }, [contentQuery, selectedId])
  useEffect(() => {
    const previousId = tagsDraftNoteIdRef.current
    if (previousId && previousId !== selectedId) {
      const committed = normalizeTags(tagsDraftRef.current)
      setNotes((all) => all.map((note) => note.id === previousId ? { ...note, tags: committed, updatedAt: Date.now() } : note))
    }
    const nextDraft = notes.find((note) => note.id === selectedId)?.tags.join(', ') ?? ''
    tagsDraftNoteIdRef.current = selectedId
    tagsDraftRef.current = nextDraft
    setTagsDraft(nextDraft)
  }, [selectedId])

  useEffect(() => {
    if (!contentSearchOpen || !contentQuery || !selected) return
    const index = selected.body.toLocaleLowerCase().indexOf(contentQuery.toLocaleLowerCase())
    if (index < 0 || !bodyInputRef.current) return
    bodyInputRef.current.setSelectionRange(index, index + contentQuery.length)
  }, [contentSearchOpen, contentQuery, selected])
  const visibleFolders = useMemo(() => folders.filter((folder) => {
    if (!showHidden && hiddenFolders.includes(folder)) return false
    const parts = folder.split('/')
    return parts.slice(0, -1).every((_, index) => expandedFolders.includes(parts.slice(0, index + 1).join('/')))
  }), [folders, showHidden, hiddenFolders, expandedFolders])
  const filteredNotes = useMemo(() => {
    const needle = query.toLowerCase().trim()
    return [...notes]
      .filter((note) => folderFilter === 'Trash' ? note.deletedAt !== undefined : note.deletedAt === undefined)
      .filter((note) => showHidden || !note.hidden)
      .filter((note) => folderFilter === 'All notes' || folderFilter === 'Trash' || note.folder === folderFilter)
      .filter((note) => !needle || [note.title, note.body, note.folder, note.tags.join(' ')].join(' ').toLowerCase().includes(needle))
      .sort((a, b) => (b.order ?? b.updatedAt) - (a.order ?? a.updatedAt))
  }, [notes, folderFilter, query, showHidden])
  useEffect(() => {
    function handleGlobalKey(event: KeyboardEvent) {
      if (!shouldHandleGlobalShortcut(event, event.target instanceof Element ? event.target : null, Boolean(confirmation || keybindHelp || renameTarget || newFolderOpen || changelogOpen))) return
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        event.stopPropagation()
        setContentSearchOpen(true)
        window.setTimeout(() => contentSearchRef.current?.focus(), 0)
        return
      }
      if ((event.ctrlKey || event.metaKey) && (event.key.toLowerCase() === 'k' || event.code === 'KeyK')) {
        event.preventDefault()
        event.stopPropagation()
        setVimMode('insert')
        searchInputRef.current?.focus()
        searchInputRef.current?.select()
        return
      }
      const codeKeys: Record<string, string> = { KeyH: 'h', KeyJ: 'j', KeyK: 'k', KeyL: 'l', KeyN: 'n', KeyP: 'p', KeyD: 'd', KeyE: 'e', KeyI: 'i' }
      const key = codeKeys[event.code] || (event.key.length === 1 ? event.key.toLowerCase() : event.key)
      if (key === 'Escape') {
        ;(document.activeElement as HTMLElement | null)?.blur()
        setVimMode('normal')
        setThemeMenuOpen(false)
        setKeybindHelp(false)
        return
      }
      if (confirmation) return
      if (keybindHelp) setKeybindHelp(false)
      if (key === 'i' && vimMode === 'normal') {
        event.preventDefault()
        setVimMode('insert')
        window.setTimeout(() => document.querySelector<HTMLTextAreaElement>('.body-input')?.focus(), 0)
        return
      }
      if (key === '?' && event.shiftKey) { event.preventDefault(); setKeybindHelp(true); return }
      if (key === '/') { event.preventDefault(); searchInputRef.current?.focus(); return }
      if (key === 'n') { event.preventDefault(); createNote(); return }
      if (key === 'j' || key === 'ArrowDown' || key === 'k' || key === 'ArrowUp') {
        event.preventDefault()
        const direction = key === 'j' || key === 'ArrowDown' ? 1 : -1
        if (paneFocus === 'sidebar') {
          const visibleFolders = folders.filter((folder) => showHidden || !hiddenFolders.includes(folder))
          const folderItems = ['All notes', ...visibleFolders]
          const currentFolder = folderItems.indexOf(folderFilter)
          const nextFolder = folderItems[Math.max(0, Math.min(folderItems.length - 1, (currentFolder < 0 ? 0 : currentFolder) + direction))]
          setFolderFilter(nextFolder)
          window.setTimeout(() => {
            const target = nextFolder === 'All notes' ? document.querySelector<HTMLElement>('.sidebar > .nav-item') : document.querySelector<HTMLElement>(`[data-folder-name="${CSS.escape(nextFolder)}"]`)
            target?.focus()
          }, 0)
          return
        }
        if (!filteredNotes.length) return
        const current = filteredNotes.findIndex((note) => note.id === selectedId)
        const next = filteredNotes[Math.max(0, Math.min(filteredNotes.length - 1, (current < 0 ? 0 : current) + direction))]
        setSelectedId(next.id)
        window.setTimeout(() => document.querySelector<HTMLElement>(`[data-note-id="${CSS.escape(next.id)}"]`)?.focus(), 0)
        return
      }
      if (key === 'Enter' && selectedId) { event.preventDefault(); setShowPreview(false); window.setTimeout(() => document.querySelector<HTMLTextAreaElement>('.body-input')?.focus(), 0); return }
      if (key === 'e' && selectedId) { event.preventDefault(); setShowPreview(false); window.setTimeout(() => document.querySelector<HTMLTextAreaElement>('.body-input')?.focus(), 0); return }
      if (key === 'p' && selectedId) { event.preventDefault(); setShowPreview(true); return }
      if (key === 'd') {
        event.preventDefault()
        if (paneFocus === 'sidebar') {
          if (folderFilter !== 'All notes' && folderFilter !== 'Inbox') deleteFolder(folderFilter)
        } else if (selectedId) requestDeleteNote(selectedId)
        return
      }
      if (key === 'h' || key === 'l' || key === 'ArrowLeft' || key === 'ArrowRight') {
        event.preventDefault()
        const panes: ('sidebar' | 'list' | 'editor')[] = ['sidebar', 'list', 'editor']
        const current = panes.indexOf(paneFocus)
        const movingLeft = key === 'h' || key === 'ArrowLeft'
        const next = panes[Math.max(0, Math.min(panes.length - 1, current + (movingLeft ? -1 : 1)))]
        focusPane(next)
        return
      }
      if (key === 'Escape') { setThemeMenuOpen(false); setKeybindHelp(false) }
    }
    document.addEventListener('keydown', handleGlobalKey, true)
    return () => document.removeEventListener('keydown', handleGlobalKey, true)
  }, [confirmation, filteredNotes, folderFilter, folders, hiddenFolders, keybindHelp, changelogOpen, paneFocus, selectedId, showHidden, vimMode])

  function cycleWorkspaceMode() {
    setWorkspaceMode((mode) => mode === 'horizontal' ? 'vertical' : mode === 'vertical' ? 'scroll' : 'horizontal')
  }

  function focusPane(pane: 'sidebar' | 'list' | 'editor') {
    setPaneFocus(pane)
    window.setTimeout(() => {
      const paneElement = document.querySelector<HTMLElement>(`[data-pane="${pane}"]`)
      const target = pane === 'sidebar'
        ? paneElement?.querySelector<HTMLElement>('.nav-item')
        : pane === 'list'
          ? paneElement?.querySelector<HTMLElement>('.note-card')
          : paneElement?.querySelector<HTMLElement>('.body-input, .title-input, .editor-toolbar select')
      ;(target || paneElement)?.focus()
      ;(target || paneElement)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }, 0)
  }

  function cyclePaneFocus() {
    focusPane(paneFocus === 'sidebar' ? 'list' : paneFocus === 'list' ? 'editor' : 'sidebar')
  }

  function startResize(panel: 'sidebar' | 'list', event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault()
    const startX = event.clientX
    const startWidth = layout[panel]
    const onMove = (moveEvent: PointerEvent) => {
      const delta = moveEvent.clientX - startX
      const min = panel === 'sidebar' ? 170 : 260
      const max = panel === 'sidebar' ? 420 : 620
      setLayout((current) => ({ ...current, [panel]: Math.min(max, Math.max(min, startWidth + delta)) }))
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      document.body.classList.remove('is-resizing')
    }
    document.body.classList.add('is-resizing')
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  function commitTags(value = tagsDraft) {
    const tags = normalizeTags(value)
    updateSelected({ tags })
    setTagsDraft(tags.join(', '))
  }

  function updateSelected(patch: Partial<Note>) {
    if (!selected) return
    setNotes((all) => all.map((note) => note.id === selected.id ? { ...note, ...patch, updatedAt: Date.now() } : note))
  }

  function createNote(targetFolder?: string) {
    const id = crypto.randomUUID()
    const note: Note = { id, title: 'Untitled note', body: '', folder: targetFolder || (folderFilter === 'All notes' || folderFilter === 'Trash' ? 'Inbox' : folderFilter), tags: [], status: 'active', createdAt: Date.now(), updatedAt: Date.now(), order: Date.now() }
    setNotes((all) => [note, ...all])
    setSelectedId(id)
    setMobileNav(false)
  }

  function startNoteDrag(event: DragEvent<HTMLElement>, note: Note) {
    setDraggedNoteId(note.id)
    const markdown = `# ${note.title || 'Untitled note'}\n\n${note.body}`
    const plainText = `${note.title || 'Untitled note'}\n\n${note.body}`
    event.dataTransfer.effectAllowed = 'copyMove'
    event.dataTransfer.setData('text/plain', plainText)
    event.dataTransfer.setData('text/markdown', markdown)
    event.dataTransfer.setData('text/html', `<h1>${note.title || 'Untitled note'}</h1><p>${note.body.replace(/\n/g, '<br>')}</p>`)
  }

  function toggleNoteHidden(noteId: string) {
    setNotes((all) => all.map((note) => note.id === noteId ? { ...note, hidden: !note.hidden, updatedAt: Date.now() } : note))
  }

  function toggleFolderHidden(folder: string) {
    setHiddenFolders((all) => all.includes(folder) ? all.filter((item) => item !== folder) : [...all, folder])
  }

  function toggleFolderExpanded(folder: string) {
    setExpandedFolders((all) => all.includes(folder) ? all.filter((item) => item !== folder) : [...all, folder])
  }

  function startTouchNoteDrag(noteId: string, event: ReactPointerEvent<HTMLElement>) {
    if (event.pointerType === 'mouse') return
    event.preventDefault()
    setDraggedNoteId(noteId)
    document.body.classList.add('is-touch-dragging')
    let drop: { type: 'note' | 'folder' | 'status'; id?: string; name?: string; status?: NoteStatus; position?: 'before' | 'after' } | null = null
    const onMove = (moveEvent: PointerEvent) => {
      const target = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY)?.closest<HTMLElement>('[data-note-id], [data-folder-name], [data-status]')
      if (!target) { drop = null; return }
      if (target.dataset.noteId && target.dataset.noteId !== noteId) {
        const rect = target.getBoundingClientRect()
        drop = { type: 'note', id: target.dataset.noteId, position: moveEvent.clientY < rect.top + rect.height / 2 ? 'before' : 'after' }
        setNoteDropTarget({ id: target.dataset.noteId, position: drop.position ?? 'before' })
      } else if (target.dataset.folderName) {
        drop = { type: 'folder', name: target.dataset.folderName }
        setFolderDropTarget({ name: target.dataset.folderName, position: 'after' })
      } else if (target.dataset.status) {
        drop = { type: 'status', status: target.dataset.status as NoteStatus }
      }
    }
    const onUp = () => {
      if (drop?.type === 'note' && drop.id) reorderNoteById(noteId, drop.id, drop.position ?? 'before')
      if (drop?.type === 'folder' && drop.name) moveNoteToFolder(noteId, drop.name)
      if (drop?.type === 'status' && drop.status) moveNoteToStatus(noteId, drop.status)
      setDraggedNoteId(null)
      setNoteDropTarget(null)
      setFolderDropTarget(null)
      document.body.classList.remove('is-touch-dragging')
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  function moveNoteToStatus(noteId: string, status: NoteStatus) {
    setNotes((all) => all.map((note) => note.id === noteId ? { ...note, status, updatedAt: Date.now() } : note))
    setDraggedNoteId(null)
  }

  function moveNoteToFolder(noteId: string, folder: string) {
    setNotes((all) => all.map((note) => note.id === noteId ? { ...note, folder, updatedAt: Date.now(), order: Date.now() } : note))
    setDraggedNoteId(null)
    setNoteDropTarget(null)
  }

  function reorderNoteById(sourceId: string, targetId: string, position: 'before' | 'after' = 'before') {
    if (sourceId === targetId) return
    setNotes((all) => {
      const from = all.findIndex((note) => note.id === sourceId)
      const to = all.findIndex((note) => note.id === targetId)
      if (from < 0 || to < 0) return all
      const next = [...all]
      const [moved] = next.splice(from, 1)
      const targetIndex = next.findIndex((note) => note.id === targetId)
      next.splice(Math.max(0, targetIndex + (position === 'after' ? 1 : 0)), 0, moved)
      return next.map((note, index) => ({ ...note, order: next.length - index }))
    })
    setDraggedNoteId(null)
    setNoteDropTarget(null)
  }

  function reorderNote(targetId: string, position: 'before' | 'after' = 'before') {
    if (draggedNoteId) reorderNoteById(draggedNoteId, targetId, position)
  }

  function reorderFolder(targetFolder: string, position: 'before' | 'after' = 'before') {
    if (!draggedFolder || draggedFolder === targetFolder) return
    setFolders((all) => {
      const from = all.indexOf(draggedFolder)
      const to = all.indexOf(targetFolder)
      if (from < 0 || to < 0) return all
      const next = [...all]
      const [moved] = next.splice(from, 1)
      const targetIndex = next.indexOf(targetFolder)
      next.splice(Math.max(0, targetIndex + (position === 'after' ? 1 : 0)), 0, moved)
      return next
    })
    setDraggedFolder(null)
    setFolderDropTarget(null)
  }

  function requestDeleteNote(noteId: string) {
    const note = notes.find((item) => item.id === noteId)
    if (!note) return
    setConfirmation({
      title: 'Move note to Trash?',
      message: `“${note.title || 'Untitled note'}” can be restored from Trash until permanently deleted.`,
      confirmLabel: 'Move to Trash',
      onConfirm: () => {
        setNotes((all) => moveNoteToTrash(all, noteId))
        if (selectedId === noteId) setSelectedId(notes.find((item) => item.id !== noteId && item.deletedAt === undefined)?.id ?? '')
      },
    })
  }

  function deleteSelected() {
    if (selected) requestDeleteNote(selected.id)
  }

  function restoreFromTrash(noteId: string) {
    const note = notes.find((item) => item.id === noteId)
    if (!note) return
    const missingFolder = !folders.includes(note.folder)
    setNotes((all) => restoreNote(all, noteId, folders))
    if (missingFolder) alert('Original folder no longer exists. Note restored to Inbox.')
    if (selectedId === noteId) setFolderFilter('All notes')
  }

  function permanentlyDelete(noteId: string) {
    const note = notes.find((item) => item.id === noteId)
    if (!note || note.deletedAt === undefined) return
    setConfirmation({
      title: 'Delete permanently?',
      message: `“${note.title || 'Untitled note'}” will be permanently deleted and cannot be restored.`,
      confirmLabel: 'Delete permanently',
      onConfirm: () => {
        setNotes((all) => permanentlyDeleteNote(all, noteId))
        if (selectedId === noteId) setSelectedId('')
      },
    })
  }

  function emptyTrash() {
    const count = notes.filter((note) => note.deletedAt !== undefined).length
    if (!count) return
    setConfirmation({
      title: 'Empty Trash?',
      message: `Permanently delete all ${count} trashed note${count === 1 ? '' : 's'}? This cannot be undone.`,
      confirmLabel: 'Empty Trash',
      onConfirm: () => {
        setNotes((all) => all.filter((note) => note.deletedAt === undefined))
        if (selected?.deletedAt !== undefined) setSelectedId('')
      },
    })
  }

  function openNote(noteId: string, preview = false) {
    ;(document.activeElement as HTMLElement | null)?.blur()
    setVimMode('normal')
    setSelectedId(noteId)
    setShowPreview(preview)
    setMobileNav(false)
  }

  function addFolder(parent: string | null = null) {
    setNewFolderParent(parent)
    setNewFolderValue('')
    setNewFolderOpen(true)
  }

  function submitNewFolder() {
    const name = newFolderValue.trim()
    const fullName = newFolderParent ? `${newFolderParent}/${name}` : name
    if (!name || folders.includes(fullName)) return
    setFolders((all) => [...all, fullName])
    if (newFolderParent) setExpandedFolders((all) => all.includes(newFolderParent) ? all : [...all, newFolderParent])
    setFolderFilter(fullName)
    setNewFolderOpen(false)
    setNewFolderParent(null)
    setNewFolderValue('')
  }

  function renameFolder(folder: string) {
    if (folder === 'Inbox') return
    setRenameTarget(folder)
    setRenameValue(folder)
  }

  function submitRename() {
    const name = renameValue.trim()
    if (!renameTarget || !name || name.includes('/')) return
    const parent = renameTarget.includes('/') ? renameTarget.slice(0, renameTarget.lastIndexOf('/')) : ''
    const destination = parent ? `${parent}/${name}` : name
    if (destination === renameTarget) { setRenameTarget(null); return }
    const result = renameFolderTree(folders, notes, renameTarget, name)
    if (!result.ok) { alert(`Cannot rename folder: destination already exists (${result.collisions.join(', ')}).`); return }
    const remap = (path: string) => isFolderOrDescendant(path, renameTarget) ? `${destination}${path.slice(renameTarget.length)}` : path
    setFolders(result.folders)
    setNotes(result.notes)
    setHiddenFolders((all) => all.map(remap))
    setExpandedFolders((all) => [...new Set(all.map(remap))])
    if (isFolderOrDescendant(folderFilter, renameTarget)) setFolderFilter(remap(folderFilter))
    setRenameTarget(null)
    setRenameValue('')
  }

  function deleteFolder(folder: string) {
    if (folder === 'Inbox') return alert('Inbox cannot be deleted.')
    const subtree = folders.filter((item) => isFolderOrDescendant(item, folder))
    const noteCount = notes.filter((note) => isFolderOrDescendant(note.folder, folder)).length
    setConfirmation({
      title: 'Delete folder subtree?',
      message: `Delete ${subtree.length} folder${subtree.length === 1 ? '' : 's'} under “${folder}”? ${noteCount} note${noteCount === 1 ? '' : 's'} will move to Inbox.`,
      confirmLabel: 'Delete folders',
      onConfirm: () => {
        const result = deleteFolderTree(folders, notes, folder)
        setFolders(result.folders)
        setNotes(result.notes)
        setHiddenFolders((all) => all.filter((item) => !isFolderOrDescendant(item, folder)))
        setExpandedFolders((all) => all.filter((item) => !isFolderOrDescendant(item, folder)))
        if (isFolderOrDescendant(folderFilter, folder)) setFolderFilter('Inbox')
      },
    })
  }

  function downloadBackup(backup: Backup) {
    const content = JSON.stringify(backup, null, 2)
    const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `terminote-backup-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  function exportNotes() {
    downloadBackup({ version: 1, exportedAt: new Date().toISOString(), notes, folders })
  }

  function downloadTextFile(filename: string, content: string, type: string) {
    const url = URL.createObjectURL(new Blob([content], { type }))
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.click()
    URL.revokeObjectURL(url)
  }

  function exportMarkdownNote(note: Note) {
    downloadTextFile(`${safeFileSegment(note.title || 'Untitled note')}.md`, noteToMarkdown(note), 'text/markdown;charset=utf-8')
  }

  function exportMarkdownZip() {
    const used = new Set<string>()
    const files: Record<string, Uint8Array> = {}
    for (const note of notes.filter((item) => item.deletedAt === undefined)) {
      const folderPath = note.folder.split('/').map(safeFileSegment).join('/')
      const basePath = `${folderPath}/${safeFileSegment(note.title || 'Untitled note')}.md`
      const path = uniqueArchivePath(basePath, used)
      files[path] = strToU8(noteToMarkdown(note))
    }
    const data = zipSync(files)
    const url = URL.createObjectURL(new Blob([data], { type: 'application/zip' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `terminote-markdown-${new Date().toISOString().slice(0, 10)}.zip`
    link.click()
    URL.revokeObjectURL(url)
  }

  async function importMarkdownFiles(event: ChangeEvent<HTMLInputElement>) {
    const selectedFiles = [...(event.target.files ?? [])]
    event.target.value = ''
    if (!selectedFiles.length) return
    const defaultFolder = folders.includes(folderFilter) ? folderFilter : 'Inbox'
    try {
      const imported = await Promise.all(selectedFiles.filter((file) => file.name.toLowerCase().endsWith('.md')).map(async (file) => markdownToNote(await file.text(), file.name, crypto.randomUUID(), defaultFolder)))
      if (!imported.length) throw new Error('Select one or more .md files.')
      const ids = new Set(notes.map((note) => note.id))
      const unique = imported.map((note) => {
        if (ids.has(note.id)) note.id = crypto.randomUUID()
        ids.add(note.id)
        return note
      })
      setNotes((all) => [...unique, ...all])
      setFolders((all) => [...new Set([...all, ...unique.flatMap((note) => note.folder.split('/').map((_, index, parts) => parts.slice(0, index + 1).join('/')))])])
      setSelectedId(unique[0].id)
      setFolderFilter(unique[0].folder)
    } catch (error) {
      alert(`Could not import Markdown: ${error instanceof Error ? error.message : 'Invalid file.'}`)
    }
  }

  function importNotes(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const backup: unknown = JSON.parse(String(reader.result))
        const validated = validateBackup(backup)
        if (!validated.ok) throw new Error(validated.error)
        const choice = window.prompt('Import mode: type “merge” to add notes, “replace” to replace all notes, or Cancel to keep current data.', 'merge')
        if (choice !== 'merge' && choice !== 'replace') return
        if (choice === 'replace') {
          const confirmed = window.confirm('Replace all current notes? A recovery backup will download first.')
          if (!confirmed) return
          downloadBackup({ version: 1, exportedAt: new Date().toISOString(), notes, folders })
          setNotes(validated.notes)
          setFolders(validated.folders)
          setSelectedId(validated.notes[0]?.id ?? '')
        } else {
          const merged = mergeNotes(notes, validated.notes)
          setNotes(merged)
          setFolders((current) => [...new Set([...current, ...validated.folders])])
          if (!selectedId && merged.length) setSelectedId(merged[0].id)
        }
      } catch (error) {
        alert(`Could not import backup: ${error instanceof Error ? error.message : 'Invalid backup file.'}`)
      }
    }
    reader.readAsText(file)
    event.target.value = ''
  }

  return (
    <main className={`app-shell theme-${theme}`}>
      <header className="topbar">
        <button className="icon-button nav-toggle" onClick={() => setMobileNav((open) => !open)} aria-label="Toggle navigation">☰</button>
        <div className="brand"><img className="brand-logo" src={`${import.meta.env.BASE_URL}terminote-logo.png`} alt="" /><span>terminote</span></div>
        <label className="search"><span aria-hidden="true">⌕</span><input aria-label="Search notes" ref={searchInputRef} onFocus={() => setVimMode('insert')} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search notes" /><kbd>Ctrl K</kbd></label>
        <div className="top-actions">
          <button className="text-button icon-only pane-focus-button" data-tooltip={`Focus: ${paneFocus}`} aria-label={`Focus ${paneFocus} pane`} onClick={cyclePaneFocus}>⌖</button><button className={`text-button vim-mode-button ${vimMode}`} data-tooltip={`Vim mode: ${vimMode}`} aria-label={`Switch to ${vimMode === 'normal' ? 'insert' : 'normal'} mode`} onClick={() => setVimMode((mode) => mode === 'normal' ? 'insert' : 'normal')}>{vimMode === 'normal' ? 'N' : 'I'}</button><button className="text-button icon-only workspace-mode-button" data-tooltip={`Workspace: ${workspaceMode}`} aria-label={`Workspace layout: ${workspaceMode}`} onClick={cycleWorkspaceMode}>{workspaceMode === 'horizontal' ? '⇄' : workspaceMode === 'vertical' ? '⇵' : '↔'}</button><button className="text-button icon-only help-button" data-tooltip="Keyboard shortcuts" aria-label="Keyboard shortcuts" onClick={() => setKeybindHelp(true)}>?</button>
          <div className={`theme-picker ${themeMenuOpen ? 'open' : ''}`}><button className="theme-trigger" data-tooltip="Choose theme" aria-label="Choose theme" aria-expanded={themeMenuOpen} onClick={() => setThemeMenuOpen((value) => !value)}><span className="theme-current">{themes.find((item) => item.value === theme)?.label}</span><span className="theme-arrow">⌄</span></button>{themeMenuOpen && <div className="theme-menu" role="menu">{themes.map((item) => <button key={item.value} className={theme === item.value ? 'selected' : ''} role="menuitem" onClick={() => { setTheme(item.value); setThemeMenuOpen(false) }}>{item.label}</button>)}</div>}</div>
          <div className="backup-menu-wrap"><button className="kebab-button backup-menu-trigger" data-tooltip="Import and export" aria-label="Import and export" aria-expanded={backupMenuOpen} onClick={() => setBackupMenuOpen((open) => !open)}>⋮</button>{backupMenuOpen && <div className="action-menu backup-menu" role="menu" aria-label="Import and export"><button role="menuitem" onClick={() => { exportMarkdownZip(); setBackupMenuOpen(false) }}>⇩ Export Markdown ZIP</button><label className="backup-import" role="menuitem" aria-label="Import Markdown files" tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.currentTarget.querySelector('input')?.click() } }}><span>⇧ Import Markdown files</span><input aria-label="Choose Markdown files" type="file" accept=".md,text/markdown,text/plain" multiple onChange={(event) => { importMarkdownFiles(event); setBackupMenuOpen(false) }} /></label><div className="menu-separator" role="separator" /><button role="menuitem" onClick={() => { exportNotes(); setBackupMenuOpen(false) }}>⇩ Export JSON backup</button><label className="backup-import" role="menuitem" aria-label="Import JSON backup" tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.currentTarget.querySelector('input')?.click() } }}><span>⇧ Import JSON backup</span><input aria-label="Choose JSON backup" type="file" accept="application/json" onChange={(event) => { importNotes(event); setBackupMenuOpen(false) }} /></label></div>}</div>
          <button className="primary-button icon-only" data-tooltip="New note" aria-label="New note" onClick={() => createNote()}>＋</button>
        </div>
      </header>

      <div className={`workspace workspace-${workspaceMode}`} style={{ '--sidebar-width': `${layout.sidebar}px`, '--list-width': `${layout.list}px` } as CSSProperties}>
        <aside className={`sidebar ${mobileNav ? 'open' : ''} ${paneFocus === 'sidebar' ? 'pane-focused' : ''}`} data-pane="sidebar" tabIndex={-1} onFocus={() => setPaneFocus('sidebar')}>
          <button className={`nav-item ${folderFilter === 'All notes' ? 'selected' : ''}`} onClick={() => { setVimMode('normal'); setFolderFilter('All notes'); setMobileNav(false) }}><span>▣</span> All notes <b>{notes.filter((note) => note.deletedAt === undefined).length}</b></button>
          <button className={`nav-item ${folderFilter === 'Trash' ? 'selected' : ''}`} onClick={() => { setVimMode('normal'); setFolderFilter('Trash'); setMobileNav(false) }}><span>⌫</span> Trash <b>{notes.filter((note) => note.deletedAt !== undefined).length}</b></button>
          <div className="sidebar-section"><div className="folder-heading"><span>FOLDERS</span><span className="folder-tools"><button className={`mini-button hidden-toggle ${showHidden ? 'active' : ''}`} data-tooltip={showHidden ? 'Hide hidden menus' : 'Show hidden menus'} onClick={() => setShowHidden((value) => !value)} aria-label={showHidden ? 'Hide hidden sidebar menus' : 'Show hidden sidebar menus'}>{showHidden ? '◉' : '◌'}</button><button className="mini-button" data-tooltip="Create folder" onClick={() => addFolder()} aria-label="Add folder">+</button></span></div>
            {visibleFolders.map((folder) => { const parts = folder.split('/'); const depth = parts.length - 1; const hasChildren = folders.some((child) => child.startsWith(`${folder}/`)); const isExpanded = expandedFolders.includes(folder); return <div key={folder} className={`folder-row ${folderDropTarget?.name === folder ? `drop-${folderDropTarget.position}` : ''}`} style={{ '--folder-depth': depth } as CSSProperties}>{visibleFolders.some((child) => child.startsWith(`${folder}/`)) && <span className="folder-tree-parent-stem" aria-hidden="true" />}<button data-folder-name={folder} aria-expanded={hasChildren ? isExpanded : undefined} draggable onPointerDown={(event) => { if (event.pointerType !== 'mouse' && draggedNoteId) event.preventDefault() }} onDragStart={() => setDraggedFolder(folder)} onDragOver={(event) => { event.preventDefault(); const position = event.nativeEvent.offsetY < event.currentTarget.clientHeight / 2 ? 'before' : 'after'; setFolderDropTarget({ name: folder, position }) }} onDragLeave={() => setFolderDropTarget(null)} onDrop={() => { if (draggedNoteId) moveNoteToFolder(draggedNoteId, folder); else reorderFolder(folder, folderDropTarget?.position) }} onDragEnd={() => { setDraggedFolder(null); setDraggedNoteId(null); setFolderDropTarget(null) }} className={`nav-item folder-depth-${folder.split('/').length - 1} ${folderFilter === folder ? 'selected' : ''}`} onClick={() => { setVimMode('normal'); setFolderFilter(folder); setMobileNav(false); if (hasChildren) toggleFolderExpanded(folder) }}><span className="folder-tree-gutter" aria-hidden="true">{Array.from({ length: depth }, (_, level) => { const last = level === depth - 1; const branch = last ? folder : parts.slice(0, level + 2).join('/'); const continues = hasFollowingFolderSibling(visibleFolders, branch); if (!last && !continues) return <span className="folder-tree-column empty" key={level} />; const path = last ? (continues ? 'M 7 0 V 36 M 7 18 H 18' : 'M 7 0 V 18 H 18') : 'M 7 0 V 36'; return <svg className="folder-tree-segment" key={level} viewBox="0 0 18 36" preserveAspectRatio="none"><path d={path} /></svg> })}</span><span className="folder-icon" aria-hidden="true"></span> <span className="folder-label">{highlightMatches(folder.split('/').pop() || folder, query)}</span><span className="tree-chevron" onClick={(event) => { event.stopPropagation(); if (hasChildren) toggleFolderExpanded(folder) }}>{hasChildren ? (isExpanded ? '⌄' : '›') : ''}</span><b>{notes.filter((note) => note.deletedAt === undefined && note.folder === folder).length || ''}</b></button><div className="folder-actions"><button className="kebab-button" data-tooltip="Folder actions" aria-label={`Open actions for ${folder}`} aria-expanded={folderMenuOpen === folder} onClick={(event) => { event.stopPropagation(); setFolderMenuOpen((open) => open === folder ? null : folder) }}>⋮</button>{folderMenuOpen === folder && <div className="action-menu folder-menu"><button onClick={() => { addFolder(folder); setFolderMenuOpen(null) }}>＋ Create sub-folder</button><button onClick={() => { createNote(folder); setFolderMenuOpen(null) }}>• Create note here</button>{folder !== 'Inbox' && <><button onClick={() => { toggleFolderHidden(folder); setFolderMenuOpen(null) }}>{hiddenFolders.includes(folder) ? '◉ Show in sidebar' : '◌ Hide from sidebar'}</button><button onClick={() => { renameFolder(folder); setFolderMenuOpen(null) }}>✎ Rename folder</button><button className="danger" onClick={() => { deleteFolder(folder); setFolderMenuOpen(null) }}>× Delete folder</button></>}</div>}</div></div>})}
          </div>
          <div className="sidebar-foot"><button className="changelog-link" aria-label={changelogOpen ? 'Back to notes' : 'Open changelog'} onClick={() => { setChangelogOpen((open) => !open); setMobileNav(false) }}><span>{changelogOpen ? '← Back to notes' : 'Changelog'}</span><span>v{__APP_VERSION__}</span></button><span className="copyright">© {new Date().getFullYear()} syntaxboybe</span></div>
        </aside>
        {changelogOpen ? <Changelog version={__APP_VERSION__} /> : <>
        <div className="resize-handle sidebar-handle" onPointerDown={(event) => startResize('sidebar', event)} onKeyDown={(event) => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); const delta = event.key === 'ArrowRight' ? 10 : -10; setLayout((current) => ({ ...current, sidebar: Math.min(420, Math.max(170, current.sidebar + delta)) })) } }} tabIndex={0} role="separator" aria-orientation="vertical" aria-valuemin={170} aria-valuemax={420} aria-valuenow={layout.sidebar} aria-label="Resize sidebar; use left and right arrow keys" />

        <section className={`note-list ${paneFocus === 'list' ? 'pane-focused' : ''}`} data-pane="list" tabIndex={-1} onFocus={() => setPaneFocus('list')}>
          <div className="list-heading"><div><p>{folderFilter}</p><span>{filteredNotes.length} note{filteredNotes.length === 1 ? '' : 's'}</span></div><div className="list-actions">{folderFilter === 'Trash' && <button className="text-button" onClick={emptyTrash} disabled={!filteredNotes.length}>Empty Trash</button>}<button className={viewMode === 'list' ? 'active' : ''} data-tooltip="List view" aria-label="List view" onClick={() => setViewMode('list')}>☷</button><button className={viewMode === 'kanban' ? 'active' : ''} data-tooltip="Board view" aria-label="Board view" onClick={() => setViewMode('kanban')}>▦</button><button className="icon-button" onClick={() => createNote()} aria-label="Create note">+</button></div></div>
          {viewMode === 'list' ? <div className="notes">{filteredNotes.map((note) => <article key={note.id} data-note-id={note.id} draggable onPointerDown={(event) => startTouchNoteDrag(note.id, event)} onDragStart={(event) => startNoteDrag(event, note)} onDragOver={(event) => { event.preventDefault(); const position = event.nativeEvent.offsetY < event.currentTarget.clientHeight / 2 ? 'before' : 'after'; setNoteDropTarget({ id: note.id, position }) }} onDragLeave={() => setNoteDropTarget(null)} onDrop={() => reorderNote(note.id, noteDropTarget?.position)} onDragEnd={() => { setDraggedNoteId(null); setNoteDropTarget(null) }} className={`note-card ${note.id === selectedId ? 'selected' : ''} ${note.hidden ? 'hidden-note' : ''} ${noteDropTarget?.id === note.id ? `drop-${noteDropTarget.position}` : ''}`} onClick={() => openNote(note.id)} tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter') openNote(note.id) }}>
            <div className="note-card-row"><span className="file-icon" aria-hidden="true">▤</span><strong>{highlightMatches(note.title || 'Untitled note', query)}</strong><time>{formatDate(note.updatedAt)}</time><div className="note-card-actions">{folderFilter === 'Trash' ? <><button data-tooltip="Restore note" aria-label="Restore note" onClick={(event) => { event.stopPropagation(); restoreFromTrash(note.id) }}>↶</button><button className="delete-note-action" data-tooltip="Delete permanently" aria-label="Delete permanently" onClick={(event) => { event.stopPropagation(); permanentlyDelete(note.id) }}>×</button></> : <><button data-tooltip="Preview" aria-label="Preview" onClick={(event) => { event.stopPropagation(); openNote(note.id, true) }}>◉</button><button data-tooltip="Edit" aria-label="Edit" onClick={(event) => { event.stopPropagation(); openNote(note.id) }}>✎</button><button className="delete-note-action" data-tooltip="Move to Trash" aria-label="Move to Trash" onClick={(event) => { event.stopPropagation(); requestDeleteNote(note.id) }}>×</button></>}</div></div><p>{highlightMatches(plainPreview(note.body) || 'Empty note', query)}</p><div className="note-meta">{note.tags.map((tag) => <span key={tag}>{highlightMatches(`#${tag}`, query)}</span>)}<i className={note.status} /></div>
          </article>)}{!filteredNotes.length && <div className="empty-list">No notes found.<button onClick={() => createNote()}>Create one</button></div>}</div> : <div className="kanban-board">{(['active', 'in-progress', 'done', 'archived'] as NoteStatus[]).map((status) => <section className="kanban-column" key={status} data-status={status} onDragOver={(event) => event.preventDefault()} onDrop={() => draggedNoteId && moveNoteToStatus(draggedNoteId, status)}><header><span>{status === 'active' ? 'Active' : status === 'in-progress' ? 'In-progress' : status === 'done' ? 'Done' : 'Archived'}</span><b>{filteredNotes.filter((note) => note.status === status).length}</b></header><div className="kanban-cards">{filteredNotes.filter((note) => note.status === status).map((note) => <button key={note.id} aria-hidden={note.hidden || undefined} className={`kanban-card ${note.id === selectedId ? 'selected' : ''}`} draggable onPointerDown={(event) => startTouchNoteDrag(note.id, event)} onDragStart={(event) => startNoteDrag(event, note)} onDragEnd={() => setDraggedNoteId(null)} onClick={() => { setSelectedId(note.id); setMobileNav(false) }}><strong><span className="file-icon" aria-hidden="true">▤</span>{highlightMatches(note.title || 'Untitled note', query)}</strong><p>{highlightMatches(plainPreview(note.body) || 'Empty note', query)}</p><small>{note.tags.map((tag) => `#${tag}`).join(' ') || 'no tags'}</small></button>)}</div></section>)}</div>}
        </section>
        <div className="resize-handle list-handle" onPointerDown={(event) => startResize('list', event)} onKeyDown={(event) => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); const delta = event.key === 'ArrowRight' ? 10 : -10; setLayout((current) => ({ ...current, list: Math.min(620, Math.max(260, current.list + delta)) })) } }} tabIndex={0} role="separator" aria-orientation="vertical" aria-valuemin={260} aria-valuemax={620} aria-valuenow={layout.list} aria-label="Resize note list; use left and right arrow keys" />

        <section className={`editor ${paneFocus === 'editor' ? 'pane-focused' : ''}`} data-pane="editor" tabIndex={-1} onFocus={() => setPaneFocus('editor')}>{selected ? <>
          <div className="editor-toolbar"><div className="editor-search-wrap">{contentSearchOpen && <><span>⌕</span><input aria-label="Find in note" ref={contentSearchRef} onFocus={() => setVimMode('insert')} value={contentQuery} onChange={(event) => setContentQuery(event.target.value)} placeholder="Find in note" onKeyDown={(event) => { if (event.key === 'Escape') { setContentSearchOpen(false); setContentQuery('') } if (event.key === 'Enter') { event.preventDefault(); jumpToContentMatch(event.shiftKey ? -1 : 1) } }} /><span className="match-count">{contentMatches.length ? `${contentMatchIndex + 1}/${contentMatches.length}` : '0/0'}</span><button className="find-nav-button" onClick={() => jumpToContentMatch(-1)} aria-label="Previous match">↑</button><button className="find-nav-button" onClick={() => jumpToContentMatch(1)} aria-label="Next match">↓</button><kbd>Ctrl F</kbd></>}</div><div className="editor-menu-wrap"><button className="editor-find-button" data-tooltip="Find in note" aria-label="Find in note" onClick={() => { setContentSearchOpen(true); window.setTimeout(() => contentSearchRef.current?.focus(), 0) }}>⌕</button><button className="kebab-button" aria-label="Open editor actions" aria-expanded={editorMenuOpen} onClick={() => setEditorMenuOpen((value) => !value)}>⋮</button>{editorMenuOpen && <div className="action-menu"><button onClick={() => { exportMarkdownNote(selected); setEditorMenuOpen(false) }}>⇩ Export note as Markdown</button><button onClick={() => { focusPane('editor'); setEditorMenuOpen(false) }}>⌖ Focus editor</button><button onClick={() => { setShowPreview((value) => !value); setEditorMenuOpen(false) }}>{showPreview ? '✎ Edit note' : '◉ Preview note'}</button><button onClick={() => { toggleNoteHidden(selected.id); setEditorMenuOpen(false) }}>{selected.hidden ? '◉ Unhide note' : '◌ Hide note'}</button><button className="danger" onClick={() => { deleteSelected(); setEditorMenuOpen(false) }}>× Delete note</button></div>}</div></div>
          <input className="title-input" aria-label="Note title" onFocus={() => setVimMode('insert')} value={selected.title} onChange={(event) => updateSelected({ title: event.target.value })} placeholder="Untitled note" />
          <div className="tag-row"><span>Tags</span><input aria-label="Tags, comma separated" value={tagsDraft} onFocus={() => setVimMode('insert')} onChange={(event) => { tagsDraftRef.current = event.target.value; setTagsDraft(event.target.value) }} onBlur={() => commitTags()} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); commitTags(); event.currentTarget.blur() } }} placeholder="work, idea" /><select aria-label="Note status" value={selected.status} onChange={(event) => updateSelected({ status: event.target.value as NoteStatus })}><option value="active">Active</option><option value="in-progress">In-progress</option><option value="done">Done</option><option value="archived">Archived</option></select></div>
          {showPreview ? <article className="markdown-preview">{renderMarkdown(selected.body)}</article> : <div className="body-editor-wrap">{contentQuery && <div ref={bodyHighlightRef} className="body-highlight" aria-hidden="true">{highlightMatches(selected.body || 'Write in Markdown…', contentQuery)}</div>}<textarea aria-label="Note body" ref={bodyInputRef} className={`body-input ${contentQuery ? 'search-overlay-input' : ''}`} onScroll={(event) => { if (bodyHighlightRef.current) { bodyHighlightRef.current.scrollTop = event.currentTarget.scrollTop; bodyHighlightRef.current.scrollLeft = event.currentTarget.scrollLeft } }} onFocus={() => setVimMode('insert')} value={selected.body} onChange={(event) => updateSelected({ body: event.target.value })} placeholder="Write in Markdown…" spellCheck /></div>}
          <footer className="editor-footer"><span className={`save-status ${saveState === 'saving' ? 'saving' : saveState === 'error' ? 'save-error' : ''}`} role="status">{saveState === 'saving' ? 'Saving…' : saveState === 'error' ? <>Not saved — storage failed. <button className="text-button" onClick={() => { const result = persistNotes(localStorage, STORAGE_KEY, notes); setSaveState(result.ok ? 'saved' : 'error') }}>Retry</button> or export notes.</> : 'Autosaved'}</span> · {formatDate(selected.updatedAt)}</footer>
        </> : <div className="empty-editor"><h1>Nothing open</h1><p>Create note to start writing.</p><button className="primary-button" onClick={() => createNote()}>New note</button></div>}</section>
        </>}
      </div>
      {confirmation && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setConfirmation(null) }}><section className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title"><div className="modal-icon">!</div><div className="modal-copy"><p className="modal-eyebrow">confirmation required</p><h2 id="confirm-title">{confirmation.title}</h2><p>{confirmation.message}</p></div><div className="modal-actions"><button className="modal-cancel" onClick={() => setConfirmation(null)}>Cancel</button><button className="modal-confirm" onClick={() => { confirmation.onConfirm(); setConfirmation(null) }}>{confirmation.confirmLabel}</button></div></section></div>}
      {renameTarget && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setRenameTarget(null) }}><section className="rename-modal" role="dialog" aria-modal="true" aria-labelledby="rename-title"><div className="modal-icon rename-icon">✎</div><div className="modal-copy"><p className="modal-eyebrow">folder operation</p><h2 id="rename-title">Rename folder</h2><p>Choose a new name for this folder.</p></div><input className="rename-input" aria-label="New folder name" onFocus={() => setVimMode('insert')} value={renameValue} onChange={(event) => setRenameValue(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') submitRename(); if (event.key === 'Escape') setRenameTarget(null) }} /><div className="modal-actions"><button className="modal-cancel" onClick={() => setRenameTarget(null)}>Cancel</button><button className="modal-confirm rename-submit" onClick={submitRename}>Rename folder</button></div></section></div>}
      {keybindHelp && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setKeybindHelp(false) }}><section className="keybind-modal" role="dialog" aria-modal="true" aria-labelledby="keybind-title" onKeyDown={(event) => { if (event.key === 'Escape') setKeybindHelp(false) }}><div className="modal-icon rename-icon">⌘</div><div className="modal-copy"><p className="modal-eyebrow">terminal workflow</p><h2 id="keybind-title">Keyboard shortcuts</h2><p>Shortcuts are case-insensitive. Press lowercase keys; Shift is not required. Normal mode controls panes, Insert mode lets you type.</p></div><div className="keybind-list"><span><kbd>Esc</kbd></span><span>Enter Normal mode</span><span><kbd>i</kbd> or <kbd>I</kbd> / click editor</span><span>Enter Insert mode</span><span><kbd>h</kbd> / <kbd>←</kbd> · <kbd>l</kbd> / <kbd>→</kbd></span><span>Focus previous / next pane</span><span><kbd>j</kbd> / <kbd>↓</kbd> · <kbd>k</kbd> / <kbd>↑</kbd></span><span>Move down / up through notes or folders</span><span><kbd>Enter</kbd> / <kbd>e</kbd></span><span>Edit selected note</span><span><kbd>p</kbd> or <kbd>P</kbd></span><span>Preview selected note</span><span><kbd>n</kbd> or <kbd>N</kbd></span><span>New note</span><span><kbd>d</kbd> or <kbd>D</kbd></span><span>Delete selected note or focused folder</span><span><kbd>/</kbd> or <kbd>Ctrl K</kbd></span><span>Focus search</span><span><kbd>?</kbd></span><span>Show this help</span><span><kbd>N / I</kbd> button</span><span>Toggle Normal / Insert mode</span></div><div className="modal-actions"><button className="modal-confirm" onClick={() => setKeybindHelp(false)}>Close</button></div></section></div>}
      {newFolderOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setNewFolderOpen(false) }}><section className="rename-modal" role="dialog" aria-modal="true" aria-labelledby="new-folder-title"><div className="modal-icon rename-icon">+</div><div className="modal-copy"><p className="modal-eyebrow">folder operation</p><h2 id="new-folder-title">{newFolderParent ? 'Create sub-folder' : 'Create folder'}</h2><p>{newFolderParent ? `New folder inside ${newFolderParent}.` : 'Give your new folder a clear name.'}</p></div><input className="rename-input" aria-label="New folder name" onFocus={() => setVimMode('insert')} value={newFolderValue} placeholder="e.g. Research" onChange={(event) => setNewFolderValue(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') submitNewFolder(); if (event.key === 'Escape') setNewFolderOpen(false) }} /><div className="modal-actions"><button className="modal-cancel" onClick={() => setNewFolderOpen(false)}>Cancel</button><button className="modal-confirm rename-submit" onClick={submitNewFolder}>{newFolderParent ? 'Create sub-folder' : 'Create folder'}</button></div></section></div>}
    </main>
  )
}

export default App
