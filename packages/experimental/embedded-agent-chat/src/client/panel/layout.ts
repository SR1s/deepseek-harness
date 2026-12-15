/** Panel geometry in the positioned parent's coordinate system. */
import { movedRect, type FloatRect, type Size } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import type { AgentChatViewProps, ResizeDirection } from './props.ts'

const directions: ResizeDirection[] = [
  'top',
  'bottom',
  'left',
  'right',
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
]

/**
 * Pick enabled handles and opt into storage only for interactive panels.
 * @param props - Movement, resize directions and storage namespace.
 * @returns Enabled handles and the optional layout storage key.
 */
export function layoutControls(props: AgentChatViewProps): {
  resizeHandles: ResizeDirection[]
  storageKey: string | undefined
} {
  const { draggable, resizable, persistenceKey } = props
  const resizeHandles =
    resizable === true ? directions : resizable ? directions.filter(edge => resizable.includes(edge)) : []
  const storageKey =
    persistenceKey && (draggable || resizeHandles.length > 0) ? `dsh.embedded-agent-chat.${persistenceKey}` : undefined
  return { resizeHandles, storageKey }
}

/**
 * Read only a complete, finite rectangle. Storage is optional even when configured.
 * @param props - Initial position and size for a missing or invalid layout.
 * @param storageKey - Storage key for an interactive panel.
 * @returns A rectangle in parent coordinates, before applying current bounds.
 */
export function initialRect(props: AgentChatViewProps, storageKey: string | undefined): FloatRect {
  if (storageKey) {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as FloatRect | null
      if (saved) {
        const { x, y, width, height } = saved
        if ([x, y, width, height].every(Number.isFinite) && width > 0 && height > 0) {
          return { x, y, width, height }
        }
      }
    } catch (_unreadableLayout) {
      // Blocked storage and malformed JSON both fall back to the caller's defaults.
    }
  }
  return { ...(props.initialPosition ?? { x: 0, y: 0 }), ...(props.initialSize ?? { width: 560, height: 600 }) }
}

/**
 * Persist a completed gesture without putting storage on the rendering path.
 * @param storageKey - Optional layout storage key.
 * @param rect - Final position and dimensions.
 */
export function saveRect(storageKey: string | undefined, rect: FloatRect): void {
  if (!storageKey) return
  try {
    localStorage.setItem(storageKey, JSON.stringify(rect))
  } catch (_storageUnavailable) {
    // The in-memory rectangle remains usable with blocked or full storage.
  }
}

function clampLength(length: number, available: number, min = 1, max = available): number {
  const upper = Math.max(0, Math.min(available, max))
  return Math.min(Math.max(1, min, length), upper)
}

function placeRect(rect: FloatRect, containerSize: Size): FloatRect {
  const { x, y, width, height } = rect
  return {
    x: Math.max(0, Math.min(x, containerSize.width - width)),
    y: Math.max(0, Math.min(y, containerSize.height - height)),
    width,
    height,
  }
}

/**
 * Fit a saved or current layout inside the container.
 * @param rect - Panel position and size before applying current constraints.
 * @param containerSize - Available space in the workspace.
 * @param props - Minimum and maximum panel dimensions.
 * @returns The nearest position and size that fit.
 */
export function clampRect(rect: FloatRect, containerSize: Size, props: AgentChatViewProps): FloatRect {
  const { minSize, maxSize } = props
  const width = clampLength(rect.width, containerSize.width, minSize?.width, maxSize?.width)
  const height = clampLength(rect.height, containerSize.height, minSize?.height, maxSize?.height)
  return placeRect({ ...rect, width, height }, containerSize)
}

/** Total displacement from the rectangle displayed at the start of a gesture. */
export interface PanelTransform {
  start: FloatRect
  handle: 'move' | ResizeDirection
  dx: number
  dy: number
}

/**
 * Move the panel or resize it while anchoring the opposite edges.
 * @param transform - Active handle, starting rectangle and displacement in CSS pixels.
 * @param containerSize - Current workspace dimensions.
 * @param props - Minimum and maximum panel dimensions.
 * @returns The bounded rectangle for this gesture.
 */
export function transformRect(transform: PanelTransform, containerSize: Size, props: AgentChatViewProps): FloatRect {
  const { start, handle, dx, dy } = transform
  if (handle === 'move') return clampRect(movedRect(start, dx, dy), containerSize, props)

  const { minSize, maxSize } = props
  const fromLeft = handle.includes('left')
  const fromTop = handle.includes('top')
  const right = start.x + start.width
  const bottom = start.y + start.height

  let { width, height } = start
  let availableWidth = containerSize.width
  let availableHeight = containerSize.height

  if (fromLeft) {
    width -= dx
    availableWidth = Math.min(availableWidth, right)
  } else if (handle.includes('right')) {
    width += dx
    availableWidth -= Math.max(0, start.x)
  }

  if (fromTop) {
    height -= dy
    availableHeight = Math.min(availableHeight, bottom)
  } else if (handle.includes('bottom')) {
    height += dy
    availableHeight -= Math.max(0, start.y)
  }

  width = clampLength(width, availableWidth, minSize?.width, maxSize?.width)
  height = clampLength(height, availableHeight, minSize?.height, maxSize?.height)
  const x = fromLeft ? right - width : start.x
  const y = fromTop ? bottom - height : start.y
  return placeRect({ x, y, width, height }, containerSize)
}
