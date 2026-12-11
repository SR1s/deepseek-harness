/** Official renderer registration and per-panel Conversation occurrences. */
import { createPortal } from 'react-dom'
import type {
  PropsLocale, PropsRenderFactories, PropsRenderSlots, PropsRuntime, SnapshotSelectorHook,
} from '@deepseek-ai/dsh-client-ui-slots'
import type { ConversationViewsProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { ConversationMount } from './runtime.ts'
import { ChatStatus, sessionFailure } from './status.tsx'

/** Owner props of the plugin’s Session-scoped renderer outlet. */
export interface ConversationOwnerProps {
  /** Reacquire this panel's selected Session after a history failure. */
  retry: () => void
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    /**
     * Session-scoped content outlet owned by Embedded Agent Chat. It receives the
     * retained Session's standard props and a retry callback from the panel.
     * The package supplies one body per outlet. An absent body leaves that panel
     * without a transcript or Composer.
     */
    'embeddedAgentChat.conversation': {
      kind: 'single'
      scope: 'session'
      owner: ConversationOwnerProps
    }
  }
}

function FixedChatView({ renderSlot }: ConversationViewsProps) {
  return renderSlot('conversation.session', { view: 'chat' })
}

const FIXED_CHAT = { views: FixedChatView }

type ConversationProps = PropsRuntime<'embeddedAgentChat.conversation'>
  & PropsRenderFactories & PropsLocale<'embeddedAgentChat'>

/**
 * Render the official embedded Conversation with a fixed Chat view.
 * @param props - Session binding and factory renderer seats from the registration.
 * @returns The DSH transcript and Composer, or inline retry after a Session failure.
 */
export function Conversation({ renderFactorySlot, useSession, retry, t }: ConversationProps) {
  const failure = useSession(sessionFailure)
  if (failure !== undefined) return <ChatStatus state={failure} t={t} retry={retry} />
  return renderFactorySlot('conversation.content', { variant: 'embedded', phase: 'active', hero: false }, {
    slots: FIXED_CHAT,
    fallback: <ChatStatus state="unavailable" t={t} />,
  })
}

type OutletProps = PropsRenderSlots<'embeddedAgentChat.conversation'> & PropsLocale<'embeddedAgentChat'> & {
  useConversationMounts: SnapshotSelectorHook<readonly ConversationMount[]>
}

/**
 * Place renderer-authorized Conversation occurrences in their business panel containers.
 * @param props - Renderer-bound outlets and the current panel targets.
 * @returns Portals in the existing DSH React tree.
 */
export function ConversationOutlet({ SessionProvider, renderSlot, t, useConversationMounts }: OutletProps) {
  const mounts = useConversationMounts(value => value)
  return mounts.map(({ id, reference, target, retry }) => createPortal(
    <SessionProvider session={reference} empty={() => <ChatStatus state="missingSession" t={t} retry={retry} />}>
      {renderSlot('embeddedAgentChat.conversation', { retry })}
    </SessionProvider>,
    target,
    id,
  ))
}
