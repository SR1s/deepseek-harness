/** Rendering inputs and workspace controls for an embedded chat panel. */
import type { ComponentType, ReactNode, Ref } from 'react'
import type { FloatRect, Size } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { useChatSession } from '../conversation/session.ts'
import type { AgentChatDependencies } from '../runtime.ts'

/** Edges and corners, relative to the panel. */
export type ResizeDirection =
  'top' | 'bottom' | 'left' | 'right' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

/** Enable all handles, disable resizing or select individual handles. */
export type Resizable = boolean | ResizeDirection[]

/** Panel dimensions in CSS pixels, subject to the parent bounds. */
export interface SizeConstraints {
  /** The parent and maximum size take precedence over a larger minimum. */
  minSize?: Size
  maxSize?: Size
}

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
export interface AgentChatViewInternalProps extends
  AgentChatDependencies,
  ReturnType<typeof useChatSession>,
  SizeConstraints {
  sessionId: SessionId | undefined
  /** Render a replacement at the measured layout while keeping the closed panel mounted. */
  renderClosed?: (layout: AgentChatLayout) => ReactNode
  /** Visible level-two heading and accessible name of this panel. */
  title: string
  /** Enable movement with the title or arrow keys. Defaults to false. */
  draggable?: boolean
  /** True enables all eight handles. Defaults to false. */
  resizable?: Resizable
  icon?: ReactNode
  className?: string
  /** Desired position and size relative to the positioned parent, before constraints. */
  rect: FloatRect
  /** On release, propose a changed rectangle and its displayed starting point. Ignore to reject. */
  onRectChange?: (rect: FloatRect, start: FloatRect) => void
  /** Current measurement while visible. Changes to bounds alone never request a layout edit. */
  layoutRef?: Ref<AgentChatLayout>
  /** Report the displayed layout on a title double-click, excluding the action buttons. */
  onTitleDoubleClick?: (layout: AgentChatLayout) => void
  /** A native press outside every panel and its React portals. The event remains unconsumed. */
  onOutsidePointerDown?: (event: PointerEvent) => void
  /** Omit to render a heading without actions. */
  actions?: readonly AgentChatAction[]
  /** Localized action feedback, announced independently of Session errors. */
  alert?: string
}

/** Inputs passed through to the panel without binding the installation or converting the Session ID. */
export const agentChatViewPropsKeys = [
  'renderClosed',
  'title',
  'minSize',
  'maxSize',
  'draggable',
  'resizable',
  'icon',
  'className',
  'rect',
  'onRectChange',
  'layoutRef',
  'onTitleDoubleClick',
  'onOutsidePointerDown',
  'actions',
  'alert',
] as const satisfies readonly (keyof AgentChatViewInternalProps)[]

/** The owner commits visibility and layout. The view never reads or writes storage. */
export interface AgentChatViewProps extends Pick<AgentChatViewInternalProps, typeof agentChatViewPropsKeys[number]> {
  /** Unless renderClosed is supplied, collapsing unmounts the editor and keeps an opened Session retained. */
  open: boolean
  /** Blank selects no Session. Other IDs are matched exactly, including spaces. */
  sessionId?: string | null
}
