/** Rendering inputs and workspace controls for an embedded chat panel. */
import type { ComponentType, ReactNode, RefObject } from 'react'
import type { FloatRect, Size } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { useChatSession } from '../conversation/session.ts'
import type { AgentChatDependencies } from '../runtime.ts'

/** Edges and corners, relative to the panel. */
export type ResizeDirection =
  'top' | 'bottom' | 'left' | 'right' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

/** One title bar button. The owner supplies a stable ID and localized accessible name and tooltip. */
export interface AgentChatAction {
  id: string
  label: string
  icon: ComponentType<{ size: number }>
  /** An unavailable action stays visible and disabled, with its tooltip. */
  onClick: (() => void) | undefined
}

/** Read-only geometry in CSS pixels, including any active gesture preview. */
export interface AgentChatLayout {
  readonly containerSize: Size
  readonly displayRect: FloatRect
}

/** Inputs for a mounted view, including the installation and its current Session. */
export interface AgentChatViewInternalProps extends AgentChatDependencies, ReturnType<typeof useChatSession> {
  sessionId: SessionId | undefined
  /** Visible level-two heading and accessible name of this panel. */
  title: string
  /** The parent and maximum size take precedence over a larger minimum. */
  minSize?: Size
  maxSize?: Size
  /** Enable movement with the title or arrow keys. Defaults to false. */
  draggable?: boolean
  /** True enables all eight handles. Defaults to false. */
  resizable?: boolean | ResizeDirection[]
  icon?: ReactNode
  className?: string
  /** Desired position and size relative to the positioned parent, before constraints. */
  rect: FloatRect
  /** On release, propose a changed rectangle and its displayed starting point. Ignore to reject. */
  onRectChange?: (rect: FloatRect, start: FloatRect) => void
  /** Current measurement while visible. Changes to bounds alone never request a layout edit. */
  layoutRef?: RefObject<AgentChatLayout | null>
  /** A native press outside every panel and its React portals. The event remains unconsumed. */
  onOutsidePointerDown?: (event: PointerEvent) => void
  /** Omit to render a heading without actions. */
  actions?: readonly AgentChatAction[]
  /** Localized action feedback, announced independently of Session errors. */
  alert?: string
}

/** The owner commits visibility and layout. The view never reads or writes storage. */
export interface AgentChatViewProps extends Pick<AgentChatViewInternalProps,
  | 'title' | 'minSize' | 'maxSize' | 'draggable' | 'resizable' | 'icon' | 'className'
  | 'rect' | 'onRectChange' | 'layoutRef' | 'onOutsidePointerDown' | 'actions' | 'alert'
> {
  /** Collapsing unmounts the editor and keeps an opened Session retained. */
  open: boolean
  /** Blank selects no Session. Other IDs are matched exactly, including spaces. */
  sessionId?: string | null
}
