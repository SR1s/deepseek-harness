/** Size steps for a floating panel, derived from the current workspace and displayed height. */
import type { Size } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import { clampLength } from '../panel/layout.ts'
import type { AgentChatViewProps, SizeConstraints } from '../panel/props.ts'
import type { StoredLayout } from './layout.ts'

const step = 0.8

function presetSize(container: Size, limits: SizeConstraints, scale: number): Size {
  const { minSize, maxSize } = limits
  const height = clampLength(Math.round(container.height * scale), container.height, minSize?.height, maxSize?.height)
  const width = clampLength(Math.round(height * 14 / 15), container.width, minSize?.width, maxSize?.width)
  return { width, height }
}

/**
 * Keep the lower-right corner in place until the new size reaches the top or left edge.
 * @param limits - The panel's size constraints.
 * @param layout - The floating view's single owner of initial and committed geometry.
 * @returns Bindings for the first nonempty measurement and subsequent title double-clicks.
 */
export function sizePresets(
  limits: SizeConstraints,
  layout: StoredLayout,
): Pick<AgentChatViewProps, 'layoutRef' | 'onTitleDoubleClick'> {
  const { initializeSize, onRectChange } = layout
  return {
    ...(initializeSize && {
      layoutRef(measurement) {
        const container = measurement?.containerSize
        if (container?.width && container.height) initializeSize(presetSize(container, limits, step))
      },
    }),
    onTitleDoubleClick({ containerSize, displayRect: start }) {
      if (!containerSize.width || !containerSize.height) return
      const small = presetSize(containerSize, limits, step * step)
      const medium = presetSize(containerSize, limits, step)
      const large = presetSize(containerSize, limits, 1)
      const { width, height } = [small, medium, large].find(size => size.height > start.height) ?? small
      if (height === start.height && width === start.width) return

      const x = Math.max(0, start.x + start.width - width)
      const y = Math.max(0, start.y + start.height - height)
      onRectChange({ x, y, width, height }, start)
    },
  }
}
