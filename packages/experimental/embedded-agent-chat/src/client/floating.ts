/** Compose the built-in floating window from controlled view inputs. */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { collapseBehavior, useSessionNavigation, type OpenChangeHandler } from './behaviors/actions.ts'
import { useStoredLayout, type StoredLayoutOptions } from './behaviors/layout.ts'
import type { ChatText } from './locales.ts'
import type { AgentChatViewProps } from './panel/props.ts'
import { selectedSessionId } from './runtime.ts'

/** The workspace controls visibility. The floating window owns layout and navigation. */
export interface FloatingAgentChatViewProps extends
  Pick<AgentChatViewProps, 'open' | 'sessionId' | 'title' | 'minSize' | 'maxSize' | 'icon' | 'className'>,
  StoredLayoutOptions {
  /** The workspace may decline a request by leaving open unchanged. */
  onOpenChange: OpenChangeHandler
}

/**
 * Select the title actions, outside press policy and layout for the floating window.
 * @param props - Workspace selection, visibility, constraints and layout defaults.
 * @param openSession - Navigation for this installation.
 * @param t - Current panel translations.
 * @returns The controlled inputs for AgentChatView.
 */
export function useFloatingViewProps(
  props: FloatingAgentChatViewProps,
  openSession: ((id: SessionId) => void) | undefined,
  t: ChatText,
): AgentChatViewProps {
  const { onOpenChange, persistenceKey: _key, initialPosition: _position, initialSize: _size, ...viewProps } = props
  const layout = useStoredLayout(props)
  const { action: navigate, ...feedback } = useSessionNavigation(selectedSessionId(props.sessionId), openSession, t)
  const collapse = collapseBehavior(onOpenChange, t)
  return {
    ...viewProps,
    ...layout,
    ...feedback,
    actions: [navigate, collapse.action],
    onOutsidePointerDown: collapse.onOutsidePointerDown,
  }
}
