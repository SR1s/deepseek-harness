/** Parent-relative panel geometry shared by keyboard and pointer operations. */
import { z } from 'zod'
import type { AgentChatViewProps, ResizeDirection } from './types.ts'

type Position = NonNullable<AgentChatViewProps['initialPosition']>
type Size = NonNullable<AgentChatViewProps['initialSize']>
/** Outward panel position and size in parent-relative CSS pixels. */
export type PanelRect = Position & Size
/** A panel translation or resize from one edge or corner. */
export type PanelOperation = 'move' | ResizeDirection

/** All supported edges and corners in keyboard tab order. */
export const RESIZE_DIRECTIONS: readonly ResizeDirection[] = [
  'top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right',
]

const RECT = z.object({ x: z.number(), y: z.number(), width: z.number().nonnegative(), height: z.number().nonnegative() })

function dimension(value: number | undefined, fallback: number) {
  return value === undefined || !Number.isFinite(value) ? fallback : Math.max(0, value)
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(min, value), max)
}

/**
 * Return an enabled storage address for the geometry.
 * @param props - Storage namespace and allowed interactions.
 * @returns A localStorage key, or undefined for in-memory geometry.
 */
export function layoutKey(props: AgentChatViewProps): string | undefined {
  const { persistenceKey, draggable, resizable } = props
  const canResize = resizable === true || (Array.isArray(resizable) && resizable.length > 0)
  return persistenceKey !== undefined && (draggable === true || canResize)
    ? `dsh.embeddedAgentChat.layout.${persistenceKey}`
    : undefined
}

function loadLayout(key: string) {
  try {
    return RECT.safeParse(JSON.parse(localStorage.getItem(key) ?? 'null')).data
  } catch (_unavailableStorageOrInvalidJson) {
    return undefined
  }
}

/**
 * Initialize the panel from the persisted rectangle or the requested defaults.
 * @param props - Initial size and position.
 * @param key - Enabled storage address, if any.
 * @returns Requested rectangle, before applying the measured parent bounds.
 */
export function initialLayout(props: AgentChatViewProps, key: string | undefined): PanelRect {
  const { initialPosition, initialSize } = props
  const saved = key === undefined ? undefined : loadLayout(key)
  return saved ?? {
    x: dimension(initialPosition?.x, 24),
    y: dimension(initialPosition?.y, 24),
    width: dimension(initialSize?.width, 560),
    height: dimension(initialSize?.height, 600),
  }
}

/**
 * Persist geometry after an interaction when storage is available.
 * @param key - Enabled storage address, if any.
 * @param rect - Updated rectangle in CSS pixels.
 */
export function saveLayout(key: string | undefined, rect: PanelRect): void {
  if (key === undefined) return
  try {
    localStorage.setItem(key, JSON.stringify(rect))
  } catch (_unavailableStorageOrQuota) {
    // The current instance already owns the geometry in memory.
  }
}

/**
 * Cap dimensions by available space and then clamp the panel's position.
 * @param rect - Requested position and size.
 * @param parent - Measured parent dimensions.
 * @param props - Configured maximum and minimum dimensions.
 * @returns Rectangle fully inside the parent, including when the parent is smaller than a minimum.
 */
export function fitLayout(rect: PanelRect, parent: Size, props: AgentChatViewProps): PanelRect {
  const { minSize, maxSize } = props
  const maxWidth = Math.min(parent.width, dimension(maxSize?.width, parent.width))
  const maxHeight = Math.min(parent.height, dimension(maxSize?.height, parent.height))
  const width = clamp(rect.width, dimension(minSize?.width, 0), maxWidth)
  const height = clamp(rect.height, dimension(minSize?.height, 0), maxHeight)
  return {
    x: clamp(rect.x, 0, parent.width - width),
    y: clamp(rect.y, 0, parent.height - height),
    width,
    height,
  }
}

function resizeAxis(
  start: number, size: number, available: number, delta: number,
  edge: -1 | 0 | 1, min: number | undefined, max: number | undefined,
) {
  if (edge === 0) return { start, size }
  const fixed = start + size
  const space = edge === -1 ? fixed : available - start
  const next = clamp(size + delta * edge, dimension(min, 0), Math.min(space, dimension(max, space)))
  return { start: edge === -1 ? fixed - next : start, size: next }
}

/**
 * Move the panel or resize the requested edges while holding the opposite edges fixed.
 * @param rect - Rectangle at the start of the interaction.
 * @param operation - Move, edge, or corner controlled by the gesture.
 * @param delta - Pointer or keyboard displacement in CSS pixels.
 * @param parent - Measured parent dimensions.
 * @param props - Configured size constraints.
 * @returns Updated, constrained rectangle.
 */
export function adjustLayout(
  rect: PanelRect, operation: PanelOperation, delta: Position, parent: Size, props: AgentChatViewProps,
): PanelRect {
  const current = fitLayout(rect, parent, props)
  if (operation === 'move') {
    return fitLayout({ ...current, x: current.x + delta.x, y: current.y + delta.y }, parent, props)
  }
  const horizontal = operation.includes('left') ? -1 : operation.includes('right') ? 1 : 0
  const vertical = operation.includes('top') ? -1 : operation.includes('bottom') ? 1 : 0
  const { minSize, maxSize } = props
  const x = resizeAxis(current.x, current.width, parent.width, delta.x, horizontal, minSize?.width, maxSize?.width)
  const y = resizeAxis(current.y, current.height, parent.height, delta.y, vertical, minSize?.height, maxSize?.height)
  return { x: x.start, y: y.start, width: x.size, height: y.size }
}

/**
 * Compare the four persisted geometry coordinates.
 * @param a - Existing rectangle.
 * @param b - Proposed rectangle.
 * @returns Whether an interaction would leave geometry unchanged.
 */
export function sameLayout(a: PanelRect, b: PanelRect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}
