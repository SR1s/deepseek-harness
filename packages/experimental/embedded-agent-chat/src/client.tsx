/** Browser entry. Cordis owns the service, dependent registrations and their cleanup. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createSnapshotStore, type ObservableSnapshot, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { agentChatViewFor } from './client/panel/AgentChatView.tsx'
import { ConversationFrame, FullscreenChat, type FullscreenChatInjected } from './client/panel/FullscreenChat.tsx'
import type { AgentChatViewProps } from './client/panel/props.ts'
import { Conversation, RendererBridge, type ConversationRenderer } from './client/conversation/Conversation.tsx'
import { injectSlots } from './client/inject-slots.ts'
import { bindChatText } from './client/locales.ts'
import { unavailable, type AgentChatDependencies } from './client/runtime.ts'

export type { AgentChatViewProps, ResizeDirection } from './client/panel/props.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** The panel subscribes to this installation's runtime and translations. */
    embeddedAgentChat: {
      readonly AgentChatView: (props: AgentChatViewProps) => React.JSX.Element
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
  const store = createSnapshotStore<AgentChatDependencies>(unavailable)
  const AgentChatView = agentChatViewFor(store)
  ctx.reflect.provide('embeddedAgentChat', { AgentChatView })

  ctx.inject(['locale'], (scope) => {
    bindChatText(scope, store)
  })

  ctx.inject(['slots', 'sessions', 'uiSession', 'uiWorkspace', 'uiConversation'], (scope) => {
    // Chat declares its flow only after Conversation has registered the content factory.
    injectSlots(scope.slots, ['conversation.chat.flow', 'shell.overlay'], () => registerConversation(scope, store))

    scope.inject(['layout', 'sidebarRight', 'locale'], (shell) => {
      const { layout, slots } = shell
      const sidebarRight = shell.get('sidebarRight') as {
        readonly mounted: ObservableSnapshot<SessionId | undefined>
        isFullscreen(): boolean
      }
      // The layout source notifies on frame geometry reports. The sidebar's
      // mounted source only notifies when the on-screen Session changes.
      const fullscreenSession = {
        getSnapshot: () => sidebarRight.isFullscreen() ? sidebarRight.mounted.getSnapshot() : undefined,
        subscribe(listener: () => void) {
          const offLayout = layout.panelInfo.subscribe(listener)
          const offSession = sidebarRight.mounted.subscribe(listener)
          return () => {
            offLayout()
            offSession()
          }
        },
      }
      injectSlots(slots, ['conversation.chat.flow', 'shell.overlay', 'conversation.hero.frame'], function* () {
        const expanded = createSnapshotStore(false)
        const setOpen = (open: boolean) => { expanded.set(open) }
        yield slots.register({
          name: 'conversation.hero.frame',
          id: 'embedded-agent-chat.fullscreen',
          inject: () => ({ hooks: { expanded } }),
        }, ConversationFrame)
        yield slots.register({
          name: 'shell.overlay',
          id: 'embedded-agent-chat.fullscreen',
          locale: 'embeddedAgentChat',
          inject: (): FullscreenChatInjected => ({ AgentChatView, setOpen, hooks: { fullscreenSession, expanded } }),
        }, FullscreenChat)
      })
    })
  })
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
