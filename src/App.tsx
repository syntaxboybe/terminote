import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, CSSProperties, DragEvent, FormEvent, InputHTMLAttributes, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import './App.css'
import './mobile.css'
import './sketch.css'
import './scan.css'
import './theme-overrides.css'
import './theme-picker-overrides.css'
import { mergeNotes } from './backup'
import type { Note, NoteStatus } from './backup'
import { persistNotes } from './persistence'
import { mergeConcurrentNotes } from './sync'
import { deleteFolderTree, expandFolderAncestors, hasFollowingFolderSibling, isFolderOrDescendant, moveFolderTree, normalizeFolderTree, renameFolderTree, reorderFolderTree } from './folders'
import { findDuplicateFolder, makeUniqueNoteTitle } from './uniqueness'
import { findHighlightRanges, matchesFolderSearch, matchesNoteSearch, scoreNoteSearch } from './search'
import { shouldHandleGlobalShortcut } from './shortcuts'
import { noteToMarkdown, safeFileSegment } from './markdownFiles'
import { moveNotesToTrash, moveNoteToTrash, permanentlyDeleteNote, permanentlyDeleteNotes, restoreNote, restoreNotes } from './trash'
import { buildWorkspaceZip, parseImportInputs, supportsFolderDirectoryInput } from './workspaceTransfer'
import type { ParsedImportPayload } from './workspaceTransfer'
import Changelog from './Changelog'
import EditorPane from './EditorPane'
import type { EditorPaneHandle } from './EditorPane'
import FloatingTooltip from './FloatingTooltip'
import CustomCaret from './CustomCaret'
import BrandLogo from './BrandLogo'
import { syncThemeFavicon } from './brandLogoTheme'
import SlideDeck from './SlideDeck'
import SketchModal from './SketchModal'
import type { SketchSavePayload } from './SketchModal'
import ScanModal from './ScanModal'
import SyncModal from './SyncModal'
import type { SyncMode } from './SyncModal'
import ImportModal from './ImportModal'
import type { ImportConfirmOptions } from './ImportModal'
import MobileWorkspace from './MobileWorkspace'
import { useIsMobile } from './useIsMobile'
import { pickVaultDirectory, supportsLocalFolderVault, syncDirectoryVault } from './vaultSync'
import type { VaultDirHandle } from './vaultSync'
import {
  checkBridgeHealth,
  fetchBridgeState,
  loadBridgeConfig,
  normalizeBridgeUrl,
  saveBridgeConfig,
  subscribeBridgeEvents,
  syncBridgeState,
} from './bridgeSync'
import type { BridgeConfig, BridgeStatus } from './bridgeSync'
import type { TableStyle } from './markdownTables'
import {
  closePane,
  createDefaultPaneTree,
  findFirstLeafByKind,
  findLeaf,
  findNeighborPane,
  hasPaneKind,
  listLeaves,
  loadPaneTree,
  movePane,
  resizePane,
  resizeSplit,
  setPaneKind,
  setPaneNote,
  splitPane,
  swapPanes,
  swapPanesById,
} from './paneTree'
import type { PaneDirection, PaneKind, PaneLeaf, PaneNode, SplitDirection } from './paneTree'
import { APP_BUILD_ID, APP_VERSION } from './version'
import {
  canInstallNativeApkUpdate,
  getApkDownloadPageUrl,
  isAndroidApp,
  registerAndroidBackHandler,
  saveDownloadedFile,
  subscribeNativeUpdateStatus,
  triggerNativeApkUpdate,
} from './nativeBridge'
import type { NativeUpdateState } from './nativeBridge'
import { checkForApkUpdate, dismissUpdateKey, isUpdateDismissed } from './mobileUpdate'
import type { AvailableMobileUpdate } from './mobileUpdate'
import { createPwaUpdateMonitor } from './pwaUpdate'
import type { PwaUpdateMonitor } from './pwaUpdate'
import { applyFontPreference, ensureFontLoaded, FONT_PRESETS, loadFontPreference, sanitizeCustomFontName, saveFontPreference } from './fonts'
import type { FontPreference } from './fonts'
import { applyRadius, clampRadius, loadRadius, MAX_RADIUS, MIN_RADIUS, RADIUS_PRESETS, saveRadius } from './radius'
import { fileToStoredImage, listAllImages, pruneUnusedImages, putImages } from './imageStore'
import {
  collectReferencedImageIds,
  dataUrlToBytes,
  formatImageMarkdown,
  insertImageMarkdown,
  removeImageRef,
  rewriteImagesForInlineMarkdown,
} from './noteImages'
import type { MarkdownImageRef, StoredImage } from './noteImages'

type ViewMode = 'list' | 'kanban'

const STORAGE_KEY = 'terminote.notes.v1'
const FOLDER_KEY = 'terminote.folders.v1'
const THEME_KEY = 'terminote.theme.v1'
const PANES_KEY = 'terminote.panes.v1'
const HIDDEN_FOLDERS_KEY = 'terminote.hidden-folders.v1'
const PANE_RATIO_STEP = 0.04

type Theme = 'terminal' | 'catppuccin-mocha' | 'catppuccin-latte' | 'rose-pine' | 'rose-pine-dawn' | 'nord' | 'dracula'

const themes: { value: Theme; label: string }[] = [
  { value: 'terminal', label: 'Terminal' },
  { value: 'catppuccin-mocha', label: 'Catppuccin · Mocha' },
  { value: 'catppuccin-latte', label: 'Catppuccin · Latte' },
  { value: 'rose-pine', label: 'Rosé Pine · Dark' },
  { value: 'rose-pine-dawn', label: 'Rosé Pine · Dawn' },
  { value: 'nord', label: 'Nord' },
  { value: 'dracula', label: 'Dracula' },
]

function loadTheme(): Theme {
  const saved = localStorage.getItem(THEME_KEY) as Theme | null
  return themes.some((theme) => theme.value === saved) ? saved as Theme : 'catppuccin-mocha'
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
    return normalizeFolderTree(saved ? JSON.parse(saved) : [])
  } catch {
    return []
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

function formatDateTime(timestamp: number) {
  const date = new Date(timestamp)
  const day = date.toLocaleDateString([], { month: 'short', day: 'numeric' })
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return `${day} · ${time}`
}

function formatStatusLabel(status: NoteStatus) {
  return status === 'active' ? 'Active' : status === 'in-progress' ? 'In-progress' : status === 'done' ? 'Done' : 'Archived'
}

function renderMnemonicLabel(label: string, mnemonicIndex = 0) {
  return <>[{label.slice(0, mnemonicIndex)}<span className="mnemonic-key">{label[mnemonicIndex]}</span>{label.slice(mnemonicIndex + 1)}]</>
}

function highlightMatches(text: string, query: string): ReactNode {
  const ranges = findHighlightRanges(text, query)
  if (!ranges.length) return text
  const parts: ReactNode[] = []
  let cursor = 0
  for (const range of ranges) {
    if (range.start > cursor) parts.push(text.slice(cursor, range.start))
    parts.push(<mark key={`${range.start}-${range.end}`}>{text.slice(range.start, range.end)}</mark>)
    cursor = range.end
  }
  if (cursor < text.length) parts.push(text.slice(cursor))
  return parts
}

function App() {
  const [notes, setNotes] = useState<Note[]>(loadNotes)
  const [images, setImages] = useState<Record<string, StoredImage>>({})
  const noteBaselineRef = useRef<Note[]>(loadNotes())
  const [folders, setFolders] = useState<string[]>(loadFolders)
  const [selectedId, setSelectedId] = useState<string>(() => loadNotes()[0]?.id ?? '')
  const [folderFilter, setFolderFilter] = useState('All notes')
  const [query, setQuery] = useState('')
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved')
  const [mobileNav, setMobileNav] = useState(false)
  const [theme, setTheme] = useState<Theme>(loadTheme)
  const [radiusPx, setRadiusPx] = useState<number>(() => loadRadius())
  const [customRadiusInput, setCustomRadiusInput] = useState<string>(() => String(loadRadius()))
  const [fontPref, setFontPref] = useState<FontPreference>(() => loadFontPreference())
  const [customFontInput, setCustomFontInput] = useState<string>(() => {
    const initial = loadFontPreference()
    return initial.kind === 'custom' ? initial.name : ''
  })
  const [viewMode, setViewMode] = useState<ViewMode>('list')
  const [paneTree, setPaneTree] = useState<PaneNode>(() => loadPaneTree(localStorage, PANES_KEY, loadNotes()[0]?.id ?? ''))
  const [focusedPaneId, setFocusedPaneId] = useState<string>(() => {
    const initialTree = loadPaneTree(localStorage, PANES_KEY, loadNotes()[0]?.id ?? '')
    return findFirstLeafByKind(initialTree, 'list')?.id ?? listLeaves(initialTree)[0]?.id ?? 'pane-list'
  })
  const [lastEditorPaneId, setLastEditorPaneId] = useState<string>(() => {
    const initialTree = loadPaneTree(localStorage, PANES_KEY, loadNotes()[0]?.id ?? '')
    return findFirstLeafByKind(initialTree, 'editor')?.id ?? ''
  })
  const [zoomedPaneId, setZoomedPaneId] = useState<string | null>(null)
  const [hiddenFolders, setHiddenFolders] = useState<string[]>(loadHiddenFolders)
  const [expandedFolders, setExpandedFolders] = useState<string[]>(() => loadFolders())
  const [showHidden, setShowHidden] = useState(false)
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null)
  const [draggedFolder, setDraggedFolder] = useState<string | null>(null)
  const [draggedPaneId, setDraggedPaneId] = useState<string | null>(null)
  const [paneDropTargetId, setPaneDropTargetId] = useState<string | null>(null)
  const [noteDropTarget, setNoteDropTarget] = useState<{ id: string; position: 'before' | 'after' } | null>(null)
  const [kanbanDropTarget, setKanbanDropTarget] = useState<{ status: NoteStatus; noteId?: string; position?: 'before' | 'after' } | null>(null)
  const [folderDropTarget, setFolderDropTarget] = useState<{ name: string; position: 'before' | 'after' } | null>(null)
  const [confirmation, setConfirmation] = useState<{ title: string; message: string; confirmLabel: string; onConfirm: () => void } | null>(null)
  const [renameTarget, setRenameTarget] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [newFolderOpen, setNewFolderOpen] = useState(false)
  const [newFolderParent, setNewFolderParent] = useState<string | null>(null)
  const [newFolderValue, setNewFolderValue] = useState('')
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false)
  const [paneContextMenu, setPaneContextMenu] = useState<
    | { paneId: string; anchor: 'top-left'; x: number; y: number }
    | { paneId: string; anchor: 'bottom-right'; right: number; bottom: number }
    | null
  >(null)
  const [themeMenuOpen, setThemeMenuOpen] = useState(false)
  const [fontMenuOpen, setFontMenuOpen] = useState(false)
  const [backupMenuOpen, setBackupMenuOpen] = useState(false)
  const [folderMenuOpen, setFolderMenuOpen] = useState<string | null>(null)
  const [bulkState, setBulkState] = useState<{ scope: string; active: boolean; ids: string[] }>({ scope: 'All notes', active: false, ids: [] })
  const [keybindHelp, setKeybindHelp] = useState(false)
  const [changelogOpen, setChangelogOpen] = useState(false)
  const [pendingImport, setPendingImport] = useState<ParsedImportPayload | null>(null)
  const folderImportSupported = useMemo(() => supportsFolderDirectoryInput(), [])
  const [syncModalOpen, setSyncModalOpen] = useState(false)
  const [syncMode, setSyncMode] = useState<SyncMode>('browser')
  const [vaultFolderName, setVaultFolderName] = useState<string | null>(null)
  const [bridgeConfig, setBridgeConfig] = useState<BridgeConfig>(loadBridgeConfig)
  const [bridgeStatus, setBridgeStatus] = useState<BridgeStatus>('disconnected')
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null)
  const [syncBusy, setSyncBusy] = useState(false)
  const [syncError, setSyncError] = useState<string | null>(null)
  const [previewPaneIds, setPreviewPaneIds] = useState<Record<string, boolean>>({})
  const [presentingState, setPresentingState] = useState<{
    deckTitle: string
    noteIds: string[]
    tableStylesByNoteId: Record<string, Record<string, TableStyle>>
  } | null>(null)
  const [sketchTarget, setSketchTarget] = useState<{
    noteId: string
    editingImageId?: string
    insertAt?: { start: number; end: number }
  } | null>(null)
  const [scanTarget, setScanTarget] = useState<{
    noteId: string
    insertAt?: { start: number; end: number }
  } | null>(null)
  const [updateReady, setUpdateReady] = useState(false)
  const [mobileApkUpdate, setMobileApkUpdate] = useState<AvailableMobileUpdate | null>(null)
  const [mobileUpdatePromptOpen, setMobileUpdatePromptOpen] = useState(false)
  const [mobileUpdateStatus, setMobileUpdateStatus] = useState<{
    state: NativeUpdateState | 'checking' | 'up-to-date' | 'idle'
    detail?: string
  }>({ state: 'idle' })
  const [vimMode, setVimMode] = useState<'normal' | 'insert'>('normal')
  const isMobile = useIsMobile(900)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const editorHandlesRef = useRef<Map<string, EditorPaneHandle>>(new Map())
  const updateMonitorRef = useRef<PwaUpdateMonitor | null>(null)
  const vaultDirRef = useRef<VaultDirHandle | null>(null)
  const bridgeSubRef = useRef<{ close: () => void } | null>(null)
  const pendingDeletedIdsRef = useRef<Set<string>>(new Set())
  const pendingDeletedFoldersRef = useRef<Set<string>>(new Set())
  const lastBridgeRevisionRef = useRef<number>(0)
  const syncingRef = useRef(false)
  const skipNextSyncPushRef = useRef(false)
  const notesRef = useRef<Note[]>(notes)
  const foldersRef = useRef<string[]>(folders)
  const isSafeToAutoUpdateRef = useRef(false)
  useEffect(() => {
    notesRef.current = notes
    foldersRef.current = folders
  }, [notes, folders])
  const activeMobileUpdate = useMemo<AvailableMobileUpdate | null>(() => {
    if (mobileApkUpdate) return mobileApkUpdate
    if (updateReady) {
      return {
        kind: 'pwa',
        key: `pwa:${APP_VERSION}`,
        version: APP_VERSION,
        downloadPageUrl: getApkDownloadPageUrl(import.meta.env.BASE_URL),
      }
    }
    return null
  }, [mobileApkUpdate, updateReady])
  const isSafeToAutoUpdate = !isMobile && saveState === 'saved' && !confirmation && !renameTarget && !newFolderOpen && !keybindHelp && !syncModalOpen && !presentingState && !sketchTarget && !scanTarget && !mobileUpdatePromptOpen
  const registerEditorHandle = useCallback((paneId: string, handle: EditorPaneHandle | null) => {
    if (handle) editorHandlesRef.current.set(paneId, handle)
    else editorHandlesRef.current.delete(paneId)
  }, [])
  const handleEditorPreviewChange = useCallback((paneId: string, preview: boolean) => {
    setPreviewPaneIds((current) => (Boolean(current[paneId]) === preview ? current : { ...current, [paneId]: preview }))
  }, [])

  useEffect(() => {
    isSafeToAutoUpdateRef.current = isSafeToAutoUpdate
    if (isSafeToAutoUpdate) updateMonitorRef.current?.checkAutoApply()
  }, [isSafeToAutoUpdate])

  useEffect(() => {
    return registerAndroidBackHandler(() => {
      if (pendingImport) { setPendingImport(null); return true }
      if (mobileUpdatePromptOpen) { setMobileUpdatePromptOpen(false); return true }
      if (sketchTarget) { setSketchTarget(null); return true }
      if (scanTarget) { setScanTarget(null); return true }
      if (presentingState) { setPresentingState(null); return true }
      if (confirmation) { setConfirmation(null); return true }
      if (renameTarget) { setRenameTarget(null); return true }
      if (newFolderOpen) { setNewFolderOpen(false); return true }
      if (syncModalOpen) { setSyncModalOpen(false); return true }
      if (keybindHelp) { setKeybindHelp(false); return true }
      if (changelogOpen) { setChangelogOpen(false); return true }
      return false
    })
  }, [pendingImport, mobileUpdatePromptOpen, sketchTarget, scanTarget, presentingState, confirmation, renameTarget, newFolderOpen, syncModalOpen, keybindHelp, changelogOpen])

  const runMobileUpdateCheck = useCallback(async (manual: boolean) => {
    if (manual) setMobileUpdateStatus({ state: 'checking' })
    if (isAndroidApp()) {
      const result = await checkForApkUpdate({
        currentVersion: APP_VERSION,
        currentBuildId: APP_BUILD_ID,
      })
      if (!result.ok) {
        if (manual) {
          setMobileUpdateStatus({ state: 'error', detail: result.detail })
        }
        return
      }
      if (result.update) {
        setMobileApkUpdate(result.update)
        setMobileUpdateStatus({ state: 'idle' })
        if (manual || !isUpdateDismissed(result.update.key)) {
          setMobileUpdatePromptOpen(true)
        }
      } else if (manual) {
        setMobileUpdateStatus({ state: 'up-to-date', detail: `v${APP_VERSION} is up to date.` })
      }
      return
    }

    if (updateReady) {
      setMobileUpdateStatus({ state: 'idle' })
      setMobileUpdatePromptOpen(true)
      return
    }
    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration()
        await reg?.update()
      } catch {
        // Ignore offline SW update error.
      }
    }
    if (manual) {
      setMobileUpdateStatus({ state: 'up-to-date', detail: `v${APP_VERSION} is up to date.` })
    }
  }, [updateReady])

  useEffect(() => {
    if (!isMobile || !updateReady) return
    const key = `pwa:${APP_VERSION}`
    if (!isUpdateDismissed(key)) {
      setMobileUpdatePromptOpen(true)
    }
  }, [isMobile, updateReady])

  useEffect(() => {
    if (!isAndroidApp()) return
    const unsubStatus = subscribeNativeUpdateStatus((state, detail) => {
      setMobileUpdateStatus({ state, detail })
    })
    void runMobileUpdateCheck(false)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void runMobileUpdateCheck(false)
    }
    const onOnline = () => { void runMobileUpdateCheck(false) }
    const timer = window.setInterval(() => { void runMobileUpdateCheck(false) }, 5 * 60_000)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    return () => {
      unsubStatus()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [runMobileUpdateCheck])

  function handleDismissMobileUpdate() {
    if (activeMobileUpdate) dismissUpdateKey(activeMobileUpdate.key)
    setMobileUpdatePromptOpen(false)
  }

  function handleConfirmMobileUpdate() {
    if (!activeMobileUpdate) return
    if (activeMobileUpdate.kind === 'pwa') {
      setMobileUpdatePromptOpen(false)
      updateMonitorRef.current?.applyUpdate()
      return
    }
    if (activeMobileUpdate.apkUrl && canInstallNativeApkUpdate()) {
      setMobileUpdateStatus({ state: 'downloading' })
      const started = triggerNativeApkUpdate(activeMobileUpdate.apkUrl, activeMobileUpdate.sha256 || '')
      if (!started) {
        setMobileUpdateStatus({ state: 'error', detail: 'Could not start in-app installer.' })
      }
      return
    }
    const fallbackUrl = activeMobileUpdate.apkUrl || activeMobileUpdate.downloadPageUrl
    window.open(fallbackUrl, '_blank', 'noopener,noreferrer')
    setMobileUpdatePromptOpen(false)
  }

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator) || isAndroidApp()) return
    const monitor = createPwaUpdateMonitor({
      baseUrl: import.meta.env.BASE_URL,
      isSafeToAutoApply: () => isSafeToAutoUpdateRef.current,
      onUpdateReady: setUpdateReady,
    })
    updateMonitorRef.current = monitor
    void monitor.start()
    return () => {
      monitor.stop()
      updateMonitorRef.current = null
    }
  }, [])

  useEffect(() => {
    if (notes === noteBaselineRef.current) return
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
          if (Array.isArray(incoming) && incoming.every((folder) => typeof folder === 'string')) setFolders(normalizeFolderTree(incoming))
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
  useEffect(() => {
    localStorage.setItem(THEME_KEY, theme)
    syncThemeFavicon(theme)
  }, [theme])
  useEffect(() => {
    let active = true
    void listAllImages().then((stored) => {
      if (!active || !stored.length) return
      const map: Record<string, StoredImage> = {}
      for (const img of stored) map[img.id] = img
      setImages((current) => ({ ...map, ...current }))
    })
    return () => { active = false }
  }, [])
  useEffect(() => {
    saveFontPreference(fontPref)
    applyFontPreference(fontPref)
  }, [fontPref])
  useEffect(() => {
    if (fontMenuOpen) ensureFontLoaded({ kind: 'preset', id: 'iosevka' })
  }, [fontMenuOpen])
  useEffect(() => {
    applyRadius(radiusPx)
    saveRadius(radiusPx)
  }, [radiusPx])
  useEffect(() => localStorage.setItem(PANES_KEY, JSON.stringify(paneTree)), [paneTree])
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
  const applySyncedState = useCallback((merged: { notes: Note[]; folders: string[]; revision?: number }, syncedDeletedIds: string[] = [], syncedDeletedFolders: string[] = []) => {
    for (const id of syncedDeletedIds) pendingDeletedIdsRef.current.delete(id)
    for (const folder of syncedDeletedFolders) pendingDeletedFoldersRef.current.delete(folder)
    if (typeof merged.revision === 'number' && merged.revision > lastBridgeRevisionRef.current) {
      lastBridgeRevisionRef.current = merged.revision
    }
    const filteredNotes = merged.notes.filter((note) => !pendingDeletedIdsRef.current.has(note.id))
    const normalizedFolders = normalizeFolderTree(merged.folders.filter((folder) => !pendingDeletedFoldersRef.current.has(folder)))
    const notesChanged = JSON.stringify(filteredNotes) !== JSON.stringify(notesRef.current)
    const foldersChanged = JSON.stringify(normalizedFolders) !== JSON.stringify(foldersRef.current)
    if (notesChanged || foldersChanged) {
      skipNextSyncPushRef.current = true
    }
    if (notesChanged) {
      notesRef.current = filteredNotes
      const persisted = persistNotes(localStorage, STORAGE_KEY, filteredNotes)
      if (persisted.ok) {
        noteBaselineRef.current = filteredNotes
        setSaveState('saved')
      }
      setNotes(filteredNotes)
    }
    if (foldersChanged) {
      foldersRef.current = normalizedFolders
      localStorage.setItem(FOLDER_KEY, JSON.stringify(normalizedFolders))
      setFolders(normalizedFolders)
      setExpandedFolders((current) => [...new Set([...current, ...normalizedFolders])])
    }
    setLastSyncedAt(Date.now())
  }, [])

  const runFolderSync = useCallback(async () => {
    const dir = vaultDirRef.current
    if (!dir || syncingRef.current) return
    syncingRef.current = true
    setSyncBusy(true)
    try {
      const deletedIds = [...pendingDeletedIdsRef.current]
      const deletedFolders = [...pendingDeletedFoldersRef.current]
      const merged = await syncDirectoryVault(dir, {
        notes: notesRef.current,
        folders: foldersRef.current,
        deletedNoteIds: deletedIds,
        deletedFolders,
      })
      applySyncedState(merged, deletedIds, deletedFolders)
      setSyncError(null)
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : 'Folder sync failed.')
    } finally {
      syncingRef.current = false
      setSyncBusy(false)
    }
  }, [applySyncedState])

  const runBridgeSync = useCallback(async (url: string, token: string, pullOnly = false) => {
    if (!token.trim() || syncingRef.current) return
    syncingRef.current = true
    setSyncBusy(true)
    try {
      const deletedIds = [...pendingDeletedIdsRef.current]
      const deletedFolders = [...pendingDeletedFoldersRef.current]
      const merged = pullOnly && deletedIds.length === 0 && deletedFolders.length === 0
        ? await fetchBridgeState(url, token)
        : await syncBridgeState(url, token, {
            notes: notesRef.current,
            folders: foldersRef.current,
            deletedNoteIds: deletedIds,
            deletedFolders,
          })
      applySyncedState(merged, deletedIds, deletedFolders)
      setSyncError(null)
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : 'Bridge sync failed.')
      throw error
    } finally {
      syncingRef.current = false
      setSyncBusy(false)
    }
  }, [applySyncedState])

  const startBridgeConnection = useCallback(async (rawUrl: string, rawToken: string, persistConfig: boolean) => {
    const safeUrl = normalizeBridgeUrl(rawUrl)
    const token = rawToken.trim()
    if (!token) {
      setSyncError('Pairing token is required.')
      return
    }
    bridgeSubRef.current?.close()
    bridgeSubRef.current = null
    vaultDirRef.current = null
    setVaultFolderName(null)
    setSyncError(null)
    setBridgeStatus('connecting')
    const nextConfig: BridgeConfig = { url: safeUrl, token, enabled: true }
    setBridgeConfig(nextConfig)
    if (persistConfig) saveBridgeConfig(nextConfig)
    setSyncMode('bridge')
    try {
      await runBridgeSync(safeUrl, token)
      bridgeSubRef.current = subscribeBridgeEvents(safeUrl, token, {
        onChange: (rev) => {
          if (rev <= lastBridgeRevisionRef.current) return
          void runBridgeSync(safeUrl, token, true).catch(() => {})
        },
        onStatus: (status, message) => {
          setBridgeStatus(status)
          if (status === 'error' && message) setSyncError(message)
        },
      })
    } catch {
      setBridgeStatus('error')
    }
  }, [runBridgeSync])

  const handleConnectFolder = useCallback(async () => {
    setSyncError(null)
    try {
      const dir = await pickVaultDirectory()
      bridgeSubRef.current?.close()
      bridgeSubRef.current = null
      const disabledConfig: BridgeConfig = { ...bridgeConfig, enabled: false }
      setBridgeConfig(disabledConfig)
      saveBridgeConfig(disabledConfig)
      setBridgeStatus('disconnected')
      vaultDirRef.current = dir
      setVaultFolderName(dir.name)
      setSyncMode('folder')
      await runFolderSync()
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      setSyncError(error instanceof Error ? error.message : 'Could not open local folder.')
    }
  }, [bridgeConfig, runFolderSync])

  const handleTestBridge = useCallback(async (rawUrl: string) => {
    const health = await checkBridgeHealth(rawUrl)
    return `Bridge reachable · vault: ${health.vaultName}`
  }, [])

  const handleSyncNow = useCallback(async () => {
    if (syncMode === 'folder') {
      await runFolderSync()
    } else if (syncMode === 'bridge') {
      await runBridgeSync(bridgeConfig.url, bridgeConfig.token).catch(() => {})
    }
  }, [bridgeConfig.token, bridgeConfig.url, runBridgeSync, runFolderSync, syncMode])

  const handleDisconnectSync = useCallback(() => {
    bridgeSubRef.current?.close()
    bridgeSubRef.current = null
    vaultDirRef.current = null
    setVaultFolderName(null)
    const nextConfig: BridgeConfig = { ...bridgeConfig, enabled: false }
    setBridgeConfig(nextConfig)
    saveBridgeConfig(nextConfig)
    setSyncMode('browser')
    setBridgeStatus('disconnected')
    setSyncError(null)
  }, [bridgeConfig])

  useEffect(() => {
    let connectTimer: number | null = null
    if (bridgeConfig.enabled && bridgeConfig.token) {
      connectTimer = window.setTimeout(() => {
        void startBridgeConnection(bridgeConfig.url, bridgeConfig.token, false)
      }, 0)
    }
    return () => {
      if (connectTimer !== null) window.clearTimeout(connectTimer)
      bridgeSubRef.current?.close()
      bridgeSubRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (syncMode === 'browser') return
    if (skipNextSyncPushRef.current) {
      skipNextSyncPushRef.current = false
      return
    }
    const timer = window.setTimeout(() => {
      if (syncMode === 'folder') void runFolderSync()
      else if (syncMode === 'bridge') void runBridgeSync(bridgeConfig.url, bridgeConfig.token).catch(() => {})
    }, 500)
    return () => window.clearTimeout(timer)
  }, [notes, folders, syncMode, bridgeConfig.url, bridgeConfig.token, runFolderSync, runBridgeSync])

  useEffect(() => {
    if (syncMode !== 'folder') return
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void runFolderSync()
    }, 2000)
    const onFocus = () => void runFolderSync()
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void runFolderSync()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [syncMode, runFolderSync])

  const modalOpen = Boolean(confirmation || renameTarget || newFolderOpen || keybindHelp || syncModalOpen)
  const modalKeyHandlerRef = useRef<(event: KeyboardEvent) => void>(() => {})
  modalKeyHandlerRef.current = (event: KeyboardEvent) => {
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (confirmation) setConfirmation(null)
      else if (renameTarget) setRenameTarget(null)
      else if (newFolderOpen) setNewFolderOpen(false)
      else if (keybindHelp) setKeybindHelp(false)
      else if (syncModalOpen) setSyncModalOpen(false)
      return
    }
    const inTextField = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement
    const keyLower = event.key.length === 1 ? event.key.toLowerCase() : event.key
    const nonAsciiLetter = !/^[a-z]$/i.test(event.key)
    const isN = keyLower === 'n' || (nonAsciiLetter && event.code === 'KeyN')
    const isY = keyLower === 'y' || (nonAsciiLetter && event.code === 'KeyY')
    const isQ = keyLower === 'q' || (nonAsciiLetter && event.code === 'KeyQ')
    const isLeft = event.key === 'ArrowLeft' || keyLower === 'h' || (nonAsciiLetter && event.code === 'KeyH')
    const isRight = event.key === 'ArrowRight' || keyLower === 'l' || (nonAsciiLetter && event.code === 'KeyL')
    if (!inTextField && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (keybindHelp && !event.repeat && isQ) {
        event.preventDefault()
        event.stopPropagation()
        setKeybindHelp(false)
        return
      }
      if (confirmation && !event.repeat && (isN || isY)) {
        event.preventDefault()
        event.stopPropagation()
        if (isY) confirmation.onConfirm()
        setConfirmation(null)
        return
      }
      if (isLeft || isRight) {
        const actionButtons = [...(dialog?.querySelectorAll<HTMLButtonElement>('.modal-actions button:not([disabled])') ?? [])]
        if (actionButtons.length > 1) {
          event.preventDefault()
          event.stopPropagation()
          const index = actionButtons.indexOf(document.activeElement as HTMLButtonElement)
          const nextIndex = index < 0
            ? (isLeft ? 0 : actionButtons.length - 1)
            : Math.max(0, Math.min(actionButtons.length - 1, index + (isLeft ? -1 : 1)))
          actionButtons[nextIndex]?.focus()
          return
        }
      }
    }
    if (event.key !== 'Tab') return
    const elements = [...(dialog?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])') ?? [])].filter((element) => !element.closest('[hidden]') && getComputedStyle(element).visibility !== 'hidden')
    if (!elements.length) { event.preventDefault(); dialog?.focus(); return }
    const active = document.activeElement
    const firstElement = elements[0]
    const lastElement = elements[elements.length - 1]
    if (event.shiftKey && (active === firstElement || !dialog?.contains(active))) { event.preventDefault(); lastElement.focus() }
    else if (!event.shiftKey && (active === lastElement || !dialog?.contains(active))) { event.preventDefault(); firstElement.focus() }
  }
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
    const focusable = [...(dialog?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])') ?? [])].filter((element) => !element.closest('[hidden]') && getComputedStyle(element).visibility !== 'hidden')
    const textInput = dialog?.querySelector<HTMLInputElement>('input.rename-input')
    const first = textInput ?? dialog?.querySelector<HTMLElement>('.modal-cancel') ?? focusable[0]
    first?.focus()
    if (textInput) textInput.select()
    const handleModalKey = (event: KeyboardEvent) => modalKeyHandlerRef.current(event)
    window.addEventListener('keydown', handleModalKey, true)
    return () => {
      window.removeEventListener('keydown', handleModalKey, true)
      if (topbar) topbar.inert = oldTopbarInert
      if (workspace) workspace.inert = oldWorkspaceInert
      if (previousFocus?.isConnected) previousFocus.focus()
    }
  }, [modalOpen])
  const paneLeaves = useMemo(() => listLeaves(paneTree), [paneTree])
  const activeFocusedPaneId = findLeaf(paneTree, focusedPaneId)?.id ?? paneLeaves[0]?.id ?? ''
  const activeFocusedLeaf = findLeaf(paneTree, activeFocusedPaneId)
  const paneFocus: PaneKind = activeFocusedLeaf?.kind ?? 'list'
  const activeEditorPaneId = (findLeaf(paneTree, lastEditorPaneId)?.kind === 'editor' ? lastEditorPaneId : findFirstLeafByKind(paneTree, 'editor')?.id) ?? ''
  const activeZoomedLeaf = zoomedPaneId ? findLeaf(paneTree, zoomedPaneId) : null
  const hasSidebarPane = hasPaneKind(paneTree, 'sidebar')
  const hasListPane = hasPaneKind(paneTree, 'list')
  const visibleFolders = useMemo(() => {
    const hasQuery = Boolean(query.trim())
    const allowed = normalizeFolderTree(folders).filter(
      (folder) => showHidden || !hiddenFolders.some((hidden) => isFolderOrDescendant(folder, hidden)),
    )
    if (hasQuery) {
      const matched = new Set<string>()
      for (const folder of allowed) {
        if (matchesFolderSearch(folder, query)) {
          matched.add(folder)
          const parts = folder.split('/')
          for (let index = 1; index < parts.length; index += 1) {
            matched.add(parts.slice(0, index).join('/'))
          }
        }
      }
      return allowed.filter((folder) => matched.has(folder))
    }
    return allowed.filter((folder) => {
      const parts = folder.split('/')
      return parts.slice(0, -1).every((_, index) => expandedFolders.includes(parts.slice(0, index + 1).join('/')))
    })
  }, [folders, showHidden, hiddenFolders, expandedFolders, query])
  const filteredNotes = useMemo(() => {
    const hasQuery = Boolean(query.trim())
    const list = [...notes]
      .filter((note) => folderFilter === 'Trash' ? note.deletedAt !== undefined : note.deletedAt === undefined)
      .filter((note) => showHidden || !note.hidden)
      .filter((note) => {
        if (folderFilter === 'All notes' || folderFilter === 'Trash') return true
        // When searching globally, match notes across all active folders
        if (hasQuery) return true
        return note.folder === folderFilter
      })
      .filter((note) => !hasQuery || matchesNoteSearch(note, query))
    if (hasQuery) {
      return list.sort((a, b) => {
        const scoreDiff = scoreNoteSearch(b, query) - scoreNoteSearch(a, query)
        return scoreDiff !== 0 ? scoreDiff : (b.order ?? b.updatedAt) - (a.order ?? a.updatedAt)
      })
    }
    return list.sort((a, b) => (b.order ?? b.updatedAt) - (a.order ?? a.updatedAt))
  }, [notes, folderFilter, query, showHidden])
  const filteredNoteIdSet = useMemo(() => new Set(filteredNotes.map((note) => note.id)), [filteredNotes])
  const activeSelectedIds = useMemo(
    () => bulkState.scope === folderFilter ? bulkState.ids.filter((id) => filteredNoteIdSet.has(id)) : [],
    [bulkState, folderFilter, filteredNoteIdSet],
  )
  const bulkSelecting = (bulkState.scope === folderFilter && bulkState.active) || activeSelectedIds.length > 0
  const allFilteredSelected = filteredNotes.length > 0 && activeSelectedIds.length === filteredNotes.length
  useEffect(() => {
    if (!workspaceMenuOpen) return
    const focusTimer = window.setTimeout(() => {
      document.querySelector<HTMLElement>('.workspace-menu [role="menuitem"]')?.focus()
    }, 0)
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.workspace-menu-wrap')) {
        setWorkspaceMenuOpen(false)
      }
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => {
      window.clearTimeout(focusTimer)
      document.removeEventListener('pointerdown', closeOnOutsideClick)
    }
  }, [workspaceMenuOpen])

  useEffect(() => {
    if (!paneContextMenu) return
    const focusTimer = window.setTimeout(() => {
      document.querySelector<HTMLElement>('.pane-context-menu [role="menuitem"]')?.focus()
    }, 0)
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.pane-context-menu')) {
        setPaneContextMenu(null)
      }
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => {
      window.clearTimeout(focusTimer)
      document.removeEventListener('pointerdown', closeOnOutsideClick)
    }
  }, [paneContextMenu])

  useEffect(() => {
    if (!themeMenuOpen) return
    const focusTimer = window.setTimeout(() => {
      const selectedItem = document.querySelector<HTMLElement>('.theme-menu [role="menuitem"].selected')
      ;(selectedItem ?? document.querySelector<HTMLElement>('.theme-menu [role="menuitem"]'))?.focus()
    }, 0)
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.theme-picker')) {
        setThemeMenuOpen(false)
      }
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => {
      window.clearTimeout(focusTimer)
      document.removeEventListener('pointerdown', closeOnOutsideClick)
    }
  }, [themeMenuOpen])

  const isCustomFont = fontPref.kind === 'custom'
  useEffect(() => {
    if (!fontMenuOpen) return
    const focusTimer = window.setTimeout(() => {
      if (isCustomFont) {
        document.querySelector<HTMLInputElement>('.font-custom-form input')?.focus()
        return
      }
      const selectedItem = document.querySelector<HTMLElement>('.font-menu [role="menuitem"].selected')
      ;(selectedItem ?? document.querySelector<HTMLElement>('.font-menu [role="menuitem"]'))?.focus()
    }, 0)
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.font-picker')) {
        setFontMenuOpen(false)
      }
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => {
      window.clearTimeout(focusTimer)
      document.removeEventListener('pointerdown', closeOnOutsideClick)
    }
  }, [fontMenuOpen, isCustomFont])

  useEffect(() => {
    if (!backupMenuOpen) return
    const focusTimer = window.setTimeout(() => {
      document.querySelector<HTMLElement>('.backup-menu [role="menuitem"]')?.focus()
    }, 0)
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.backup-menu-wrap')) {
        setBackupMenuOpen(false)
      }
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => {
      window.clearTimeout(focusTimer)
      document.removeEventListener('pointerdown', closeOnOutsideClick)
    }
  }, [backupMenuOpen])

  useEffect(() => {
    if (!folderMenuOpen) return
    const focusTimer = window.setTimeout(() => {
      document.querySelector<HTMLButtonElement>('.folder-menu [role="menuitem"]')?.focus()
    }, 0)
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.folder-actions')) {
        setFolderMenuOpen(null)
      }
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => {
      window.clearTimeout(focusTimer)
      document.removeEventListener('pointerdown', closeOnOutsideClick)
    }
  }, [folderMenuOpen])

  function focusSidebarItem(item: string) {
    window.setTimeout(() => {
      const target = item === 'All notes' || item === 'Trash'
        ? document.querySelector<HTMLElement>(`[data-nav-item="${item}"]`)
        : document.querySelector<HTMLElement>(`[data-folder-name="${CSS.escape(item)}"]`)
      target?.focus()
    }, 0)
  }

  function closeFolderMenu(restoreFocus = true) {
    const targetFolder = folderMenuOpen
    setFolderMenuOpen(null)
    if (restoreFocus && targetFolder) focusSidebarItem(targetFolder)
  }

  const globalKeyHandlerRef = useRef<(event: KeyboardEvent) => void>(() => {})
  globalKeyHandlerRef.current = (event: KeyboardEvent) => {
    const anyModalOpen = Boolean(confirmation || keybindHelp || renameTarget || newFolderOpen || syncModalOpen || presentingState || sketchTarget || scanTarget || pendingImport)
    if (changelogOpen && !anyModalOpen) {
      const codeKeys: Record<string, string> = { KeyR: 'r' }
      const nonAsciiLetter = !/^[a-z]$/i.test(event.key)
      const key = (nonAsciiLetter && codeKeys[event.code]) || (event.key.length === 1 ? event.key.toLowerCase() : event.key)
      if (key === 'Escape' || (event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey && key === 'r')) {
        event.preventDefault()
        setChangelogOpen(false)
      }
      return
    }
    if (!shouldHandleGlobalShortcut(event, event.target instanceof Element ? event.target : null, Boolean(anyModalOpen || changelogOpen))) return
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault()
      event.stopPropagation()
      if (activeEditorPaneId) {
        editorHandlesRef.current.get(activeEditorPaneId)?.openFind()
      }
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
    const codeKeys: Record<string, string> = { KeyH: 'h', KeyJ: 'j', KeyK: 'k', KeyL: 'l', KeyN: 'n', KeyP: 'p', KeyD: 'd', KeyE: 'e', KeyI: 'i', KeyM: 'm', KeyA: 'a', KeyS: 's', KeyR: 'r', KeyV: 'v', KeyX: 'x', KeyF: 'f', KeyW: 'w', KeyT: 't', KeyB: 'b', KeyC: 'c', KeyU: 'u', KeyZ: 'z', KeyQ: 'q', KeyY: 'y' }
    const nonAsciiLetter = !/^[a-z]$/i.test(event.key)
    const key = (nonAsciiLetter && codeKeys[event.code]) || (event.key.length === 1 ? event.key.toLowerCase() : event.key)

    if (event.target instanceof Element && event.target.closest('.status-stepper')) {
      if (!event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        return
      }
    }

    const stepMenuFocus = (menuItems: HTMLElement[]) => {
      if (!menuItems.length) return false
      const currentIndex = menuItems.indexOf(document.activeElement as HTMLElement)
      let nextIndex = 0
      if (key === 'Home') nextIndex = 0
      else if (key === 'End') nextIndex = menuItems.length - 1
      else if (key === 'ArrowDown' || key === 'j') nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % menuItems.length
      else nextIndex = currentIndex < 0 ? menuItems.length - 1 : (currentIndex - 1 + menuItems.length) % menuItems.length
      menuItems[nextIndex]?.focus()
      return true
    }

    const activateMenuItem = (item: HTMLElement | undefined) => {
      if (!item || (item as HTMLButtonElement).disabled) return
      const fileInput = item.querySelector<HTMLInputElement>('input[type="file"]')
      if (fileInput) fileInput.click()
      else item.click()
    }

    if (paneContextMenu) {
      if (key === 'Escape' || key === 'ArrowLeft' || (!event.shiftKey && (key === 'h' || key === 'w'))) {
        event.preventDefault()
        event.stopPropagation()
        const targetPaneId = paneContextMenu.paneId
        setPaneContextMenu(null)
        focusPaneById(targetPaneId)
        return
      }
      const menuItems = [...document.querySelectorAll<HTMLElement>('.pane-context-menu [role="menuitem"]:not(:disabled)')]
      if (key === 'ArrowDown' || key === 'j' || key === 'ArrowUp' || key === 'k' || key === 'Home' || key === 'End') {
        event.preventDefault()
        event.stopPropagation()
        stepMenuFocus(menuItems)
        return
      }
      if (key === 'Enter' || key === ' ') {
        event.preventDefault()
        event.stopPropagation()
        const active = document.activeElement as HTMLElement | null
        activateMenuItem(active && menuItems.includes(active) ? active : menuItems[0])
        return
      }
      if (!event.shiftKey && /^[1-9]$/.test(key)) {
        event.preventDefault()
        event.stopPropagation()
        activateMenuItem(menuItems[Number(key) - 1])
        return
      }
      if (!event.shiftKey) return
    }

    if (workspaceMenuOpen && !(event.shiftKey && (key === 'p' || key === 'o' || key === 'i'))) {
      if (key === 'Escape' || key === 'ArrowLeft' || (!event.shiftKey && key === 'h') || (event.shiftKey && key === 'w')) {
        event.preventDefault()
        event.stopPropagation()
        setWorkspaceMenuOpen(false)
        document.querySelector<HTMLElement>('.workspace-menu-trigger')?.focus()
        return
      }
      const menuItems = [...document.querySelectorAll<HTMLElement>('.workspace-menu [role="menuitem"]')]
      if (key === 'ArrowDown' || key === 'j' || key === 'ArrowUp' || key === 'k' || key === 'Home' || key === 'End') {
        event.preventDefault()
        event.stopPropagation()
        stepMenuFocus(menuItems.filter((item) => !(item as HTMLButtonElement).disabled))
        return
      }
      if (key === 'Enter' || key === ' ') {
        event.preventDefault()
        event.stopPropagation()
        const active = document.activeElement as HTMLElement | null
        activateMenuItem(active && menuItems.includes(active) ? active : menuItems[0])
        return
      }
      if (!event.shiftKey && /^[1-9]$/.test(key)) {
        event.preventDefault()
        event.stopPropagation()
        activateMenuItem(menuItems[Number(key) - 1])
        return
      }
      if (!event.shiftKey) return
    }

    if (themeMenuOpen && !(event.shiftKey && (key === 'o' || key === 'i' || key === 'w'))) {
      if (key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setThemeMenuOpen(false)
        document.querySelector<HTMLElement>('.theme-trigger')?.focus()
        return
      }
      if (event.target instanceof HTMLInputElement) return
      const themeItems = [...document.querySelectorAll<HTMLElement>('.theme-menu [role="menuitem"]')]
      const radiusButtons = [...document.querySelectorAll<HTMLElement>('.theme-menu .radius-presets button')]
      const navItems = [...themeItems, ...radiusButtons]
      const activeEl = document.activeElement as HTMLElement | null
      const radiusIndex = activeEl ? radiusButtons.indexOf(activeEl) : -1

      if (radiusIndex >= 0 && (key === 'ArrowRight' || (!event.shiftKey && key === 'l') || key === 'ArrowLeft' || (!event.shiftKey && key === 'h'))) {
        event.preventDefault()
        event.stopPropagation()
        const delta = key === 'ArrowRight' || key === 'l' ? 1 : -1
        radiusButtons[(radiusIndex + delta + radiusButtons.length) % radiusButtons.length]?.focus()
        return
      }
      if (key === 'ArrowLeft' || (!event.shiftKey && key === 'h') || (event.shiftKey && key === 'p')) {
        event.preventDefault()
        event.stopPropagation()
        setThemeMenuOpen(false)
        document.querySelector<HTMLElement>('.theme-trigger')?.focus()
        return
      }
      if (key === 'ArrowDown' || key === 'j' || key === 'ArrowUp' || key === 'k' || key === 'Home' || key === 'End') {
        event.preventDefault()
        event.stopPropagation()
        stepMenuFocus(navItems)
        return
      }
      if (key === 'Enter' || key === ' ') {
        if (activeEl?.closest('.radius-custom-form')) return
        event.preventDefault()
        event.stopPropagation()
        activateMenuItem(activeEl && navItems.includes(activeEl) ? activeEl : navItems[0])
        return
      }
      if (!event.shiftKey && /^[1-9]$/.test(key)) {
        const index = Number(key) - 1
        if (themes[index]) {
          event.preventDefault()
          event.stopPropagation()
          setTheme(themes[index].value)
          setThemeMenuOpen(false)
          document.querySelector<HTMLElement>('.theme-trigger')?.focus()
        }
        return
      }
      if (!event.shiftKey) return
    }

    if (fontMenuOpen && !(event.shiftKey && (key === 'p' || key === 'i' || key === 'w'))) {
      if (key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setFontMenuOpen(false)
        document.querySelector<HTMLElement>('.font-trigger')?.focus()
        return
      }
      if (event.target instanceof HTMLInputElement) return
      if (key === 'ArrowLeft' || (!event.shiftKey && key === 'h') || (event.shiftKey && key === 'o')) {
        event.preventDefault()
        event.stopPropagation()
        setFontMenuOpen(false)
        document.querySelector<HTMLElement>('.font-trigger')?.focus()
        return
      }
      const menuItems = [...document.querySelectorAll<HTMLElement>('.font-menu [role="menuitem"]')]
      if (key === 'ArrowDown' || key === 'j' || key === 'ArrowUp' || key === 'k' || key === 'Home' || key === 'End') {
        event.preventDefault()
        event.stopPropagation()
        stepMenuFocus(menuItems)
        return
      }
      if (key === 'Enter' || key === ' ') {
        const active = document.activeElement as HTMLElement | null
        if (active?.closest('.font-custom-form')) return
        event.preventDefault()
        event.stopPropagation()
        activateMenuItem(active && menuItems.includes(active) ? active : menuItems[0])
        return
      }
      if (!event.shiftKey && /^[1-9]$/.test(key)) {
        const index = Number(key) - 1
        if (FONT_PRESETS[index]) {
          event.preventDefault()
          event.stopPropagation()
          setFontPref({ kind: 'preset', id: FONT_PRESETS[index].id })
          setFontMenuOpen(false)
          document.querySelector<HTMLElement>('.font-trigger')?.focus()
        }
        return
      }
      if (!event.shiftKey) return
    }

    if (backupMenuOpen && !(event.shiftKey && (key === 'p' || key === 'o' || key === 'w'))) {
      if (key === 'Escape' || key === 'ArrowLeft' || (!event.shiftKey && key === 'h') || (event.shiftKey && key === 'i')) {
        event.preventDefault()
        event.stopPropagation()
        setBackupMenuOpen(false)
        document.querySelector<HTMLElement>('.backup-menu-trigger')?.focus()
        return
      }
      const menuItems = [...document.querySelectorAll<HTMLElement>('.backup-menu [role="menuitem"]')]
      if (key === 'ArrowDown' || key === 'j' || key === 'ArrowUp' || key === 'k' || key === 'Home' || key === 'End') {
        event.preventDefault()
        event.stopPropagation()
        stepMenuFocus(menuItems)
        return
      }
      if (key === 'Enter' || key === ' ') {
        event.preventDefault()
        event.stopPropagation()
        const active = document.activeElement as HTMLElement | null
        activateMenuItem(active && menuItems.includes(active) ? active : menuItems[0])
        return
      }
      if (!event.shiftKey && /^[1-4]$/.test(key)) {
        event.preventDefault()
        event.stopPropagation()
        activateMenuItem(menuItems[Number(key) - 1])
        return
      }
      if (!event.shiftKey) return
    }

    if (folderMenuOpen) {
      if (key === 'Escape' || key === 'ArrowLeft' || key === 'h' || key === 'm') {
        event.preventDefault()
        event.stopPropagation()
        closeFolderMenu(true)
        return
      }
      const menuItems = [...document.querySelectorAll<HTMLElement>('.folder-menu [role="menuitem"]')]
      if (key === 'ArrowDown' || key === 'j' || key === 'ArrowUp' || key === 'k' || key === 'Home' || key === 'End') {
        event.preventDefault()
        event.stopPropagation()
        stepMenuFocus(menuItems)
        return
      }
      if (key === 'Enter' || key === ' ') {
        event.preventDefault()
        event.stopPropagation()
        const active = document.activeElement as HTMLElement | null
        activateMenuItem(active && menuItems.includes(active) ? active : menuItems[0])
        return
      }
      if (key === 's') { event.preventDefault(); event.stopPropagation(); addFolder(folderMenuOpen); setFolderMenuOpen(null); return }
      if (key === 'n') { event.preventDefault(); event.stopPropagation(); createNote(folderMenuOpen); setFolderMenuOpen(null); return }
      if (key === 'v') { event.preventDefault(); event.stopPropagation(); toggleFolderHidden(folderMenuOpen); setFolderMenuOpen(null); return }
      if (key === 'r') { event.preventDefault(); event.stopPropagation(); renameFolder(folderMenuOpen); setFolderMenuOpen(null); return }
      if (key === 'e') { event.preventDefault(); event.stopPropagation(); exportFolderArchive(folderMenuOpen); setFolderMenuOpen(null); return }
      if (key === 'p') { event.preventDefault(); event.stopPropagation(); presentFolder(folderMenuOpen); setFolderMenuOpen(null); return }
      if (key === 'd') { event.preventDefault(); event.stopPropagation(); deleteFolder(folderMenuOpen); setFolderMenuOpen(null); return }
      return
    }

    if (key === 'Escape') {
      ;(document.activeElement as HTMLElement | null)?.blur()
      setVimMode('normal')
      setWorkspaceMenuOpen(false)
      setPaneContextMenu(null)
      setThemeMenuOpen(false)
      setFontMenuOpen(false)
      setBackupMenuOpen(false)
      editorHandlesRef.current.forEach((handle) => handle.closeMenus())
      setFolderMenuOpen(null)
      setMobileNav(false)
      setKeybindHelp(false)
      setSyncModalOpen(false)
      clearBulkSelection()
      return
    }
    if (confirmation) return
    if (keybindHelp) setKeybindHelp(false)
    if (key === '?' && event.shiftKey) { event.preventDefault(); setKeybindHelp(true); return }
    if (event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (key === 'f') { event.preventDefault(); cyclePaneFocus(); return }
      if (key === 'm') { event.preventDefault(); setVimMode((mode) => mode === 'normal' ? 'insert' : 'normal'); return }
      if (key === 'w') { event.preventDefault(); setThemeMenuOpen(false); setFontMenuOpen(false); setBackupMenuOpen(false); setPaneContextMenu(null); setWorkspaceMenuOpen((value) => !value); return }
      if (key === 'h') { event.preventDefault(); setKeybindHelp(true); return }
      if (key === 'y') { event.preventDefault(); setWorkspaceMenuOpen(false); setThemeMenuOpen(false); setFontMenuOpen(false); setBackupMenuOpen(false); setPaneContextMenu(null); setSyncModalOpen((open) => !open); return }
      if (key === 'p') { event.preventDefault(); setWorkspaceMenuOpen(false); setFontMenuOpen(false); setBackupMenuOpen(false); setPaneContextMenu(null); setThemeMenuOpen((value) => !value); return }
      if (key === 'o') { event.preventDefault(); setWorkspaceMenuOpen(false); setThemeMenuOpen(false); setBackupMenuOpen(false); setPaneContextMenu(null); if (!fontMenuOpen) setCustomFontInput(fontPref.kind === 'custom' ? fontPref.name : ''); setFontMenuOpen(!fontMenuOpen); return }
      if (key === 'i') { event.preventDefault(); setWorkspaceMenuOpen(false); setThemeMenuOpen(false); setFontMenuOpen(false); setPaneContextMenu(null); setBackupMenuOpen((value) => !value); return }
      if (key === 'n') { event.preventDefault(); createNote(); return }
      if (key === 'a') { event.preventDefault(); setFolderFilter('All notes'); focusPaneKind('sidebar'); focusSidebarItem('All notes'); return }
      if (key === 't') { event.preventDefault(); setFolderFilter('Trash'); focusPaneKind('sidebar'); focusSidebarItem('Trash'); return }
      if (key === 'u') { event.preventDefault(); setShowHidden((value) => !value); return }
      if (key === 'd') { event.preventDefault(); addFolder(); return }
      if (key === 'r') { event.preventDefault(); setChangelogOpen((open) => !open); setMobileNav(false); return }
      if (key === 'v') {
        event.preventDefault()
        const activeLeaf = findLeaf(paneTree, activeEditorPaneId)
        const targetId = (activeLeaf?.kind === 'editor' ? activeLeaf.noteId : null) ?? selectedId
        const targetNote = notes.find((item) => item.id === targetId && item.deletedAt === undefined)
        if (targetNote) {
          const styles = activeEditorPaneId ? (editorHandlesRef.current.get(activeEditorPaneId)?.getTableStyles() ?? {}) : {}
          setPresentingState({
            deckTitle: targetNote.title || 'Untitled note',
            noteIds: [targetNote.id],
            tableStylesByNoteId: { [targetNote.id]: styles },
          })
        }
        return
      }
      if (key === 'l') { event.preventDefault(); setViewMode('list'); return }
      if (key === 'b') { event.preventDefault(); setViewMode('kanban'); return }
      if (key === 'c') {
        event.preventDefault()
        if (bulkSelecting) clearBulkSelection()
        else if (filteredNotes.length) setBulkState({ scope: folderFilter, active: true, ids: [] })
        return
      }
      if (key === 'e') {
        if (folderFilter === 'Trash' && filteredNotes.length) {
          event.preventDefault()
          emptyTrash()
        } else if (folderFilter !== 'Trash' && filteredNotes.length) {
          event.preventDefault()
          presentFilteredNotes()
        }
        return
      }
      if (key === 's' && activeEditorPaneId) {
        event.preventDefault()
        setFocusedPaneId(activeEditorPaneId)
        editorHandlesRef.current.get(activeEditorPaneId)?.focusStatus()
        return
      }
    }
    if (!event.shiftKey && key === 'i' && vimMode === 'normal') {
      event.preventDefault()
      setVimMode('insert')
      if (activeEditorPaneId) editorHandlesRef.current.get(activeEditorPaneId)?.focusBody()
      return
    }
    if (key === '/') { event.preventDefault(); searchInputRef.current?.focus(); return }
    if (key === 'n') { event.preventDefault(); createNote(); return }
    if (key === '|' || key === '\\') {
      event.preventDefault()
      handleSplitPane(activeFocusedPaneId, 'row', 'editor')
      return
    }
    if (!event.shiftKey && key === '-') {
      event.preventDefault()
      handleSplitPane(activeFocusedPaneId, 'column', 'editor')
      return
    }
    if (!event.shiftKey && key === 'z') {
      event.preventDefault()
      handleToggleZoom(activeFocusedPaneId)
      return
    }
    if (!event.shiftKey && key === 'q' && paneLeaves.length > 1) {
      event.preventDefault()
      handleClosePane(activeFocusedPaneId)
      return
    }
    if (!event.shiftKey && key === 'w') {
      event.preventDefault()
      openPaneContextMenuForPane(activeFocusedPaneId)
      return
    }
    if (key === '<') {
      event.preventDefault()
      handleMovePane(activeFocusedPaneId, 'left')
      return
    }
    if (key === '>') {
      event.preventDefault()
      handleMovePane(activeFocusedPaneId, 'right')
      return
    }
    if (key === '{') {
      event.preventDefault()
      handleMovePane(activeFocusedPaneId, 'up', 'left')
      return
    }
    if (key === '}') {
      event.preventDefault()
      handleMovePane(activeFocusedPaneId, 'down', 'right')
      return
    }
    if (paneFocus === 'sidebar') {
      const isFolderSelected = folderFilter !== 'All notes' && folderFilter !== 'Trash' && folders.includes(folderFilter)
      const hasChildren = isFolderSelected && folders.some((child) => child.startsWith(`${folderFilter}/`))
      const isExpanded = isFolderSelected && expandedFolders.includes(folderFilter)
      if (key === 'j' || key === 'ArrowDown' || key === 'k' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
        event.preventDefault()
        const folderItems = ['All notes', 'Trash', ...visibleFolders]
        const currentFolder = folderItems.indexOf(folderFilter)
        const nextFolder = key === 'Home'
          ? folderItems[0]
          : key === 'End'
            ? folderItems[folderItems.length - 1]
            : folderItems[Math.max(0, Math.min(folderItems.length - 1, (currentFolder < 0 ? 0 : currentFolder) + (key === 'j' || key === 'ArrowDown' ? 1 : -1)))]
        setFolderFilter(nextFolder)
        focusSidebarItem(nextFolder)
        return
      }
      if (key === ' ' && hasChildren) {
        event.preventDefault()
        toggleFolderExpanded(folderFilter)
        return
      }
      if (key === 'Enter') {
        event.preventDefault()
        if (hasChildren) toggleFolderExpanded(folderFilter)
        else focusPaneKind('list')
        return
      }
      if (key === 'm' && isFolderSelected) {
        event.preventDefault()
        setFolderMenuOpen(folderFilter)
        return
      }
      if (key === 'a') {
        event.preventDefault()
        addFolder()
        return
      }
      if (!event.shiftKey && key === 's' && isFolderSelected) {
        event.preventDefault()
        addFolder(folderFilter)
        return
      }
      if (key === 'r' && isFolderSelected) {
        event.preventDefault()
        renameFolder(folderFilter)
        return
      }
      if (key === 'v' && isFolderSelected) {
        event.preventDefault()
        toggleFolderHidden(folderFilter)
        return
      }
      if (key === '.') {
        event.preventDefault()
        setShowHidden((value) => !value)
        return
      }
      if (key === 'd') {
        event.preventDefault()
        if (isFolderSelected) deleteFolder(folderFilter)
        return
      }
      if (!event.shiftKey && (key === 'h' || key === 'ArrowLeft')) {
        event.preventDefault()
        if (hasChildren && isExpanded) {
          toggleFolderExpanded(folderFilter)
        } else if (isFolderSelected && folderFilter.includes('/')) {
          const parent = folderFilter.slice(0, folderFilter.lastIndexOf('/'))
          setFolderFilter(parent)
          focusSidebarItem(parent)
        } else if (!activeZoomedLeaf) {
          const nextLeaf = findNeighborPane(paneTree, activeFocusedPaneId, 'left')
          if (nextLeaf) focusPaneById(nextLeaf.id)
        }
        return
      }
      if (!event.shiftKey && (key === 'l' || key === 'ArrowRight')) {
        event.preventDefault()
        if (hasChildren && !isExpanded) {
          toggleFolderExpanded(folderFilter)
        } else if (!activeZoomedLeaf) {
          const nextLeaf = findNeighborPane(paneTree, activeFocusedPaneId, 'right')
          if (nextLeaf) focusPaneById(nextLeaf.id)
        }
        return
      }
    }
    if (key === 'j' || key === 'ArrowDown' || key === 'k' || key === 'ArrowUp') {
      event.preventDefault()
      if (paneFocus === 'editor') {
        if (!activeZoomedLeaf) {
          const nextLeaf = findNeighborPane(
            paneTree,
            activeFocusedPaneId,
            key === 'j' || key === 'ArrowDown' ? 'down' : 'up',
          )
          if (nextLeaf) focusPaneById(nextLeaf.id)
        }
        return
      }
      const direction = key === 'j' || key === 'ArrowDown' ? 1 : -1
      if (!filteredNotes.length) return
      const current = filteredNotes.findIndex((note) => note.id === selectedId)
      const next = filteredNotes[Math.max(0, Math.min(filteredNotes.length - 1, (current < 0 ? 0 : current) + direction))]
      assignNoteToEditor(next.id)
      window.setTimeout(() => document.querySelector<HTMLElement>(`[data-note-id="${CSS.escape(next.id)}"]`)?.focus(), 0)
      return
    }
    if ((key === 'Enter' || key === 'e') && selectedId) {
      event.preventDefault()
      assignNoteToEditor(selectedId, false)
      if (activeEditorPaneId) editorHandlesRef.current.get(activeEditorPaneId)?.focusBody()
      return
    }
    if (key === 'p' && selectedId) {
      event.preventDefault()
      assignNoteToEditor(selectedId, true)
      return
    }
    if (paneFocus === 'list' && (key === 'x' || key === ' ') && selectedId && filteredNoteIdSet.has(selectedId)) {
      event.preventDefault()
      toggleNoteSelected(selectedId)
      return
    }
    if (key === 'd') {
      event.preventDefault()
      if (activeSelectedIds.length > 0) {
        if (folderFilter === 'Trash') requestBulkPermanentDelete()
        else requestBulkTrash()
      } else if (selectedId) {
        if (folderFilter === 'Trash') permanentlyDelete(selectedId)
        else requestDeleteNote(selectedId)
      }
      return
    }
    if (key === '[' || (event.shiftKey && event.key === 'ArrowLeft')) {
      event.preventDefault()
      setPaneTree((current) => resizePane(current, activeFocusedPaneId, -PANE_RATIO_STEP))
      return
    }
    if (key === ']' || (event.shiftKey && event.key === 'ArrowRight')) {
      event.preventDefault()
      setPaneTree((current) => resizePane(current, activeFocusedPaneId, PANE_RATIO_STEP))
      return
    }
    if (key === '=') {
      event.preventDefault()
      handleResetLayout()
      return
    }
    if (key === 'h' || key === 'l' || key === 'ArrowLeft' || key === 'ArrowRight') {
      event.preventDefault()
      if (!activeZoomedLeaf) {
        const nextLeaf = findNeighborPane(
          paneTree,
          activeFocusedPaneId,
          key === 'h' || key === 'ArrowLeft' ? 'left' : 'right',
        )
        if (nextLeaf) focusPaneById(nextLeaf.id)
      }
      return
    }
  }
  useEffect(() => {
    const handleGlobalKey = (event: KeyboardEvent) => globalKeyHandlerRef.current(event)
    document.addEventListener('keydown', handleGlobalKey, true)
    return () => document.removeEventListener('keydown', handleGlobalKey, true)
  }, [])

  function focusPaneById(paneId: string, focusDom = true) {
    const leaf = findLeaf(paneTree, paneId)
    if (!leaf) return
    setFocusedPaneId(paneId)
    if (leaf.kind === 'editor') {
      setLastEditorPaneId(paneId)
      if (leaf.noteId) setSelectedId(leaf.noteId)
    }
    if (!focusDom) return
    window.setTimeout(() => {
      const paneElement = document.querySelector<HTMLElement>(`[data-pane-id="${CSS.escape(paneId)}"]`)
      const target = leaf.kind === 'sidebar'
        ? (folderFilter === 'All notes' || folderFilter === 'Trash'
            ? paneElement?.querySelector<HTMLElement>(`[data-nav-item="${folderFilter}"]`)
            : paneElement?.querySelector<HTMLElement>(`[data-folder-name="${CSS.escape(folderFilter)}"]`)) || paneElement?.querySelector<HTMLElement>('.nav-item')
        : leaf.kind === 'list'
          ? (selectedId ? paneElement?.querySelector<HTMLElement>(`[data-note-id="${CSS.escape(selectedId)}"]`) : null) || paneElement?.querySelector<HTMLElement>('.note-card')
          : paneElement
      ;(target || paneElement)?.focus()
      ;(target || paneElement)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }, 0)
  }

  function focusPaneKind(kind: PaneKind) {
    const target = findFirstLeafByKind(paneTree, kind)
    if (target) focusPaneById(target.id)
  }

  function cyclePaneFocus() {
    if (!paneLeaves.length) return
    const currentIndex = paneLeaves.findIndex((leaf) => leaf.id === activeFocusedPaneId)
    const nextLeaf = paneLeaves[(currentIndex + 1) % paneLeaves.length]
    if (nextLeaf) focusPaneById(nextLeaf.id)
  }

  function findNextUnopenedNoteId(excludePaneId?: string): string | undefined {
    const openIds = new Set(
      paneLeaves
        .filter((leaf) => leaf.kind === 'editor' && leaf.id !== excludePaneId && leaf.noteId)
        .map((leaf) => leaf.noteId as string),
    )
    const preferred = filteredNotes.find((note) => note.deletedAt === undefined && !openIds.has(note.id))
    if (preferred) return preferred.id
    return notes.find((note) => note.deletedAt === undefined && !openIds.has(note.id))?.id
  }

  function handleSplitPane(targetId: string, direction: SplitDirection, kind: PaneKind = 'editor') {
    const target = findLeaf(paneTree, targetId) ?? paneLeaves[0]
    if (!target) return
    const nextNoteId = kind === 'editor' ? findNextUnopenedNoteId() : undefined
    const newLeaf: PaneLeaf = {
      type: 'leaf',
      id: `pane-${crypto.randomUUID()}`,
      kind,
      noteId: nextNoteId,
    }
    setPaneTree((current) => splitPane(current, target.id, direction, newLeaf))
    setZoomedPaneId(null)
    setFocusedPaneId(newLeaf.id)
    if (kind === 'editor') {
      setLastEditorPaneId(newLeaf.id)
      if (nextNoteId) setSelectedId(nextNoteId)
    }
    setWorkspaceMenuOpen(false)
    setPaneContextMenu(null)
  }

  function handleClosePane(targetId: string) {
    if (paneLeaves.length <= 1) return
    const targetIndex = paneLeaves.findIndex((leaf) => leaf.id === targetId)
    const nextTree = closePane(paneTree, targetId)
    const remaining = listLeaves(nextTree)
    setPaneTree(nextTree)
    if (zoomedPaneId === targetId) setZoomedPaneId(null)
    if (activeFocusedPaneId === targetId && remaining.length) {
      const nextLeaf = remaining[Math.max(0, Math.min(remaining.length - 1, targetIndex - 1))]
      setFocusedPaneId(nextLeaf.id)
      if (nextLeaf.kind === 'editor') {
        setLastEditorPaneId(nextLeaf.id)
        if (nextLeaf.noteId) setSelectedId(nextLeaf.noteId)
      }
    }
    setWorkspaceMenuOpen(false)
    setPaneContextMenu(null)
  }

  function handleSwapPanes(idA: string, idB: string) {
    if (idA === idB) return
    setPaneTree((current) => swapPanes(current, idA, idB))
    setZoomedPaneId(null)
    setWorkspaceMenuOpen(false)
    setPaneContextMenu(null)
  }

  function handleMovePane(paneId: string, direction: PaneDirection, fallbackDirection?: PaneDirection) {
    let result = movePane(paneTree, paneId, direction)
    if (!result.moved && fallbackDirection) {
      result = movePane(paneTree, paneId, fallbackDirection)
    }
    if (!result.moved) return
    setPaneTree(result.tree)
    setZoomedPaneId(null)
    setFocusedPaneId(paneId)
    setWorkspaceMenuOpen(false)
    setPaneContextMenu(null)
  }

  function handleDropSwapPane(sourcePaneId: string, targetPaneId: string) {
    if (!sourcePaneId || !targetPaneId || sourcePaneId === targetPaneId) return
    setPaneTree((current) => swapPanesById(current, sourcePaneId, targetPaneId))
    setZoomedPaneId(null)
    setFocusedPaneId(sourcePaneId)
    setDraggedPaneId(null)
    setPaneDropTargetId(null)
    setWorkspaceMenuOpen(false)
    setPaneContextMenu(null)
  }

  function handleToggleZoom(targetId: string) {
    setZoomedPaneId((current) => current === targetId ? null : targetId)
    setFocusedPaneId(targetId)
    setWorkspaceMenuOpen(false)
    setPaneContextMenu(null)
  }

  function handleSwitchPaneKind(targetId: string, kind: PaneKind) {
    const nextNoteId = kind === 'editor' ? findNextUnopenedNoteId(targetId) : undefined
    setPaneTree((current) => setPaneKind(current, targetId, kind, nextNoteId))
    if (kind === 'editor') {
      setLastEditorPaneId(targetId)
      if (nextNoteId) setSelectedId(nextNoteId)
    }
    setFocusedPaneId(targetId)
    setPaneContextMenu(null)
  }

  function handleResetLayout() {
    const fallbackNoteId = selectedId || notes.find((note) => note.deletedAt === undefined)?.id || ''
    setPaneTree(createDefaultPaneTree(fallbackNoteId))
    setZoomedPaneId(null)
    setFocusedPaneId('pane-list')
    setLastEditorPaneId('pane-editor')
    setWorkspaceMenuOpen(false)
    setPaneContextMenu(null)
  }

  function openPaneContextMenuForPane(paneId: string) {
    setWorkspaceMenuOpen(false)
    setThemeMenuOpen(false)
    setFontMenuOpen(false)
    setBackupMenuOpen(false)
    setFolderMenuOpen(null)
    const paneElement = document.querySelector<HTMLElement>(`[data-pane-id="${CSS.escape(paneId)}"]`)
    const rect = paneElement?.getBoundingClientRect()
    const hasRect = Boolean(rect && (rect.width > 0 || rect.height > 0))
    const rawRight = hasRect && rect ? Math.round(window.innerWidth - rect.right + 14) : 14
    const rawBottom = hasRect && rect ? Math.round(window.innerHeight - rect.bottom + 14) : 14
    const right = Math.max(12, Math.min(rawRight, Math.max(12, window.innerWidth - 220)))
    const bottom = Math.max(12, Math.min(rawBottom, Math.max(12, window.innerHeight - 260)))
    setPaneContextMenu({ paneId, anchor: 'bottom-right', right, bottom })
  }

  function handlePaneContextMenu(event: ReactMouseEvent<HTMLElement>, paneId: string) {
    if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable="true"]')) return
    event.preventDefault()
    event.stopPropagation()
    setWorkspaceMenuOpen(false)
    setThemeMenuOpen(false)
    setFontMenuOpen(false)
    setBackupMenuOpen(false)
    setFolderMenuOpen(null)
    const x = Math.max(8, Math.min(event.clientX, window.innerWidth - 220))
    const y = Math.max(8, Math.min(event.clientY, window.innerHeight - 250))
    setPaneContextMenu({ paneId, anchor: 'top-left', x, y })
  }

  function startSplitResize(splitId: string, direction: SplitDirection, initialRatio: number, event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault()
    const splitElement = event.currentTarget.parentElement
    if (!splitElement) return
    const rect = splitElement.getBoundingClientRect()
    const totalSize = direction === 'row' ? rect.width : rect.height
    if (totalSize <= 0) return
    const startPos = direction === 'row' ? event.clientX : event.clientY
    const onMove = (moveEvent: PointerEvent) => {
      const currentPos = direction === 'row' ? moveEvent.clientX : moveEvent.clientY
      const nextRatio = initialRatio + (currentPos - startPos) / totalSize
      setPaneTree((current) => resizeSplit(current, splitId, nextRatio))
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

  function assignNoteToEditor(noteId: string, preview?: boolean, targetPaneId?: string) {
    setSelectedId(noteId)
    const existingPane = paneLeaves.find((leaf) => leaf.kind === 'editor' && leaf.noteId === noteId)
    if (existingPane && (!targetPaneId || existingPane.id === targetPaneId)) {
      setFocusedPaneId(existingPane.id)
      setLastEditorPaneId(existingPane.id)
      if (preview !== undefined) editorHandlesRef.current.get(existingPane.id)?.setPreview(preview)
      return
    }
    const destinationPaneId = targetPaneId || activeEditorPaneId
    if (destinationPaneId) {
      setPaneTree((current) => setPaneNote(current, destinationPaneId, noteId))
      setLastEditorPaneId(destinationPaneId)
      if (targetPaneId) setFocusedPaneId(destinationPaneId)
      if (preview !== undefined) editorHandlesRef.current.get(destinationPaneId)?.setPreview(preview)
      return
    }
    const target = findLeaf(paneTree, activeFocusedPaneId) ?? paneLeaves[0]
    if (!target) return
    const newLeaf: PaneLeaf = { type: 'leaf', id: `pane-${crypto.randomUUID()}`, kind: 'editor', noteId }
    setPaneTree((current) => splitPane(current, target.id, 'row', newLeaf))
    setZoomedPaneId(null)
    setLastEditorPaneId(newLeaf.id)
    if (preview !== undefined) {
      window.setTimeout(() => editorHandlesRef.current.get(newLeaf.id)?.setPreview(preview), 0)
    }
  }

  function replaceDeletedNotesInEditors(deletedIds: Set<string>, replacementId: string) {
    setPaneTree((current) => {
      const leaves = listLeaves(current)
      const openIds = new Set(
        leaves
          .filter((leaf) => leaf.kind === 'editor' && leaf.noteId && !deletedIds.has(leaf.noteId))
          .map((leaf) => leaf.noteId as string),
      )
      let next = current
      for (const leaf of leaves) {
        if (leaf.kind === 'editor' && leaf.noteId && deletedIds.has(leaf.noteId)) {
          const nextId = replacementId && !openIds.has(replacementId) ? replacementId : undefined
          if (nextId) openIds.add(nextId)
          next = setPaneNote(next, leaf.id, nextId)
        }
      }
      return next
    })
  }

  function updateNoteById(noteId: string, patch: Partial<Note>) {
    setNotes((all) => all.map((note) => note.id === noteId ? { ...note, ...patch, updatedAt: Date.now() } : note))
  }

  function createNote(targetFolder?: string, targetPaneId?: string): string {
    const id = crypto.randomUUID()
    const note: Note = { id, title: 'Untitled note', body: '', folder: targetFolder ?? (folderFilter === 'All notes' || folderFilter === 'Trash' ? '' : folderFilter), tags: [], status: 'active', createdAt: Date.now(), updatedAt: Date.now(), order: Date.now() }
    setNotes((all) => [note, ...all])
    assignNoteToEditor(id, false, targetPaneId)
    setMobileNav(false)
    return id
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

  function toggleNotePinned(noteId: string) {
    setNotes((all) => all.map((note) => {
      if (note.id !== noteId) return note
      const next: Note = { ...note, updatedAt: Math.max(Date.now(), note.updatedAt + 1) }
      if (note.pinned) delete next.pinned
      else next.pinned = true
      return next
    }))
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
      const target = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY)?.closest<HTMLElement>('[data-kanban-note-id], [data-note-id], [data-folder-name], [data-status]')
      if (!target) { drop = null; setNoteDropTarget(null); setKanbanDropTarget(null); setFolderDropTarget(null); return }
      if (target.dataset.kanbanNoteId && target.dataset.kanbanStatus) {
        const status = target.dataset.kanbanStatus as NoteStatus
        if (target.dataset.kanbanNoteId === noteId) {
          drop = { type: 'status', status }
          setKanbanDropTarget({ status })
        } else {
          const rect = target.getBoundingClientRect()
          const position: 'before' | 'after' = moveEvent.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
          drop = { type: 'status', status, id: target.dataset.kanbanNoteId, position }
          setKanbanDropTarget({ status, noteId: target.dataset.kanbanNoteId, position })
        }
      } else if (target.dataset.noteId && target.dataset.noteId !== noteId) {
        const rect = target.getBoundingClientRect()
        drop = { type: 'note', id: target.dataset.noteId, position: moveEvent.clientY < rect.top + rect.height / 2 ? 'before' : 'after' }
        setNoteDropTarget({ id: target.dataset.noteId, position: drop.position ?? 'before' })
        setKanbanDropTarget(null)
      } else if (target.dataset.folderName) {
        drop = { type: 'folder', name: target.dataset.folderName }
        setFolderDropTarget({ name: target.dataset.folderName, position: 'after' })
        setKanbanDropTarget(null)
      } else if (target.dataset.status) {
        const status = target.dataset.status as NoteStatus
        drop = { type: 'status', status }
        setKanbanDropTarget({ status })
      }
    }
    const onUp = () => {
      if (drop?.type === 'note' && drop.id) reorderNoteById(noteId, drop.id, drop.position ?? 'before')
      if (drop?.type === 'folder' && drop.name) moveNoteToFolder(noteId, drop.name)
      if (drop?.type === 'status' && drop.status) dropNoteOnKanban(noteId, drop.status, drop.id, drop.position)
      setDraggedNoteId(null)
      setNoteDropTarget(null)
      setKanbanDropTarget(null)
      setFolderDropTarget(null)
      document.body.classList.remove('is-touch-dragging')
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  function dropNoteOnKanban(sourceId: string, status: NoteStatus, targetId?: string, position: 'before' | 'after' = 'before') {
    setNotes((all) => {
      const from = all.findIndex((note) => note.id === sourceId)
      if (from < 0) return all
      const updatedSource: Note = { ...all[from], status, updatedAt: Date.now() }
      if (!targetId || targetId === sourceId) {
        return all.map((note) => note.id === sourceId ? updatedSource : note)
      }
      const withoutSource = all.filter((note) => note.id !== sourceId)
      const targetIndex = withoutSource.findIndex((note) => note.id === targetId)
      if (targetIndex < 0) {
        return all.map((note) => note.id === sourceId ? updatedSource : note)
      }
      const insertAt = Math.max(0, targetIndex + (position === 'after' ? 1 : 0))
      const next = [...withoutSource.slice(0, insertAt), updatedSource, ...withoutSource.slice(insertAt)]
      return next.map((note, index) => ({ ...note, order: next.length - index }))
    })
    setDraggedNoteId(null)
    setKanbanDropTarget(null)
  }

  function moveNoteToFolder(noteId: string, folder: string) {
    setNotes((all) => {
      const target = all.find((note) => note.id === noteId)
      if (!target) return all
      const uniqueTitle = makeUniqueNoteTitle(all, target.title, folder, noteId)
      return all.map((note) =>
        note.id === noteId
          ? { ...note, folder, title: uniqueTitle, updatedAt: Date.now(), order: Date.now() }
          : note,
      )
    })
    setDraggedNoteId(null)
    setNoteDropTarget(null)
  }

  function reorderNoteById(
    sourceId: string,
    targetId: string,
    position: 'before' | 'after' = 'before',
    pinnedOverride?: boolean,
  ) {
    if (sourceId === targetId) return
    setNotes((all) => {
      const sorted = [...all].sort((a, b) => (b.order ?? b.updatedAt) - (a.order ?? a.updatedAt))
      const from = sorted.findIndex((note) => note.id === sourceId)
      const to = sorted.findIndex((note) => note.id === targetId)
      if (from < 0 || to < 0) return all
      const [rawMoved] = sorted.splice(from, 1)
      const moved = pinnedOverride !== undefined
        ? { ...rawMoved, pinned: pinnedOverride }
        : rawMoved
      const targetIndex = sorted.findIndex((note) => note.id === targetId)
      sorted.splice(Math.max(0, targetIndex + (position === 'after' ? 1 : 0)), 0, moved)
      return sorted.map((note, index) => ({ ...note, order: sorted.length - index }))
    })
    setDraggedNoteId(null)
    setNoteDropTarget(null)
  }

  function reorderNote(targetId: string, position: 'before' | 'after' = 'before') {
    if (draggedNoteId) reorderNoteById(draggedNoteId, targetId, position)
  }

  function reorderFolderByName(sourceFolder: string, targetFolder: string, position: 'before' | 'after' = 'before') {
    if (!sourceFolder || sourceFolder === targetFolder) return
    setFolders((all) => reorderFolderTree(all, sourceFolder, targetFolder, position))
    setDraggedFolder(null)
    setFolderDropTarget(null)
  }

  function moveFolderToParent(sourceFolder: string, targetParent: string) {
    const result = moveFolderTree(folders, notes, hiddenFolders, sourceFolder, targetParent)
    if (!result.ok) return
    setFolders(result.folders)
    setNotes(result.notes)
    setHiddenFolders(result.hiddenFolders)
    setExpandedFolders((current) => [
      ...new Set([
        ...current.map((item) =>
          isFolderOrDescendant(item, sourceFolder)
            ? `${result.destination}${item.slice(sourceFolder.length)}`
            : item,
        ),
        ...(targetParent ? [targetParent] : []),
        result.destination,
      ]),
    ])
    if (isFolderOrDescendant(folderFilter, sourceFolder)) {
      setFolderFilter(`${result.destination}${folderFilter.slice(sourceFolder.length)}`)
    }
  }

  function reorderFolder(targetFolder: string, position: 'before' | 'after' = 'before') {
    if (!draggedFolder || draggedFolder === targetFolder) return
    reorderFolderByName(draggedFolder, targetFolder, position)
  }

  function requestDeleteNote(noteId: string) {
    const note = notes.find((item) => item.id === noteId)
    if (!note) return
    setConfirmation({
      title: 'Move note to Trash?',
      message: `“${note.title || 'Untitled note'}” can be restored from Trash until permanently deleted.`,
      confirmLabel: 'Move to Trash',
      onConfirm: () => {
        const replacementId = notes.find((item) => item.id !== noteId && item.deletedAt === undefined)?.id ?? ''
        const now = Date.now()
        setNotes((all) => moveNoteToTrash(all, noteId, now).map((item) => item.id === noteId ? { ...item, updatedAt: Math.max(now, item.updatedAt + 1) } : item))
        if (selectedId === noteId) setSelectedId(replacementId)
        replaceDeletedNotesInEditors(new Set([noteId]), replacementId)
      },
    })
  }

  function restoreFromTrash(noteId: string) {
    const note = notes.find((item) => item.id === noteId)
    if (!note) return
    const missingFolder = Boolean(note.folder && !folders.includes(note.folder))
    const now = Date.now()
    setNotes((all) => {
      const restored = restoreNote(all, noteId, folders)
      const target = restored.find((item) => item.id === noteId)
      const uniqueTitle = target ? makeUniqueNoteTitle(restored, target.title, target.folder, noteId) : undefined
      return restored.map((item) =>
        item.id === noteId
          ? { ...item, ...(uniqueTitle !== undefined ? { title: uniqueTitle } : {}), updatedAt: Math.max(now, item.updatedAt + 1) }
          : item,
      )
    })
    if (missingFolder) alert('Original folder no longer exists. Note restored to All notes.')
    if (selectedId === noteId) setFolderFilter('All notes')
  }

  function syncPrunedImages(nextNotes: Note[]) {
    const referenced = collectReferencedImageIds(nextNotes)
    setImages((current) => {
      const next: Record<string, StoredImage> = {}
      for (const [id, img] of Object.entries(current)) {
        if (referenced.has(id)) next[id] = img
      }
      return next
    })
    void pruneUnusedImages(referenced)
  }

  async function handleAddImages(files: File[]): Promise<{ added: StoredImage[]; errors: string[] }> {
    const added: StoredImage[] = []
    const errors: string[] = []
    for (const file of files) {
      try {
        const stored = await fileToStoredImage(file)
        added.push(stored)
      } catch (error) {
        errors.push(error instanceof Error ? error.message : 'Could not add image.')
      }
    }
    if (added.length) {
      await putImages(added)
      setImages((current) => {
        const next = { ...current }
        for (const img of added) next[img.id] = img
        return next
      })
    }
    return { added, errors }
  }

  async function handleSaveSketch(payload: SketchSavePayload) {
    if (!sketchTarget) return
    const targetNoteId = sketchTarget.noteId
    const insertAt = sketchTarget.insertAt
    const existing = payload.editingImageId ? images[payload.editingImageId] : undefined
    const id = existing?.id ?? `sketch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    const safeName = `${safeFileSegment(payload.name || 'sketch')}.png`
    let byteLength = payload.dataUrl.length
    try {
      const decoded = dataUrlToBytes(payload.dataUrl)
      if (decoded) byteLength = decoded.byteLength
    } catch {
      // Fallback to string length if data URL bytes fail.
    }
    const stored: StoredImage = {
      id,
      name: safeName,
      mimeType: 'image/png',
      dataUrl: payload.dataUrl,
      size: Math.max(1, byteLength),
      createdAt: existing?.createdAt ?? Date.now(),
      sketch: payload.sketch,
    }
    await putImages([stored])
    setImages((current) => ({ ...current, [stored.id]: stored }))
    setNotes((all) =>
      all.map((item) => {
        if (item.id !== targetNoteId) return item
        if (existing) {
          return { ...item, updatedAt: Date.now() }
        }
        const snippet = formatImageMarkdown(payload.name || 'sketch', stored.id)
        const start = insertAt ? insertAt.start : item.body.length
        const end = insertAt ? insertAt.end : item.body.length
        const { body } = insertImageMarkdown(item.body, start, end, snippet)
        return { ...item, body, updatedAt: Date.now() }
      }),
    )
    setSketchTarget(null)
  }

  async function handleInsertScan(payload: { markdown: string; photoDataUrl?: string }) {
    if (!scanTarget) return
    const targetNoteId = scanTarget.noteId
    const insertAt = scanTarget.insertAt
    let finalSnippet = payload.markdown.trim()

    if (payload.photoDataUrl) {
      const id = `scan-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
      const safeName = `${safeFileSegment('scan')}.jpg`
      let byteLength = payload.photoDataUrl.length
      try {
        const decoded = dataUrlToBytes(payload.photoDataUrl)
        if (decoded) byteLength = decoded.byteLength
      } catch {
        // Fallback to string length.
      }
      const stored: StoredImage = {
        id,
        name: safeName,
        mimeType: 'image/jpeg',
        dataUrl: payload.photoDataUrl,
        size: Math.max(1, byteLength),
        createdAt: Date.now(),
      }
      await putImages([stored])
      setImages((current) => ({ ...current, [stored.id]: stored }))
      finalSnippet = `${finalSnippet}\n\n${formatImageMarkdown('scan', stored.id)}`
    }

    setNotes((all) =>
      all.map((item) => {
        if (item.id !== targetNoteId) return item
        const start = insertAt ? insertAt.start : item.body.length
        const end = insertAt ? insertAt.end : item.body.length
        const { body } = insertImageMarkdown(item.body, start, end, finalSnippet)
        return { ...item, body, updatedAt: Date.now() }
      }),
    )
    setScanTarget(null)
  }

  function handleRemoveImageFromNote(noteId: string, ref: MarkdownImageRef) {
    const target = notes.find((note) => note.id === noteId)
    if (!target) return
    const nextBody = removeImageRef(target.body, ref)
    const nextNotes = notes.map((note) => (note.id === noteId ? { ...note, body: nextBody, updatedAt: Date.now() } : note))
    setNotes(nextNotes)
    syncPrunedImages(nextNotes)
  }

  function permanentlyDelete(noteId: string) {
    const note = notes.find((item) => item.id === noteId)
    if (!note || note.deletedAt === undefined) return
    setConfirmation({
      title: 'Delete permanently?',
      message: `“${note.title || 'Untitled note'}” will be permanently deleted and cannot be restored.`,
      confirmLabel: 'Delete permanently',
      onConfirm: () => {
        pendingDeletedIdsRef.current.add(noteId)
        const nextNotes = permanentlyDeleteNote(notes, noteId)
        setNotes(nextNotes)
        syncPrunedImages(nextNotes)
        if (selectedId === noteId) setSelectedId('')
        replaceDeletedNotesInEditors(new Set([noteId]), '')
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
        const trashedIds = new Set(notes.filter((note) => note.deletedAt !== undefined).map((note) => note.id))
        for (const id of trashedIds) pendingDeletedIdsRef.current.add(id)
        const nextNotes = notes.filter((note) => note.deletedAt === undefined)
        setNotes(nextNotes)
        syncPrunedImages(nextNotes)
        if (selected?.deletedAt !== undefined) setSelectedId('')
        replaceDeletedNotesInEditors(trashedIds, '')
      },
    })
  }

  function toggleNoteSelected(noteId: string) {
    setBulkState((current) => {
      const ids = current.scope === folderFilter ? current.ids : []
      const nextIds = ids.includes(noteId) ? ids.filter((id) => id !== noteId) : [...ids, noteId]
      return { scope: folderFilter, active: true, ids: nextIds }
    })
  }

  function toggleSelectAllFiltered() {
    setBulkState({
      scope: folderFilter,
      active: true,
      ids: allFilteredSelected ? [] : filteredNotes.map((note) => note.id),
    })
  }

  function clearBulkSelection() {
    setBulkState({ scope: folderFilter, active: false, ids: [] })
  }

  function requestBulkTrash() {
    const ids = [...activeSelectedIds]
    if (!ids.length) return
    const count = ids.length
    setConfirmation({
      title: `Move ${count} note${count === 1 ? '' : 's'} to Trash?`,
      message: `${count} selected note${count === 1 ? '' : 's'} can be restored from Trash until permanently deleted.`,
      confirmLabel: 'Move to Trash',
      onConfirm: () => {
        const idSet = new Set(ids)
        const replacementId = notes.find((item) => !idSet.has(item.id) && item.deletedAt === undefined)?.id ?? ''
        const now = Date.now()
        setNotes((all) => moveNotesToTrash(all, ids, now).map((item) => idSet.has(item.id) ? { ...item, updatedAt: Math.max(now, item.updatedAt + 1) } : item))
        if (idSet.has(selectedId)) setSelectedId(replacementId)
        replaceDeletedNotesInEditors(idSet, replacementId)
        clearBulkSelection()
      },
    })
  }

  function requestBulkPermanentDelete() {
    const ids = [...activeSelectedIds]
    if (!ids.length) return
    const count = ids.length
    setConfirmation({
      title: `Delete ${count} note${count === 1 ? '' : 's'} permanently?`,
      message: `${count} selected note${count === 1 ? '' : 's'} will be permanently deleted and cannot be restored.`,
      confirmLabel: 'Delete permanently',
      onConfirm: () => {
        const idSet = new Set(ids)
        for (const id of ids) pendingDeletedIdsRef.current.add(id)
        const nextNotes = permanentlyDeleteNotes(notes, ids)
        setNotes(nextNotes)
        syncPrunedImages(nextNotes)
        if (idSet.has(selectedId)) setSelectedId('')
        replaceDeletedNotesInEditors(idSet, '')
        clearBulkSelection()
      },
    })
  }

  function bulkRestoreFromTrash() {
    const ids = [...activeSelectedIds]
    if (!ids.length) return
    const idSet = new Set(ids)
    const missingFolders = notes.some((note) => idSet.has(note.id) && Boolean(note.folder) && !folders.includes(note.folder))
    const now = Date.now()
    setNotes((all) => {
      const restored = restoreNotes(all, ids, folders)
      const settled = restored.filter((item) => !idSet.has(item.id))
      return restored.map((item) => {
        if (!idSet.has(item.id)) return item
        const uniqueTitle = makeUniqueNoteTitle(settled, item.title, item.folder, item.id)
        const updated = { ...item, title: uniqueTitle, updatedAt: Math.max(now, item.updatedAt + 1) }
        settled.push(updated)
        return updated
      })
    })
    if (missingFolders) alert('Some original folders no longer exist. Those notes were restored to All notes.')
    clearBulkSelection()
  }

  function openNote(noteId: string, preview = false) {
    ;(document.activeElement as HTMLElement | null)?.blur()
    setVimMode('normal')
    assignNoteToEditor(noteId, preview)
    setMobileNav(false)
  }

  function addFolder(parent: string | null = null) {
    setNewFolderParent(parent)
    setNewFolderValue('')
    setNewFolderOpen(true)
  }

  const newFolderError = useMemo(() => {
    const cleanName = newFolderValue.split('/').map((part) => part.trim()).filter(Boolean).join('/')
    if (!cleanName) return null
    const rawFull = newFolderParent ? `${newFolderParent}/${cleanName}` : cleanName
    const chain = expandFolderAncestors(rawFull)
    const fullName = chain[chain.length - 1]
    if (!fullName) return null
    const dup = findDuplicateFolder(folders, fullName)
    return dup ? `Folder “${dup.split('/').pop() || dup}” already exists here.` : null
  }, [folders, newFolderParent, newFolderValue])

  const renameFolderError = useMemo(() => {
    if (!renameTarget) return null
    const name = renameValue.trim()
    if (!name) return null
    if (name.includes('/')) return 'Folder name cannot contain “/”.'
    const parent = renameTarget.includes('/') ? renameTarget.slice(0, renameTarget.lastIndexOf('/')) : ''
    const destination = parent ? `${parent}/${name}` : name
    if (destination === renameTarget) return null
    const dup = findDuplicateFolder(folders, destination, renameTarget)
    if (dup) return `Folder “${dup.split('/').pop() || dup}” already exists here.`
    const check = renameFolderTree(folders, notes, renameTarget, name)
    if (!check.ok) return `Folder “${name}” conflicts with an existing folder.`
    return null
  }, [folders, notes, renameTarget, renameValue])

  function submitNewFolder() {
    const cleanName = newFolderValue.split('/').map((part) => part.trim()).filter(Boolean).join('/')
    const rawFull = newFolderParent ? `${newFolderParent}/${cleanName}` : cleanName
    const chain = expandFolderAncestors(rawFull)
    const fullName = chain[chain.length - 1]
    if (!cleanName || !fullName || findDuplicateFolder(folders, fullName)) return
    for (const folder of chain) pendingDeletedFoldersRef.current.delete(folder)
    setFolders((all) => normalizeFolderTree([...all, ...chain]))
    const ancestors = chain.slice(0, -1)
    if (ancestors.length) {
      setExpandedFolders((all) => [...new Set([...all, ...ancestors])])
    }
    setFolderFilter(fullName)
    setNewFolderOpen(false)
    setNewFolderParent(null)
    setNewFolderValue('')
  }

  function renameFolder(folder: string) {
    setRenameTarget(folder)
    setRenameValue(folder.split('/').pop() || folder)
  }

  function submitRename() {
    const name = renameValue.trim()
    if (!renameTarget || !name || name.includes('/') || renameFolderError) return
    const parent = renameTarget.includes('/') ? renameTarget.slice(0, renameTarget.lastIndexOf('/')) : ''
    const destination = parent ? `${parent}/${name}` : name
    if (destination === renameTarget) { setRenameTarget(null); return }
    const result = renameFolderTree(folders, notes, renameTarget, name)
    if (!result.ok) return
    const remap = (path: string) => isFolderOrDescendant(path, renameTarget) ? `${destination}${path.slice(renameTarget.length)}` : path
    const now = Date.now()
    for (const oldPath of result.subtree) pendingDeletedFoldersRef.current.add(oldPath)
    for (const oldPath of result.subtree) pendingDeletedFoldersRef.current.delete(remap(oldPath))
    setFolders(result.folders)
    setNotes(result.notes.map((item, idx) => item.folder !== notes[idx]?.folder ? { ...item, updatedAt: Math.max(now, item.updatedAt + 1) } : item))
    setHiddenFolders((all) => all.map(remap))
    setExpandedFolders((all) => [...new Set(all.map(remap))])
    if (isFolderOrDescendant(folderFilter, renameTarget)) setFolderFilter(remap(folderFilter))
    setRenameTarget(null)
    setRenameValue('')
  }

  function deleteFolder(folder: string) {
    const subtree = folders.filter((item) => isFolderOrDescendant(item, folder))
    const noteCount = notes.filter((note) => isFolderOrDescendant(note.folder, folder)).length
    setConfirmation({
      title: 'Delete folder subtree?',
      message: `Delete ${subtree.length} folder${subtree.length === 1 ? '' : 's'} under “${folder}”? ${noteCount} note${noteCount === 1 ? '' : 's'} will stay in All notes.`,
      confirmLabel: 'Delete folders',
      onConfirm: () => {
        const result = deleteFolderTree(folders, notes, folder)
        const now = Date.now()
        for (const deletedPath of result.subtree) pendingDeletedFoldersRef.current.add(deletedPath)
        setFolders(result.folders)
        setNotes(result.notes.map((item, idx) => item.folder !== notes[idx]?.folder ? { ...item, updatedAt: Math.max(now, item.updatedAt + 1) } : item))
        setHiddenFolders((all) => all.filter((item) => !isFolderOrDescendant(item, folder)))
        setExpandedFolders((all) => all.filter((item) => !isFolderOrDescendant(item, folder)))
        if (isFolderOrDescendant(folderFilter, folder)) setFolderFilter('All notes')
      },
    })
  }

  function exportWorkspaceArchive(filenamePrefix = 'terminote-workspace') {
    const data = buildWorkspaceZip({
      notes,
      folders,
      hiddenFolders,
      images,
      preferences: { theme, font: fontPref, radiusPx },
    })
    saveDownloadedFile(`${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.zip`, data, 'application/zip')
  }

  function exportFolderArchive(folder: string) {
    const data = buildWorkspaceZip({
      notes,
      folders,
      hiddenFolders,
      images,
      scopeFolder: folder,
    })
    const safeName = safeFileSegment(folder.split('/').pop() || folder).toLowerCase()
    saveDownloadedFile(`terminote-folder-${safeName}-${new Date().toISOString().slice(0, 10)}.zip`, data, 'application/zip')
  }

  function downloadTextFile(filename: string, content: string, type: string) {
    saveDownloadedFile(filename, content, type)
  }

  function exportMarkdownNote(note: Note) {
    const selfContained: Note = {
      ...note,
      body: rewriteImagesForInlineMarkdown(note.body, images),
    }
    downloadTextFile(`${safeFileSegment(note.title || 'Untitled note')}.md`, noteToMarkdown(selfContained), 'text/markdown;charset=utf-8')
  }

  async function handleUnifiedImportFiles(event: ChangeEvent<HTMLInputElement>) {
    const selectedFiles = [...(event.target.files ?? [])]
    event.target.value = ''
    if (!selectedFiles.length) return
    const defaultFolder = folders.includes(folderFilter) ? folderFilter : ''
    try {
      const inputs = await Promise.all(
        selectedFiles.map(async (file) => ({
          name: file.name,
          relativePath: file.webkitRelativePath || undefined,
          bytes: new Uint8Array(await file.arrayBuffer()),
        })),
      )
      const payload = parseImportInputs(inputs, { defaultFolder })
      setPendingImport(payload)
    } catch (error) {
      alert(`Could not import data: ${error instanceof Error ? error.message : 'Invalid file.'}`)
    }
  }

  function confirmPendingImport({ mode, applyPreferences }: ImportConfirmOptions) {
    if (!pendingImport) return
    const payload = pendingImport
    const incomingImages = Object.values(payload.images)

    if (mode === 'replace') {
      exportWorkspaceArchive('terminote-safety-backup')
      const nextFolders = normalizeFolderTree(payload.folders)
      setNotes(payload.notes)
      setFolders(nextFolders)
      setHiddenFolders(payload.hiddenFolders)
      setExpandedFolders(nextFolders)
      void putImages(incomingImages).then(() => {
        setImages(payload.images)
        syncPrunedImages(payload.notes)
      })
      const firstActive = payload.notes.find((item) => item.deletedAt === undefined)
      if (firstActive) assignNoteToEditor(firstActive.id)
      else setSelectedId('')
      if (folderFilter !== 'All notes' && folderFilter !== 'Trash' && !nextFolders.includes(folderFilter)) {
        setFolderFilter('All notes')
      }
    } else {
      let nextNotes: Note[]
      let firstImportedActive: Note | undefined
      if (payload.preserveNoteIds) {
        nextNotes = mergeNotes(notes, payload.notes)
        const existingIds = new Set(notes.map((item) => item.id))
        firstImportedActive = payload.notes.find((item) => item.deletedAt === undefined && !existingIds.has(item.id))
          ?? payload.notes.find((item) => item.deletedAt === undefined)
      } else {
        const ids = new Set(notes.map((item) => item.id))
        const unique = payload.notes.map((item) => {
          const id = ids.has(item.id) ? crypto.randomUUID() : item.id
          ids.add(id)
          return id === item.id ? item : { ...item, id }
        })
        nextNotes = [...unique, ...notes]
        firstImportedActive = unique.find((item) => item.deletedAt === undefined)
      }
      const nextFolders = normalizeFolderTree([
        ...folders,
        ...payload.folders.flatMap((folder) => expandFolderAncestors(folder)),
      ])
      setNotes(nextNotes)
      setFolders(nextFolders)
      setExpandedFolders((current) => [...new Set([...current, ...payload.folders])])
      if (payload.hiddenFolders.length) {
        setHiddenFolders((current) => [...new Set([...current, ...payload.hiddenFolders])])
      }
      if (incomingImages.length) {
        void putImages(incomingImages)
        setImages((current) => ({ ...current, ...payload.images }))
      }
      if (firstImportedActive) {
        assignNoteToEditor(firstImportedActive.id)
        setFolderFilter(firstImportedActive.folder || 'All notes')
      } else if (payload.folders.length) {
        setFolderFilter(payload.folders[0])
      }
    }

    if (applyPreferences && payload.preferences) {
      if (payload.preferences.theme) {
        const matchedTheme = themes.find((item) => item.value === payload.preferences?.theme)
        if (matchedTheme) setTheme(matchedTheme.value)
      }
      if (payload.preferences.font) {
        setFontPref(payload.preferences.font)
        setCustomFontInput(payload.preferences.font.kind === 'custom' ? payload.preferences.font.name : '')
      }
      if (typeof payload.preferences.radiusPx === 'number') {
        setRadiusPx(payload.preferences.radiusPx)
        setCustomRadiusInput(String(payload.preferences.radiusPx))
      }
    }

    setPendingImport(null)
  }

  const nextSwapLeaf = paneLeaves.length > 1
    ? paneLeaves[(paneLeaves.findIndex((leaf) => leaf.id === activeFocusedPaneId) + 1) % paneLeaves.length]
    : null

  type WorkspaceMenuItem = {
    key: string
    label: string
    ariaLabel: string
    danger?: boolean
    disabled?: boolean
    onSelect: () => void
  }

  const workspaceMenuItems: WorkspaceMenuItem[] = [
    { key: 'split-right', label: '[split right]', ariaLabel: 'Split right', onSelect: () => handleSplitPane(activeFocusedPaneId, 'row', 'editor') },
    { key: 'split-down', label: '[split down]', ariaLabel: 'Split down', onSelect: () => handleSplitPane(activeFocusedPaneId, 'column', 'editor') },
    { key: 'zoom', label: activeZoomedLeaf?.id === activeFocusedPaneId ? '[unzoom pane]' : '[zoom pane]', ariaLabel: activeZoomedLeaf?.id === activeFocusedPaneId ? 'Unzoom pane' : 'Zoom pane', onSelect: () => handleToggleZoom(activeFocusedPaneId) },
    { key: 'move-left', label: '[move pane left]', ariaLabel: 'Move pane left', disabled: !findNeighborPane(paneTree, activeFocusedPaneId, 'left'), onSelect: () => handleMovePane(activeFocusedPaneId, 'left') },
    { key: 'move-right', label: '[move pane right]', ariaLabel: 'Move pane right', disabled: !findNeighborPane(paneTree, activeFocusedPaneId, 'right'), onSelect: () => handleMovePane(activeFocusedPaneId, 'right') },
    { key: 'swap', label: '[swap pane]', ariaLabel: 'Swap pane', disabled: !nextSwapLeaf, onSelect: () => { if (nextSwapLeaf) handleSwapPanes(activeFocusedPaneId, nextSwapLeaf.id) } },
    { key: 'close', label: '[close pane]', ariaLabel: 'Close pane', danger: true, disabled: paneLeaves.length <= 1, onSelect: () => handleClosePane(activeFocusedPaneId) },
    ...(!hasSidebarPane ? [{ key: 'open-folders', label: '[open folders]', ariaLabel: 'Open folders pane', onSelect: () => handleSplitPane(activeFocusedPaneId, 'row', 'sidebar') }] : []),
    ...(!hasListPane ? [{ key: 'open-notes', label: '[open notes]', ariaLabel: 'Open notes pane', onSelect: () => handleSplitPane(activeFocusedPaneId, 'row', 'list') }] : []),
    { key: 'reset', label: '[reset layout]', ariaLabel: 'Reset layout', onSelect: handleResetLayout },
  ]

  const contextMenuLeaf = paneContextMenu ? findLeaf(paneTree, paneContextMenu.paneId) : null
  const contextMenuItems: WorkspaceMenuItem[] = contextMenuLeaf ? [
    { key: 'ctx-split-right', label: '[split right]', ariaLabel: 'Split right', onSelect: () => handleSplitPane(contextMenuLeaf.id, 'row', 'editor') },
    { key: 'ctx-split-down', label: '[split down]', ariaLabel: 'Split down', onSelect: () => handleSplitPane(contextMenuLeaf.id, 'column', 'editor') },
    ...(contextMenuLeaf.id !== activeFocusedPaneId ? [{ key: 'ctx-swap', label: '[swap with focused]', ariaLabel: 'Swap with focused pane', onSelect: () => handleSwapPanes(contextMenuLeaf.id, activeFocusedPaneId) }] : []),
    { key: 'ctx-zoom', label: activeZoomedLeaf?.id === contextMenuLeaf.id ? '[unzoom pane]' : '[zoom pane]', ariaLabel: activeZoomedLeaf?.id === contextMenuLeaf.id ? 'Unzoom pane' : 'Zoom pane', onSelect: () => handleToggleZoom(contextMenuLeaf.id) },
    ...(contextMenuLeaf.kind !== 'sidebar' && !hasSidebarPane ? [{ key: 'ctx-to-folders', label: '[switch to folders]', ariaLabel: 'Switch pane to folders', onSelect: () => handleSwitchPaneKind(contextMenuLeaf.id, 'sidebar') }] : []),
    ...(contextMenuLeaf.kind !== 'list' && !hasListPane ? [{ key: 'ctx-to-notes', label: '[switch to notes]', ariaLabel: 'Switch pane to notes', onSelect: () => handleSwitchPaneKind(contextMenuLeaf.id, 'list') }] : []),
    ...(contextMenuLeaf.kind !== 'editor' ? [{ key: 'ctx-to-editor', label: '[switch to editor]', ariaLabel: 'Switch pane to editor', onSelect: () => handleSwitchPaneKind(contextMenuLeaf.id, 'editor') }] : []),
    { key: 'ctx-close', label: '[close pane]', ariaLabel: 'Close pane', danger: true, disabled: paneLeaves.length <= 1, onSelect: () => handleClosePane(contextMenuLeaf.id) },
  ] : []

  function collectActiveTableStyles(): Record<string, Record<string, TableStyle>> {
    const collected: Record<string, Record<string, TableStyle>> = {}
    for (const leaf of paneLeaves) {
      if (leaf.kind !== 'editor' || !leaf.noteId) continue
      const styles = editorHandlesRef.current.get(leaf.id)?.getTableStyles()
      if (styles && Object.keys(styles).length > 0) collected[leaf.noteId] = styles
    }
    return collected
  }

  function presentFolder(folderName: string) {
    const folderNotes = notes.filter(
      (note) => note.deletedAt === undefined && (showHidden || !note.hidden) && note.folder === folderName,
    )
    if (!folderNotes.length) return
    setPresentingState({
      deckTitle: folderName.split('/').pop() || folderName,
      noteIds: folderNotes.map((note) => note.id),
      tableStylesByNoteId: collectActiveTableStyles(),
    })
  }

  function presentFilteredNotes() {
    if (folderFilter === 'Trash' || !filteredNotes.length) return
    const deckTitle = folderFilter === 'All notes' ? 'All notes' : (folderFilter.split('/').pop() || folderFilter)
    setPresentingState({
      deckTitle,
      noteIds: filteredNotes.map((note) => note.id),
      tableStylesByNoteId: collectActiveTableStyles(),
    })
  }

  function renderPaneFrame(
    paneId: string,
    kind: PaneKind | 'changelog',
    label: string,
    content: ReactNode,
    extraClassName = '',
  ) {
    const isFocused = kind !== 'changelog' && activeFocusedPaneId === paneId
    const canClose = paneLeaves.length > 1
    const canDragPane = kind !== 'changelog' && paneLeaves.length > 1 && !activeZoomedLeaf
    const isDraggingPane = draggedPaneId === paneId
    const isDropTargetPane = Boolean(draggedPaneId && draggedPaneId !== paneId && paneDropTargetId === paneId)
    const editorPaneCount = paneLeaves.filter((leaf) => leaf.kind === 'editor').length
    return (
      <div
        key={paneId}
        className={`pane-frame pane-frame-${kind} ${isFocused ? 'pane-focused' : ''} ${isDraggingPane ? 'pane-dragging' : ''} ${isDropTargetPane ? 'pane-drop-target' : ''} ${extraClassName}`.trim()}
        onMouseDown={kind !== 'changelog' ? () => focusPaneById(paneId, false) : undefined}
        onDragOver={canDragPane ? (event) => {
          if (!draggedPaneId || draggedPaneId === paneId) return
          event.preventDefault()
          event.dataTransfer.dropEffect = 'move'
          if (paneDropTargetId !== paneId) setPaneDropTargetId(paneId)
        } : undefined}
        onDragLeave={canDragPane ? (event) => {
          if (!draggedPaneId) return
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setPaneDropTargetId((current) => (current === paneId ? null : current))
          }
        } : undefined}
        onDrop={canDragPane ? (event) => {
          if (!draggedPaneId || draggedPaneId === paneId) return
          event.preventDefault()
          event.stopPropagation()
          handleDropSwapPane(draggedPaneId, paneId)
        } : undefined}
      >
        <div
          className={`pane-frame-head ${canDragPane ? 'pane-frame-draggable' : ''}`.trim()}
          aria-hidden="true"
          data-pane-drag-handle={canDragPane ? paneId : undefined}
          data-tooltip={canDragPane ? 'Drag to swap pane (< / >)' : undefined}
          draggable={canDragPane}
          onDragStart={canDragPane ? (event) => {
            event.stopPropagation()
            focusPaneById(paneId, false)
            setDraggedPaneId(paneId)
            setPaneDropTargetId(null)
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData('text/plain', paneId)
          } : undefined}
          onDragEnd={canDragPane ? () => {
            setDraggedPaneId(null)
            setPaneDropTargetId(null)
          } : undefined}
        >
          <span className="pane-frame-label">{label}</span>
          {isDropTargetPane && <span className="pane-drop-badge">[drop to swap]</span>}
        </div>
        {kind === 'editor' && (
          <button
            type="button"
            className={`pane-frame-close ${editorPaneCount <= 1 ? 'pane-frame-close-solo' : ''}`.trim()}
            aria-label="Close editor pane"
            data-tooltip={canClose ? 'Close pane (q)' : 'Cannot close last pane'}
            disabled={!canClose}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation()
              handleClosePane(paneId)
            }}
          >
            [x]
          </button>
        )}
        {content}
      </div>
    )
  }

  function renderSidebarPane(paneId: string) {
    return renderPaneFrame(
      paneId,
      'sidebar',
      '[folders]',
      <aside
        className={`sidebar ${mobileNav ? 'open' : ''} ${activeFocusedPaneId === paneId ? 'pane-focused' : ''}`}
        data-pane="sidebar"
        data-pane-id={paneId}
        tabIndex={-1}
        onFocus={() => focusPaneById(paneId, false)}
        onMouseDown={() => focusPaneById(paneId, false)}
        onContextMenu={(event) => handlePaneContextMenu(event, paneId)}
      >
        <div className="mobile-drawer-head"><span>NAVIGATION</span><button type="button" className="mini-button mobile-drawer-close" aria-label="Close navigation" onClick={() => setMobileNav(false)}>[close]</button></div>
        <button data-nav-item="All notes" className={`nav-item ${folderFilter === 'All notes' ? 'selected' : ''}`} aria-label="All notes" onClick={() => { setVimMode('normal'); setFolderFilter('All notes'); setMobileNav(false) }}><span>{renderMnemonicLabel('all notes')}</span><b>{notes.filter((note) => note.deletedAt === undefined).length}</b></button>
        <button data-nav-item="Trash" className={`nav-item ${folderFilter === 'Trash' ? 'selected' : ''}`} aria-label="Trash" onClick={() => { setVimMode('normal'); setFolderFilter('Trash'); setMobileNav(false) }}><span>{renderMnemonicLabel('trash')}</span><b>{notes.filter((note) => note.deletedAt !== undefined).length}</b></button>
        <div className="sidebar-section"><div className="folder-heading"><span className="folder-tools"><button className={`mini-button hidden-toggle ${showHidden ? 'active' : ''}`} data-tooltip={showHidden ? 'Hide hidden menus (Shift+U)' : 'Show hidden menus (Shift+U)'} onClick={() => setShowHidden((value) => !value)} aria-label={showHidden ? 'Hide hidden sidebar menus' : 'Show hidden sidebar menus'}>{renderMnemonicLabel('unhide')}</button><button className="mini-button" data-tooltip="Create folder (Shift+D / a)" onClick={() => addFolder()} aria-label="Add folder">{renderMnemonicLabel('dir')}</button></span></div>
          {visibleFolders.map((folder) => { const parts = folder.split('/'); const depth = parts.length - 1; const hasChildren = folders.some((child) => child.startsWith(`${folder}/`)); const isExpanded = expandedFolders.includes(folder) || Boolean(query.trim() && visibleFolders.some((child) => child.startsWith(`${folder}/`))); return <div key={folder} className={`folder-row ${folderDropTarget?.name === folder ? `drop-${folderDropTarget.position}` : ''}`} style={{ '--folder-depth': depth } as CSSProperties}>{visibleFolders.some((child) => child.startsWith(`${folder}/`)) && <svg className="folder-tree-parent-stem" viewBox="0 0 18 36" aria-hidden="true"><path d="M 7 24 V 36" /></svg>}<button data-folder-name={folder} aria-expanded={hasChildren ? isExpanded : undefined} draggable onPointerDown={(event) => { if (event.pointerType !== 'mouse' && draggedNoteId) event.preventDefault() }} onDragStart={() => setDraggedFolder(folder)} onDragOver={(event) => { if (draggedPaneId) return; event.preventDefault(); const position = event.nativeEvent.offsetY < event.currentTarget.clientHeight / 2 ? 'before' : 'after'; setFolderDropTarget({ name: folder, position }) }} onDragLeave={() => setFolderDropTarget(null)} onDrop={() => { if (draggedNoteId) moveNoteToFolder(draggedNoteId, folder); else reorderFolder(folder, folderDropTarget?.position) }} onDragEnd={() => { setDraggedFolder(null); setDraggedNoteId(null); setFolderDropTarget(null) }} className={`nav-item folder-depth-${folder.split('/').length - 1} ${folderFilter === folder ? 'selected' : ''}`} onClick={() => { setVimMode('normal'); setFolderFilter(folder); setMobileNav(false); if (hasChildren) toggleFolderExpanded(folder) }}><span className="folder-tree-gutter" aria-hidden="true">{Array.from({ length: depth }, (_, level) => { const last = level === depth - 1; const branch = last ? folder : parts.slice(0, level + 2).join('/'); const continues = hasFollowingFolderSibling(visibleFolders, branch); if (!last && !continues) return <span className="folder-tree-column empty" key={level} />; const path = last ? (continues ? 'M 7 0 V 36 M 7 18 H 18' : 'M 7 0 V 18 H 18') : 'M 7 0 V 36'; return <svg className="folder-tree-segment" key={level} viewBox="0 0 18 36"><path d={path} /></svg> })}</span><span className="folder-icon" aria-hidden="true"></span> <span className="folder-label">{highlightMatches(folder.split('/').pop() || folder, query)}</span><span className="tree-chevron" onClick={(event) => { event.stopPropagation(); if (hasChildren) toggleFolderExpanded(folder) }}>{hasChildren ? (isExpanded ? '⌄' : '›') : ''}</span><b>{notes.filter((note) => note.deletedAt === undefined && note.folder === folder).length || ''}</b></button><div className="folder-actions"><button className="kebab-button" data-tooltip="Folder actions (m)" aria-label={`Open actions for ${folder}`} aria-expanded={folderMenuOpen === folder} onClick={(event) => { event.stopPropagation(); setFolderFilter(folder); setFolderMenuOpen((open) => open === folder ? null : folder) }}>{renderMnemonicLabel('menu')}</button>{folderMenuOpen === folder && <div className="action-menu folder-menu" role="menu" aria-label={`Folder actions for ${folder}`}><button role="menuitem" aria-label="Create sub-folder" onClick={() => { addFolder(folder); setFolderMenuOpen(null) }}><span>[create sub-folder]</span><kbd>s</kbd></button><button role="menuitem" aria-label="Create note here" onClick={() => { createNote(folder); setFolderMenuOpen(null) }}><span>[create note here]</span><kbd>n</kbd></button><button role="menuitem" aria-label={hiddenFolders.includes(folder) ? 'Show in sidebar' : 'Hide from sidebar'} onClick={() => { toggleFolderHidden(folder); setFolderMenuOpen(null) }}><span>{hiddenFolders.includes(folder) ? '[show in sidebar]' : '[hide from sidebar]'}</span><kbd>v</kbd></button><button role="menuitem" aria-label="Rename folder" onClick={() => { renameFolder(folder); setFolderMenuOpen(null) }}><span>[rename folder]</span><kbd>r</kbd></button><button role="menuitem" aria-label="Export folder" onClick={() => { exportFolderArchive(folder); setFolderMenuOpen(null) }}><span>[export folder]</span><kbd>e</kbd></button><button role="menuitem" aria-label="Present folder" disabled={!notes.some((note) => note.deletedAt === undefined && (showHidden || !note.hidden) && note.folder === folder)} onClick={() => { presentFolder(folder); setFolderMenuOpen(null) }}><span>[present folder]</span><kbd>p</kbd></button><button role="menuitem" className="danger" aria-label="Delete folder" onClick={() => { deleteFolder(folder); setFolderMenuOpen(null) }}><span>[delete folder]</span><kbd>d</kbd></button></div>}</div></div>})}
          {!visibleFolders.length && (query.trim() ? <p className="empty-folders">No matching folders.</p> : <div className="empty-folders-cta"><p>No folders yet.</p><button type="button" className="primary-button" data-tooltip="Create folder (Shift+D / a)" aria-label="Add new folder" onClick={() => addFolder()}>[add new folder]</button></div>)}
        </div>
        <div className="sidebar-foot"><div className="mobile-sidebar-tools"><button type="button" className="mini-button" aria-label="Open sync and agent bridge" onClick={() => { setMobileNav(false); setSyncModalOpen(true) }}>[sync]</button><button type="button" className="mini-button" aria-label="Reset workspace layout" onClick={() => { handleResetLayout(); setMobileNav(false) }}>[reset layout]</button><button type="button" className="mini-button" aria-label="Open keyboard shortcuts" onClick={() => { setMobileNav(false); setKeybindHelp(true) }}>[shortcuts]</button></div><button className="changelog-link" data-tooltip={changelogOpen ? 'Back to notes (Shift+R / Esc)' : 'Release notes (Shift+R)'} aria-label={changelogOpen ? 'Back to notes' : 'Open changelog'} onClick={() => { setChangelogOpen((open) => !open); setMobileNav(false) }}><span>{changelogOpen ? renderMnemonicLabel('return') : renderMnemonicLabel('releases')}</span><span>v{APP_VERSION}</span></button><a className="repo-link" href={getApkDownloadPageUrl(import.meta.env.BASE_URL)} data-tooltip="Download Android APK & QR code" aria-label="Download Android APK"><span>[android apk]</span><span>download</span></a><a className="repo-link" href="https://github.com/syntaxboybe/terminote" target="_blank" rel="noopener noreferrer" data-tooltip="Open source on GitHub" aria-label="GitHub repository (open source)"><span>[github]</span><span>contribute</span></a><span className="copyright">© {new Date().getFullYear()} syntaxboybe</span></div>
      </aside>,
      mobileNav ? 'open' : '',
    )
  }

  function renderListPane(paneId: string) {
    return renderPaneFrame(
      paneId,
      'list',
      '[notes]',
      <section
        className={`note-list ${activeFocusedPaneId === paneId ? 'pane-focused' : ''}`}
        data-pane="list"
        data-pane-id={paneId}
        tabIndex={-1}
        onFocus={() => focusPaneById(paneId, false)}
        onMouseDown={() => focusPaneById(paneId, false)}
        onContextMenu={(event) => handlePaneContextMenu(event, paneId)}
      >
        <div className="list-heading"><div><p>{folderFilter}</p><span>{filteredNotes.length} note{filteredNotes.length === 1 ? '' : 's'}</span></div><div className="list-actions">{folderFilter === 'Trash' && <button className="text-button" data-tooltip="Empty Trash (Shift+E)" aria-label="Empty Trash" onClick={emptyTrash} disabled={!filteredNotes.length}>{renderMnemonicLabel('empty trash')}</button>}<button className={bulkSelecting ? 'active' : ''} data-tooltip="Bulk select notes (Shift+C / x)" aria-label="Select notes" onClick={() => { if (bulkSelecting) clearBulkSelection(); else setBulkState({ scope: folderFilter, active: true, ids: [] }) }} disabled={!filteredNotes.length && !bulkSelecting}>{renderMnemonicLabel('check')}</button><button className={viewMode === 'list' ? 'active' : ''} data-tooltip="List view (Shift+L)" aria-label="List view" onClick={() => setViewMode('list')}>{renderMnemonicLabel('list')}</button><button className={viewMode === 'kanban' ? 'active' : ''} data-tooltip="Board view (Shift+B)" aria-label="Board view" onClick={() => setViewMode('kanban')}>{renderMnemonicLabel('board')}</button>{folderFilter !== 'Trash' && <button data-tooltip="Present folder notes as slides (Shift+E)" aria-label="Present folder notes" onClick={presentFilteredNotes} disabled={!filteredNotes.length}>{renderMnemonicLabel('present', 2)}</button>}<button className="icon-button" data-tooltip="New note (Shift+N)" onClick={() => createNote()} aria-label="Create note">{renderMnemonicLabel('new')}</button></div></div>
        {bulkSelecting && <div className="bulk-bar" role="region" aria-label="Bulk note actions"><span>{activeSelectedIds.length} selected</span><div className="bulk-actions"><button type="button" aria-label={allFilteredSelected ? 'Deselect all notes' : 'Select all notes'} onClick={toggleSelectAllFiltered} disabled={!filteredNotes.length}>{allFilteredSelected ? '[deselect all]' : '[select all]'}</button>{folderFilter === 'Trash' ? <><button type="button" aria-label="Restore selected notes" onClick={bulkRestoreFromTrash} disabled={!activeSelectedIds.length}>[restore]</button><button type="button" className="danger" aria-label="Delete selected notes permanently" onClick={requestBulkPermanentDelete} disabled={!activeSelectedIds.length}>[delete]</button></> : <button type="button" className="danger" aria-label="Move selected notes to Trash" onClick={requestBulkTrash} disabled={!activeSelectedIds.length}>[trash]</button>}<button type="button" aria-label="Exit bulk selection" onClick={clearBulkSelection}>[done]</button></div></div>}
        {viewMode === 'list' ? <div className="notes">{filteredNotes.map((note) => { const isBulkSelected = activeSelectedIds.includes(note.id); return <article key={note.id} data-note-id={note.id} draggable onPointerDown={(event) => startTouchNoteDrag(note.id, event)} onDragStart={(event) => startNoteDrag(event, note)} onDragOver={(event) => { if (draggedPaneId) return; event.preventDefault(); const position = event.nativeEvent.offsetY < event.currentTarget.clientHeight / 2 ? 'before' : 'after'; setNoteDropTarget({ id: note.id, position }) }} onDragLeave={() => setNoteDropTarget(null)} onDrop={() => reorderNote(note.id, noteDropTarget?.position)} onDragEnd={() => { setDraggedNoteId(null); setNoteDropTarget(null) }} className={`note-card ${note.id === selectedId ? 'selected' : ''} ${isBulkSelected ? 'bulk-selected' : ''} ${note.hidden ? 'hidden-note' : ''} ${noteDropTarget?.id === note.id ? `drop-${noteDropTarget.position}` : ''}`} onClick={(event) => { if (bulkSelecting || event.shiftKey || event.ctrlKey || event.metaKey) { toggleNoteSelected(note.id); assignNoteToEditor(note.id) } else { openNote(note.id) } }} tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter') openNote(note.id) }}>
          <div className="note-card-row">{bulkSelecting && <button type="button" className={`bulk-checkbox ${isBulkSelected ? 'checked' : ''}`} aria-label={isBulkSelected ? `Deselect ${note.title || 'Untitled note'}` : `Select ${note.title || 'Untitled note'}`} aria-pressed={isBulkSelected} onClick={(event) => { event.stopPropagation(); toggleNoteSelected(note.id) }}>{isBulkSelected ? '[x]' : '[ ]'}</button>}<strong>{highlightMatches(note.title || 'Untitled note', query)}</strong><div className="note-card-actions">{folderFilter === 'Trash' ? <><button data-tooltip="Restore note" aria-label="Restore note" onClick={(event) => { event.stopPropagation(); restoreFromTrash(note.id) }}>[restore]</button><button className="delete-note-action" data-tooltip="Delete permanently" aria-label="Delete permanently" onClick={(event) => { event.stopPropagation(); permanentlyDelete(note.id) }}>[delete]</button></> : <><button data-tooltip="Preview" aria-label="Preview" onClick={(event) => { event.stopPropagation(); openNote(note.id, true) }}>[preview]</button><button data-tooltip="Edit" aria-label="Edit" onClick={(event) => { event.stopPropagation(); openNote(note.id) }}>[edit]</button><button className="delete-note-action" data-tooltip="Move to Trash" aria-label="Move to Trash" onClick={(event) => { event.stopPropagation(); requestDeleteNote(note.id) }}>[delete]</button></>}</div></div><div className="note-meta"><span className={`note-status ${note.status}`}><i className={note.status} aria-hidden="true" />{formatStatusLabel(note.status)}</span><time>{formatDateTime(note.updatedAt)}</time></div>
        </article> })}{!filteredNotes.length && <div className="empty-list">No notes found.<button aria-label="Create one" onClick={() => createNote()}>[create one]</button></div>}</div> : <div className="kanban-wrap">{draggedNoteId && <div className={`kanban-drag-status ${kanbanDropTarget ? 'active' : ''}`} role="status" aria-label="Kanban drag target">{kanbanDropTarget ? <>move to <strong>{formatStatusLabel(kanbanDropTarget.status)}</strong>{kanbanDropTarget.noteId && (() => { const targetNote = filteredNotes.find((item) => item.id === kanbanDropTarget.noteId); return targetNote ? <span> · {kanbanDropTarget.position} “{targetNote.title || 'Untitled note'}”</span> : null })()}</> : 'drag over a board column to choose destination'}</div>}<div className="kanban-board">{(['active', 'in-progress', 'done', 'archived'] as NoteStatus[]).map((status) => { const columnNotes = filteredNotes.filter((note) => note.status === status); const isTargetColumn = kanbanDropTarget?.status === status; return <section className={`kanban-column ${isTargetColumn ? 'drop-active' : ''} ${draggedNoteId ? 'drop-ready' : ''}`} key={status} data-status={status} onDragOver={(event) => { event.preventDefault(); if (draggedNoteId) setKanbanDropTarget({ status }) }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setKanbanDropTarget((current) => current?.status === status ? null : current) }} onDrop={(event) => { event.preventDefault(); if (draggedNoteId) dropNoteOnKanban(draggedNoteId, status, isTargetColumn ? kanbanDropTarget?.noteId : undefined, isTargetColumn ? kanbanDropTarget?.position : undefined) }}><header><span>{formatStatusLabel(status)}</span>{isTargetColumn && <span className="kanban-drop-badge">[drop here]</span>}<b>{columnNotes.length}</b></header><div className="kanban-cards">{columnNotes.map((note) => { const isCardTarget = isTargetColumn && kanbanDropTarget?.noteId === note.id; return <button key={note.id} data-kanban-note-id={note.id} data-kanban-status={status} aria-hidden={note.hidden || undefined} className={`kanban-card ${note.id === selectedId ? 'selected' : ''} ${draggedNoteId === note.id ? 'dragging' : ''} ${isCardTarget ? `drop-${kanbanDropTarget.position}` : ''}`} draggable onPointerDown={(event) => startTouchNoteDrag(note.id, event)} onDragStart={(event) => startNoteDrag(event, note)} onDragOver={(event) => { event.preventDefault(); event.stopPropagation(); if (!draggedNoteId) return; if (note.id === draggedNoteId) { setKanbanDropTarget({ status }); return } const rect = event.currentTarget.getBoundingClientRect(); const position: 'before' | 'after' = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'; setKanbanDropTarget({ status, noteId: note.id, position }) }} onDragEnd={() => { setDraggedNoteId(null); setKanbanDropTarget(null) }} onClick={() => { assignNoteToEditor(note.id); setMobileNav(false) }}><strong>{highlightMatches(note.title || 'Untitled note', query)}</strong><span className="note-meta"><span className={`note-status ${note.status}`}><i className={note.status} aria-hidden="true" />{formatStatusLabel(note.status)}</span><time>{formatDateTime(note.updatedAt)}</time></span></button> })}{isTargetColumn && !kanbanDropTarget?.noteId && <div className="kanban-drop-slot" aria-hidden="true">drop into {formatStatusLabel(status)}</div>}</div></section> })}</div></div>}
      </section>,
    )
  }

  function renderLeafPane(leaf: PaneLeaf) {
    if (leaf.kind === 'sidebar') return renderSidebarPane(leaf.id)
    if (leaf.kind === 'list') return renderListPane(leaf.id)
    const paneNote = leaf.noteId ? notes.find((note) => note.id === leaf.noteId) : undefined
    return renderPaneFrame(
      leaf.id,
      'editor',
      previewPaneIds[leaf.id] ? '[preview]' : '[editor]',
      <EditorPane
        paneId={leaf.id}
        note={paneNote}
        notes={notes}
        images={images}
        isFocused={activeFocusedPaneId === leaf.id}
        saveState={saveState}
        formatDate={formatDate}
        formatStatusLabel={formatStatusLabel}
        highlightMatches={highlightMatches}
        onFocusPane={(id) => focusPaneById(id, false)}
        onEnterInsertMode={() => setVimMode('insert')}
        onEnterNormalMode={() => setVimMode('normal')}
        onUpdateNote={updateNoteById}
        onAddImages={handleAddImages}
        onRemoveImageFromNote={handleRemoveImageFromNote}
        onOpenSketch={(noteId, options) => setSketchTarget({ noteId, ...options })}
        onOpenScan={(noteId, options) => setScanTarget({ noteId, ...options })}
        onDeleteNote={requestDeleteNote}
        onToggleNoteHidden={toggleNoteHidden}
        onExportMarkdown={exportMarkdownNote}
        onPresentNote={(noteId, styles) => {
          const target = notes.find((item) => item.id === noteId)
          setPresentingState({
            deckTitle: target?.title || 'Untitled note',
            noteIds: [noteId],
            tableStylesByNoteId: { [noteId]: styles },
          })
        }}
        onPreviewChange={handleEditorPreviewChange}
        onCreateNote={() => createNote(undefined, leaf.id)}
        onRetrySave={() => { const result = persistNotes(localStorage, STORAGE_KEY, notes); setSaveState(result.ok ? 'saved' : 'error') }}
        onContextMenu={handlePaneContextMenu}
        registerHandle={registerEditorHandle}
      />,
    )
  }

  function renderPaneNode(node: PaneNode): ReactNode {
    if (node.type === 'leaf') return renderLeafPane(node)
    const isRow = node.direction === 'row'
    return (
      <div className={`pane-split pane-split-${node.direction}`} key={node.id} data-split-id={node.id}>
        <div className="pane-branch" style={{ flexGrow: node.ratio }}>{renderPaneNode(node.first)}</div>
        <div
          className={`resize-handle resize-handle-${node.direction}`}
          onPointerDown={(event) => startSplitResize(node.id, node.direction, node.ratio, event)}
          onKeyDown={(event) => {
            if (isRow && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
              event.preventDefault()
              setPaneTree((current) => resizeSplit(current, node.id, node.ratio + (event.key === 'ArrowRight' ? 0.03 : -0.03)))
            } else if (!isRow && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
              event.preventDefault()
              setPaneTree((current) => resizeSplit(current, node.id, node.ratio + (event.key === 'ArrowDown' ? 0.03 : -0.03)))
            }
          }}
          tabIndex={0}
          role="separator"
          aria-orientation={isRow ? 'vertical' : 'horizontal'}
          aria-valuemin={15}
          aria-valuemax={85}
          aria-valuenow={Math.round(node.ratio * 100)}
          aria-label={isRow ? 'Resize panes horizontally; use left and right arrow keys' : 'Resize panes vertically; use up and down arrow keys'}
        />
        <div className="pane-branch" style={{ flexGrow: 1 - node.ratio }}>{renderPaneNode(node.second)}</div>
      </div>
    )
  }

  return (
    <main className={`app-shell theme-${theme}`}>
      {isMobile ? (
        <MobileWorkspace
          notes={notes}
          filteredNotes={filteredNotes}
          folders={folders}
          visibleFolders={visibleFolders}
          hiddenFolders={hiddenFolders}
          expandedFolders={expandedFolders}
          showHidden={showHidden}
          images={images}
          saveState={saveState}
          folderFilter={folderFilter}
          query={query}
          viewMode={viewMode}
          bulkSelecting={bulkSelecting}
          activeSelectedIds={activeSelectedIds}
          allFilteredSelected={allFilteredSelected}
          theme={theme}
          themes={themes}
          radiusPx={radiusPx}
          fontPref={fontPref}
          syncMode={syncMode}
          changelogOpen={changelogOpen}
          appVersion={APP_VERSION}
          updateReady={Boolean(activeMobileUpdate)}
          availableUpdate={activeMobileUpdate}
          updatePromptOpen={mobileUpdatePromptOpen}
          updateStatus={mobileUpdateStatus}
          formatDate={formatDate}
          formatStatusLabel={formatStatusLabel}
          onApplyUpdate={handleConfirmMobileUpdate}
          onOpenUpdatePrompt={() => { setMobileUpdateStatus({ state: 'idle' }); setMobileUpdatePromptOpen(true) }}
          onDismissUpdatePrompt={handleDismissMobileUpdate}
          onCheckForUpdates={() => { void runMobileUpdateCheck(true) }}
          onSetFolderFilter={setFolderFilter}
          onSetQuery={setQuery}
          onSetViewMode={setViewMode}
          onSetTheme={setTheme}
          onSetRadiusPx={setRadiusPx}
          onSetFontPref={setFontPref}
          onToggleShowHidden={() => setShowHidden((value) => !value)}
          onSetChangelogOpen={setChangelogOpen}
          onCreateNote={(targetFolder) => createNote(targetFolder)}
          onUpdateNote={updateNoteById}
          onToggleNotePin={toggleNotePinned}
          onToggleNoteHidden={toggleNoteHidden}
          onRequestDeleteNote={requestDeleteNote}
          onRestoreFromTrash={restoreFromTrash}
          onPermanentlyDelete={permanentlyDelete}
          onEmptyTrash={emptyTrash}
          onToggleNoteSelected={toggleNoteSelected}
          onToggleSelectAllFiltered={toggleSelectAllFiltered}
          onClearBulkSelection={clearBulkSelection}
          onStartBulkSelect={() => setBulkState({ scope: folderFilter, active: true, ids: [] })}
          onBulkTrash={requestBulkTrash}
          onBulkRestore={bulkRestoreFromTrash}
          onBulkPermanentDelete={requestBulkPermanentDelete}
          onAddFolder={addFolder}
          onRenameFolder={renameFolder}
          onDeleteFolder={deleteFolder}
          onToggleFolderHidden={toggleFolderHidden}
          onToggleFolderExpanded={toggleFolderExpanded}
          onReorderNote={reorderNoteById}
          onMoveNoteToFolder={moveNoteToFolder}
          onReorderFolder={reorderFolderByName}
          onMoveFolderToParent={moveFolderToParent}
          onPresentNote={(noteId, styles) => {
            const target = notes.find((item) => item.id === noteId)
            setPresentingState({
              deckTitle: target?.title || 'Untitled note',
              noteIds: [noteId],
              tableStylesByNoteId: { [noteId]: styles },
            })
          }}
          onPresentFolder={presentFolder}
          onPresentFilteredNotes={presentFilteredNotes}
          onExportMarkdown={exportMarkdownNote}
          onExportWorkspace={() => exportWorkspaceArchive()}
          onExportFolder={exportFolderArchive}
          onImportFiles={(event) => { void handleUnifiedImportFiles(event) }}
          folderImportSupported={folderImportSupported}
          onAddImages={handleAddImages}
          onRemoveImageFromNote={handleRemoveImageFromNote}
          onOpenSketch={(noteId, options) => setSketchTarget({ noteId, ...options })}
        onOpenScan={(noteId, options) => setScanTarget({ noteId, ...options })}
          onRetrySave={() => { const result = persistNotes(localStorage, STORAGE_KEY, notes); setSaveState(result.ok ? 'saved' : 'error') }}
          onOpenSyncModal={() => setSyncModalOpen(true)}
        />
      ) : (
        <>
      <header className="topbar">
        <button className="icon-button nav-toggle" onClick={() => setMobileNav((open) => !open)} aria-label="Toggle navigation">[menu]</button>
        <div className="brand"><BrandLogo /><span>terminote</span></div>
        <label className="search"><span aria-hidden="true">⌕</span><input aria-label="Search notes" ref={searchInputRef} onFocus={() => setVimMode('insert')} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search notes & folders" />{query ? <button type="button" className="search-clear" aria-label="Clear search" onClick={() => setQuery('')}>[clear]</button> : <kbd>[ctrl k]</kbd>}</label>
        <div className="top-actions">
          {updateReady && <button type="button" className="update-ready-button" data-tooltip="New version ready — click to reload" aria-label="Apply available update" onClick={() => updateMonitorRef.current?.applyUpdate()}>[update]</button>}
          <button className="text-button pane-focus-button" data-tooltip={`Focus: ${paneFocus} (Shift+F)`} aria-label={`Focus ${paneFocus} pane`} onClick={cyclePaneFocus}>{renderMnemonicLabel('focus')}</button><button className={`text-button vim-mode-button ${vimMode}`} data-tooltip={`Vim mode: ${vimMode} (Shift+M)`} aria-label={`Switch to ${vimMode === 'normal' ? 'insert' : 'normal'} mode`} onClick={() => setVimMode((mode) => mode === 'normal' ? 'insert' : 'normal')}>{renderMnemonicLabel(`mode: ${vimMode}`)}</button>
          <div className="workspace-menu-wrap"><button className={`text-button workspace-menu-trigger ${activeZoomedLeaf ? 'active' : ''}`} data-tooltip={activeZoomedLeaf ? 'Workspace panes · zoomed (Shift+W)' : 'Workspace panes (Shift+W)'} aria-label="Workspace panes" aria-expanded={workspaceMenuOpen} onClick={() => { setThemeMenuOpen(false); setFontMenuOpen(false); setBackupMenuOpen(false); setPaneContextMenu(null); setWorkspaceMenuOpen((open) => !open) }}>{renderMnemonicLabel(activeZoomedLeaf ? 'workspace*' : 'workspace')}</button>{workspaceMenuOpen && <div className="action-menu workspace-menu" role="menu" aria-label="Workspace panes">{workspaceMenuItems.map((item, index) => <button key={item.key} role="menuitem" className={item.danger ? 'danger' : undefined} aria-label={item.ariaLabel} disabled={item.disabled} onClick={item.onSelect}><span>{item.label}</span><kbd>{index + 1}</kbd></button>)}</div>}</div>
          <button className="text-button help-button" data-tooltip="Keyboard shortcuts (Shift+H)" aria-label="Keyboard shortcuts" onClick={() => setKeybindHelp(true)}>{renderMnemonicLabel('help')}</button>
          <div className={`theme-picker ${themeMenuOpen ? 'open' : ''}`}><button className="theme-trigger" data-tooltip="Choose theme & corner radius (Shift+P)" aria-label="Choose theme" aria-expanded={themeMenuOpen} onClick={() => { setWorkspaceMenuOpen(false); setFontMenuOpen(false); setBackupMenuOpen(false); setPaneContextMenu(null); if (!themeMenuOpen) setCustomRadiusInput(String(radiusPx)); setThemeMenuOpen((value) => !value) }}>{renderMnemonicLabel('palette')}</button>{themeMenuOpen && <div className="theme-menu"><div className="theme-menu-list" role="menu" aria-label="Choose theme">{themes.map((item, index) => <button key={item.value} className={theme === item.value ? 'selected' : ''} role="menuitem" aria-label={item.label} onClick={() => { setTheme(item.value); setThemeMenuOpen(false) }}><span>{`[${item.label.replace(' · ', ' ').toLowerCase()}]`}</span><kbd>{index + 1}</kbd></button>)}</div><div className="menu-separator" role="separator" /><div className="radius-picker" role="group" aria-label="Corner radius"><div className="radius-picker-head"><span>CORNER RADIUS</span><span>{radiusPx}px</span></div><div className="radius-presets">{RADIUS_PRESETS.map((preset) => <button key={preset.id} type="button" className={radiusPx === preset.px ? 'selected' : ''} aria-label={`Corner radius: ${preset.label} (${preset.px}px)`} aria-pressed={radiusPx === preset.px} onClick={() => { setRadiusPx(preset.px); setCustomRadiusInput(String(preset.px)) }}>{`[${preset.label} ${preset.px}px]`}</button>)}</div><form className="radius-custom-form" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); const next = clampRadius(customRadiusInput); setRadiusPx(next); setCustomRadiusInput(String(next)) }}><input type="number" min={MIN_RADIUS} max={MAX_RADIUS} step={1} aria-label="Custom corner radius in pixels" placeholder="0-16 px" value={customRadiusInput} onChange={(event) => setCustomRadiusInput(event.target.value)} /><button type="submit" aria-label="Apply custom corner radius" className={!RADIUS_PRESETS.some((preset) => preset.px === radiusPx) ? 'selected' : ''}>[apply]</button></form></div></div>}</div>
          <div className={`font-picker ${fontMenuOpen ? 'open' : ''}`}><button className="font-trigger" data-tooltip="Choose font (Shift+O)" aria-label="Choose font" aria-expanded={fontMenuOpen} onClick={() => { setWorkspaceMenuOpen(false); setThemeMenuOpen(false); setBackupMenuOpen(false); setPaneContextMenu(null); if (!fontMenuOpen) setCustomFontInput(fontPref.kind === 'custom' ? fontPref.name : ''); setFontMenuOpen(!fontMenuOpen) }}>{renderMnemonicLabel('font', 1)}</button>{fontMenuOpen && <div className="font-menu"><div className="font-menu-list" role="menu" aria-label="Choose font">{FONT_PRESETS.map((item, index) => <button key={item.id} className={fontPref.kind === 'preset' && fontPref.id === item.id ? 'selected' : ''} role="menuitem" aria-label={item.label} style={{ fontFamily: item.stack }} onClick={() => { setFontPref({ kind: 'preset', id: item.id }); setFontMenuOpen(false); document.querySelector<HTMLElement>('.font-trigger')?.focus() }}><span>{`[${item.label.toLowerCase()}]`}</span><kbd>{index + 1}</kbd></button>)}</div><div className="menu-separator" role="separator" /><form className="font-custom-form" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); const safeName = sanitizeCustomFontName(customFontInput); if (!safeName) return; setFontPref({ kind: 'custom', name: safeName }); setCustomFontInput(safeName); setFontMenuOpen(false); document.querySelector<HTMLElement>('.font-trigger')?.focus() }}><input type="text" aria-label="Custom font family" placeholder="Custom font..." value={customFontInput} onChange={(event) => setCustomFontInput(event.target.value)} /><button type="submit" aria-label="Apply custom font" className={fontPref.kind === 'custom' ? 'selected' : ''}>[apply]</button></form></div>}</div>
          <div className="backup-menu-wrap"><button className="kebab-button backup-menu-trigger" data-tooltip="Import and export (Shift+I)" aria-label="Import and export" aria-expanded={backupMenuOpen} onClick={() => { setWorkspaceMenuOpen(false); setThemeMenuOpen(false); setFontMenuOpen(false); setPaneContextMenu(null); setBackupMenuOpen((open) => !open) }}>{renderMnemonicLabel('io')}</button>{backupMenuOpen && <div className="action-menu backup-menu" role="menu" aria-label="Import and export"><button role="menuitem" aria-label="Export all data" onClick={() => { exportWorkspaceArchive(); setBackupMenuOpen(false) }}><span>[export all data]</span><kbd>1</kbd></button><label className="backup-import" role="menuitem" aria-label="Import data" tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.currentTarget.querySelector('input')?.click() } }}><span>[import data]</span><kbd>2</kbd><input aria-label="Choose workspace backup or Markdown files" type="file" accept=".zip,.json,.md,application/zip,application/json,text/markdown,text/plain" multiple onChange={(event) => { void handleUnifiedImportFiles(event); setBackupMenuOpen(false) }} /></label>{folderImportSupported && <label className="backup-import" role="menuitem" aria-label="Import folder" tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.currentTarget.querySelector('input')?.click() } }}><span>[import folder]</span><kbd>3</kbd><input aria-label="Choose folder to import" type="file" multiple {...({ webkitdirectory: '', directory: '' } as InputHTMLAttributes<HTMLInputElement>)} onChange={(event) => { void handleUnifiedImportFiles(event); setBackupMenuOpen(false) }} /></label>}</div>}</div>
          <button className={`text-button sync-button ${syncMode !== 'browser' ? 'active' : ''}`} data-tooltip="Sync & agent bridge (Shift+Y)" aria-label="Sync and agent bridge" onClick={() => { setWorkspaceMenuOpen(false); setThemeMenuOpen(false); setFontMenuOpen(false); setBackupMenuOpen(false); setPaneContextMenu(null); setSyncModalOpen(true) }}>{syncMode === 'folder' ? renderMnemonicLabel('sync: folder', 1) : syncMode === 'bridge' ? renderMnemonicLabel('sync: live', 1) : renderMnemonicLabel('sync', 1)}</button>
          <button className="primary-button" data-tooltip="New note (Shift+N)" aria-label="New note" onClick={() => createNote()}>{renderMnemonicLabel('new')}</button>
        </div>
      </header>

      {mobileNav && <div className="mobile-nav-backdrop" aria-hidden="true" onClick={() => setMobileNav(false)} />}

      {changelogOpen ? (
        <div className="workspace workspace-changelog">
          {renderSidebarPane(findFirstLeafByKind(paneTree, 'sidebar')?.id ?? 'pane-sidebar')}
          {renderPaneFrame('pane-changelog', 'changelog', '[releases]', <Changelog version={APP_VERSION} />)}
        </div>
      ) : (
        <div className={`workspace workspace-tiled ${activeZoomedLeaf ? 'workspace-zoomed' : ''}`}>
          {activeZoomedLeaf ? renderLeafPane(activeZoomedLeaf) : renderPaneNode(paneTree)}
        </div>
      )}
      {paneContextMenu && contextMenuLeaf && (
        <div
          className="action-menu pane-context-menu"
          role="menu"
          aria-label="Pane actions"
          style={
            paneContextMenu.anchor === 'bottom-right'
              ? { right: `${paneContextMenu.right}px`, bottom: `${paneContextMenu.bottom}px` }
              : { left: `${paneContextMenu.x}px`, top: `${paneContextMenu.y}px` }
          }
        >
          {contextMenuItems.map((item, index) => (
            <button key={item.key} role="menuitem" className={item.danger ? 'danger' : undefined} aria-label={item.ariaLabel} disabled={item.disabled} onClick={item.onSelect}>
              <span>{item.label}</span>
              <kbd>{index + 1}</kbd>
            </button>
          ))}
        </div>
      )}
        </>
      )}
      {confirmation && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setConfirmation(null) }}><section className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title"><div className="modal-copy"><p className="modal-eyebrow">confirmation required</p><h2 id="confirm-title">{confirmation.title}</h2><p>{confirmation.message}</p></div><div className="modal-actions"><button className="modal-cancel" aria-label="Cancel" onClick={() => setConfirmation(null)}><span>[cancel]</span><kbd>n</kbd></button><button className="modal-confirm" aria-label={confirmation.confirmLabel} onClick={() => { confirmation.onConfirm(); setConfirmation(null) }}><span>{`[${confirmation.confirmLabel.toLowerCase()}]`}</span><kbd>y</kbd></button></div></section></div>}
      {renameTarget && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setRenameTarget(null) }}><section className="rename-modal" role="dialog" aria-modal="true" aria-labelledby="rename-title"><div className="modal-copy"><p className="modal-eyebrow">folder operation</p><h2 id="rename-title">Rename folder</h2><p>{renameTarget.includes('/') ? `Choose a new name inside ${renameTarget.slice(0, renameTarget.lastIndexOf('/'))}.` : 'Choose a new name for this folder.'}</p></div><input className={`rename-input ${renameFolderError ? 'is-duplicate' : ''}`.trim()} aria-label="New folder name" aria-invalid={renameFolderError ? 'true' : undefined} onFocus={() => setVimMode('insert')} value={renameValue} onChange={(event) => setRenameValue(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); submitRename() } if (event.key === 'Escape') setRenameTarget(null) }} />{renameFolderError && <p className="field-error" role="alert">{renameFolderError}</p>}<div className="modal-actions"><button className="modal-cancel" aria-label="Cancel" onClick={() => setRenameTarget(null)}><span>[cancel]</span><kbd>esc</kbd></button><button className="modal-confirm rename-submit" aria-label="Rename folder" disabled={!renameValue.trim() || Boolean(renameFolderError)} onClick={submitRename}><span>[rename folder]</span><kbd>enter</kbd></button></div></section></div>}
      {keybindHelp && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setKeybindHelp(false) }}><section className="keybind-modal" role="dialog" aria-modal="true" aria-labelledby="keybind-title" onKeyDown={(event) => { if (event.key === 'Escape') setKeybindHelp(false) }}><div className="modal-copy"><p className="modal-eyebrow">terminal workflow</p><h2 id="keybind-title">Keyboard shortcuts</h2><p>Shortcuts are case-insensitive. Press lowercase keys; Shift is not required. Normal mode controls panes, Insert mode lets you type.</p></div><div className="keybind-list" tabIndex={0} aria-label="Keyboard shortcuts list"><span><kbd>Esc</kbd></span><span>Enter Normal mode</span><span><kbd>i</kbd> or <kbd>I</kbd> / click editor</span><span>Enter Insert mode</span><span><kbd>h</kbd> / <kbd>←</kbd> · <kbd>l</kbd> / <kbd>→</kbd></span><span>Focus previous / next pane or modal action</span><span><kbd>|</kbd> or <kbd>\</kbd> · <kbd>-</kbd></span><span>Split focused pane right / down</span><span><kbd>z</kbd> · <kbd>q</kbd></span><span>Zoom focused pane / close focused pane</span><span><kbd>w</kbd></span><span>Open / close pane actions menu</span><span><kbd>[</kbd> / <kbd>]</kbd> · <kbd>Shift ←</kbd> / <kbd>Shift →</kbd></span><span>Shrink / grow focused pane</span><span><kbd>&lt;</kbd> / <kbd>&gt;</kbd> · <kbd>{'{'}</kbd> / <kbd>{'}'}</kbd> · drag label</span><span>Swap/move focused pane left / right · up / down</span><span><kbd>=</kbd></span><span>Reset pane layout</span><span><kbd>j</kbd> / <kbd>↓</kbd> · <kbd>k</kbd> / <kbd>↑</kbd></span><span>Move down / up through notes, folders, or split panes</span><span><kbd>Enter</kbd> / <kbd>e</kbd></span><span>Edit selected note</span><span><kbd>p</kbd> or <kbd>P</kbd></span><span>Preview selected note</span><span><kbd>Shift V</kbd></span><span>Present current note as slides</span><span><kbd>Shift E</kbd></span><span>Present folder notes as slides (or Empty Trash in Trash)</span><span><kbd>Shift S</kbd></span><span>Focus note status (use ← / → to change)</span><span><kbd>n</kbd> or <kbd>N</kbd></span><span>New note</span><span><kbd>d</kbd> or <kbd>D</kbd></span><span>Delete selected note(s) or focused folder</span><span><kbd>x</kbd> / <kbd>Space</kbd></span><span>Toggle note in bulk selection (note list)</span><span><kbd>m</kbd></span><span>Open / close folder actions menu</span><span><kbd>a</kbd> / <kbd>s</kbd> / <kbd>r</kbd> / <kbd>v</kbd> / <kbd>.</kbd></span><span>Folder: new / sub-folder / rename / hide / toggle hidden</span><span><kbd>y</kbd> / <kbd>n</kbd></span><span>Confirm / cancel in confirmation dialog</span><span><kbd>/</kbd> or <kbd>Ctrl K</kbd></span><span>Focus search</span><span><kbd>Shift Y</kbd></span><span>Open Sync &amp; Agent Bridge (local vault + MCP)</span><span><kbd>Shift + highlighted letter</kbd></span><span>Trigger topbar, sidebar &amp; list buttons (F/M/W/H/P/O/I/Y/N/A/T/U/D/R/E/C/L/B)</span><span><kbd>?</kbd> or <kbd>Shift H</kbd></span><span>Show this help</span></div><div className="modal-actions"><button className="modal-confirm" aria-label="Close" onClick={() => setKeybindHelp(false)}><span>[close]</span><kbd>esc</kbd></button></div></section></div>}
      {newFolderOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setNewFolderOpen(false) }}><section className="rename-modal" role="dialog" aria-modal="true" aria-labelledby="new-folder-title"><div className="modal-copy"><p className="modal-eyebrow">folder operation</p><h2 id="new-folder-title">{newFolderParent ? 'Create sub-folder' : 'Create folder'}</h2><p>{newFolderParent ? `New folder inside ${newFolderParent}.` : 'Give your new folder a clear name.'}</p></div><input className={`rename-input ${newFolderError ? 'is-duplicate' : ''}`.trim()} aria-label="New folder name" aria-invalid={newFolderError ? 'true' : undefined} onFocus={() => setVimMode('insert')} value={newFolderValue} placeholder="e.g. Research" onChange={(event) => setNewFolderValue(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') submitNewFolder(); if (event.key === 'Escape') setNewFolderOpen(false) }} />{newFolderError && <p className="field-error" role="alert">{newFolderError}</p>}<div className="modal-actions"><button className="modal-cancel" aria-label="Cancel" onClick={() => setNewFolderOpen(false)}><span>[cancel]</span><kbd>esc</kbd></button><button className="modal-confirm rename-submit" aria-label={newFolderParent ? 'Create sub-folder' : 'Create folder'} disabled={!newFolderValue.trim() || Boolean(newFolderError)} onClick={submitNewFolder}><span>{newFolderParent ? '[create sub-folder]' : '[create folder]'}</span><kbd>enter</kbd></button></div></section></div>}
      {pendingImport && (
        <ImportModal
          payload={pendingImport}
          onCancel={() => setPendingImport(null)}
          onConfirm={confirmPendingImport}
        />
      )}
      {syncModalOpen && (
        <SyncModal
          mode={syncMode}
          folderName={vaultFolderName}
          folderSupported={supportsLocalFolderVault()}
          bridgeUrl={bridgeConfig.url}
          bridgeToken={bridgeConfig.token}
          bridgeStatus={bridgeStatus}
          lastSyncedAt={lastSyncedAt}
          syncBusy={syncBusy}
          syncError={syncError}
          onClose={() => setSyncModalOpen(false)}
          onConnectFolder={handleConnectFolder}
          onConnectBridge={(url, token) => startBridgeConnection(url, token, true)}
          onTestBridge={handleTestBridge}
          onSyncNow={handleSyncNow}
          onDisconnect={handleDisconnectSync}
        />
      )}
      {sketchTarget && (() => {
        const existing = sketchTarget.editingImageId ? images[sketchTarget.editingImageId] : undefined
        const initialName = existing?.name ? existing.name.replace(/\.png$/i, '') : undefined
        return (
          <SketchModal
            initialName={initialName}
            initialSketch={existing?.sketch}
            editingImageId={existing?.id ?? null}
            onClose={() => setSketchTarget(null)}
            onSave={(payload) => { void handleSaveSketch(payload) }}
          />
        )
      })()}
      {scanTarget && (
        <ScanModal
          onCancel={() => setScanTarget(null)}
          onInsert={handleInsertScan}
        />
      )}
      {presentingState && (() => {
        const deckNotes = presentingState.noteIds
          .map((id) => notes.find((item) => item.id === id && item.deletedAt === undefined))
          .filter((item): item is Note => Boolean(item))
          .map((item) => ({
            id: item.id,
            title: item.title,
            body: item.body,
            tags: item.tags,
            statusLabel: formatStatusLabel(item.status),
          }))
        if (!deckNotes.length) return null
        return (
          <SlideDeck
            deckTitle={presentingState.deckTitle}
            notes={deckNotes}
            images={images}
            tableStylesByNoteId={presentingState.tableStylesByNoteId}
            onClose={() => setPresentingState(null)}
          />
        )
      })()}
      <FloatingTooltip />
      <CustomCaret />
    </main>
  )
}

export default App
