/** Browser entry. Cordis owns the service, dependent registrations and their cleanup. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { AgentChatView } from './client/panel/AgentChatView.tsx'
import { Conversation, ConversationOutlets } from './client/conversation/Conversation.tsx'
import { defaultText, en, zh } from './client/locales.ts'
import { providerFor, unavailable, type ChatGeneration, type Destination, type Runtime } from './client/runtime.tsx'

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

type SlotKey = Parameters<SlotRegistry['inject']>[0]
type SlotKeys = readonly [SlotKey, ...SlotKey[]]
type SlotSetup = Parameters<SlotRegistry['inject']>[1]

// Each declaration owns the next subscription, so losing any slot tears down the contribution.
function injectSlots(
  slots: SlotRegistry,
  [first, second, ...rest]: SlotKeys,
  setup: SlotSetup,
): ReturnType<SlotRegistry['inject']> {
  if (second === undefined) return slots.inject(first, setup)

  return slots.inject(first, () => injectSlots(slots, [second, ...rest], setup))
}

function* registerConversation(ctx: Context, runtime: SnapshotStore<Runtime>) {
  const { slots, sessions, uiWorkspace } = ctx
  const outlets = createSnapshotStore<readonly Destination[]>([])
  const lifetime = new AbortController()
  const chat: ChatGeneration = {
    signal: lifetime.signal,
    sessions,
    uiWorkspace,
    mount(destination) {
      outlets.set([...outlets.getSnapshot(), destination])
      return () => {
        outlets.set(outlets.getSnapshot().filter(item => item !== destination))
      }
    },
  }
  yield slots.register(
    {
      name: 'shell.overlay',
      id: 'embedded-agent-chat',
      children: { 'embeddedAgentChat.conversation': { kind: 'single', scope: 'session' } },
      inject: () => ({ hooks: { outlets, panel: runtime } }),
    },
    ConversationOutlets,
  )
  yield slots.register(
    {
      name: 'embeddedAgentChat.conversation',
      inject: () => ({ hooks: { panel: runtime } }),
    },
    Conversation,
  )
  runtime.set({ ...runtime.getSnapshot(), chat })
  yield () => {
    runtime.set({ ...runtime.getSnapshot(), chat: undefined })
    outlets.set([])
    lifetime.abort()
  }
}
