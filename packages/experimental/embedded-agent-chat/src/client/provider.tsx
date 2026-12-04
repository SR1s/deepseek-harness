/** React propagation of an existing Cordis Runtime. */
import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react'
import { runtimeSource, type AgentChatRuntime } from './runtime.tsx'

const RuntimeContext = createContext<AgentChatRuntime | undefined>(undefined)
const absent = () => null
const subscribeAbsent = () => () => {}

/**
 * Pass an installed Runtime to the chat components inside this React tree.
 * @param props - Installed Runtime handle and the consuming subtree.
 * @returns The subtree with its Runtime context.
 */
export function AgentChatProvider({ runtime, children }: { runtime?: AgentChatRuntime; children: ReactNode }) {
  return <RuntimeContext.Provider value={runtime}>{children}</RuntimeContext.Provider>
}

/**
 * Bind React rendering to the installed generation and let event handlers read the current generation.
 * @returns The rendered generation and synchronous reader.
 */
export function useRuntime() {
  const runtime = useContext(RuntimeContext)
  const source = runtime === undefined ? undefined : runtimeSource(runtime)
  const get = source?.getSnapshot ?? absent
  const generation = useSyncExternalStore(source?.subscribe ?? subscribeAbsent, get, absent)
  return { generation, get }
}
