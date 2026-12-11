/** Scope-owned capabilities and mounted Conversation outlets for one Host generation. */
import type { Context } from '@deepseek-ai/cordis'
import type { ISessions, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client'
import { createSnapshotStore, type ObservableSnapshot, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { en, type ChatTranslate } from './locales.ts'

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    embeddedAgentChat: unknown
  }
}

/** One Session reference with idempotent generation-aware release. */
export interface RetainedSession {
  readonly reference: SessionReference
  release(): void
}

/** The committed DOM target for one ready Session occurrence. */
export interface ConversationMount {
  readonly id: string
  readonly target: HTMLElement
  readonly reference: SessionReference
  readonly retry: () => void
}

/** Renderer and Session capabilities that share one Cordis lifetime. */
export interface ChatGeneration {
  readonly signal: AbortSignal
  readonly openSession: Context['uiWorkspace']['openSession']
  /**
   * Join the Controller’s catalog refresh if an initial list is needed for selection.
   * @param sessionId - Selected Session identity.
   * @param signal - Lifetime of the pending panel request.
   * @returns Catalog completion, or undefined when acquisition can begin immediately.
   */
  prepareSession(sessionId: SessionId, signal: AbortSignal): Promise<void> | undefined
  /**
   * Acquire the existing Session for this generation.
   * @param sessionId - Selected Session identity.
   * @returns Owned reference, or undefined when the Controller cannot resolve the selection.
   */
  retain(sessionId: SessionId): RetainedSession | undefined
  /**
   * Publish a committed panel target to the official renderer outlet.
   * @param outlet - DOM target, exact Session reference, and retry action.
   * @returns Disposer for this rendering occurrence.
   */
  mount(outlet: ConversationMount): () => void
}

/** Current Runtime availability and localized panel copy. */
export interface ChatRuntimeSnapshot {
  readonly generation: ChatGeneration | undefined
  readonly t: ChatTranslate
}

/** Private connection between the installed Runtime and its React consumers. */
export const CHAT_RUNTIME_SOURCE = Symbol('embeddedAgentChat')

/** Opaque Client handle passed into the React Provider. */
export interface ChatRuntime {
  readonly [CHAT_RUNTIME_SOURCE]: ObservableSnapshot<ChatRuntimeSnapshot>
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Installed Embedded Agent Chat handle for the React composition root. */
    embeddedAgentChat: ChatRuntime
  }
}

/** Runtime snapshot used before installation and outside a Provider. */
export const UNAVAILABLE_CHAT: ChatRuntimeSnapshot = { generation: undefined, t: key => en[key] }

function waitForConnection(connection: ConnectionHandle['generation'], signal: AbortSignal): Promise<void> {
  signal.throwIfAborted()
  if (connection.getSnapshot() !== undefined) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const unsubscribe = connection.subscribe(check)
    function cleanup() {
      unsubscribe()
      signal.removeEventListener('abort', cancel)
    }
    function cancel() {
      cleanup()
      reject(new DOMException('Session connection wait canceled', 'AbortError'))
    }
    function check() {
      if (connection.getSnapshot() === undefined) return
      cleanup()
      resolve()
    }
    signal.addEventListener('abort', cancel, { once: true })
    check()
  })
}

/**
 * Own one exact set of Client capabilities and revoke its references and UI together.
 * @param sessions - Controller service for this generation.
 * @param workspace - Navigation service for this generation.
 * @param connection - Host connection availability for initial catalog reads.
 * @param mounts - Renderer-owned list of current outlets.
 * @returns Capability instance with a disposer for its Cordis scope.
 */
export function createChatGeneration(
  sessions: Pick<ISessions, 'list' | 'refresh' | 'retain'>,
  workspace: Pick<Context['uiWorkspace'], 'openSession'>,
  connection: ConnectionHandle['generation'],
  mounts: ReturnType<typeof createConversationMounts>,
): ChatGeneration & Disposable {
  const lifetime = new AbortController()
  const ownedMounts = new Set<ConversationMount>()
  const publish = () => { mounts.set([...ownedMounts]) }

  return {
    signal: lifetime.signal,
    openSession(target) {
      if (!lifetime.signal.aborted) workspace.openSession(target)
    },
    prepareSession(sessionId, signal) {
      const list = sessions.list.getSnapshot()
      if (list.phase === 'ready' || Object.hasOwn(list.byId, sessionId)) return undefined
      return waitForConnection(connection, signal).then(() => {
        signal.throwIfAborted()
        return sessions.refresh()
      })
    },
    retain(sessionId) {
      lifetime.signal.throwIfAborted()
      let reference: SessionReference
      try {
        reference = sessions.retain(sessionId, { source: 'embeddedAgentChat', signal: lifetime.signal })
      } catch (error) {
        const list = sessions.list.getSnapshot()
        if (list.phase === 'ready' && !Object.hasOwn(list.byId, sessionId)) return undefined
        throw error
      }
      let released = false
      function release() {
        if (released) return
        released = true
        lifetime.signal.removeEventListener('abort', release)
        reference.release()
      }
      lifetime.signal.addEventListener('abort', release, { once: true })
      if (lifetime.signal.aborted) release()
      return { reference, release }
    },
    mount(outlet) {
      if (lifetime.signal.aborted) return () => {}
      ownedMounts.add(outlet)
      publish()
      return () => {
        if (ownedMounts.delete(outlet)) publish()
      }
    },
    [Symbol.dispose]() {
      ownedMounts.clear()
      publish()
      lifetime.abort()
    },
  }
}

/**
 * Create the observable the renderer binds to its outlet list.
 * @returns Initially empty list owned by one renderer registration.
 */
export function createConversationMounts(): SnapshotStore<readonly ConversationMount[]> {
  return createSnapshotStore<readonly ConversationMount[]>([])
}
