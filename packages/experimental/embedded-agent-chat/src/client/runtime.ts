/** Cordis owns dependency generations. React reads their current availability. */
import { Context } from '@deepseek-ai/cordis'
import type { ISessions } from '@deepseek-ai/dsh-api-session-controller/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { conversationOutlet, registerOutlet } from './renderer.tsx'

const dependencies = ['sessions', 'slots', 'uiSession', 'uiWorkspace', 'uiConversation'] as const
const localInstallation = Symbol('embedded-agent-chat installation')
const runtimeHandle = Symbol('embedded-agent-chat Runtime')

/** Current capabilities for one uninterrupted installation generation. */
export interface ChatRuntime {
  readonly signal: AbortSignal
  readonly sessions: ISessions
  readonly openSession: Context['uiWorkspace']['openSession']
  readonly mountConversation: ReturnType<typeof conversationOutlet>['mount']
}

/** Opaque Runtime installed in a Cordis Client scope and passed to the React Provider. */
export interface InstalledAgentChat {
  readonly [runtimeHandle]: true
}

interface RuntimeSource {
  readonly subscribe: (listener: () => void) => () => void
  readonly getSnapshot: () => ChatRuntime | undefined
}

interface Installation extends InstalledAgentChat {
  readonly source: RuntimeSource
  accepts(ctx: Context): boolean
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Installed Embedded Agent Chat Runtime for this Client scope. */
    embeddedAgentChatRuntime: InstalledAgentChat
  }
}

/**
 * Install Embedded Agent Chat for a Cordis Client scope or reuse its compatible installation.
 * @param ctx - the installing plugin's Client Context.
 * @returns the handle to pass to the React Provider.
 */
export function install(ctx: Context): InstalledAgentChat {
  const installationContext: Context & { [localInstallation]?: Installation } = ctx
  const local = installationContext[localInstallation]
  if (local !== undefined && Object.hasOwn(ctx, localInstallation)) return local
  const installed = ctx.get('embeddedAgentChatRuntime', false) as Installation | undefined
  if (installed?.accepts(ctx)) return installed

  const owner = installed === undefined ? ctx : ctx.isolate('embeddedAgentChatRuntime')
  const source = createSnapshotStore<ChatRuntime | undefined>(undefined)
  const installation: Installation = {
    [runtimeHandle]: true,
    source,
    accepts: candidate => dependencies.every(name => owner[Context.isolate][name] === candidate[Context.isolate][name]),
  }
  ctx.effect(() => {
    Object.defineProperty(ctx, localInstallation, { value: installation, configurable: true })
    return () => {
      Reflect.deleteProperty(ctx, localInstallation)
    }
  }, 'embedded-agent-chat installation')
  owner.provide('embeddedAgentChatRuntime', installation)

  owner.inject([...dependencies], (scope) => {
    scope.slots.inject('conversation.session', () =>
      scope.slots.inject('shell.overlay', function* () {
        let disposeOutlet: (() => void) | undefined
        const reconcile = (): void => {
          if (disposeOutlet !== undefined || scope.slots.spec('embeddedAgentChat.conversation') !== undefined) return
          const dispose = scope.effect(function* () {
            const outlet = conversationOutlet()
            yield* registerOutlet(scope, outlet.displayed)
            const lifetime = new AbortController()
            const workspace = scope.uiWorkspace
            source.set({
              signal: lifetime.signal,
              sessions: scope.sessions,
              openSession: (id) => {
                workspace.openSession(id)
              },
              mountConversation: outlet.mount,
            })
            yield () => {
              lifetime.abort()
              source.set(undefined)
            }
          }, 'embedded-agent-chat renderer outlet')
          disposeOutlet = () => {
            void dispose()
          }
        }

        yield scope.slots.subscribe('embeddedAgentChat.conversation', reconcile)
        reconcile()
        yield () => {
          disposeOutlet?.()
        }
      }),
    )
  })
  return installation
}

/**
 * Install the optional Embedded Agent Chat Runtime from the Client plugin entry.
 * @param ctx - the Client Loader's Context.
 */
export function apply(ctx: Context): void {
  install(ctx)
}

/**
 * Read the installation's private, observable capability generation.
 * @param installed - handle issued by the Client's installation.
 * @returns the observable delivered to the React Provider.
 */
export function runtimeSource(installed: InstalledAgentChat): RuntimeSource {
  return (installed as Installation).source
}
