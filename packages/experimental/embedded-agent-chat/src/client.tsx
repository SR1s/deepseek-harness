/** Browser entry. Cordis owns the service, dependent registrations and their cleanup. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { AgentChatView } from './client/panel/AgentChatView.tsx'
import { Conversation, RendererBridge, type ConversationRenderer } from './client/conversation/Conversation.tsx'
import { injectSlots } from './client/inject-slots.ts'
import { defaultText, en, zh } from './client/locales.ts'
import { providerFor, unavailable, type Runtime } from './client/runtime.tsx'

export { AgentChatView }
export type { AgentChatViewProps, ResizeDirection } from './client/panel/props.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Both components share this Client installation's React context. */
    embeddedAgentChat: {
      readonly AgentChatProvider: ReturnType<typeof providerFor>
      readonly AgentChatView: typeof AgentChatView
    }
  }
}

/** Install the fallback even while required services are missing. */
export const inject: string[] = []

/**
 * Bind the renderer to the conversation services. Optional translations only update panel copy.
 * @param ctx - Client plugin scope.
 */
export function apply(ctx: Context): void {
  const runtime = createSnapshotStore<Runtime>(unavailable)
  ctx.reflect.provide('embeddedAgentChat', { AgentChatProvider: providerFor(runtime), AgentChatView })

  ctx.inject(['slots', 'sessions', 'uiSession', 'uiWorkspace', 'uiConversation'], (scope) => {
    // Chat declares its flow only after Conversation has registered the content factory.
    injectSlots(scope.slots, ['conversation.chat.flow', 'shell.overlay'], () => registerConversation(scope, runtime))
  })

  ctx.inject(['locale'], (scope) => {
    const { locale } = scope
    scope.effect(() => locale.register('embeddedAgentChat', { en, zh }))
    const t = locale.bind('embeddedAgentChat')
    const refreshText = (): void => {
      runtime.set({ ...runtime.getSnapshot(), t })
    }
    scope.effect(() => locale.subscribe(refreshText))
    scope.effect(() => () => {
      runtime.set({ ...runtime.getSnapshot(), t: defaultText })
    })
    refreshText()
  })
}

function* registerConversation(ctx: Context, runtime: SnapshotStore<Runtime>) {
  const { slots, sessions, uiWorkspace } = ctx
  const registration = new AbortController()
  const { signal } = registration

  function connect(renderer: ConversationRenderer) {
    if (signal.aborted) return
    const chat = { sessions, uiWorkspace, signal, renderer }
    function disconnect() {
      signal.removeEventListener('abort', disconnect)
      if (runtime.getSnapshot().chat === chat) runtime.set({ ...runtime.getSnapshot(), chat: undefined })
    }
    signal.addEventListener('abort', disconnect)
    runtime.set({ ...runtime.getSnapshot(), chat })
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
