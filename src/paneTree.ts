export type PaneKind = 'sidebar' | 'list' | 'editor'
export type SplitDirection = 'row' | 'column'
export type PaneDirection = 'left' | 'right' | 'up' | 'down'

export type PaneLeaf = {
  type: 'leaf'
  id: string
  kind: PaneKind
  noteId?: string
}

export type PaneSplit = {
  type: 'split'
  id: string
  direction: SplitDirection
  ratio: number
  first: PaneNode
  second: PaneNode
}

export type PaneNode = PaneLeaf | PaneSplit

export const MIN_SPLIT_RATIO = 0.15
export const MAX_SPLIT_RATIO = 0.85

export function clampRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return 0.5
  return Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, ratio))
}

export function createDefaultPaneTree(initialNoteId = ''): PaneNode {
  return {
    type: 'split',
    id: 'split-root',
    direction: 'row',
    ratio: 0.18,
    first: { type: 'leaf', id: 'pane-sidebar', kind: 'sidebar' },
    second: {
      type: 'split',
      id: 'split-main',
      direction: 'row',
      ratio: 0.34,
      first: { type: 'leaf', id: 'pane-list', kind: 'list' },
      second: { type: 'leaf', id: 'pane-editor', kind: 'editor', noteId: initialNoteId || undefined },
    },
  }
}

export function listLeaves(node: PaneNode): PaneLeaf[] {
  if (node.type === 'leaf') return [node]
  return [...listLeaves(node.first), ...listLeaves(node.second)]
}

export function findLeaf(node: PaneNode, paneId: string): PaneLeaf | null {
  if (node.type === 'leaf') return node.id === paneId ? node : null
  return findLeaf(node.first, paneId) ?? findLeaf(node.second, paneId)
}

export function findFirstLeafByKind(node: PaneNode, kind: PaneKind): PaneLeaf | null {
  if (node.type === 'leaf') return node.kind === kind ? node : null
  return findFirstLeafByKind(node.first, kind) ?? findFirstLeafByKind(node.second, kind)
}

type LeafRect = {
  leaf: PaneLeaf
  x1: number
  y1: number
  x2: number
  y2: number
}

function collectLeafRects(node: PaneNode, x1 = 0, y1 = 0, x2 = 1, y2 = 1): LeafRect[] {
  if (node.type === 'leaf') return [{ leaf: node, x1, y1, x2, y2 }]
  if (node.direction === 'row') {
    const splitX = x1 + (x2 - x1) * node.ratio
    return [
      ...collectLeafRects(node.first, x1, y1, splitX, y2),
      ...collectLeafRects(node.second, splitX, y1, x2, y2),
    ]
  }
  const splitY = y1 + (y2 - y1) * node.ratio
  return [
    ...collectLeafRects(node.first, x1, y1, x2, splitY),
    ...collectLeafRects(node.second, x1, splitY, x2, y2),
  ]
}

export function findNeighborPane(
  tree: PaneNode,
  paneId: string,
  direction: PaneDirection,
): PaneLeaf | null {
  const rects = collectLeafRects(tree)
  const source = rects.find((item) => item.leaf.id === paneId)
  if (!source) return null

  const eps = 1e-6
  const srcCx = (source.x1 + source.x2) / 2
  const srcCy = (source.y1 + source.y2) / 2

  let best: { leaf: PaneLeaf; primaryGap: number; crossDist: number; topLeft: number } | null = null

  for (const cand of rects) {
    if (cand.leaf.id === paneId) continue
    let primaryGap = -1
    let overlap = 0
    let crossDist = 0
    let topLeft = 0

    if (direction === 'down') {
      primaryGap = cand.y1 - source.y2
      overlap = Math.min(source.x2, cand.x2) - Math.max(source.x1, cand.x1)
      crossDist = Math.abs((cand.x1 + cand.x2) / 2 - srcCx)
      topLeft = cand.x1
    } else if (direction === 'up') {
      primaryGap = source.y1 - cand.y2
      overlap = Math.min(source.x2, cand.x2) - Math.max(source.x1, cand.x1)
      crossDist = Math.abs((cand.x1 + cand.x2) / 2 - srcCx)
      topLeft = cand.x1
    } else if (direction === 'right') {
      primaryGap = cand.x1 - source.x2
      overlap = Math.min(source.y2, cand.y2) - Math.max(source.y1, cand.y1)
      crossDist = Math.abs((cand.y1 + cand.y2) / 2 - srcCy)
      topLeft = cand.y1
    } else {
      primaryGap = source.x1 - cand.x2
      overlap = Math.min(source.y2, cand.y2) - Math.max(source.y1, cand.y1)
      crossDist = Math.abs((cand.y1 + cand.y2) / 2 - srcCy)
      topLeft = cand.y1
    }

    if (primaryGap < -eps || overlap <= eps) continue
    const gap = Math.max(0, primaryGap)

    const isBetter = !best
      || gap < best.primaryGap - eps
      || (Math.abs(gap - best.primaryGap) <= eps && (
        crossDist < best.crossDist - eps
        || (Math.abs(crossDist - best.crossDist) <= eps && topLeft < best.topLeft - eps)
      ))

    if (isBetter) {
      best = { leaf: cand.leaf, primaryGap: gap, crossDist, topLeft }
    }
  }

  return best?.leaf ?? null
}

export function hasPaneKind(node: PaneNode, kind: PaneKind): boolean {
  return findFirstLeafByKind(node, kind) !== null
}

function containsLeaf(node: PaneNode, paneId: string): boolean {
  return findLeaf(node, paneId) !== null
}

export function splitPane(
  tree: PaneNode,
  targetId: string,
  direction: SplitDirection,
  newLeaf: PaneLeaf,
  splitId = `split-${crypto.randomUUID()}`,
): PaneNode {
  if (tree.type === 'leaf') {
    if (tree.id !== targetId) return tree
    return {
      type: 'split',
      id: splitId,
      direction,
      ratio: 0.5,
      first: tree,
      second: newLeaf,
    }
  }
  const nextFirst = splitPane(tree.first, targetId, direction, newLeaf, splitId)
  if (nextFirst !== tree.first) return { ...tree, first: nextFirst }
  const nextSecond = splitPane(tree.second, targetId, direction, newLeaf, splitId)
  if (nextSecond !== tree.second) return { ...tree, second: nextSecond }
  return tree
}

function removeLeaf(node: PaneNode, targetId: string): PaneNode | null {
  if (node.type === 'leaf') return node.id === targetId ? null : node
  const nextFirst = removeLeaf(node.first, targetId)
  if (nextFirst === null) return node.second
  const nextSecond = removeLeaf(node.second, targetId)
  if (nextSecond === null) return node.first
  if (nextFirst === node.first && nextSecond === node.second) return node
  return { ...node, first: nextFirst, second: nextSecond }
}

export function closePane(tree: PaneNode, targetId: string): PaneNode {
  if (tree.type === 'leaf') return tree
  const next = removeLeaf(tree, targetId)
  return next ?? tree
}

function mapLeaves(node: PaneNode, mapper: (leaf: PaneLeaf) => PaneLeaf): PaneNode {
  if (node.type === 'leaf') return mapper(node)
  const nextFirst = mapLeaves(node.first, mapper)
  const nextSecond = mapLeaves(node.second, mapper)
  if (nextFirst === node.first && nextSecond === node.second) return node
  return { ...node, first: nextFirst, second: nextSecond }
}

export function swapPanes(tree: PaneNode, idA: string, idB: string): PaneNode {
  if (idA === idB) return tree
  const leafA = findLeaf(tree, idA)
  const leafB = findLeaf(tree, idB)
  if (!leafA || !leafB) return tree
  return mapLeaves(tree, (leaf) => {
    if (leaf.id === idA) {
      return leafB.kind === 'editor'
        ? { type: 'leaf', id: leaf.id, kind: 'editor', noteId: leafB.noteId }
        : { type: 'leaf', id: leaf.id, kind: leafB.kind }
    }
    if (leaf.id === idB) {
      return leafA.kind === 'editor'
        ? { type: 'leaf', id: leaf.id, kind: 'editor', noteId: leafA.noteId }
        : { type: 'leaf', id: leaf.id, kind: leafA.kind }
    }
    return leaf
  })
}

type WeightedChild = { node: PaneNode; weight: number }

function flattenAxisChain(node: PaneNode, axis: SplitDirection, weight = 1): { items: WeightedChild[]; splitIds: string[] } {
  if (node.type === 'split' && node.direction === axis) {
    const left = flattenAxisChain(node.first, axis, weight * node.ratio)
    const right = flattenAxisChain(node.second, axis, weight * (1 - node.ratio))
    return {
      items: [...left.items, ...right.items],
      splitIds: [node.id, ...left.splitIds, ...right.splitIds],
    }
  }
  return { items: [{ node, weight }], splitIds: [] }
}

function rebuildAxisChain(items: WeightedChild[], axis: SplitDirection, splitIds: string[], idIndex = 0): PaneNode {
  if (items.length === 1) return items[0].node
  const totalWeight = items.reduce((sum, item) => sum + item.weight, 0)
  const firstWeight = items[0].weight
  const ratio = totalWeight > 0 ? clampRatio(firstWeight / totalWeight) : 0.5
  return {
    type: 'split',
    id: splitIds[idIndex] ?? `split-${crypto.randomUUID()}`,
    direction: axis,
    ratio,
    first: items[0].node,
    second: rebuildAxisChain(items.slice(1), axis, splitIds, idIndex + 1),
  }
}

function trySwapInAxisChain(node: PaneNode, idA: string, idB: string, axis: SplitDirection): PaneNode | null {
  if (node.type === 'leaf') return null
  const inFirstA = containsLeaf(node.first, idA)
  const inFirstB = containsLeaf(node.first, idB)
  if (inFirstA && inFirstB) {
    const updated = trySwapInAxisChain(node.first, idA, idB, axis)
    return updated ? { ...node, first: updated } : null
  }
  const inSecondA = containsLeaf(node.second, idA)
  const inSecondB = containsLeaf(node.second, idB)
  if (inSecondA && inSecondB) {
    const updated = trySwapInAxisChain(node.second, idA, idB, axis)
    return updated ? { ...node, second: updated } : null
  }
  if (!((inFirstA && inSecondB) || (inFirstB && inSecondA))) return null
  if (node.direction !== axis) return null

  const { items, splitIds } = flattenAxisChain(node, axis, 1)
  const idxA = items.findIndex((item) => item.node.type === 'leaf' && item.node.id === idA)
  const idxB = items.findIndex((item) => item.node.type === 'leaf' && item.node.id === idB)
  if (idxA < 0 || idxB < 0) return null

  const swapped = [...items]
  ;[swapped[idxA], swapped[idxB]] = [swapped[idxB], swapped[idxA]]
  return rebuildAxisChain(swapped, axis, splitIds)
}

function swapLeafNodes(tree: PaneNode, idA: string, idB: string): PaneNode {
  const leafA = findLeaf(tree, idA)
  const leafB = findLeaf(tree, idB)
  if (!leafA || !leafB || idA === idB) return tree
  return mapLeaves(tree, (leaf) => {
    if (leaf.id === idA) return leafB
    if (leaf.id === idB) return leafA
    return leaf
  })
}

export function movePane(
  tree: PaneNode,
  paneId: string,
  direction: PaneDirection,
): { tree: PaneNode; moved: boolean } {
  const neighbor = findNeighborPane(tree, paneId, direction)
  if (!neighbor) return { tree, moved: false }
  const axis: SplitDirection = direction === 'left' || direction === 'right' ? 'row' : 'column'
  const chainSwapped = trySwapInAxisChain(tree, paneId, neighbor.id, axis)
  if (chainSwapped) return { tree: chainSwapped, moved: true }
  return { tree: swapLeafNodes(tree, paneId, neighbor.id), moved: true }
}

export function swapPanesById(tree: PaneNode, idA: string, idB: string): PaneNode {
  if (idA === idB) return tree
  if (!findLeaf(tree, idA) || !findLeaf(tree, idB)) return tree
  const rowSwapped = trySwapInAxisChain(tree, idA, idB, 'row')
  if (rowSwapped) return rowSwapped
  const colSwapped = trySwapInAxisChain(tree, idA, idB, 'column')
  if (colSwapped) return colSwapped
  return swapLeafNodes(tree, idA, idB)
}

export function resizeSplit(tree: PaneNode, splitId: string, ratio: number): PaneNode {
  if (tree.type === 'leaf') return tree
  if (tree.id === splitId) return { ...tree, ratio: clampRatio(ratio) }
  const nextFirst = resizeSplit(tree.first, splitId, ratio)
  if (nextFirst !== tree.first) return { ...tree, first: nextFirst }
  const nextSecond = resizeSplit(tree.second, splitId, ratio)
  if (nextSecond !== tree.second) return { ...tree, second: nextSecond }
  return tree
}

function findNearestParentSplit(node: PaneNode, paneId: string): { split: PaneSplit; side: 'first' | 'second' } | null {
  if (node.type === 'leaf') return null
  if (node.first.type === 'leaf' && node.first.id === paneId) return { split: node, side: 'first' }
  if (node.second.type === 'leaf' && node.second.id === paneId) return { split: node, side: 'second' }
  if (containsLeaf(node.first, paneId)) return findNearestParentSplit(node.first, paneId)
  if (containsLeaf(node.second, paneId)) return findNearestParentSplit(node.second, paneId)
  return null
}

export function resizePane(tree: PaneNode, paneId: string, deltaRatio: number): PaneNode {
  const parent = findNearestParentSplit(tree, paneId)
  if (!parent) return tree
  const nextRatio = parent.side === 'first'
    ? parent.split.ratio + deltaRatio
    : parent.split.ratio - deltaRatio
  return resizeSplit(tree, parent.split.id, nextRatio)
}

export function setPaneNote(tree: PaneNode, paneId: string, noteId?: string): PaneNode {
  return mapLeaves(tree, (leaf) => {
    if (leaf.id !== paneId || leaf.kind !== 'editor') return leaf
    return { ...leaf, noteId: noteId || undefined }
  })
}

export function setPaneKind(tree: PaneNode, paneId: string, kind: PaneKind, noteId?: string): PaneNode {
  return mapLeaves(tree, (leaf) => {
    if (leaf.id !== paneId) return leaf
    return kind === 'editor'
      ? { type: 'leaf', id: leaf.id, kind: 'editor', noteId: noteId || undefined }
      : { type: 'leaf', id: leaf.id, kind }
  })
}

function isValidNode(value: unknown, seenIds: Set<string>): value is PaneNode {
  if (!value || typeof value !== 'object') return false
  const node = value as Record<string, unknown>
  if (typeof node.id !== 'string' || !node.id || seenIds.has(node.id)) return false
  seenIds.add(node.id)
  if (node.type === 'leaf') {
    if (node.kind !== 'sidebar' && node.kind !== 'list' && node.kind !== 'editor') return false
    if (node.noteId !== undefined && typeof node.noteId !== 'string') return false
    return true
  }
  if (node.type === 'split') {
    if (node.direction !== 'row' && node.direction !== 'column') return false
    if (typeof node.ratio !== 'number' || !Number.isFinite(node.ratio)) return false
    return isValidNode(node.first, seenIds) && isValidNode(node.second, seenIds)
  }
  return false
}

export function isValidPaneTree(value: unknown): value is PaneNode {
  return isValidNode(value, new Set<string>())
}

export function loadPaneTree(storage: Pick<Storage, 'getItem'>, key: string, fallbackNoteId = ''): PaneNode {
  try {
    const raw = storage.getItem(key)
    if (!raw) return createDefaultPaneTree(fallbackNoteId)
    const parsed: unknown = JSON.parse(raw)
    if (isValidPaneTree(parsed) && listLeaves(parsed).length > 0) return parsed
  } catch {
    // Fall back to default workspace layout if stored tree is invalid JSON.
  }
  return createDefaultPaneTree(fallbackNoteId)
}
