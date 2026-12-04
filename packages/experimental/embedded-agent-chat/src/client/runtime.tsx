/** Cordis-owned renderer registration and Session service generations. */
import { Context } from '@deepseek-ai/cordis'
import type { ISessions, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ConversationViewsProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { InjectFace, PropsRenderFactories, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { createPortal } from 'react-dom'

const service = 'embeddedAgentChatRuntime'
const installation = Symbol('embeddedAgentChatInstallation')
const dependencies = ['sessions', 'slots', 'uiSession', 'uiWorkspace'] as const
const noRequests: readonly PortalRequest[] = []

declare const runtimeBrand: unique symbol

/** Handle for a Runtime installed by Cordis or by the embedding plugin. */
export interface AgentChatRuntime {
  readonly [runtimeBrand]: true
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Runtime installed by the Embedded Agent Chat client plugin. */
    embeddedAgentChatRuntime: AgentChatRuntime
  }
}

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

class Source<T> {
  private readonly listeners = new Set<() => void>()

  constructor(private value: T) {}

  readonly getSnapshot = (): T => this.value

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  set(value: T): void {
    this.value = value
    for (const listener of this.listeners) listener()
  }
}

interface PortalRequest {
  readonly id: string
  readonly reference: SessionReference
  readonly target: HTMLElement
  readonly busyLabel: string
}

type PortalProps = PropsRuntime<'shell.overlay'>
  & PropsRenderSlots<ConversationSlot>
  & InjectFace<{ hooks: { requests: Source<readonly PortalRequest[]> } }>

function FixedChatView({ renderSlot }: ConversationViewsProps) {
  return renderSlot('conversation.session', { view: 'chat' })
}

function ConversationContent({ renderFactorySlot }: PropsRuntime<ConversationSlot> & PropsRenderFactories) {
  return renderFactorySlot('conversation.content', {
    variant: 'embedded',
    phase: 'active',
    hero: false,
    onWorkspaceSelected: () => Promise.resolve(),
  }, { slots: { views: FixedChatView } })
}

function Occurrence({ request, owner, first }: {
  request: PortalRequest
  owner: PortalProps
  first: boolean
}) {
  const { SessionProvider, renderSlot, usePanelInfo, useSessionRetainInfo } = owner
  const retain = useSessionRetainInfo(request.reference.sessionId)?.retainedBy
  const mainVisible = usePanelInfo(info => info.activePanelId === null)
  const occupied = !first || (mainVisible && retain?.mainView !== undefined)
    || retain?.sidebarChat !== undefined || retain?.sidechat !== undefined
  return createPortal(occupied
    ? <p role="status">{request.busyLabel}</p>
    : <SessionProvider session={request.reference}>{renderSlot('embeddedAgentChat.conversation', {})}</SessionProvider>, request.target)
}

function EmbeddedConversationPortals(props: PortalProps) {
  const requests = props.useRequests(value => value)
  const editors = new Set<string>()
  return <>{requests.map((request) => {
    const id = request.reference.sessionId
    const first = !editors.has(id)
    editors.add(id)
    return <Occurrence key={request.id} request={request} owner={props} first={first} />
  })}</>
}

/** Services and render requests owned by one active Cordis dependency generation. */
export class Generation {
  private readonly lifetime = new AbortController()
  readonly signal = this.lifetime.signal
  readonly requests = new Source(noRequests)

  constructor(readonly sessions: ISessions, readonly openSession: (id: SessionReference['sessionId']) => void) {}

  /**
   * Register a visible occurrence for rendering through the official Slot owner.
   * @param request - A live reference and its committed DOM target.
   * @returns A disposer that removes the occurrence without releasing its reference.
   */
  show(request: PortalRequest): () => void {
    if (this.signal.aborted) return () => {}
    this.requests.set([...this.requests.getSnapshot(), request])
    return () => {
      if (!this.signal.aborted) this.requests.set(this.requests.getSnapshot().filter(item => item !== request))
    }
  }

  /** End this service generation and cancel its owners before its registration disappears. */
  dispose(): void {
    this.lifetime.abort()
    this.requests.set(noRequests)
  }
}

class Runtime extends Source<Generation | null> implements AgentChatRuntime {
  declare readonly [runtimeBrand]: true

  constructor(private readonly context: Context) {
    super(null)
  }

  matches(ctx: Context): boolean {
    return this.context === ctx || dependencies.every(name => this.context[Context.isolate][name] === ctx[Context.isolate][name])
  }
}

/**
 * Access an installed handle's internal observable.
 * @param runtime - An installed v2 Runtime handle.
 * @returns The stable source shared by the React Provider and its consumers.
 */
export function runtimeSource(runtime: AgentChatRuntime): Source<Generation | null> {
  return runtime as Runtime
}

/**
 * Install a Runtime in the current Client Cordis scope. React mounting does not install services.
 * @param ctx - The Client plugin context that owns the installation.
 * @returns The Runtime handle for use with AgentChatProvider.
 */
export function install(ctx: Context): AgentChatRuntime {
  const own = Object.getOwnPropertyDescriptor(ctx, installation)?.value as Runtime | undefined
  if (own !== undefined) return own
  const inherited = ctx.get(service) as Runtime | undefined
  if (inherited?.matches(ctx)) return inherited

  const runtime = new Runtime(ctx)
  ctx.effect(() => {
    Object.defineProperty(ctx, installation, { value: runtime, configurable: true })
    return () => { Reflect.deleteProperty(ctx, installation) }
  }, 'embedded agent chat: installation')
  const owner = inherited === undefined ? ctx : ctx.isolate(service)
  owner.reflect.provide(service, runtime)

  owner.inject([...dependencies], function embeddedAgentChat(scoped) {
    const slots = scoped.slots
    slots.inject('shell.overlay', () => slots.inject('conversation.session', () => {
      let deactivate: (() => void | Promise<void>) | undefined
      const activate = () => {
        // An isolated controller cannot use a registration owned by another renderer scope.
        if (deactivate !== undefined || slots.spec('embeddedAgentChat.conversation') !== undefined) return
        deactivate = scoped.effect(function* register() {
          const generation = new Generation(scoped.sessions, (sessionId) => { scoped.uiWorkspace.openSession(sessionId) })
          yield slots.register({
            name: 'shell.overlay',
            id: 'embedded-agent-chat',
            children: { 'embeddedAgentChat.conversation': { kind: 'single', scope: 'session' } },
            inject: () => ({ hooks: { requests: generation.requests } }),
          }, EmbeddedConversationPortals)
          yield slots.register({ name: 'embeddedAgentChat.conversation' }, ConversationContent)
          runtime.set(generation)
          yield () => {
            generation.dispose()
            runtime.set(null)
          }
        }, 'embedded agent chat: renderer registration')
      }
      const unsubscribe = slots.subscribe('embeddedAgentChat.conversation', activate)
      activate()
      return () => {
        unsubscribe()
        void deactivate?.()
      }
    }))
  })
  return runtime
}
