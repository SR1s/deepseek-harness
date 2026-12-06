/** React delivery of a Runtime installed by Cordis. */
import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react'
import { runtimeSource, type ChatRuntime, type InstalledAgentChat } from './runtime.ts'

const RuntimeContext = createContext<ChatRuntime | undefined>(undefined)
const absent = () => undefined
const unsubscribed = () => () => {}

/**
 * Pass an installed Embedded Agent Chat Runtime to descendant views.
 * @param props - installed Runtime and the subtree that can use it.
 * @returns the subtree, also when the Runtime is unavailable.
 */
export function AgentChatRuntimeProvider({
  runtime,
  children,
}: {
  runtime?: InstalledAgentChat | undefined
  children: ReactNode
}) {
  const source = runtime === undefined ? undefined : runtimeSource(runtime)
  const current = useSyncExternalStore(source?.subscribe ?? unsubscribed, source?.getSnapshot ?? absent, absent)
  return <RuntimeContext.Provider value={current}>{children}</RuntimeContext.Provider>
}

/**
 * Read the current generation supplied by the nearest Provider.
 * @returns the generation, or undefined when the Runtime is unavailable.
 */
export function useChatRuntime(): ChatRuntime | undefined {
  return useContext(RuntimeContext)
}
