/** Own a desired rectangle independently of the displayed bounds. */
import { useState } from 'react'
import type { FloatRect, Size } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import { resizeHandles } from '../panel/layout.ts'
import type { AgentChatViewProps } from '../panel/props.ts'

/** Workspace defaults and optional storage for an editable layout. */
export interface StoredLayoutOptions extends Pick<AgentChatViewProps, 'draggable' | 'resizable'> {
  /** Only interactive panels restore and save a rectangle under this namespace. */
  persistenceKey?: string
  /** Initial coordinates in the positioned parent, unless a saved layout wins. */
  initialPosition?: Pick<FloatRect, 'x' | 'y'>
  /** Initial dimensions in CSS pixels, unless a saved layout wins. */
  initialSize?: Size
}

/**
 * Restore layout by namespace without remounting the editor or replacing its Session.
 * @param props - Interaction options, persistence namespace and initial geometry.
 * @returns The desired rectangle and a handler for completed gestures.
 */
export function useStoredLayout(props: StoredLayoutOptions): Pick<AgentChatViewProps, 'rect' | 'onRectChange'> {
  const { persistenceKey, draggable, resizable, initialPosition, initialSize } = props
  const persistenceEnabled = !!persistenceKey && (draggable || resizeHandles(resizable).length > 0)
  const storageKey = persistenceEnabled ? `dsh.embedded-agent-chat.${persistenceKey}` : undefined

  function initialLayout() {
    const saved = storageKey ? readRect(storageKey) : undefined
    const rect = saved ?? { ...(initialPosition ?? { x: 0, y: 0 }), ...(initialSize ?? { width: 560, height: 600 }) }
    return { storageKey, rect }
  }

  const [layout, setLayout] = useState(initialLayout)
  // Switch namespaces before paint without remounting the Session or editor.
  if (layout.storageKey !== storageKey) setLayout(initialLayout())

  return {
    rect: layout.rect,
    onRectChange(next, start) {
      // start and next are bounded for display. Keep the desired position and size on an untouched axis.
      // A move changes only the position. A resize commits both size and position on that axis so the
      // opposite edge stays anchored, even when the container had pushed the starting position inward.
      const rect = {
        x: next.x === start.x && next.width === start.width ? layout.rect.x : next.x,
        y: next.y === start.y && next.height === start.height ? layout.rect.y : next.y,
        width: next.width === start.width ? layout.rect.width : next.width,
        height: next.height === start.height ? layout.rect.height : next.height,
      }
      setLayout({ storageKey, rect })
      if (storageKey) saveRect(storageKey, rect)
    },
  }
}

function readRect(storageKey: string): FloatRect | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as FloatRect | null
    if (!saved) return
    const { x, y, width, height } = saved
    if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return
    return { x, y, width, height }
  } catch {
    // Blocked storage and malformed JSON both fall back to the caller's defaults.
    return
  }
}

function saveRect(storageKey: string, rect: FloatRect): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(rect))
  } catch (_storageUnavailable) {
    // The in-memory rectangle remains usable with blocked or full storage.
  }
}
