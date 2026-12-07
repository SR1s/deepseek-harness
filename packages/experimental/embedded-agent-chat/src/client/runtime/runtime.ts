/** Cordis-owned Runtime installation, dependency generations, and scope isolation. */
import { Context } from '@deepseek-ai/cordis'
import type { ISessions, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import { createSnapshotStore, shallowEqual, type ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { de, en, es, fr, ja, LOCALE_NAMESPACE, pt, ru, translateLabels, zh } from '../core/locales.ts'
import type { AgentChatLabels } from '../core/types.ts'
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

/** Active capability instance for one live Cordis dependency generation. */
export class RuntimeGeneration {
  private readonly controller = new AbortController()
  /** Aborts synchronously when this dependency generation ends or is replaced. */
  readonly signal: AbortSignal = this.controller.signal
  /** Active visible occurrences rendered through the official `shell.overlay` slot. */
  readonly portals = createSnapshotStore<readonly PortalOccurrence[]>(EMPTY_PORTALS)
  /** Active localized labels translated through `ctx.locale`, falling back to English when absent. */
  readonly labels = createSnapshotStore<AgentChatLabels>(en)

  constructor(
    readonly sessions: ISessions,
    readonly openSession: (sessionId: SessionReference['sessionId']) => void,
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

class InternalRuntime implements AgentChatRuntime, ObservableSnapshot<RuntimeState> {
  declare readonly [runtimeBrand]: true
  private readonly state = createSnapshotStore<RuntimeState>(UNAVAILABLE_STATE)
  readonly getSnapshot = (): RuntimeState => this.state.getSnapshot()
  readonly subscribe = (listener: () => void): (() => void) => this.state.subscribe(listener)

  constructor(private readonly ownerContext: Context) {}

  set(next: RuntimeState): void {
    this.state.set(next)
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
export function observeRuntime(runtime: AgentChatRuntime): ObservableSnapshot<RuntimeState> {
  return runtime as InternalRuntime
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
          // Register dictionaries and bind the optional locale service without blocking Runtime availability.
          let disposeLocaleBinding: (() => void) | undefined
          const localeFork = scoped.inject(['locale'], (localeScope) => {
            const t = localeScope.locale.bind(LOCALE_NAMESPACE)
            const syncLabels = (): void => {
              const next = translateLabels(t)
              if (!shallowEqual(generation.labels.getSnapshot(), next)) {
                generation.labels.set(next)
              }
            }
            localeScope.effect(() => {
              const disposeDicts = localeScope.locale.register(LOCALE_NAMESPACE, { zh, en, ja, es, fr, de, ru, pt })
              const unsubscribeLocale = localeScope.locale.subscribe(syncLabels)
              syncLabels()
              const teardown = (): void => {
                unsubscribeLocale()
                disposeDicts()
              }
              disposeLocaleBinding = teardown
              return () => {
                if (disposeLocaleBinding === teardown) {
                  disposeLocaleBinding = undefined
                  teardown()
                  generation.labels.set(en)
                }
              }
            }, 'embedded-agent-chat: locale binding')
          })
          runtime.set({ status: 'available', generation })
          return () => {
            const teardownLocale = disposeLocaleBinding
            disposeLocaleBinding = undefined
            teardownLocale?.()
            void localeFork.dispose()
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
