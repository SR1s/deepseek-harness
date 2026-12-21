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
  const storageKey = layoutStorageKey(props)
  const [layout, setLayout] = useState(() => ({ storageKey, rect: initialRect(props, storageKey) }))

  // Switch namespaces before paint without remounting the Session or editor.
  if (layout.storageKey !== storageKey) {
    setLayout({ storageKey, rect: initialRect(props, storageKey) })
  }

  return {
    rect: layout.rect,
    onRectChange(next, start) {
      // Preserve unedited coordinates and dimensions hidden by temporary bounds.
      const rect = {
        x: next.x === start.x && next.width === start.width ? layout.rect.x : next.x,
        y: next.y === start.y && next.height === start.height ? layout.rect.y : next.y,
        width: next.width === start.width ? layout.rect.width : next.width,
        height: next.height === start.height ? layout.rect.height : next.height,
      }
      setLayout({ storageKey, rect })
      saveRect(storageKey, rect)
    },
  }
}

/**
 * Opt into storage only when the user can change this layout.
 * @param props - Interaction options and persistence namespace.
 * @returns The browser storage key, or undefined for memory-only layouts.
 */
export function layoutStorageKey(props: StoredLayoutOptions): string | undefined {
  const { draggable, resizable, persistenceKey } = props
  if (!persistenceKey || (!draggable && !resizeHandles(resizable).length)) return
  return `dsh.embedded-agent-chat.${persistenceKey}`
}

/**
 * Read only a complete, finite rectangle. Storage is optional even when configured.
 * @param props - Initial position and size for a missing or invalid layout.
 * @param storageKey - Storage key for an interactive panel.
 * @returns A rectangle in parent coordinates, before applying current bounds.
 */
export function initialRect(props: StoredLayoutOptions, storageKey: string | undefined): FloatRect {
  const saved = storageKey && readRect(storageKey)
  if (saved) {
    const { x, y, width, height } = saved
    if ([x, y, width, height].every(Number.isFinite) && width > 0 && height > 0) {
      return { x, y, width, height }
    }
  }
  return { ...(props.initialPosition ?? { x: 0, y: 0 }), ...(props.initialSize ?? { width: 560, height: 600 }) }
}

function readRect(storageKey: string): FloatRect | null {
  try {
    return JSON.parse(localStorage.getItem(storageKey) ?? 'null') as FloatRect | null
  } catch {
    // Blocked storage and malformed JSON both fall back to the caller's defaults.
    return null
  }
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
