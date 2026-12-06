/** React Context provider that distributes an already-installed Embedded Agent Chat Runtime. */
import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react'
import {
  observeRuntime,
  type AgentChatRuntime,
  type RuntimeGeneration,
  type RuntimeState,
} from './runtime.ts'

const UNAVAILABLE: RuntimeState = { status: 'unavailable' }
const noopSubscribe = (): (() => void) => () => {}
const getUnavailable = (): RuntimeState => UNAVAILABLE
const getUndefined = (): string | undefined => undefined

const RuntimeContext = createContext<AgentChatRuntime | null>(null)

/** Props accepted by {@link AgentChatProvider}. */
export interface AgentChatProviderProps {
  /** Runtime handle returned by `install(ctx)` or `ctx.embeddedAgentChatRuntime`; nullish renders unavailable. */
  readonly runtime?: AgentChatRuntime | null | undefined
  /** Subtree containing {@link AgentChatWindow} and/or {@link AgentChatDock} components. */
  readonly children?: ReactNode | undefined
}

/**
 * Provide an installed {@link AgentChatRuntime} to descendant chat surfaces.
 * This provider never installs DSH services or Cordis plugins; absence or invalidation yields `unavailable`.
 * @param props - Provider props containing the installed Runtime and React children.
 * @returns Context provider wrapping `children`.
 */
export function AgentChatProvider({ runtime = null, children }: AgentChatProviderProps) {
  return <RuntimeContext.Provider value={runtime}>{children}</RuntimeContext.Provider>
}

/**
 * Subscribe a descendant component to the current Runtime availability and active generation.
 * @returns `unavailable` when no Provider/Runtime is active, or `available` carrying the live generation.
 */
export function useRuntimeState(): RuntimeState {
  const runtime = useContext(RuntimeContext)
  const source = runtime === null ? null : observeRuntime(runtime)
  return useSyncExternalStore(
    source === null ? noopSubscribe : source.subscribe,
    source === null ? getUnavailable : source.getSnapshot,
    source === null ? getUnavailable : source.getSnapshot,
  )
}

/**
 * Subscribe to the active locale language published by the current generation, if any.
 * @param generation - Active generation, or null when unavailable.
 * @returns BCP-47 language tag when available.
 */
export function useRuntimeLanguage(generation: RuntimeGeneration | null): string | undefined {
  return useSyncExternalStore(
    generation === null ? noopSubscribe : generation.language.subscribe,
    generation === null ? getUndefined : generation.language.getSnapshot,
    generation === null ? getUndefined : generation.language.getSnapshot,
  )
}
