/** Only renderer-registered components dispatch Session and Conversation slots. */
import { createPortal } from 'react-dom'
import { ErrorBoundary } from 'react-error-boundary'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { ConversationViewsProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { InjectFace, PropsRenderFactories, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { Destination, Runtime } from '../runtime.tsx'
import { Failure, Loading } from './SessionContent.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    /**
     * Private to the optional embedded Chat plugin. The sole occupant receives
     * the panel's retry action and Session scope. Without it the panel shows
     * a retryable error. Business plugins should render AgentChatView.
     */
    'embeddedAgentChat.conversation': { kind: 'single'; scope: 'session'; owner: { retry: () => void } }
  }
}

// A Slot declaring a locale namespace cannot render without the host's locale service.
type TextProps = InjectFace<{ hooks: { panel: ObservableSnapshot<Pick<Runtime, 't'>> } }>
type OutletProps = PropsRenderSlots<'embeddedAgentChat.conversation'> &
  TextProps &
  InjectFace<{ hooks: { outlets: ObservableSnapshot<readonly Destination[]> } }>
type ConversationProps = PropsRuntime<'embeddedAgentChat.conversation'> & PropsRenderFactories & TextProps

/**
 * Project the authorized subtree into each panel's own DOM destination.
 * @param props - Renderer-provided Session scope, child slot and live destinations.
 * @returns Portals for this generation’s open panels.
 */
export function ConversationOutlets({ SessionProvider, renderSlot, useOutlets, usePanel }: OutletProps) {
  const { t } = usePanel(value => value)
  const destinations = useOutlets(value => value)
  return destinations.map(({ id, target, reference, retry }) => {
    const failure = <Failure t={t} retry={retry} />
    return createPortal(
      <ErrorBoundary fallback={failure} resetKeys={[reference]}>
        <SessionProvider session={reference} empty={() => failure}>
          {renderSlot('embeddedAgentChat.conversation', { retry }, { fallback: failure })}
        </SessionProvider>
      </ErrorBoundary>,
      target,
      id,
    )
  })
}

function ChatOnly({ renderSlot }: ConversationViewsProps) {
  return renderSlot('conversation.session', { view: 'chat' })
}

/**
 * Keep the embedded Composer docked even for an existing blank Session.
 * @param props - Session-scoped renderer capabilities and the owning panel’s retry action.
 * @returns The Chat view and Composer or the current Session status.
 */
export function Conversation({ useSession, renderFactorySlot, retry, usePanel }: ConversationProps) {
  const { t } = usePanel(value => value)
  const state = useSession(session => session.openState)
  const failure = <Failure t={t} retry={retry} />
  if (state === 'error') return failure
  if (state !== 'open') return <Loading t={t} />
  return renderFactorySlot(
    'conversation.content',
    { variant: 'embedded', phase: 'active', hero: false },
    {
      slots: { views: ChatOnly },
      fallback: failure,
    },
  )
}
