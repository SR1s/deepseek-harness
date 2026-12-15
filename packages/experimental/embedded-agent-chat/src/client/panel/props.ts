/** Public inputs for a single workspace-owned panel. */
import type { ReactNode } from 'react'
import type { FloatRect, Size } from '@deepseek-ai/dsh-client-ui-dockkit/client'

/** Edges and corners, relative to the panel. */
export type ResizeDirection =
  'top' | 'bottom' | 'left' | 'right' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

/** Visibility and Session selection are controlled independently of layout. */
export interface AgentChatViewProps {
  /** Collapsing unmounts the editor and keeps an opened Session retained. */
  open: boolean
  /** The owner may use the reason to decide whether to accept the collapse request. */
  onOpenChange: (open: boolean, reason: 'collapse-button' | 'outside-pointer') => void
  /** Blank selects no Session. Other IDs are matched exactly, including spaces. */
  sessionId?: string | null
  /** Visible level-two heading and accessible name of this panel. */
  title: string
  /** Only interactive panels read and save a rectangle under this namespace. */
  persistenceKey?: string
  /** Initial coordinates in the positioned parent, unless a saved layout wins. */
  initialPosition?: Pick<FloatRect, 'x' | 'y'>
  /** Initial dimensions in CSS pixels, unless a saved layout wins. */
  initialSize?: Size
  /** The parent and maximum size take precedence over a larger minimum. */
  minSize?: Size
  maxSize?: Size
  /** Enable movement with the title or arrow keys. Defaults to false. */
  draggable?: boolean
  /** True enables all eight handles. Defaults to false. */
  resizable?: boolean | ResizeDirection[]
  icon?: ReactNode
  className?: string
}
