/** Client Loader entry and public React exports for Embedded Agent Chat. */
import type { Context } from '@deepseek-ai/cordis'
import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import { Conversation, ConversationOutlet } from './ConversationOutlet.tsx'
import { en, zh, type ChatTranslate } from './locales.ts'
import {
  CHAT_RUNTIME_SOURCE, createChatGeneration, createConversationMounts, UNAVAILABLE_CHAT,
  type ChatRuntime, type ChatRuntimeSnapshot,
} from './runtime.ts'

export { AgentChatProvider, AgentChatView } from './AgentChatView.tsx'
export type { AgentChatViewProps, ResizeDirection } from './types.ts'

/**
 * Provide the React Runtime handle and assemble its capabilities in injected scopes.
 * @param ctx - Client Loader plugin context.
 */
export function apply(ctx: Context): void {
  const runtime = createSnapshotStore<ChatRuntimeSnapshot>(UNAVAILABLE_CHAT)
  ctx.reflect.provide('embeddedAgentChat', { [CHAT_RUNTIME_SOURCE]: runtime } satisfies ChatRuntime)

  ctx.inject(['locale'], (scope) => {
    const locale = scope.locale
    scope.effect(() => locale.register('embeddedAgentChat', { en, zh }), 'embedded chat dictionaries')
    scope.effect(() => {
      const translate = locale.bind('embeddedAgentChat')
      const publish = () => {
        const t: ChatTranslate = key => translate(key)
        runtime.set({ ...runtime.getSnapshot(), t })
      }
      publish()
      const unsubscribe = locale.subscribe(publish)
      return () => {
        unsubscribe()
        runtime.set({ ...runtime.getSnapshot(), t: UNAVAILABLE_CHAT.t })
      }
    }, 'embedded chat locale')
  })

  ctx.inject(['slots', 'connection', 'sessions', 'uiSession', 'uiConversation', 'uiWorkspace', 'locale'], (scope) => {
    const { slots, sessions, uiWorkspace } = scope
    const connection = scope.get('connection') as ConnectionHandle
    slots.inject('shell.overlay', function* () {
      const mounts = createConversationMounts()
      yield slots.register({
        name: 'shell.overlay',
        id: 'embedded-agent-chat',
        locale: 'embeddedAgentChat',
        children: { 'embeddedAgentChat.conversation': { kind: 'single', scope: 'session' } },
        inject: () => ({ hooks: { conversationMounts: mounts } }),
      }, ConversationOutlet)
      yield slots.register({
        name: 'embeddedAgentChat.conversation', locale: 'embeddedAgentChat',
      }, Conversation)
      yield scope.effect(() => {
        let chatEntry: ReturnType<typeof slots.entries>[number] | undefined
        let generation: ReturnType<typeof createChatGeneration> | undefined
        const reconcile = () => {
          const next = slots.entries('conversation.view').find(entry => entry.options.id === 'chat')
          if (chatEntry === next) return
          chatEntry = next
          generation?.[Symbol.dispose]()
          generation = next === undefined ? undefined : createChatGeneration(sessions, uiWorkspace, connection.generation, mounts)
          runtime.set({ ...runtime.getSnapshot(), generation })
        }
        const unsubscribe = slots.subscribe('conversation.view', reconcile)
        reconcile()
        return () => {
          unsubscribe()
          generation?.[Symbol.dispose]()
          runtime.set({ ...runtime.getSnapshot(), generation: undefined })
        }
      }, 'embedded chat capabilities')
    })
  })
}
