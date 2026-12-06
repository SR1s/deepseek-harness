/** Cordis-owned Runtime installation, dependency generations, and scope isolation. */
import { Context } from '@deepseek-ai/cordis'
import type { ISessions, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { CONVERSATION_SLOT, EmbeddedConversationBody, EmbeddedConversationPortals, type PortalOccurrence } from './portals.tsx'

const SERVICE_KEY = 'embeddedAgentChatRuntime'
const OWN_RUNTIME = Symbol('embeddedAgentChat.ownRuntime')
const REQUIRED_SERVICES = ['sessions', 'slots', 'uiSession', 'uiWorkspace'] as const
const OVERLAY_ID = 'embedded-agent-chat'
const EMPTY_PORTALS: readonly PortalOccurrence[] = []

declare const runtimeBrand: unique symbol

/** Opaque handle representing an Embedded Agent Chat Runtime installed in a Cordis scope. */
export interface AgentChatRuntime {
  readonly [runtimeBrand]: true
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Installed Embedded Agent Chat Runtime handle for this Client Cordis scope. */
    embeddedAgentChatRuntime: AgentChatRuntime
  }
}

/** Minimal observable value cell with stable subscribe/getSnapshot methods. */
export class ObservableCell<T> {
  private readonly listeners = new Set<() => void>()

  constructor(private current: T) {}

  /** Read the latest published value. */
  readonly getSnapshot = (): T => this.current

  /** Subscribe to value updates and return an unsubscribe callback. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /**
   * Replace the current value and notify subscribers when it changes under `Object.is`.
   * @param next - Next value to publish.
   */
  set(next: T): void {
    if (Object.is(this.current, next)) return
    this.current = next
    for (const listener of [...this.listeners]) listener()
  }
}

/** Active capability instance for one live Cordis dependency generation. */
export class RuntimeGeneration {
  private readonly controller = new AbortController()
  /** Aborts synchronously when this dependency generation ends or is replaced. */
  readonly signal: AbortSignal = this.controller.signal
  /** Active visible occurrences rendered through the official `shell.overlay` slot. */
  readonly portals = new ObservableCell<readonly PortalOccurrence[]>(EMPTY_PORTALS)

  constructor(
    readonly sessions: ISessions,
    readonly openSession: (sessionId: SessionReference['sessionId']) => void,
    readonly language: ObservableCell<string | undefined>,
  ) {}

  /**
   * Register a visible embedded chat occurrence for portal projection.
   * @param occurrence - Active reference and DOM target.
   * @returns Idempotent disposer that unmounts the portal without releasing the Session reference.
   */
  mountPortal(occurrence: PortalOccurrence): () => void {
    if (this.signal.aborted) return () => {}
    let active = true
    this.portals.set([...this.portals.getSnapshot(), occurrence])
    return () => {
      if (!active || this.signal.aborted) return
      active = false
      this.portals.set(this.portals.getSnapshot().filter(item => item !== occurrence))
    }
  }

  /** End this generation, aborting waiters and clearing all active portals. */
  dispose(): void {
    if (this.signal.aborted) return
    this.controller.abort()
    this.portals.set(EMPTY_PORTALS)
  }
}

/** Consumer-facing availability state: strictly `unavailable` or `available` with a live generation. */
export type RuntimeState =
  | { readonly status: 'unavailable' }
  | { readonly status: 'available'; readonly generation: RuntimeGeneration }

const UNAVAILABLE_STATE: RuntimeState = { status: 'unavailable' }

class InternalRuntime extends ObservableCell<RuntimeState> implements AgentChatRuntime {
  declare readonly [runtimeBrand]: true

  constructor(private readonly ownerContext: Context) {
    super(UNAVAILABLE_STATE)
  }

  /**
   * Whether `ctx` shares the same Cordis isolation realm for every required dependency.
   * @param ctx - Candidate Cordis context.
   * @returns True only when sharing this Runtime cannot cross incompatible service scopes.
   */
  matchesScope(ctx: Context): boolean {
    return REQUIRED_SERVICES.every(
      service => this.ownerContext[Context.isolate][service] === ctx[Context.isolate][service],
    )
  }
}

/**
 * Unwrap an installed {@link AgentChatRuntime} handle to its internal state observable.
 * @param runtime - Installed Runtime handle.
 * @returns Observable publishing `unavailable` or `available` with the live generation.
 */
export function observeRuntime(runtime: AgentChatRuntime): ObservableCell<RuntimeState> {
  return runtime as InternalRuntime
}

function readLocaleLanguage(ctx: Context): string | undefined {
  const locale = ctx.get('locale') as { getSnapshot?: () => { language?: string } } | undefined
  const fromService = locale?.getSnapshot?.().language
  if (typeof fromService === 'string' && fromService !== '') return fromService
  if (typeof document !== 'undefined' && document.documentElement.lang !== '') {
    return document.documentElement.lang
  }
  return undefined
}

/**
 * Install or reuse the Embedded Agent Chat Runtime in the given Cordis Client scope.
 * Calling `install(ctx)` repeatedly in the same compatible scope returns the existing handle
 * without duplicate registrations. Incompatible isolated scopes receive independent Runtimes.
 * @param ctx - Client Cordis context that owns the Runtime lifecycle.
 * @returns Opaque Runtime handle to pass into {@link AgentChatProvider}.
 */
export function install(ctx: Context): AgentChatRuntime {
  const own = Object.getOwnPropertyDescriptor(ctx, OWN_RUNTIME)?.value as InternalRuntime | undefined
  if (own !== undefined) return own

  const inherited = ctx.get(SERVICE_KEY) as InternalRuntime | undefined
  if (inherited?.matchesScope(ctx)) return inherited

  const runtime = new InternalRuntime(ctx)
  const language = new ObservableCell<string | undefined>(readLocaleLanguage(ctx))

  ctx.effect(() => {
    Object.defineProperty(ctx, OWN_RUNTIME, { value: runtime, configurable: true })
    return () => {
      Reflect.deleteProperty(ctx, OWN_RUNTIME)
      const current = runtime.getSnapshot()
      if (current.status === 'available') current.generation.dispose()
      runtime.set(UNAVAILABLE_STATE)
    }
  }, 'embedded-agent-chat: runtime ownership')

  const owner = inherited === undefined ? ctx : ctx.isolate(SERVICE_KEY)
  owner.reflect.provide(SERVICE_KEY, runtime)

  // Observe optional locale service without blocking Runtime availability when absent.
  owner.inject(['locale'], (localeScope) => {
    const updateLanguage = (): void => {
      language.set(readLocaleLanguage(localeScope))
    }
    updateLanguage()
    const unsubscribe = localeScope.locale.subscribe(updateLanguage)
    localeScope.effect(() => unsubscribe, 'embedded-agent-chat: locale observer')
  })

  owner.inject([...REQUIRED_SERVICES], function embeddedAgentChatCapabilities(scoped) {
    const slots = scoped.slots
    slots.inject('shell.overlay', () => slots.inject('conversation.session', () => {
      let disposeGeneration: (() => void | Promise<void>) | undefined
      let watching = true

      const tryActivate = (): void => {
        if (!watching || disposeGeneration !== undefined || slots.spec(CONVERSATION_SLOT) !== undefined) return
        disposeGeneration = scoped.effect(() => {
          const generation = new RuntimeGeneration(
            scoped.sessions,
            (sessionId) => {
              scoped.uiWorkspace.openSession(sessionId)
            },
            language,
          )
          const disposeOverlay = slots.register({
            name: 'shell.overlay',
            id: OVERLAY_ID,
            children: { [CONVERSATION_SLOT]: { kind: 'single', scope: 'session' } },
            inject: () => ({ hooks: { portals: generation.portals } }),
          }, EmbeddedConversationPortals)
          let disposeBody: (() => void) | undefined
          try {
            disposeBody = slots.register({ name: CONVERSATION_SLOT }, EmbeddedConversationBody)
          } catch (error) {
            disposeOverlay()
            generation.dispose()
            throw error
          }
          runtime.set({ status: 'available', generation })
          return () => {
            generation.dispose()
            runtime.set(UNAVAILABLE_STATE)
            disposeBody()
            disposeOverlay()
          }
        }, 'embedded-agent-chat: renderer generation')
      }

      try {
        tryActivate()
      } catch (error) {
        watching = false
        throw error
      }
      const unsubscribe = slots.subscribe(CONVERSATION_SLOT, tryActivate)

      return () => {
        watching = false
        unsubscribe()
        const cleanup = disposeGeneration
        disposeGeneration = undefined
        void cleanup?.()
      }
    }))
  })

  return runtime
}

/**
 * DSH Client plugin entrypoint. Installs the Embedded Agent Chat Runtime in `ctx`
 * using the exact same installation path as {@link install}.
 * @param ctx - Client Cordis context.
 */
export function apply(ctx: Context): void {
  install(ctx)
}
