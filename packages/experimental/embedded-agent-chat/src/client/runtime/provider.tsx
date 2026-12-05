/** Carry an installed Runtime into a React business tree. */
import { createContext, useCallback, useContext, useSyncExternalStore, type ReactNode } from 'react'
import { runtimeSource, unavailableRuntime, type AgentChatRuntime, type RuntimeState } from './install.ts'

const ChatRuntime = createContext(unavailableRuntime)

/**
 * Supply a Cordis-owned Runtime to chat surfaces in this React subtree.
 * @param props - installed Runtime and receiving React children.
 * @returns the children with access to the Runtime.
 */
export function AgentChatProvider({ runtime, children }: {
  readonly runtime: AgentChatRuntime
  readonly children: ReactNode
}) {
  return <ChatRuntime.Provider value={runtime}>{children}</ChatRuntime.Provider>
}

/**
 * Read the installed Runtime's current capabilities.
 * @returns the active generation or unavailable.
 */
export function useRuntime(): RuntimeState {
  const source = useContext(ChatRuntime)[runtimeSource]
  const subscribe = useCallback((listener: () => void) => source.subscribe(listener), [source])
  const snapshot = useCallback(() => source.getSnapshot(), [source])
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}
