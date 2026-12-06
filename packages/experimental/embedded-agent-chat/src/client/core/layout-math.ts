/** Pure geometry math and resilient localStorage persistence for Window and Dock surfaces. */
import type { AgentChatSize } from './types.ts'

/** Container bounding box in CSS pixels. */
export interface ContainerBounds {
  readonly width: number
  readonly height: number
}

/** Positioned rectangle for a free-floating window inside its container. */
export interface WindowRect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** Eight directional resize handles supported by {@link AgentChatWindow}. */
export type WindowResizeEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

/** Three anchored resize handles supported by {@link AgentChatDock}. */
export type DockResizeEdge = 'n' | 'w' | 'nw'

/** All eight window resize handles in deterministic DOM order. */
export const WINDOW_RESIZE_EDGES: readonly WindowResizeEdge[] = [
  'n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw',
]

/** All three anchored dock resize handles in deterministic DOM order. */
export const DOCK_RESIZE_EDGES: readonly DockResizeEdge[] = ['n', 'w', 'nw']

/** Default layout constraints shared by Window and Dock geometry math. */
export const LAYOUT_DEFAULTS = {
  windowWidth: 480,
  windowHeight: 560,
  dockWidth: 480,
  dockHeight: 560,
  minWidth: 280,
  minHeight: 240,
  dockMinHeight: 260,
  windowMargin: 12,
  dockBarReserve: 56,
  keyboardStep: 16,
  keyboardLargeStep: 48,
} as const

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function finitePositive(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback
}

/**
 * Clamp a window rectangle so it always fits inside its positioned container.
 * @param rect - Desired window rectangle.
 * @param container - Current container width and height.
 * @param margin - Edge margin when the container has room to spare.
 * @returns Clamped rectangle with `0 <= x`, `x + width <= container.width`, `0 <= y`, `y + height <= container.height`.
 */
export function clampWindowRect(
  rect: WindowRect,
  container: ContainerBounds,
  margin: number = LAYOUT_DEFAULTS.windowMargin,
): WindowRect {
  const cw = Math.max(0, container.width)
  const ch = Math.max(0, container.height)
  const padX = cw > LAYOUT_DEFAULTS.minWidth + margin * 2 ? margin : 0
  const padY = ch > LAYOUT_DEFAULTS.minHeight + margin * 2 ? margin : 0
  const maxWidth = Math.max(0, cw - padX * 2)
  const maxHeight = Math.max(0, ch - padY * 2)
  const minWidth = Math.min(LAYOUT_DEFAULTS.minWidth, maxWidth)
  const minHeight = Math.min(LAYOUT_DEFAULTS.minHeight, maxHeight)
  const width = clamp(rect.width, minWidth, maxWidth)
  const height = clamp(rect.height, minHeight, maxHeight)
  const x = clamp(rect.x, padX, Math.max(padX, cw - padX - width))
  const y = clamp(rect.y, padY, Math.max(padY, ch - padY - height))
  return { x, y, width, height }
}

/**
 * Compute a default bottom-right window placement clamped to `container`.
 * @param initialSize - Optional caller-supplied preferred dimensions.
 * @param container - Current container bounds.
 * @returns Clamped initial window rectangle.
 */
export function defaultWindowRect(
  initialSize: AgentChatSize | undefined,
  container: ContainerBounds,
): WindowRect {
  const width = finitePositive(initialSize?.width, LAYOUT_DEFAULTS.windowWidth)
  const height = finitePositive(initialSize?.height, LAYOUT_DEFAULTS.windowHeight)
  const margin = LAYOUT_DEFAULTS.windowMargin
  return clampWindowRect(
    {
      x: container.width - width - margin,
      y: container.height - height - margin,
      width,
      height,
    },
    container,
    margin,
  )
}

/**
 * Translate a window rectangle by `(dx, dy)` and clamp to `container`.
 * @param origin - Starting window rectangle.
 * @param dx - Horizontal delta in CSS pixels.
 * @param dy - Vertical delta in CSS pixels.
 * @param container - Current container bounds.
 * @returns Clamped translated rectangle.
 */
export function moveWindowRect(
  origin: WindowRect,
  dx: number,
  dy: number,
  container: ContainerBounds,
): WindowRect {
  return clampWindowRect(
    {
      x: origin.x + dx,
      y: origin.y + dy,
      width: origin.width,
      height: origin.height,
    },
    container,
  )
}

/**
 * Resize a window rectangle from one of its eight edges while anchoring the opposite edge.
 * @param origin - Starting window rectangle.
 * @param edge - Dragged or keyboard-nudged edge.
 * @param dx - Horizontal pointer or keyboard delta.
 * @param dy - Vertical pointer or keyboard delta.
 * @param container - Current container bounds.
 * @returns Clamped resized rectangle.
 */
export function resizeWindowRect(
  origin: WindowRect,
  edge: WindowResizeEdge,
  dx: number,
  dy: number,
  container: ContainerBounds,
): WindowRect {
  const cw = Math.max(0, container.width)
  const ch = Math.max(0, container.height)
  const minW = Math.min(LAYOUT_DEFAULTS.minWidth, cw)
  const minH = Math.min(LAYOUT_DEFAULTS.minHeight, ch)
  const right = origin.x + origin.width
  const bottom = origin.y + origin.height

  let left = origin.x
  let nextRight = right
  let top = origin.y
  let nextBottom = bottom

  if (edge.includes('w')) {
    left = clamp(origin.x + dx, 0, Math.max(0, right - minW))
  }
  if (edge.includes('e')) {
    nextRight = clamp(right + dx, Math.min(cw, origin.x + minW), cw)
  }
  if (edge.includes('n')) {
    top = clamp(origin.y + dy, 0, Math.max(0, bottom - minH))
  }
  if (edge.includes('s')) {
    nextBottom = clamp(bottom + dy, Math.min(ch, origin.y + minH), ch)
  }

  return clampWindowRect(
    {
      x: left,
      y: top,
      width: nextRight - left,
      height: nextBottom - top,
    },
    container,
    0,
  )
}

/**
 * Clamp an upward-expanding dock panel size to available container space.
 * @param size - Preferred dock panel dimensions.
 * @param container - Current container bounds.
 * @returns Clamped panel dimensions.
 */
export function clampDockSize(
  size: AgentChatSize,
  container: ContainerBounds,
): AgentChatSize {
  const maxWidth = Math.max(0, container.width)
  const maxHeight = Math.max(0, container.height - LAYOUT_DEFAULTS.dockBarReserve)
  const minWidth = Math.min(LAYOUT_DEFAULTS.minWidth, maxWidth)
  const minHeight = Math.min(LAYOUT_DEFAULTS.dockMinHeight, maxHeight)
  return {
    width: clamp(size.width, minWidth, maxWidth),
    height: clamp(size.height, minHeight, maxHeight),
  }
}

/**
 * Compute default dock panel dimensions clamped to `container`.
 * @param initialSize - Optional caller-supplied preferred dimensions.
 * @param container - Current container bounds.
 * @returns Clamped dock size.
 */
export function defaultDockSize(
  initialSize: AgentChatSize | undefined,
  container: ContainerBounds,
): AgentChatSize {
  return clampDockSize(
    {
      width: finitePositive(initialSize?.width, LAYOUT_DEFAULTS.dockWidth),
      height: finitePositive(initialSize?.height, LAYOUT_DEFAULTS.dockHeight),
    },
    container,
  )
}

/**
 * Resize an anchored bottom-right dock panel from its north, west, or north-west handle.
 * @param origin - Starting dock dimensions.
 * @param edge - Resized edge (`n`, `w`, or `nw`).
 * @param dx - Horizontal delta (dragging left is negative and widens the panel).
 * @param dy - Vertical delta (dragging up is negative and heightens the panel).
 * @param container - Current container bounds.
 * @returns Clamped dock dimensions.
 */
export function resizeDockSize(
  origin: AgentChatSize,
  edge: DockResizeEdge,
  dx: number,
  dy: number,
  container: ContainerBounds,
): AgentChatSize {
  const width = edge.includes('w') ? origin.width - dx : origin.width
  const height = edge.includes('n') ? origin.height - dy : origin.height
  return clampDockSize({ width, height }, container)
}

/**
 * Map an arrow key event to a `(dx, dy)` step vector.
 * @param key - KeyboardEvent `key` value.
 * @param shiftKey - Whether Shift is held for a larger step.
 * @returns Step vector, or `null` for non-arrow keys.
 */
export function arrowKeyDelta(key: string, shiftKey: boolean): { readonly dx: number; readonly dy: number } | null {
  const step = shiftKey ? LAYOUT_DEFAULTS.keyboardLargeStep : LAYOUT_DEFAULTS.keyboardStep
  switch (key) {
    case 'ArrowLeft':
      return { dx: -step, dy: 0 }
    case 'ArrowRight':
      return { dx: step, dy: 0 }
    case 'ArrowUp':
      return { dx: 0, dy: -step }
    case 'ArrowDown':
      return { dx: 0, dy: step }
    default:
      return null
  }
}

function getSafeStorage(): Storage | null {
  try {
    return globalThis.localStorage
  } catch (_storageUnavailable) {
    // Restricted browser contexts deny access to localStorage; layout stays in memory.
    return null
  }
}

/**
 * Safely read a persisted window rectangle from `localStorage`.
 * Corrupted JSON or denied storage never throws.
 * @param persistenceKey - Caller-supplied storage namespace.
 * @returns Validated window rectangle, or `null` if unavailable/invalid.
 */
export function readPersistedWindowRect(persistenceKey: string | undefined): WindowRect | null {
  if (persistenceKey === undefined || persistenceKey === '') return null
  const storage = getSafeStorage()
  if (storage === null) return null
  try {
    const raw = storage.getItem(`${persistenceKey}:window`)
    if (raw === null) return null
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const record = parsed as Record<string, unknown>
    if (
      typeof record.x !== 'number' || !Number.isFinite(record.x)
      || typeof record.y !== 'number' || !Number.isFinite(record.y)
      || typeof record.width !== 'number' || !Number.isFinite(record.width) || record.width <= 0
      || typeof record.height !== 'number' || !Number.isFinite(record.height) || record.height <= 0
    ) {
      return null
    }
    return { x: record.x, y: record.y, width: record.width, height: record.height }
  } catch (_readFailure) {
    // Corrupted JSON or denied read falls back to initial geometry without blocking UI.
    return null
  }
}

/**
 * Safely persist a window rectangle to `localStorage`. Quota or security failures are ignored.
 * @param persistenceKey - Caller-supplied storage namespace.
 * @param rect - Rectangle to save.
 */
export function writePersistedWindowRect(persistenceKey: string | undefined, rect: WindowRect): void {
  if (persistenceKey === undefined || persistenceKey === '') return
  const storage = getSafeStorage()
  if (storage === null) return
  try {
    storage.setItem(`${persistenceKey}:window`, JSON.stringify(rect))
  } catch (_writeFailure) {
    // Quota exhaustion or private-mode denial does not interrupt window interaction.
  }
}

/**
 * Safely read persisted dock panel dimensions from `localStorage`.
 * @param persistenceKey - Caller-supplied storage namespace.
 * @returns Validated dock size, or `null` if unavailable/invalid.
 */
export function readPersistedDockSize(persistenceKey: string | undefined): AgentChatSize | null {
  if (persistenceKey === undefined || persistenceKey === '') return null
  const storage = getSafeStorage()
  if (storage === null) return null
  try {
    const raw = storage.getItem(`${persistenceKey}:dock`)
    if (raw === null) return null
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const record = parsed as Record<string, unknown>
    if (
      typeof record.width !== 'number' || !Number.isFinite(record.width) || record.width <= 0
      || typeof record.height !== 'number' || !Number.isFinite(record.height) || record.height <= 0
    ) {
      return null
    }
    return { width: record.width, height: record.height }
  } catch (_readFailure) {
    // Corrupted JSON or denied read falls back to initial geometry without blocking UI.
    return null
  }
}

/**
 * Safely persist dock panel dimensions to `localStorage`.
 * @param persistenceKey - Caller-supplied storage namespace.
 * @param size - Dimensions to save.
 */
export function writePersistedDockSize(persistenceKey: string | undefined, size: AgentChatSize): void {
  if (persistenceKey === undefined || persistenceKey === '') return
  const storage = getSafeStorage()
  if (storage === null) return
  try {
    storage.setItem(`${persistenceKey}:dock`, JSON.stringify(size))
  } catch (_writeFailure) {
    // Quota exhaustion or private-mode denial does not interrupt dock interaction.
  }
}
