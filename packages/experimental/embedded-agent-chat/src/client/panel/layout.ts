/** Panel geometry in the positioned parent's coordinate system. */
import { movedRect, type FloatRect, type Size } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import type { Resizable, ResizeDirection, SizeConstraints } from './props.ts'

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
 * Resolve handles in a stable order and drop duplicates.
 * @param resizable - All, selected or no resize directions.
 * @returns Enabled handles.
 */
export function resizeHandles(resizable: Resizable | undefined): ResizeDirection[] {
  if (resizable === true) return directions
  if (!resizable) return []
  return directions.filter(edge => resizable.includes(edge))
}

/**
 * Fit one panel dimension to its limits, giving the upper bound priority.
 * @param length - Requested size in CSS pixels.
 * @param available - Space on this axis.
 * @param min - Lower bound, defaulting to one pixel.
 * @param max - Upper bound, defaulting to the available space.
 * @returns The constrained length.
 */
export function clampLength(length: number, available: number, min = 1, max = available): number {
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
 * Fit a requested layout inside the container.
 * @param rect - Panel position and size before applying current constraints.
 * @param containerSize - Available space in the workspace.
 * @param props - Minimum and maximum panel dimensions.
 * @returns The nearest position and size that fit.
 */
export function clampRect(rect: FloatRect, containerSize: Size, props: SizeConstraints): FloatRect {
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
export function transformRect(transform: PanelTransform, containerSize: Size, props: SizeConstraints): FloatRect {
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
