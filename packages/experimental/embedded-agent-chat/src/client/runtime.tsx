/** The Provider transports one installation's live handle across the business tree. */
import { createContext, useCallback, useContext, useSyncExternalStore, type PropsWithChildren } from 'react'
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { Context } from '@deepseek-ai/cordis'
import { defaultText, type ChatText } from './locales.ts'

/** One mounted destination within the business container. */
export interface Destination {
  readonly id: string
  readonly target: HTMLElement
  readonly reference: SessionReference
  readonly retry: () => void
}

/** A generation ends with the injected services or their renderer registration. */
export interface ChatGeneration extends Pick<Context, 'sessions' | 'uiWorkspace'> {
  readonly signal: AbortSignal
  mount: (destination: Destination) => () => void
}

/** Copy can change without replacing a working Session. */
export interface Runtime {
  chat: ChatGeneration | undefined
  t: ChatText
}

/** Default for a missing Provider or an inactive Cordis installation. */
export const unavailable: Runtime = { chat: undefined, t: defaultText }

const RuntimeContext = createContext<ObservableSnapshot<Runtime>>({
  getSnapshot: () => unavailable,
  subscribe: () => () => {},
})

/**
 * Bind the Provider once per plugin instance, including when its dependencies are absent.
 * @param runtime - Stable handle owned by apply.
 * @returns A Provider with no installation or disposal effects.
 */
export function providerFor(runtime: ObservableSnapshot<Runtime>) {
  return function AgentChatProvider({ children }: PropsWithChildren) {
    return <RuntimeContext.Provider value={runtime}>{children}</RuntimeContext.Provider>
  }
}

/**
 * Subscribe inside the bridge so a replacement is visible even after a batched uninstall/install.
 * @returns The installed generation and current copy, or the unavailable fallback.
 */
export function useRuntime(): Runtime {
  const runtime = useContext(RuntimeContext)
  const subscribe = useCallback((listener: () => void) => runtime.subscribe(listener), [runtime])
  const snapshot = () => runtime.getSnapshot()
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}
