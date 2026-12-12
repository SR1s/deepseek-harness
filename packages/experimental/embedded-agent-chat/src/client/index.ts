/** Browser entry. Cordis owns the service, dependent registrations and their cleanup. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { AgentChatView } from './AgentChatView.tsx'
import { Conversation, ConversationOutlets } from './Conversation.tsx'
import { en, zh } from './locales.ts'
import { providerFor, unavailable, type ChatGeneration, type Destination, type Runtime } from './runtime.tsx'

export { AgentChatView }
export type { AgentChatViewProps, ResizeDirection } from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Both components share this Client installation's React context. */
    embeddedAgentChat: {
      readonly AgentChatProvider: ReturnType<typeof providerFor>
      readonly AgentChatView: typeof AgentChatView
    }
  }
}

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    embeddedAgentChat: unknown
  }
}

/** Install the fallback even while required services are missing. */
export const inject: string[] = []

/**
 * Expose the component pair and bind one renderer contribution per dependency lifetime.
 * @param ctx - Client plugin scope.
 */
export function apply(ctx: Context): void {
  const runtime = createSnapshotStore<Runtime>(unavailable)
  ctx.reflect.provide('embeddedAgentChat', { AgentChatProvider: providerFor(runtime), AgentChatView })

  ctx.inject(['locale'], (scope) => {
    const { locale } = scope
    scope.effect(() => locale.register('embeddedAgentChat', { en, zh }))
    const translate = (): void => {
      runtime.set({ ...runtime.getSnapshot(), t: locale.bind('embeddedAgentChat') })
    }
    scope.effect(() => locale.subscribe(translate))
    scope.effect(() => () => { runtime.set(unavailable) })
    translate()

    scope.inject(['slots', 'sessions', 'uiSession', 'uiWorkspace', 'uiConversation'], (installed) => {
      const { slots } = installed
      slots.inject('conversation.chat.flow', () => slots.inject('shell.overlay', () => registerConversation(installed, runtime)))
    })
  })
}

// The official Chat contribution declares conversation.chat.flow only after
// Conversation has registered its factory. Both registrations share that lifetime.
function* registerConversation(ctx: Context, runtime: SnapshotStore<Runtime>) {
  const { slots, sessions, uiWorkspace } = ctx
  const outlets = createSnapshotStore<readonly Destination[]>([])
  const lifetime = new AbortController()
  const chat: ChatGeneration = {
    signal: lifetime.signal,
    sessions, uiWorkspace,
    mount(destination) {
      outlets.set([...outlets.getSnapshot(), destination])
      return () => { outlets.set(outlets.getSnapshot().filter(item => item !== destination)) }
    },
  }
  yield slots.register({
    name: 'shell.overlay', id: 'embedded-agent-chat', locale: 'embeddedAgentChat',
    children: { 'embeddedAgentChat.conversation': { kind: 'single', scope: 'session' } },
    inject: () => ({ hooks: { outlets } }),
  }, ConversationOutlets)
  yield slots.register({
    name: 'embeddedAgentChat.conversation', locale: 'embeddedAgentChat',
  }, Conversation)
  runtime.set({ ...runtime.getSnapshot(), chat })
  yield () => {
    if (runtime.getSnapshot().chat === chat) runtime.set({ ...runtime.getSnapshot(), chat: undefined })
    outlets.set([])
    lifetime.abort()
  }
}
