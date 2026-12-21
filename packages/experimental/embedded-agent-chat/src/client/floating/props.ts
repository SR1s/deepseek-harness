/** Inputs for the built-in floating window behavior. */
import type { FloatRect, Size } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import type { ChatPanelProps } from '../panel/props.ts'

/** The workspace controls visibility. The floating window owns layout and navigation. */
export interface FloatingAgentChatViewProps extends ChatPanelProps {
  /** The workspace may decline a request by leaving open unchanged. */
  onOpenChange: (open: boolean, reason: 'collapse-button' | 'outside-pointer') => void
  /** Only interactive panels restore and save a rectangle under this namespace. */
  persistenceKey?: string
  /** Initial coordinates in the positioned parent, unless a saved layout wins. */
  initialPosition?: Pick<FloatRect, 'x' | 'y'>
  /** Initial dimensions in CSS pixels, unless a saved layout wins. */
  initialSize?: Size
}
