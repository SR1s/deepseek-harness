/** Per-component Session ownership, visibility intent, portal registration, and send pipeline. */
import type { SessionBinding, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { RemoteFailure } from '@deepseek-ai/dsh-typert-protocol'
import type { RuntimeGeneration } from '../runtime/runtime.ts'
import type { AgentChatController, ChatSendInput, ChatSendResult } from './types.ts'

/** Default maximum time in ms that `send()` waits for `reference.ready` to settle. */
export const DEFAULT_READY_TIMEOUT_MS = 15_000

/** High-level body rendering state for an open embedded chat surface. */
export type ChatBodyStatus = 'unavailable' | 'no-session' | 'attaching' | 'ready' | 'error'

/** Immutable UI snapshot observed by Window/Dock presentation components. */
export interface ChatSurfaceSnapshot {
  readonly visible: boolean
  readonly bodyStatus: ChatBodyStatus
  readonly canOpenFull: boolean
}

/** Localized strings passed into the portal bridge when active. */
export interface PortalLabels {
  readonly occupied: string
  readonly unavailable: string
}

interface RetainedSession {
  readonly generation: RuntimeGeneration
  readonly sessionId: SessionId
  readonly reference: SessionReference
  readonly epoch: number
  readonly ownerAbort: AbortController
  unsubscribeSession: (() => void) | null
  status: 'attaching' | 'ready' | 'error'
  error: unknown
}

let nextInstanceId = 0

function isSignalAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true
}

function classifyRemoteFailure(error: RemoteFailure, signal?: AbortSignal): 'cancelled' | 'transport' | 'rejected' {
  if (isSignalAborted(signal) || error.code === 'gateway/cancelled') return 'cancelled'
  if (
    error.code === 'gateway/internal'
    || error.code.startsWith('transport/')
    || error.code.startsWith('connection/')
  ) {
    return 'transport'
  }
  return 'rejected'
}

function isAbortLikeError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

function waitForReferenceReady(
  reference: SessionReference,
  ownerSignal: AbortSignal,
  callerSignal: AbortSignal | undefined,
  timeoutMs: number,
): Promise<
  | { readonly kind: 'ready'; readonly binding: SessionBinding }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'timeout' }
  | { readonly kind: 'not-ready'; readonly error: unknown }
> {
  return new Promise((resolve) => {
    let settled = false
    const finish = (
      outcome:
        | { readonly kind: 'ready'; readonly binding: SessionBinding }
        | { readonly kind: 'cancelled' }
        | { readonly kind: 'timeout' }
        | { readonly kind: 'not-ready'; readonly error: unknown },
    ): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      ownerSignal.removeEventListener('abort', onAbort)
      callerSignal?.removeEventListener('abort', onAbort)
      resolve(outcome)
    }

    const onAbort = (): void => {
      finish({ kind: 'cancelled' })
    }

    const timer = setTimeout(() => {
      finish({ kind: 'timeout' })
    }, Math.max(0, timeoutMs))

    ownerSignal.addEventListener('abort', onAbort, { once: true })
    callerSignal?.addEventListener('abort', onAbort, { once: true })

    reference.ready.then(
      (binding) => {
        finish({ kind: 'ready', binding })
      },
      (error: unknown) => {
        finish({ kind: 'not-ready', error })
      },
    )
  })
}

/**
 * Owns one mounted embedded chat component's visibility intent, retained Session reference,
 * portal registration, and race-safe `send()` submission pipeline.
 */
export class ChatSessionOwner {
  /** Stable identifier distinguishing this mounted chat instance's portal registrations. */
  readonly id = `embedded-chat-${++nextInstanceId}`
  private readonly snapshotStore = createSnapshotStore<ChatSurfaceSnapshot>({
    visible: false,
    bodyStatus: 'unavailable',
    canOpenFull: false,
  })
  /** Read the current immutable presentation snapshot. */
  readonly getSnapshot = (): ChatSurfaceSnapshot => this.snapshotStore.getSnapshot()
  /** Subscribe to presentation snapshot changes. */
  readonly subscribe = (listener: () => void): (() => void) => this.snapshotStore.subscribe(listener)

  private mounted = false
  private visible = false
  private generation: RuntimeGeneration | null = null
  private sessionId: SessionId | null = null
  private readyTimeoutMs = DEFAULT_READY_TIMEOUT_MS
  private portalLabels: PortalLabels = { occupied: '', unavailable: '' }
  private bindingEpoch = 0
  private retained: RetainedSession | null = null
  private retainError: unknown = null
  private portalTarget: HTMLElement | null = null
  private portalDispose: (() => void) | null = null
  private portalSignature = ''
  private generationAbortCleanup: (() => void) | null = null

  /** Public controller surface bound to this component mount. */
  readonly controller: AgentChatController = {
    open: () => {
      this.open()
    },
    hide: () => {
      this.hide()
    },
    send: input => this.send(input),
  }

  /** Activate lifecycle ownership on component mount (including Strict Mode remount). */
  mount(): void {
    if (this.mounted) return
    this.mounted = true
    if (this.generation !== null && this.generationAbortCleanup === null) {
      this.attachGenerationListener(this.generation)
    }
    if (this.visible && this.generation !== null && !this.generation.signal.aborted && this.sessionId !== null) {
      this.ensureRetained(this.generation, this.sessionId)
    }
    this.reconcilePortal()
    this.publishSnapshot()
  }

  /** Release retained Session references, unmount portals, and cancel uncommitted sends. */
  unmount(): void {
    if (!this.mounted) return
    this.mounted = false
    this.detachGenerationListener()
    this.releaseRetained()
    this.bindingEpoch += 1
    this.unmountPortal()
    this.publishSnapshot()
  }

  /**
   * Synchronize external React inputs (`generation`, `sessionId`, `readyTimeoutMs`, `labels`).
   * Preserves visibility intent across Session rebinds and Runtime invalidation/recovery.
   * @param nextGeneration - Live Runtime generation, or null when unavailable.
   * @param nextSessionId - Bound Session identity, or null when unbound.
   * @param readyTimeoutMs - Send readiness timeout in ms.
   * @param labels - Localized strings forwarded to the portal bridge.
   */
  sync(
    nextGeneration: RuntimeGeneration | null,
    nextSessionId: SessionId | null,
    readyTimeoutMs: number,
    labels: PortalLabels,
  ): void {
    this.readyTimeoutMs = readyTimeoutMs
    const labelsChanged =
      this.portalLabels.occupied !== labels.occupied
      || this.portalLabels.unavailable !== labels.unavailable
    this.portalLabels = labels

    const generationChanged = this.generation !== nextGeneration
    const sessionChanged = this.sessionId !== nextSessionId

    if (generationChanged || sessionChanged) {
      if (generationChanged) this.detachGenerationListener()
      this.generation = nextGeneration
      this.sessionId = nextSessionId
      this.releaseRetained()
      this.retainError = null
      this.bindingEpoch += 1
      if (generationChanged && nextGeneration !== null) {
        this.attachGenerationListener(nextGeneration)
      }
      if (
        this.mounted
        && this.visible
        && nextGeneration !== null
        && !nextGeneration.signal.aborted
        && nextSessionId !== null
      ) {
        this.ensureRetained(nextGeneration, nextSessionId)
      }
      this.reconcilePortal()
      this.publishSnapshot()
      return
    }

    if (labelsChanged && this.portalDispose !== null) {
      this.unmountPortal()
      this.reconcilePortal()
    }
  }

  /** Open the chat surface and acquire or reuse the Session reference on demand. */
  open(): void {
    this.visible = true
    if (
      this.mounted
      && this.generation !== null
      && !this.generation.signal.aborted
      && this.sessionId !== null
    ) {
      this.ensureRetained(this.generation, this.sessionId)
    }
    this.reconcilePortal()
    this.publishSnapshot()
  }

  /** Hide the chat surface and unmount the official editor while retaining the Session reference. */
  hide(): void {
    if (!this.visible) return
    this.visible = false
    this.unmountPortal()
    this.publishSnapshot()
  }

  /** Retry opening the currently bound Session without resending any messages. */
  retry(): void {
    if (
      !this.mounted
      || !this.visible
      || this.generation === null
      || this.generation.signal.aborted
      || this.sessionId === null
    ) {
      return
    }
    this.releaseRetained()
    this.retainError = null
    this.bindingEpoch += 1
    this.ensureRetained(this.generation, this.sessionId)
    this.reconcilePortal()
    this.publishSnapshot()
  }

  /** Unmount the embedded editor, release its Session reference, and navigate to the full Conversation. */
  openFullConversation(): void {
    const generation = this.generation
    const sessionId = this.sessionId
    if (generation === null || generation.signal.aborted || sessionId === null) return
    this.visible = false
    this.releaseRetained()
    this.bindingEpoch += 1
    this.unmountPortal()
    this.publishSnapshot()
    generation.openSession(sessionId)
  }

  /**
   * Bind or detach the committed DOM container receiving the official Conversation portal.
   * @param element - Host DOM element when mounted and visible, or null on detach.
   */
  setPortalTarget(element: HTMLElement | null): void {
    if (this.portalTarget === element) return
    this.portalTarget = element
    this.reconcilePortal()
  }

  /**
   * Implicitly open the surface, capture the current target Session and generation,
   * wait for readiness with independent cancellation, and dispatch via official `beginSubmission`/`prompt`.
   * @param input - Plain text prompt, optional delivery mode, and optional AbortSignal.
   * @returns Structured submission receipt or failure result.
   */
  async send(input: ChatSendInput): Promise<ChatSendResult> {
    if (!this.mounted) {
      return { ok: false, code: 'cancelled', sessionId: this.sessionId }
    }

    // Implicitly open even if Runtime is unavailable or input is invalid.
    this.open()

    const capturedSessionId = this.sessionId
    const capturedGeneration = this.generation
    const capturedEpoch = this.bindingEpoch

    if (isSignalAborted(input.signal)) {
      return { ok: false, code: 'cancelled', sessionId: capturedSessionId }
    }
    if (typeof input.text !== 'string' || input.text.trim() === '') {
      return { ok: false, code: 'invalid-message', sessionId: capturedSessionId }
    }
    if (capturedGeneration === null || capturedGeneration.signal.aborted) {
      return { ok: false, code: 'unavailable', sessionId: capturedSessionId }
    }
    if (capturedSessionId === null) {
      return { ok: false, code: 'no-session', sessionId: null }
    }

    const retained = this.ensureRetained(capturedGeneration, capturedSessionId)
    if (retained === null) {
      return {
        ok: false,
        code: 'not-ready',
        sessionId: capturedSessionId,
        error: this.retainError,
      }
    }

    const readyOutcome = await waitForReferenceReady(
      retained.reference,
      retained.ownerAbort.signal,
      input.signal,
      this.readyTimeoutMs,
    )

    if (readyOutcome.kind === 'cancelled') {
      return { ok: false, code: 'cancelled', sessionId: capturedSessionId }
    }
    if (readyOutcome.kind === 'timeout') {
      return { ok: false, code: 'timeout', sessionId: capturedSessionId }
    }
    if (readyOutcome.kind === 'not-ready') {
      return {
        ok: false,
        code: 'not-ready',
        sessionId: capturedSessionId,
        error: readyOutcome.error,
      }
    }

    // Final pre-dispatch guard: reject if rebind, unmount, or generation disposal occurred.
    /* v8 ignore next 2 -- waitForReferenceReady settles on abort; backstop before beginSubmission. */
    if (this.isDispatchCancelled(retained, capturedGeneration, capturedEpoch, input.signal)) {
      return { ok: false, code: 'cancelled', sessionId: capturedSessionId }
    }

    const session = readyOutcome.binding.session
    const snapshot = session.getSnapshot()
    if (snapshot.removed || snapshot.openState !== 'open') {
      return {
        ok: false,
        code: 'not-ready',
        sessionId: capturedSessionId,
        error: snapshot.openError ?? undefined,
      }
    }

    const delivery = input.delivery ?? 'queue'
    const submission = session.beginSubmission({
      mode: delivery,
      text: input.text,
      attachments: [],
    })

    try {
      const result = await session.prompt(
        [{ type: 'text', text: input.text }],
        delivery,
        input.signal,
        submission.requestId,
      )
      if (result.ok) {
        return { ok: true, status: 'accepted', sessionId: capturedSessionId }
      }
      return {
        ok: false,
        code: classifyRemoteFailure(result.error, input.signal),
        sessionId: capturedSessionId,
        error: result.error,
      }
    } catch (error: unknown) {
      submission.abandon()
      if (isSignalAborted(input.signal) || isAbortLikeError(error)) {
        return { ok: false, code: 'cancelled', sessionId: capturedSessionId, error }
      }
      return { ok: false, code: 'transport', sessionId: capturedSessionId, error }
    }
  }

  /* v8 ignore next 11 -- backstop invoked after waitForReferenceReady already settled cancellation. */
  private isDispatchCancelled(
    retained: RetainedSession,
    generation: RuntimeGeneration,
    epoch: number,
    signal: AbortSignal | undefined,
  ): boolean {
    return !this.mounted
      || retained.ownerAbort.signal.aborted
      || generation.signal.aborted
      || this.bindingEpoch !== epoch
      || isSignalAborted(signal)
  }

  private attachGenerationListener(generation: RuntimeGeneration): void {
    const onAbort = (): void => {
      this.releaseRetained()
      this.bindingEpoch += 1
      this.unmountPortal()
      this.publishSnapshot()
    }
    if (generation.signal.aborted) {
      onAbort()
      return
    }
    generation.signal.addEventListener('abort', onAbort, { once: true })
    this.generationAbortCleanup = () => {
      generation.signal.removeEventListener('abort', onAbort)
    }
  }

  private detachGenerationListener(): void {
    this.generationAbortCleanup?.()
    this.generationAbortCleanup = null
  }

  private ensureRetained(generation: RuntimeGeneration, sessionId: SessionId): RetainedSession | null {
    if (
      this.retained !== null
      && this.retained.generation === generation
      && this.retained.sessionId === sessionId
    ) {
      return this.retained
    }

    this.releaseRetained()
    this.retainError = null

    let reference: SessionReference
    try {
      reference = generation.sessions.retain(sessionId, { source: 'embeddedAgentChat' })
    } catch (error: unknown) {
      this.retainError = error
      return null
    }

    const entry: RetainedSession = {
      generation,
      sessionId,
      reference,
      epoch: this.bindingEpoch,
      ownerAbort: new AbortController(),
      unsubscribeSession: null,
      status: 'attaching',
      error: null,
    }
    this.retained = entry

    reference.ready.then(
      (binding) => {
        if (this.retained !== entry) return
        const syncFromBinding = (): void => {
          /* v8 ignore next -- unsubscribeSession runs synchronously in releaseRetained before aborting. */
          if (this.retained !== entry) return
          const snap = binding.session.getSnapshot()
          const nextStatus = snap.removed || snap.openState === 'error'
            ? 'error'
            : snap.openState === 'open'
              ? 'ready'
              : 'attaching'
          if (entry.status !== nextStatus) {
            entry.status = nextStatus
            entry.error = snap.openError
            this.reconcilePortal()
            this.publishSnapshot()
          }
        }
        entry.unsubscribeSession = binding.session.subscribe(syncFromBinding)
        syncFromBinding()
      },
      (error: unknown) => {
        if (this.retained !== entry) return
        entry.status = 'error'
        entry.error = error
        this.reconcilePortal()
        this.publishSnapshot()
      },
    )

    return entry
  }

  private releaseRetained(): void {
    const current = this.retained
    if (current === null) return
    this.retained = null
    current.ownerAbort.abort()
    current.unsubscribeSession?.()
    current.unsubscribeSession = null
    this.unmountPortal()
    current.reference.release()
  }

  private unmountPortal(): void {
    const dispose = this.portalDispose
    this.portalDispose = null
    this.portalSignature = ''
    dispose?.()
  }

  private reconcilePortal(): void {
    const retained = this.retained
    const target = this.portalTarget
    const shouldMount =
      this.mounted
      && this.visible
      && target !== null
      && retained !== null
      && retained.status === 'ready'
      && !retained.ownerAbort.signal.aborted
      && !retained.generation.signal.aborted

    if (!shouldMount) {
      this.unmountPortal()
      return
    }

    const signature = `${retained.epoch}:${retained.sessionId}:${this.portalLabels.occupied}:${this.portalLabels.unavailable}`
    if (this.portalDispose !== null && this.portalSignature === signature) return

    this.unmountPortal()
    this.portalSignature = signature
    this.portalDispose = retained.generation.mountPortal({
      id: `${this.id}:${retained.epoch}`,
      reference: retained.reference,
      target,
      occupiedLabel: this.portalLabels.occupied,
      unavailableLabel: this.portalLabels.unavailable,
    })
  }

  private computeBodyStatus(): ChatBodyStatus {
    if (this.generation === null || this.generation.signal.aborted) return 'unavailable'
    if (this.sessionId === null) return 'no-session'
    if (this.retainError !== null) return 'error'
    if (this.retained === null) return 'attaching'
    return this.retained.status
  }

  private publishSnapshot(): void {
    const bodyStatus = this.computeBodyStatus()
    const canOpenFull =
      this.generation !== null
      && !this.generation.signal.aborted
      && this.sessionId !== null
    const prev = this.snapshotStore.getSnapshot()
    if (
      prev.visible === this.visible
      && prev.bodyStatus === bodyStatus
      && prev.canOpenFull === canOpenFull
    ) {
      return
    }
    this.snapshotStore.set({
      visible: this.visible,
      bodyStatus,
      canOpenFull,
    })
  }
}
