/** Panel geometry in the positioned parent's coordinate system. */
import { movedRect, type FloatRect, type Size } from '@deepseek-ai/dsh-client-ui-dockkit'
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
export function controls(props: AgentChatViewProps): { handles: ResizeDirection[]; key: string | undefined } {
  const { draggable, resizable, persistenceKey } = props
  const handles = resizable === true ? directions : resizable ? directions.filter(edge => resizable.includes(edge)) : []
  const key =
    persistenceKey && (draggable || handles.length > 0) ? `dsh.embedded-agent-chat.${persistenceKey}` : undefined
  return { handles, key }
}

/**
 * Read only a complete, finite rectangle. Storage is optional even when configured.
 * @param props - Initial position and size for a missing or invalid layout.
 * @param key - Storage key for an interactive panel.
 * @returns A rectangle in parent coordinates, before applying current bounds.
 */
export function initialRect(props: AgentChatViewProps, key: string | undefined): FloatRect {
  if (key) {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as FloatRect | null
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
 * @param key - Optional layout storage key.
 * @param rect - Final position and dimensions.
 */
export function saveRect(key: string | undefined, rect: FloatRect): void {
  if (!key) return
  try {
    localStorage.setItem(key, JSON.stringify(rect))
  } catch (_storageUnavailable) {
    // The in-memory rectangle remains usable with blocked or full storage.
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(min, value), max)
}

/** Fit both axes, keeping the opposite edge stationary during a resize. */
function fitAxis(
  start: number,
  length: number,
  extent: number,
  min = 1,
  max = extent,
  delta = 0,
  leading = false,
  trailing = false,
) {
  const end = start + length
  const available = leading ? end : trailing ? extent - start : extent
  const size = clamp(
    length + (leading ? -delta : trailing ? delta : 0),
    Math.max(1, min),
    Math.max(0, Math.min(extent, max, available)),
  )
  return { start: clamp(leading ? end - size : start, 0, extent - size), size }
}

/**
 * Constrain restored, moved and resized panels with identical parent and size limits.
 * @param rect - Restored rectangle or the rectangle at gesture start.
 * @param parent - Current parent size.
 * @param props - Minimum and maximum panel dimensions.
 * @param handle - Active handle, omitted when fitting an existing layout.
 * @param dx - Horizontal gesture displacement in CSS pixels.
 * @param dy - Vertical gesture displacement in CSS pixels.
 * @returns The bounded rectangle with the opposite resize edges anchored.
 */
export function fit(
  rect: FloatRect,
  parent: Size,
  props: AgentChatViewProps,
  handle?: ResizeDirection | 'move',
  dx = 0,
  dy = 0,
): FloatRect {
  const { minSize, maxSize } = props
  const origin = handle === 'move' ? movedRect(rect, dx, dy) : rect
  const x = fitAxis(
    origin.x,
    origin.width,
    parent.width,
    minSize?.width,
    maxSize?.width,
    dx,
    handle?.includes('left'),
    handle?.includes('right'),
  )
  const y = fitAxis(
    origin.y,
    origin.height,
    parent.height,
    minSize?.height,
    maxSize?.height,
    dy,
    handle?.includes('top'),
    handle?.includes('bottom'),
  )
  return { x: x.start, y: y.start, width: x.size, height: y.size }
}
