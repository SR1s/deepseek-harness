/** The shell supplies the renderer. The workspace owns the rendered subtree. */
import { useLayoutEffect } from 'react'
import type { ConversationViewsProps, WorkspaceSelectedHandler } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsRenderFactories, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { FullscreenChat, type FullscreenChatProps } from '../panel/FullscreenChat.tsx'
import type { ChatText } from '../locales.ts'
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
type BridgeProps = ConversationRenderer & FullscreenChatProps & Pick<PropsRuntime<'shell.overlay'>, 'rightbarFullscreen'> & {
  connect: (renderer: ConversationRenderer) => (() => void) | undefined
}
type ConversationProps = PropsRuntime<'embeddedAgentChat.conversation'> & PropsRenderFactories

/**
 * Share only the renderer capabilities bound to this mounted registration.
 * @param props - Session scope, authorized child dispatch and the installation's connection callback.
 * @returns The built-in chat while the right sidebar covers the frame.
 */
export function RendererBridge({ SessionProvider, renderSlot, connect, rightbarFullscreen, ...chat }: BridgeProps) {
  useLayoutEffect(() => connect({ SessionProvider, renderSlot }), [connect, SessionProvider, renderSlot])
  return rightbarFullscreen ? <FullscreenChat {...chat} /> : null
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
