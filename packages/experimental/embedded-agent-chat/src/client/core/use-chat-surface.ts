/** Shared React lifecycle bridge binding one component mount to its private ChatSessionOwner. */
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useSyncExternalStore,
  type Ref,
} from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { useRuntimeLanguage, useRuntimeState } from '../runtime/AgentChatProvider.tsx'
import { ChatSessionOwner, DEFAULT_READY_TIMEOUT_MS, type ChatBodyStatus } from './chat-session.ts'
import { resolveLabels } from './locales.ts'
import type { AgentChatController, AgentChatLabels } from './types.ts'

/** View state and callbacks exposed to {@link AgentChatWindow} and {@link AgentChatDock}. */
export interface ChatSurfaceBinding {
  readonly visible: boolean
  readonly bodyStatus: ChatBodyStatus
  readonly canOpenFull: boolean
  readonly labels: AgentChatLabels
  readonly portalRef: (element: HTMLElement | null) => void
  readonly open: () => void
  readonly hide: () => void
  readonly retry: () => void
  readonly openFull: () => void
}

/**
 * Connect one mounted Window or Dock component to the provided Runtime, expose its imperative
 * {@link AgentChatController} via `ref`, and manage Strict Mode-safe mount/unmount ownership.
 * @param params - Component ref, Session binding, timeout, and optional label overrides.
 * @returns Declarative view state and callbacks for surface rendering.
 */
export function useChatSurface(params: {
  readonly ref?: Ref<AgentChatController> | undefined
  readonly sessionId?: SessionId | null | undefined
  readonly readyTimeoutMs?: number | undefined
  readonly labels?: Partial<AgentChatLabels> | undefined
}): ChatSurfaceBinding {
  const runtimeState = useRuntimeState()
  const generation = runtimeState.status === 'available' ? runtimeState.generation : null
  const language = useRuntimeLanguage(generation)
  const resolvedLabels = useMemo(
    () => resolveLabels(language, params.labels),
    [language, params.labels],
  )

  const ownerRef = useRef<ChatSessionOwner | null>(null)
  ownerRef.current ??= new ChatSessionOwner()
  const owner = ownerRef.current

  const normalizedSessionId = params.sessionId ?? null
  const timeoutMs = params.readyTimeoutMs ?? DEFAULT_READY_TIMEOUT_MS

  const latestSyncRef = useRef({
    generation,
    sessionId: normalizedSessionId,
    timeoutMs,
    occupied: resolvedLabels.occupied,
    unavailable: resolvedLabels.unavailable,
  })
  latestSyncRef.current = {
    generation,
    sessionId: normalizedSessionId,
    timeoutMs,
    occupied: resolvedLabels.occupied,
    unavailable: resolvedLabels.unavailable,
  }

  useImperativeHandle(params.ref, () => owner.controller, [owner])

  // Synchronize external props and generation changes immediately on commit.
  useEffect(() => {
    owner.sync(generation, normalizedSessionId, timeoutMs, {
      occupied: resolvedLabels.occupied,
      unavailable: resolvedLabels.unavailable,
    })
  }, [owner, generation, normalizedSessionId, timeoutMs, resolvedLabels.occupied, resolvedLabels.unavailable])

  // Mount/unmount lifecycle; Strict Mode cleanup + remount keeps zero leaked references.
  useEffect(() => {
    const current = latestSyncRef.current
    owner.sync(current.generation, current.sessionId, current.timeoutMs, {
      occupied: current.occupied,
      unavailable: current.unavailable,
    })
    owner.mount()
    return () => {
      owner.unmount()
    }
  }, [owner])

  const snapshot = useSyncExternalStore(owner.subscribe, owner.getSnapshot, owner.getSnapshot)

  const portalRef = useCallback((element: HTMLElement | null): void => {
    owner.setPortalTarget(element)
  }, [owner])

  const open = useCallback((): void => {
    owner.open()
  }, [owner])

  const hide = useCallback((): void => {
    owner.hide()
  }, [owner])

  const retry = useCallback((): void => {
    owner.retry()
  }, [owner])

  const openFull = useCallback((): void => {
    owner.openFullConversation()
  }, [owner])

  return {
    visible: snapshot.visible,
    bodyStatus: snapshot.bodyStatus,
    canOpenFull: snapshot.canOpenFull,
    labels: resolvedLabels,
    portalRef,
    open,
    hide,
    retry,
    openFull,
  }
}
