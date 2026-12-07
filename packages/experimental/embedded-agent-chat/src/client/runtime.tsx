import type { Context } from '@deepseek-ai/cordis'
import type { ISessions, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ConversationViewsProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { PropsRenderFactories, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    embeddedAgentChat: unknown
  }
}

interface Placement {
  readonly reference: SessionReference
  readonly element: HTMLElement
  readonly occupied: ReactNode
  readonly unavailable: ReactNode
}

class Observable<T> {
  private readonly listeners = new Set<() => void>()

  constructor(private value: T) {}

  readonly get = (): T => this.value
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  set(value: T): void {
    this.value = value
    for (const listener of [...this.listeners]) listener()
  }
}

export interface Generation {
  readonly sessions: ISessions
  readonly signal: AbortSignal
  readonly openSession: Context['uiWorkspace']['openSession']
  place(placement: Placement): () => void
}

interface SharedInstallations {
  readonly runtimes: WeakMap<Context, AgentChatRuntime>
  readonly snapshots: WeakMap<AgentChatRuntime, Observable<Generation | undefined>>
  readonly rendererPlacements: WeakMap<object, Observable<readonly Placement[]>>
  readonly portalKeys: WeakMap<Placement, number>
  nextPortal: number
}

// Business bundles can carry their own copy of this library. Scope and slot
// declaration identity still govern which installations and outlets they share.
const installationKey: unique symbol = Symbol.for('dsh.embeddedAgentChat.v2.installations')
const previousInstallations = Reflect.get(globalThis, installationKey) as SharedInstallations | undefined
const shared: SharedInstallations = previousInstallations ?? {
  runtimes: new WeakMap(),
  snapshots: new WeakMap(),
  rendererPlacements: new WeakMap(),
  portalKeys: new WeakMap(),
  nextPortal: 0,
}
if (previousInstallations === undefined) Object.defineProperty(globalThis, installationKey, { value: shared })

/** Handle to a Cordis-owned Embedded Agent Chat installation. */
export interface AgentChatRuntime {
  /** Identifies the handle type reserved for Embedded Agent Chat. */
  readonly kind: 'embedded-agent-chat-runtime'
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    embeddedAgentChatRuntime: AgentChatRuntime
  }
}

type ConversationSlot = 'embeddedAgentChat.session'
type OutletProps = PropsRuntime<'shell.overlay'> & PropsRenderSlots<ConversationSlot>
type ConversationProps = PropsRuntime<ConversationSlot> & PropsRenderFactories

function Transcript({ renderSlot }: ConversationViewsProps) {
  return renderSlot('conversation.session', { view: 'chat' })
}

const localSlots = { views: Transcript }
const ignoreWorkspacePick = async () => {}
const unavailable = new Observable<Generation | undefined>(undefined)

/** Install Embedded Agent Chat for the lifetime and dependency visibility of this Cordis scope.
 * @param ctx - Client plugin context.
 * @returns A handle to pass to AgentChatProvider.
 */
export function install(ctx: Context): AgentChatRuntime {
  const existing = shared.runtimes.get(ctx)
  if (existing !== undefined) return existing

  const snapshot = new Observable<Generation | undefined>(undefined)
  const runtime: AgentChatRuntime = Object.freeze({ kind: 'embedded-agent-chat-runtime' })
  shared.snapshots.set(runtime, snapshot)
  shared.runtimes.set(ctx, runtime)
  ctx.effect(() => () => { shared.runtimes.delete(ctx) }, 'embedded chat: installation')
  ctx.inject(['sessions', 'uiWorkspace', 'slots', 'uiSession'], (scope) => {
    const { sessions, uiWorkspace, slots } = scope
    scope.effect(() => slots.inject('shell.overlay', () => {
      const shell = slots.spec('shell.overlay')
      if (shell === undefined) throw new Error('Embedded Agent Chat requires a declared shell.overlay outlet')
      let placements = shared.rendererPlacements.get(shell)
      if (placements === undefined) {
        placements = new Observable<readonly Placement[]>([])
        shared.rendererPlacements.set(shell, placements)
      }
      const detach = claimOutlet(slots, placements)
      const lifetime = new AbortController()
      const owned = new Set<Placement>()
      const requestSource = placements
      const generation: Generation = {
        sessions,
        signal: lifetime.signal,
        openSession: (target) => { uiWorkspace.openSession(target) },
        place(placement) {
          if (lifetime.signal.aborted) return () => {}
          shared.portalKeys.set(placement, ++shared.nextPortal)
          owned.add(placement)
          requestSource.set([...requestSource.get(), placement])
          return () => {
            owned.delete(placement)
            requestSource.set(requestSource.get().filter(item => item !== placement))
          }
        },
      }

      snapshot.set(generation)
      return () => {
        lifetime.abort()
        requestSource.set(requestSource.get().filter(item => !owned.has(item)))
        owned.clear()
        snapshot.set(undefined)
        detach()
      }
    }), 'embedded chat: renderer outlet')
  })
  return runtime
}

function Conversation({ renderFactorySlot, useSession, fallback }: ConversationProps) {
  const ready = useSession(state => state.openState === 'open' && !state.removed)
  if (!ready) return fallback
  return renderFactorySlot('conversation.content', {
    variant: 'embedded', phase: 'active', hero: false, onWorkspaceSelected: ignoreWorkspacePick,
  }, { slots: localSlots, fallback })
}

function ConversationPortal({ entry, SessionProvider, renderSlot, useSessionRetainInfo, usePanelInfo }:
  OutletProps & { entry: Placement }) {
  const main = useSessionRetainInfo(entry.reference.sessionId, info => (info?.retainedBy.mainView ?? 0) > 0)
  const visible = usePanelInfo(info => info.activePanelId === null)
  return main && visible ? entry.occupied : (
    <SessionProvider session={entry.reference} empty={() => entry.unavailable}>
      {renderSlot('embeddedAgentChat.session', { fallback: entry.unavailable })}
    </SessionProvider>
  )
}

function claimOutlet(slots: Context['slots'], placements: Observable<readonly Placement[]>): () => void {
  function Outlet(props: OutletProps) {
    const entries = useSyncExternalStore(placements.subscribe, placements.get)
    const seen = new Set<string>()
    return entries.map((entry) => {
      const id = entry.reference.sessionId
      const occupied = seen.has(id)
      seen.add(id)
      return createPortal(occupied ? entry.occupied : <ConversationPortal {...props} entry={entry} />,
        entry.element, shared.portalKeys.get(entry))
    })
  }

  let unregister: (() => void) | undefined
  const register = () => {
    if (slots.spec('embeddedAgentChat.session') !== undefined || slots.spec('shell.overlay') === undefined) return
    const removeOutlet = slots.register({
      name: 'shell.overlay',
      id: 'embedded-agent-chat',
      children: { 'embeddedAgentChat.session': { kind: 'single', scope: 'session' } },
    }, Outlet)
    const removeConversation = slots.inject('embeddedAgentChat.session', () => slots.register({
      name: 'embeddedAgentChat.session',
    }, Conversation))
    unregister = () => {
      removeConversation()
      removeOutlet()
    }
  }

  // A second installation can use the same renderer. It takes over the slot
  // if the owning Cordis scope disappears while the shell is still mounted.
  register()
  const unsubscribe = slots.subscribe('embeddedAgentChat.session', register)
  return () => {
    unsubscribe()
    unregister?.()
  }
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    /**
     * Renders the selected Session's embedded Conversation inside a business panel.
     * The Runtime provides its fallback and is the sole occupant of this private slot.
     */
    'embeddedAgentChat.session': { kind: 'single'; scope: 'session'; owner: { fallback: ReactNode } }
  }
}

/** Install and publish the Runtime as a Client plugin.
 * @param ctx - DSH Client loader scope.
 */
export function apply(ctx: Context): void {
  const runtime = install(ctx)
  if (ctx.get('embeddedAgentChatRuntime') !== runtime) ctx.provide('embeddedAgentChatRuntime', runtime)
}

const RuntimeContext = createContext<AgentChatRuntime | undefined>(undefined)

/** Pass a previously installed Runtime to descendant chat surfaces.
 * @param props - Runtime handle and React subtree.
 * @returns Provider for this subtree.
 */
export function AgentChatProvider({ runtime, children }: { runtime: AgentChatRuntime; children: ReactNode }) {
  return <RuntimeContext.Provider value={runtime}>{children}</RuntimeContext.Provider>
}

/** Read the current live generation through React's external-store protocol.
 * @returns The generation, or absence while the Runtime cannot connect.
 */
export function useGeneration() {
  const runtime = useContext(RuntimeContext)
  const snapshot = runtime === undefined ? unavailable : shared.snapshots.get(runtime) ?? unavailable
  return useSyncExternalStore(snapshot.subscribe, snapshot.get)
}
