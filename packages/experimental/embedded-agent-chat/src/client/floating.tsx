/** Compose the built-in floating window from controlled view inputs. */
import { useSyncExternalStore } from 'react'
import { pick } from '@deepseek-ai/cosmokit'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { collapseBehavior, useSessionNavigation, type OpenChangeHandler } from './behaviors/actions.ts'
import { storedLayoutPropsKeys, useStoredLayout, type StoredLayoutOptions } from './behaviors/layout.ts'
import { sizePresets } from './behaviors/size-presets.ts'
import type { ChatText } from './locales.ts'
import type { AgentChatAction, AgentChatViewProps } from './panel/props.ts'
import type { agentChatViewFor } from './panel/AgentChatView.tsx'
import type { ChatRuntime } from './runtime.ts'

/** The workspace controls visibility. The floating window owns layout and navigation. */
export interface FloatingAgentChatViewProps extends
  Pick<AgentChatViewProps, 'open' | 'sessionId' | 'title' | 'minSize' | 'maxSize' | 'icon' | 'className' | 'renderClosed'>,
  StoredLayoutOptions {
  /** The workspace may decline a request by leaving open unchanged. */
  onOpenChange: OpenChangeHandler
  /** Match the title action to the workspace's collapsed presentation. */
  collapseButton?: Pick<AgentChatAction, 'icon' | 'label'>
}

/**
 * Bind the floating window to the same installation as its controlled view.
 * @param AgentChatView - The installation's bound view.
 * @param store - Workspace navigation and panel translations.
 * @returns A window with stored layout, navigation and collapse actions.
 */
export function floatingAgentChatViewFor(
  AgentChatView: ReturnType<typeof agentChatViewFor>,
  store: ObservableSnapshot<{ runtime: Pick<ChatRuntime, 'uiWorkspace'> | undefined; t: ChatText }>,
) {
  const subscribe = store.subscribe.bind(store)
  const getSnapshot = store.getSnapshot.bind(store)

  return function FloatingAgentChatView(props: FloatingAgentChatViewProps) {
    const {
      onOpenChange, collapseButton, sizePresets: presetsEnabled,
      persistenceKey: _key, initialPosition: _position, initialSize: _size, ...viewProps
    } = props
    const { runtime, t } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
    const openSession = runtime?.uiWorkspace.openSession.bind(runtime.uiWorkspace)
    const sessionId = props.sessionId?.trim() ? SessionId(props.sessionId) : undefined
    const layout = useStoredLayout(props)
    const { action: navigate, ...feedback } = useSessionNavigation(sessionId, openSession, t)
    const collapse = collapseBehavior(onOpenChange, t)

    return (
      <AgentChatView
        {...viewProps}
        {...pick(layout, storedLayoutPropsKeys)}
        {...(presetsEnabled && sizePresets(props, layout))}
        {...feedback}
        actions={[navigate, { ...collapse.action, ...collapseButton }]}
        onOutsidePointerDown={collapse.onOutsidePointerDown}
      />
    )
  }
}
