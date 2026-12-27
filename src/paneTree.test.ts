import { describe, expect, it } from 'vitest'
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

describe('paneTree', () => {
  it('creates default 3-pane horizontal layout (sidebar | list | editor)', () => {
    const tree = createDefaultPaneTree('note-1')
    const leaves = listLeaves(tree)
    expect(leaves.map((leaf) => leaf.kind)).toEqual(['sidebar', 'list', 'editor'])
    expect(leaves[2].noteId).toBe('note-1')
    expect(tree.type).toBe('split')
    if (tree.type === 'split') {
      expect(tree.direction).toBe('row')
      expect(tree.first.type).toBe('leaf')
      expect(tree.second.type).toBe('split')
    }
  })

  it('splits a pane right (row) and down (column) recursively without mutating original tree', () => {
    const initial = createDefaultPaneTree('note-1')
    const editorId = findFirstLeafByKind(initial, 'editor')!.id

    const splitRight = splitPane(initial, editorId, 'row', {
      type: 'leaf',
      id: 'pane-ed-2',
      kind: 'editor',
      noteId: 'note-2',
    })
    expect(listLeaves(initial)).toHaveLength(3)
    expect(listLeaves(splitRight).map((leaf) => leaf.id)).toEqual(['pane-sidebar', 'pane-list', 'pane-editor', 'pane-ed-2'])

    const splitDown = splitPane(splitRight, 'pane-ed-2', 'column', {
      type: 'leaf',
      id: 'pane-ed-3',
      kind: 'editor',
      noteId: 'note-3',
    })
    expect(listLeaves(splitDown).map((leaf) => leaf.id)).toEqual(['pane-sidebar', 'pane-list', 'pane-editor', 'pane-ed-2', 'pane-ed-3'])
    expect(findLeaf(splitDown, 'pane-ed-3')?.noteId).toBe('note-3')
  })

  it('closes a pane by promoting its sibling and refuses to close the last remaining pane', () => {
    const initial = createDefaultPaneTree('note-1')
    const withoutSidebar = closePane(initial, 'pane-sidebar')
    expect(listLeaves(withoutSidebar).map((leaf) => leaf.kind)).toEqual(['list', 'editor'])
    expect(hasPaneKind(withoutSidebar, 'sidebar')).toBe(false)

    const onlyEditor = closePane(withoutSidebar, 'pane-list')
    expect(onlyEditor.type).toBe('leaf')
    expect(listLeaves(onlyEditor)).toHaveLength(1)

    const stillEditor = closePane(onlyEditor, 'pane-editor')
    expect(stillEditor).toEqual(onlyEditor)
  })

  it('swaps payloads between two panes while preserving tree order and ids', () => {
    const initial = createDefaultPaneTree('note-1')
    const swapped = swapPanes(initial, 'pane-sidebar', 'pane-editor')
    const leaves = listLeaves(swapped)
    expect(leaves.map((leaf) => leaf.id)).toEqual(['pane-sidebar', 'pane-list', 'pane-editor'])
    expect(leaves.map((leaf) => leaf.kind)).toEqual(['editor', 'list', 'sidebar'])
    expect(leaves[0].noteId).toBe('note-1')
    expect(leaves[2].noteId).toBeUndefined()
  })

  it('clamps split ratios between 0.15 and 0.85 for both direct and keyboard pane resize', () => {
    const initial = createDefaultPaneTree('note-1')
    expect(initial.type).toBe('split')
    const rootId = initial.type === 'split' ? initial.id : ''

    const tooSmall = resizeSplit(initial, rootId, 0.02)
    expect(tooSmall.type === 'split' && tooSmall.ratio).toBe(0.15)

    const tooLarge = resizeSplit(initial, rootId, 0.99)
    expect(tooLarge.type === 'split' && tooLarge.ratio).toBe(0.85)

    const grownSidebar = resizePane(initial, 'pane-sidebar', 0.1)
    expect(grownSidebar.type === 'split' && grownSidebar.ratio).toBeCloseTo(0.28, 5)

    const grownEditor = resizePane(initial, 'pane-editor', 0.1)
    expect(
      grownEditor.type === 'split' && grownEditor.second.type === 'split' && grownEditor.second.ratio,
    ).toBeCloseTo(0.24, 5)
  })

  it('updates pane note and switches pane kind cleanly', () => {
    const initial = createDefaultPaneTree('note-1')
    const updatedNote = setPaneNote(initial, 'pane-editor', 'note-9')
    expect(findLeaf(updatedNote, 'pane-editor')?.noteId).toBe('note-9')

    const switchedToEditor = setPaneKind(updatedNote, 'pane-sidebar', 'editor', 'note-2')
    expect(findLeaf(switchedToEditor, 'pane-sidebar')).toEqual({
      type: 'leaf',
      id: 'pane-sidebar',
      kind: 'editor',
      noteId: 'note-2',
    })

    const switchedBack = setPaneKind(switchedToEditor, 'pane-sidebar', 'sidebar')
    expect(findLeaf(switchedBack, 'pane-sidebar')).toEqual({
      type: 'leaf',
      id: 'pane-sidebar',
      kind: 'sidebar',
    })
  })

  it('loads valid persisted tree from storage and falls back to default when corrupt', () => {
    const store = new Map<string, string>()
    const fakeStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value) },
    } as Storage

    const saved = splitPane(createDefaultPaneTree('note-1'), 'pane-editor', 'column', {
      type: 'leaf',
      id: 'pane-editor-2',
      kind: 'editor',
      noteId: 'note-2',
    })
    fakeStorage.setItem('terminote.panes.v1', JSON.stringify(saved))
    expect(listLeaves(loadPaneTree(fakeStorage, 'terminote.panes.v1', 'fallback'))).toHaveLength(4)

    fakeStorage.setItem('terminote.panes.v1', '{not json')
    expect(listLeaves(loadPaneTree(fakeStorage, 'terminote.panes.v1', 'fallback')).map((l) => l.kind)).toEqual(['sidebar', 'list', 'editor'])

    fakeStorage.setItem('terminote.panes.v1', JSON.stringify({ type: 'leaf', id: 'bad', kind: 'unknown' }))
    expect(listLeaves(loadPaneTree(fakeStorage, 'terminote.panes.v1', 'fallback')).map((l) => l.kind)).toEqual(['sidebar', 'list', 'editor'])
  })

  it('finds 2D spatial neighbor panes across vertical and horizontal splits', () => {
    const base = createDefaultPaneTree('note-1')
    const tree = splitPane(base, 'pane-editor', 'column', {
      type: 'leaf',
      id: 'pane-editor-bottom',
      kind: 'editor',
      noteId: 'note-2',
    })

    // Top editor navigates down to bottom editor, left to list, nowhere right or up
    expect(findNeighborPane(tree, 'pane-editor', 'down')?.id).toBe('pane-editor-bottom')
    expect(findNeighborPane(tree, 'pane-editor', 'up')).toBeNull()
    expect(findNeighborPane(tree, 'pane-editor', 'left')?.id).toBe('pane-list')
    expect(findNeighborPane(tree, 'pane-editor', 'right')).toBeNull()

    // Bottom editor navigates up to top editor, left directly to list (not top editor), nowhere down or right
    expect(findNeighborPane(tree, 'pane-editor-bottom', 'up')?.id).toBe('pane-editor')
    expect(findNeighborPane(tree, 'pane-editor-bottom', 'down')).toBeNull()
    expect(findNeighborPane(tree, 'pane-editor-bottom', 'left')?.id).toBe('pane-list')
    expect(findNeighborPane(tree, 'pane-editor-bottom', 'right')).toBeNull()

    // List navigates right to top editor and left to sidebar
    expect(findNeighborPane(tree, 'pane-list', 'right')?.id).toBe('pane-editor')
    expect(findNeighborPane(tree, 'pane-list', 'left')?.id).toBe('pane-sidebar')
  })

  it('moves panes left/right while preserving each pane width and keeping moved pane id intact', () => {
    const initial = createDefaultPaneTree('note-1')

    // Move folders right once: [notes | folders | editor]
    const step1 = movePane(initial, 'pane-sidebar', 'right')
    expect(step1.moved).toBe(true)
    expect(listLeaves(step1.tree).map((l) => l.kind)).toEqual(['list', 'sidebar', 'editor'])
    expect(listLeaves(step1.tree).map((l) => l.id)).toEqual(['pane-list', 'pane-sidebar', 'pane-editor'])

    // Move folders right again: [notes | editor | folders] with editor centered and wide
    const step2 = movePane(step1.tree, 'pane-sidebar', 'right')
    expect(step2.moved).toBe(true)
    expect(listLeaves(step2.tree).map((l) => l.kind)).toEqual(['list', 'editor', 'sidebar'])
    expect(step2.tree.type).toBe('split')
    if (step2.tree.type === 'split' && step2.tree.second.type === 'split') {
      // Notes keeps ~0.28 width, editor keeps ~0.54 width (0.5412 / 0.7212 ≈ 0.75), folders keeps ~0.18 width
      expect(step2.tree.ratio).toBeCloseTo(0.2788, 3)
      expect(step2.tree.second.ratio).toBeCloseTo(0.5412 / (0.5412 + 0.18), 3)
    }

    // Moving right at the far right edge is a no-op
    const edge = movePane(step2.tree, 'pane-sidebar', 'right')
    expect(edge.moved).toBe(false)
    expect(edge.tree).toBe(step2.tree)
  })

  it('swaps any two panes by id via drag-drop while preserving each pane width', () => {
    const initial = createDefaultPaneTree('note-1')
    // Drag folders directly onto editor -> [editor (54%) | notes (28%) | folders (18%)]
    const direct = swapPanesById(initial, 'pane-sidebar', 'pane-editor')
    expect(listLeaves(direct).map((l) => l.kind)).toEqual(['editor', 'list', 'sidebar'])
    expect(direct.type).toBe('split')
    if (direct.type === 'split' && direct.second.type === 'split') {
      expect(direct.ratio).toBeCloseTo(0.5412, 3)
      expect(direct.second.ratio).toBeCloseTo(0.2788 / (0.2788 + 0.18), 3)
    }
  })
})
