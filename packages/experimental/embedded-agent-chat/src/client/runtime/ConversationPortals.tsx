/** Official Conversation renderer integration for visible embedded chats. */
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ConversationViewsProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsRenderFactories, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { createPortal } from 'react-dom'

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    embeddedAgentChat: unknown
    sidebarChat: unknown
    sidechat: unknown
  }
}

type ConversationSlot = 'embeddedAgentChat.conversation'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    /**
     * The Runtime's session-scoped body. The registered Conversation receives the bound Session and renderer factory seat.
     * The slot is empty when the Runtime is unavailable.
     */
    'embeddedAgentChat.conversation': { kind: 'single'; scope: 'session' }
  }
}

/** A visible chat occurrence and the DOM target for its official Conversation. */
export interface PortalRequest {
  readonly id: string
  readonly reference: SessionReference
  readonly target: HTMLElement
  readonly busyLabel: string
}

type PortalProps = PropsRuntime<'shell.overlay'> &
  PropsRenderSlots<ConversationSlot> & { useRequests: <T>(select: (requests: readonly PortalRequest[]) => T) => T }

function FixedChatView({ renderSlot }: ConversationViewsProps) {
  return renderSlot('conversation.session', { view: 'chat' })
}

/**
 * Render the official Conversation factory for a bound Session.
 * @param props - Renderer factory access for the Session slot.
 * @returns The embedded Conversation with the chat view selected.
 */
export function ConversationContent({ renderFactorySlot }: PropsRuntime<ConversationSlot> & PropsRenderFactories) {
  return renderFactorySlot(
    'conversation.content',
    {
      variant: 'embedded',
      phase: 'active',
      hero: false,
      onWorkspaceSelected: () => Promise.resolve(),
    },
    { slots: { views: FixedChatView } },
  )
}

function Occurrence({ request, owner, first }: { request: PortalRequest; owner: PortalProps; first: boolean }) {
  const { SessionProvider, renderSlot, usePanelInfo, useSessionRetainInfo } = owner
  const retain = useSessionRetainInfo(request.reference.sessionId)?.retainedBy
  const mainVisible = usePanelInfo(info => info.activePanelId === null)
  const occupied =
    !first ||
    (mainVisible && retain?.mainView !== undefined) ||
    retain?.sidebarChat !== undefined ||
    retain?.sidechat !== undefined
  return createPortal(
    occupied ? (
      <p role="status">{request.busyLabel}</p>
    ) : (
      <SessionProvider session={request.reference}>{renderSlot('embeddedAgentChat.conversation', {})}</SessionProvider>
    ),
    request.target,
  )
}

/**
 * Render each visible occurrence under the official renderer and arbitrate Composer ownership.
 * @param props - Overlay slot capabilities and its visible occurrence source.
 * @returns Portals into the targets supplied by mounted chats.
 */
export function EmbeddedConversationPortals(props: PortalProps) {
  const requests = props.useRequests(value => value)
  const editors = new Set<string>()
  return (
    <>
      {requests.map((request) => {
        const id = request.reference.sessionId
        const first = !editors.has(id)
        editors.add(id)
        return <Occurrence key={request.id} request={request} owner={props} first={first} />
      })}
    </>
  )
}
