/** Render official Conversation occurrences inside the shell's authorized Session scopes. */
import type { Context } from '@deepseek-ai/cordis'
import type { SessionBinding, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ConversationViewsProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {
  InjectFace,
  PropsRenderFactories,
  PropsRenderSlots,
  PropsRuntime,
} from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { createPortal } from 'react-dom'

type ConversationSlot = 'embeddedAgentChat.conversation'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    /** One embedded renderer registration in a Cordis scope. */
    'embeddedAgentChat.conversation': { kind: 'single'; scope: 'session' }
  }
}

interface Request {
  readonly reference: SessionReference
  readonly binding: SessionBinding
  readonly container: HTMLElement
  readonly busy: string
  readonly id: number
}

interface Occurrence extends Request {
  readonly ownsComposer: boolean
}

type OutletProps = PropsRuntime<'shell.overlay'> &
  PropsRenderSlots<ConversationSlot> &
  InjectFace<{
    hooks: { embeddedConversations: SnapshotStore<readonly Occurrence[]> }
  }>

function Outlet({ useEmbeddedConversations, useSessionRetainInfo, SessionProvider, renderSlot }: OutletProps) {
  const requests = useEmbeddedConversations(value => value)
  return requests.map(request => (
    <ConversationPortal
      key={request.id}
      request={request}
      useSessionRetainInfo={useSessionRetainInfo}
      SessionProvider={SessionProvider}
      renderSlot={renderSlot}
    />
  ))
}

type PortalProps = Pick<OutletProps, 'SessionProvider' | 'renderSlot' | 'useSessionRetainInfo'> & {
  request: Occurrence
}

function ConversationPortal({ request, useSessionRetainInfo, SessionProvider, renderSlot }: PortalProps) {
  const reserved = useSessionRetainInfo(request.reference.sessionId, (info) => {
    const retained = info?.retainedBy
    return retained !== undefined && ('mainView' in retained || 'sidebarChat' in retained || 'sidechat' in retained)
  })
  const content =
    reserved || !request.ownsComposer ? (
      <p role="status">{request.busy}</p>
    ) : (
      <SessionProvider session={request.reference}>{renderSlot('embeddedAgentChat.conversation', {})}</SessionProvider>
    )
  return createPortal(content, request.container)
}

function ConversationView({ renderSlot }: ConversationViewsProps) {
  return renderSlot('conversation.session', { view: 'chat' })
}

function ConversationContent({ renderFactorySlot }: PropsRuntime<ConversationSlot> & PropsRenderFactories) {
  return renderFactorySlot(
    'conversation.content',
    {
      variant: 'embedded',
      phase: 'active',
      hero: false,
      onWorkspaceSelected: async () => {},
    },
    {
      slots: { views: ConversationView },
    },
  )
}

/**
 * Register the scoped outlet. The provider and factory renderer are supplied by the registered entries.
 * @param ctx - Cordis child owning both slot registrations.
 * @param generationRequests - visible mounts owned by this dependency generation.
 */
export function registerOutlet(
  ctx: Context,
  generationRequests: SnapshotStore<readonly Occurrence[]>,
): Iterable<() => void> {
  return (function* () {
    yield ctx.slots.register(
      {
        name: 'shell.overlay',
        id: 'embedded-agent-chat',
        children: { 'embeddedAgentChat.conversation': { kind: 'single', scope: 'session' } },
        inject: () => ({ hooks: { embeddedConversations: generationRequests } }),
      },
      Outlet,
    )
    yield ctx.slots.register({ name: 'embeddedAgentChat.conversation' }, ConversationContent)
  })()
}

/**
 * Own the visible requests for this renderer, reserving one Composer per local Session.
 * @returns a reactive list and the operation for mounting one visible occurrence.
 */
export function conversationOutlet() {
  const displayed = createSnapshotStore<readonly Occurrence[]>([])
  const requests = new Set<Request>()
  let nextId = 0

  function update(): void {
    const claimed = new Set<SessionBinding['session']>()
    displayed.set(
      [...requests].map((request) => {
        const session = request.binding.session
        const ownsComposer = !claimed.has(session)
        claimed.add(session)
        return { ...request, ownsComposer }
      }),
    )
  }

  function mount(
    reference: SessionReference,
    binding: SessionBinding,
    container: HTMLElement,
    busy: string,
  ): () => void {
    const request = { reference, binding, container, busy, id: nextId++ }
    requests.add(request)
    update()
    return () => {
      requests.delete(request)
      update()
    }
  }

  return { displayed, mount }
}
