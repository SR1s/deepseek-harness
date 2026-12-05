/** Cordis installation, scope generations, and compositor requests. */
import type { Context } from '@deepseek-ai/cordis'
import type { ISessions, SessionBinding, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { randomUUID } from '@deepseek-ai/dsh-util-crypto'
import { createSnapshotStore, type ObservableSnapshot, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { labelsFor, type ChatLabels } from './labels.ts'
import { ConversationContent, ConversationOverlay, type ConversationOutlet, type OverlayInjection, type SessionSeat } from './renderer.tsx'

/** Private source shared by the Client plugin and its React entry. */
export const runtimeSource: unique symbol = Symbol.for('dsh.embeddedAgentChat.runtime')

/** An installed Runtime handle for AgentChatProvider. Cordis owns its lifetime. */
export interface AgentChatRuntime {
  readonly [runtimeSource]: ObservableSnapshot<RuntimeState>
}

/** Active capabilities backed by one Cordis dependency generation. */
export interface RuntimeGeneration {
  readonly signal: AbortSignal
  readonly sessions: ISessions
  readonly openFull: (id: SessionId) => void
  readonly present: (element: HTMLElement, reference: SessionReference, id: string) => () => void
}

/** Read by the provider's consumers. */
export type RuntimeState =
  | { readonly status: 'unavailable' }
  | { readonly status: 'available'; readonly generation: RuntimeGeneration; readonly labels: ChatLabels }

const unavailable: RuntimeState = { status: 'unavailable' }

/** Default value for a business tree without an installed Runtime. */
export const unavailableRuntime: AgentChatRuntime = {
  [runtimeSource]: { getSnapshot: () => unavailable, subscribe: () => () => {} },
}

const runtimeRegistries = Symbol.for('dsh.embeddedAgentChat.registries')
const client: typeof globalThis & {
  [runtimeRegistries]?: {
    readonly installs: WeakMap<Context, AgentChatRuntime>
    readonly editorRequests: WeakMap<SessionBinding, Set<SnapshotStore<boolean>>>
  }
} = globalThis

// The Client plugin and the consumer's React bundle can load this module separately.
const registries = client[runtimeRegistries] ?? {
  installs: new WeakMap(),
  editorRequests: new WeakMap(),
}
client[runtimeRegistries] = registries
const { installs, editorRequests } = registries

const runtimeServices = ['sessions', 'uiWorkspace', 'slots', 'uiSession', 'uiConversation', 'layout', 'locale'] as const

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    /** Embedded Window or Dock, one reference per mounted target. */
    embeddedAgentChat: unknown
  }
}

function reserveEditor(binding: SessionBinding, editor: SnapshotStore<boolean>): () => void {
  const requests = editorRequests.get(binding) ?? new Set()
  editorRequests.set(binding, requests)
  requests.add(editor)
  if (requests.size === 1) editor.set(true)
  return () => {
    if (!requests.delete(editor)) return
    editor.set(false)
    const next = requests.values().next().value
    if (next === undefined) editorRequests.delete(binding)
    else next.set(true)
  }
}

/**
 * Install the Runtime once in the supplied Cordis Client scope.
 * @param ctx - owning Client context, usually received by a plugin's apply.
 * @returns a handle to pass to AgentChatProvider.
 */
export function install(ctx: Context): AgentChatRuntime {
  const existing = installs.get(ctx)
  if (existing !== undefined) return existing
  const state = createSnapshotStore<RuntimeState>(unavailable)
  const runtime: AgentChatRuntime = { [runtimeSource]: state }
  const seat: SessionSeat = `embeddedAgentChat.conversation.${randomUUID()}`

  ctx.effect(function* () {
    installs.set(ctx, runtime)
    yield () => { installs.delete(ctx) }

    const fiber = ctx.inject([...runtimeServices], (scope) => {
      scope.slots.inject('shell.overlay', function* () {
        const life = new AbortController()
        const outlets = createSnapshotStore<readonly ConversationOutlet[]>([])
        const locale = scope.locale
        const current = scope.uiSession.adapter.current
        const labels = createSnapshotStore(labelsFor(locale.getSnapshot().active))
        const children: Record<SessionSeat, { kind: 'single'; scope: 'session' }> = Object.fromEntries([
          [seat, { kind: 'single', scope: 'session' }],
        ])
        yield scope.slots.register({
          name: 'shell.overlay',
          id: seat,
          children,
          inject: (): OverlayInjection => ({ seat, hooks: {
            embeddedOutlets: outlets,
            embeddedMain: {
              getSnapshot: () => current.getSnapshot().key,
              subscribe: listener => current.subscribe(listener),
            },
            embeddedLabels: labels,
          } }),
        }, ConversationOverlay)
        yield scope.slots.register({ name: seat }, ConversationContent)

        const workspace = scope.uiWorkspace
        const generation: RuntimeGeneration = {
          signal: life.signal,
          sessions: scope.sessions,
          openFull: (id) => { workspace.openSession(id) },
          present(element, reference, id) {
            if (life.signal.aborted) return () => {}
            const editor = createSnapshotStore(false)
            const releaseEditor = reserveEditor(reference.binding, editor)
            const retention = generation.sessions.retainInfo(reference.sessionId)
            const elsewhere = {
              getSnapshot: () => {
                const { retainedBy } = retention.getSnapshot()
                return Object.hasOwn(retainedBy, 'sidebarChat') || Object.hasOwn(retainedBy, 'sidechat')
              },
              subscribe: (listener: () => void) => retention.subscribe(listener),
            }
            const outlet = { element, reference, id, editor, elsewhere }
            outlets.set([...outlets.getSnapshot(), outlet])
            const remove = () => {
              life.signal.removeEventListener('abort', remove)
              outlets.set(outlets.getSnapshot().filter(entry => entry !== outlet))
              releaseEditor()
            }
            life.signal.addEventListener('abort', remove, { once: true })
            return remove
          },
        }
        const publish = () => {
          const next = labelsFor(locale.getSnapshot().active)
          labels.set(next)
          state.set({ status: 'available', generation, labels: next })
        }
        const disposeLocale = locale.subscribe(publish)
        publish()
        yield () => {
          life.abort()
          state.set(unavailable)
          disposeLocale()
        }
      })
    })
    yield () => fiber.dispose()
  }, 'embedded-agent-chat: Runtime')
  return runtime
}
