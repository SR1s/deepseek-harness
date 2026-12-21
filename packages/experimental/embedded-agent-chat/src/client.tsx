/** Browser entry. Cordis owns the service, dependent registrations and their cleanup. */
import { useSyncExternalStore } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { ChatPanel } from './client/panel/AgentChatView.tsx'
import type { AgentChatViewProps } from './client/panel/props.ts'
import { useFloatingBehavior } from './client/floating/behavior.ts'
import type { FloatingAgentChatViewProps } from './client/floating/props.ts'
import { Conversation, RendererBridge, type ConversationRenderer } from './client/conversation/Conversation.tsx'
import { injectSlots } from './client/inject-slots.ts'
import { bindChatText } from './client/locales.ts'
import { unavailable, type AgentChatDependencies } from './client/runtime.ts'

export type { FloatingAgentChatViewProps } from './client/floating/props.ts'
export type { AgentChatAction, AgentChatLayout, AgentChatViewProps, ResizeDirection } from './client/panel/props.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** The panel subscribes to this installation's runtime and translations. */
    embeddedAgentChat: ReturnType<typeof agentChatViewsFor>
  }
}

/** Install the fallback even while required services are missing. */
export const inject: string[] = []

/**
 * Bind the renderer to the conversation services. Optional translations only update panel copy.
 * @param ctx - Client plugin scope.
 */
export function apply(ctx: Context): void {
  const store = createSnapshotStore<AgentChatDependencies>(unavailable)
  ctx.reflect.provide('embeddedAgentChat', agentChatViewsFor(store))

  ctx.inject(['slots', 'sessions', 'uiSession', 'uiWorkspace', 'uiConversation'], (scope) => {
    // Chat declares its flow only after Conversation has registered the content factory.
    injectSlots(scope.slots, ['conversation.chat.flow', 'shell.overlay'], () => registerConversation(scope, store))
  })

  ctx.inject(['locale'], (scope) => {
    bindChatText(scope, store)
  })
}

// Bind both component types once. A service replacement only changes the snapshot.
function agentChatViewsFor(store: SnapshotStore<AgentChatDependencies>) {
  const subscribe = store.subscribe.bind(store)
  const getSnapshot = store.getSnapshot.bind(store)

  function usePanelDependencies(id: string | null | undefined) {
    const { runtime, t } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
    const sessionId = id?.trim() ? SessionId(id) : undefined
    return { runtime, t, sessionId }
  }

  function AgentChatView(props: AgentChatViewProps) {
    const dependencies = usePanelDependencies(props.sessionId)
    return <ChatPanel {...props} {...dependencies} />
  }

  function FloatingAgentChatView(props: FloatingAgentChatViewProps) {
    const dependencies = usePanelDependencies(props.sessionId)
    const { runtime, t, sessionId } = dependencies
    const openSession = runtime?.uiWorkspace.openSession.bind(runtime.uiWorkspace)
    const view = useFloatingBehavior(props, sessionId, openSession, t)
    return <ChatPanel {...view} {...dependencies} />
  }

  return { AgentChatView, FloatingAgentChatView } as const
}

function* registerConversation(ctx: Context, store: SnapshotStore<AgentChatDependencies>) {
  const { slots, sessions, uiWorkspace } = ctx
  const registration = new AbortController()
  const { signal } = registration

  function connect(renderer: ConversationRenderer) {
    if (signal.aborted) return
    const runtime = { sessions, uiWorkspace, signal, renderer }
    function disconnect() {
      signal.removeEventListener('abort', disconnect)
      if (store.getSnapshot().runtime === runtime) store.set({ ...store.getSnapshot(), runtime: undefined })
    }
    signal.addEventListener('abort', disconnect)
    store.set({ ...store.getSnapshot(), runtime })
    return disconnect
  }

  yield slots.register(
    {
      name: 'shell.overlay',
      id: 'embedded-agent-chat',
      children: { 'embeddedAgentChat.conversation': { kind: 'single', scope: 'session' } },
      inject: () => ({ connect }),
    },
    RendererBridge,
  )
  yield slots.register({ name: 'embeddedAgentChat.conversation' }, Conversation)
  // Retire the renderer before Cordis removes its child or React unmounts the bridge.
  yield () => {
    registration.abort()
  }
}
