/** The shell supplies the renderer for workspace panels and the Plugins page. */
import { useLayoutEffect } from 'react'
import type { ConversationViewsProps, WorkspaceSelectedHandler } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsRenderFactories, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ChatText } from '../locales.ts'
import { PluginsChat, type PluginsChatProps } from '../panel/PluginsChat.tsx'
import { Failure, Loading } from './SessionContent.tsx'

/** The panel supplies feedback in its current language and owns the retry action. */
export interface ConversationFeedback {
  t: ChatText
  retry: () => void
}
declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    /** Private Session content for AgentChatView. Business plugins embed the view directly. */
    'embeddedAgentChat.conversation': {
      kind: 'single'
      scope: 'session'
      owner: ConversationFeedback
    }
  }
}

/** Session binding and child dispatch authorized by the mounted shell entry. */
export type ConversationRenderer = PropsRenderSlots<'embeddedAgentChat.conversation'>
type BridgeProps = ConversationRenderer & PluginsChatProps & Pick<PropsRuntime<'shell.overlay'>, 'usePanelInfo'> & {
  connect: (renderer: ConversationRenderer) => (() => void) | undefined
}
type ConversationProps = PropsRuntime<'embeddedAgentChat.conversation'> & PropsRenderFactories

/**
 * Share only the renderer capabilities bound to this mounted registration.
 * @param props - Shell hooks, authorized child dispatch and this installation's view and connection callback.
 * @returns The built-in chat only for the current visit to Plugins.
 */
export function RendererBridge(props: BridgeProps) {
  const { SessionProvider, renderSlot, connect, usePanelInfo, useSessions, useChat, AgentChatView } = props
  const onPlugins = usePanelInfo(info => info.activePanelId === 'plugins')
  useLayoutEffect(() => connect({ SessionProvider, renderSlot }), [connect, SessionProvider, renderSlot])
  if (!onPlugins) return null
  return <PluginsChat useSessions={useSessions} useChat={useChat} AgentChatView={AgentChatView} />
}

/** The workspace owns Session selection. The embedded view has no Hero picker or draft to adopt. */
const ignoreWorkspacePick: WorkspaceSelectedHandler = () => Promise.resolve()

function ChatOnly({ renderSlot }: ConversationViewsProps) {
  return renderSlot('conversation.session', { view: 'chat' })
}

/**
 * Keep the embedded Composer docked even for an existing blank Session.
 * @param props - Session-scoped renderer capabilities and the owning panel’s retry action.
 * @returns The Chat view and Composer or the current Session status.
 */
export function Conversation({ useSession, renderFactorySlot, retry, t }: ConversationProps) {
  const state = useSession(session => session.openState)
  const failure = <Failure t={t} retry={retry} />
  if (state === 'error') return failure
  if (state !== 'open') return <Loading t={t} />
  return renderFactorySlot(
    'conversation.content',
    { variant: 'embedded', phase: 'active', hero: false, onWorkspaceSelected: ignoreWorkspacePick },
    {
      slots: { views: ChatOnly },
      fallback: failure,
    },
  )
}
