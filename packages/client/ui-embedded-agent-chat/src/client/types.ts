/** Business-owned inputs for an embedded Conversation panel. */
import type { ReactNode } from 'react'

/** Edges and corners that can resize the panel. */
export type ResizeDirection =
  | 'top' | 'bottom' | 'left' | 'right'
  | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

/** Controlled visibility, Session selection, and parent-relative panel geometry. */
export interface AgentChatViewProps {
  /** Whether the panel is expanded. */
  open: boolean
  /** Request a visibility change from the owner. */
  onOpenChange: (open: boolean) => void
  /** Existing DSH Session to display. An empty value means no selection. */
  sessionId?: string | null
  /** Visible and accessible title. */
  title: string
  /** Layout namespace. Omit to keep layout in memory. */
  persistenceKey?: string
  /** Initial position in CSS pixels from the parent's top-left corner. */
  initialPosition?: { x: number; y: number }
  /** Initial outer dimensions in CSS pixels. */
  initialSize?: { width: number; height: number }
  /** Minimum outer dimensions, subject to the available parent space. */
  minSize?: { width: number; height: number }
  /** Maximum outer dimensions. */
  maxSize?: { width: number; height: number }
  /** Enable moving the panel by its header. Defaults to false. */
  draggable?: boolean
  /** Enable all resize handles or only the listed directions. Defaults to false. */
  resizable?: boolean | ResizeDirection[]
  /** Optional decorative icon beside the title. */
  icon?: ReactNode
  /** Additional class for the outer panel. */
  className?: string
}
