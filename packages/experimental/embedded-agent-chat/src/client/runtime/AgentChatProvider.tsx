/** React Context provider that distributes an already-installed Embedded Agent Chat Runtime. */
import { createContext, useCallback, useContext, useSyncExternalStore, type ReactNode } from 'react'
import { en } from '../core/locales.ts'
import type { AgentChatLabels } from '../core/types.ts'
import {
  observeRuntime,
  type AgentChatRuntime,
  type RuntimeGeneration,
  type RuntimeState,
} from './runtime.ts'

const UNAVAILABLE: RuntimeState = { status: 'unavailable' }
const noop = (): void => {}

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
  const subscribe = useCallback(
    (listener: () => void) => source?.subscribe(listener) ?? noop,
    [source],
  )
  const getSnapshot = useCallback(
    () => source?.getSnapshot() ?? UNAVAILABLE,
    [source],
  )
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

/**
 * Subscribe to the active localized labels published by the current generation.
 * @param generation - Active generation, or null when unavailable.
 * @returns Complete localized labels for the active locale, or English fallback when unavailable.
 */
export function useRuntimeLabels(generation: RuntimeGeneration | null): AgentChatLabels {
  const labels = generation?.labels ?? null
  const subscribe = useCallback(
    (listener: () => void) => labels?.subscribe(listener) ?? noop,
    [labels],
  )
  const getSnapshot = useCallback(
    () => labels?.getSnapshot() ?? en,
    [labels],
  )
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
