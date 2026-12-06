// @vitest-environment jsdom
/** Session reference ownership, Strict Mode replay, send() contract, and race-condition tests. */
import { StrictMode, createRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Context } from '@deepseek-ai/cordis'
import type {
  BeginSubmissionInput,
  ISessions,
  SessionBinding,
  SessionReference,
  SessionSnapshot,
} from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { RemoteFailure, RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import { apply as applyRenderer } from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { PropsRenderSlots, SlotScopeAdapter, StandardSourceBinding } from '@deepseek-ai/dsh-client-ui-slots/client'
import {
  AgentChatDock,
  AgentChatProvider,
  AgentChatWindow,
  install,
  type AgentChatController,
} from '../src/client/index.ts'
import { en } from '../src/client/core/locales.ts'
import { ChatSessionOwner } from '../src/client/core/chat-session.ts'
import { ObservableCell, RuntimeGeneration } from '../src/client/runtime/runtime.ts'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function sid(value: string): SessionId {
  return value as SessionId
}

interface Deferred<T> {
  readonly promise: Promise<T>
  resolve(value: T): void
  reject(error: unknown): void
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function makeSnapshot(sessionId: SessionId, overrides: Partial<SessionSnapshot> = {}): SessionSnapshot {
  return {
    sessionId,
    pendingSubmissions: [],
    running: false,
    subagent: null,
    removed: false,
    openState: 'open',
    openError: null,
    hasMore: false,
    historyWasPartial: false,
    loadingOlder: false,
    historyLoadStatus: 'idle',
    promptError: null,
    blank: false,
    lastAgentError: null,
    promptAttempted: false,
    awaitingFirstTurn: false,
    ...overrides,
  }
}

interface ControlledReference {
  readonly sessionId: SessionId
  readonly reference: SessionReference
  readonly readyDeferred: Deferred<SessionBinding>
  readonly snapCell: ObservableCell<SessionSnapshot>
  readonly beginSubmissionSpy: ReturnType<typeof vi.fn>
  readonly abandonSpy: ReturnType<typeof vi.fn>
  readonly promptSpy: ReturnType<typeof vi.fn>
  readonly releaseSpy: ReturnType<typeof vi.fn>
  readonly binding: SessionBinding
}

function createControlledSessions(options?: {
  autoReady?: boolean
  throwOnRetain?: Error
  promptImpl?: (
    content: unknown,
    mode: 'queue' | 'steer',
    signal?: AbortSignal,
    requestId?: string,
  ) => Promise<RemoteResult<{ accepted: true }>>
}) {
  const autoReady = options?.autoReady ?? true
  const created: ControlledReference[] = []
  let promptImpl = options?.promptImpl
    ?? (async () => ({ ok: true as const, value: { accepted: true as const } }))
  let throwOnRetain = options?.throwOnRetain ?? null

  const retainSpy = vi.fn((target: SessionId): SessionReference => {
    if (throwOnRetain !== null) throw throwOnRetain
    const readyDeferred = createDeferred<SessionBinding>()
    const snapCell = new ObservableCell(makeSnapshot(target))
    const abandonSpy = vi.fn()
    const reqId = `req-${created.length + 1}`
    const beginSubmissionSpy = vi.fn((_input: BeginSubmissionInput) => ({
      requestId: reqId as never,
      abandon: abandonSpy,
    }))
    const promptSpy = vi.fn((content: unknown, mode: 'queue' | 'steer', signal?: AbortSignal, requestId?: string) =>
      promptImpl(content, mode, signal, requestId),
    )
    const releaseSpy = vi.fn()

    const binding = {
      sessionId: target,
      ctx: {},
      session: {
        sessionId: target,
        getSnapshot: snapCell.getSnapshot,
        subscribe: snapCell.subscribe,
        beginSubmission: beginSubmissionSpy,
        prompt: promptSpy,
      },
    } as never as SessionBinding

    if (autoReady) readyDeferred.resolve(binding)

    let released = false
    const release = (): void => {
      if (released) return
      released = true
      releaseSpy(target)
    }

    const reference: SessionReference = {
      sessionId: target,
      binding,
      ready: readyDeferred.promise,
      release,
      [Symbol.dispose]: release,
    }

    created.push({
      sessionId: target,
      reference,
      readyDeferred,
      snapCell,
      beginSubmissionSpy,
      abandonSpy,
      promptSpy,
      releaseSpy,
      binding,
    })

    return reference
  })

  const sessions = { retain: retainSpy } as never as ISessions

  return {
    sessions,
    retainSpy,
    created,
    setPromptImpl(fn: typeof promptImpl) {
      promptImpl = fn
    },
    setThrowOnRetain(error: Error | null) {
      throwOnRetain = error
    },
  }
}

async function createRuntimeContext(sessions: ISessions) {
  const ctx = new Context()
  applyRenderer(ctx)
  const slots = ctx.slots
  const openSessionSpy = vi.fn()

  const adapter: SlotScopeAdapter = {
    current: new ObservableCell<StandardSourceBinding>({ key: undefined, hooks: {}, keyedHooks: {}, props: {} }),
    bindingSource: () => new ObservableCell<StandardSourceBinding>({ key: undefined, hooks: {}, keyedHooks: {}, props: {} }),
    renderArea: (_b, props) => props.children,
  }
  slots.installScope('session', adapter)

  let disposeSessions = ctx.reflect.provide('sessions', sessions)
  ctx.reflect.provide('uiSession', {})
  ctx.reflect.provide('uiWorkspace', { openSession: openSessionSpy })
  const replaceSessions = async (next: ISessions): Promise<void> => {
    const prev = disposeSessions
    await prev()
    disposeSessions = ctx.reflect.provide('sessions', next)
  }

  function StubShell(_props: PropsRenderSlots<'shell.overlay'>) { return null }
  function StubConv(_props: PropsRenderSlots<'conversation.session'>) { return null }
  const disposeShell = slots.register({
    name: 'root',
    children: { 'shell.overlay': { kind: 'list', scope: 'root' } },
  }, StubShell)
  const disposeConv = slots.register({
    name: 'shell.overlay',
    id: 'conv-decl',
    children: { 'conversation.session': { kind: 'single', scope: 'session' } },
  }, StubConv)

  const runtime = install(ctx)
  await new Promise<void>((resolve) => { queueMicrotask(resolve) })
  await new Promise<void>((resolve) => { queueMicrotask(resolve) })
  return {
    ctx,
    runtime,
    openSessionSpy,
    replaceSessions,
    dropConversation: disposeConv,
    restoreConversation: () => slots.register({
      name: 'shell.overlay',
      id: 'conv-decl-2',
      children: { 'conversation.session': { kind: 'single', scope: 'session' } },
    }, StubConv),
    dispose: async () => {
      disposeShell()
      await ctx.fiber.dispose()
    },
  }
}

describe('Embedded Agent Chat Session Lifecycle & Send Races', () => {
  it('shows unavailable error on open and fails send with implicit open when no Provider or Runtime is installed', async () => {
    const winRef = createRef<AgentChatController>()
    render(<AgentChatWindow ref={winRef} sessionId={sid('s-1')} title="No Provider" />)

    // Window is hidden by default on mount.
    expect(document.querySelector('[data-agent-chat-window]')).toBeNull()

    // send() implicitly opens the Window and returns unavailable.
    let result: Awaited<ReturnType<AgentChatController['send']>> | undefined
    await act(async () => {
      result = await winRef.current?.send({ text: 'Hello' })
    })
    expect(result).toEqual({ ok: false, code: 'unavailable', sessionId: sid('s-1') })
    expect(document.querySelector('[data-agent-chat-window]')).not.toBeNull()
    expect(screen.getByRole('alert').textContent).toBe(en.unavailable)

    // Explicit hide() hides the Window again, open() shows error again.
    act(() => { winRef.current?.hide() })
    expect(document.querySelector('[data-agent-chat-window]')).toBeNull()
    act(() => { winRef.current?.open() })
    expect(screen.getByRole('alert').textContent).toBe(en.unavailable)
  })

  it('retains on demand, preserves reference across repeated open/hide, and leaks nothing under Strict Mode', async () => {
    const ctrlSessions = createControlledSessions()
    const env = await createRuntimeContext(ctrlSessions.sessions)
    const winRef = createRef<AgentChatController>()

    const view = render(
      <StrictMode>
        <AgentChatProvider runtime={env.runtime}>
          <AgentChatWindow ref={winRef} sessionId={sid('s-strict')} title="Strict Window" />
        </AgentChatProvider>
      </StrictMode>,
    )

    // Hidden on mount -> zero retain calls even under Strict Mode!
    expect(ctrlSessions.retainSpy).toHaveBeenCalledTimes(0)

    await act(async () => {
      winRef.current?.open()
      await Promise.resolve()
    })
    expect(ctrlSessions.retainSpy).toHaveBeenCalledTimes(1)

    // Repeated open / hide / open reuses the same SessionReference without re-retaining.
    act(() => {
      winRef.current?.hide()
      winRef.current?.hide() // idempotent hide
      winRef.current?.open()
      winRef.current?.open() // idempotent open
      winRef.current?.hide()
    })
    expect(ctrlSessions.retainSpy).toHaveBeenCalledTimes(1)
    expect(ctrlSessions.created[0]!.releaseSpy).toHaveBeenCalledTimes(0)

    // Unmount releases the retained reference cleanly; post-unmount send returns cancelled.
    const savedController = winRef.current!
    view.unmount()
    expect(ctrlSessions.created[0]!.releaseSpy).toHaveBeenCalledTimes(1)
    await expect(savedController.send({ text: 'after unmount' })).resolves.toEqual({
      ok: false,
      code: 'cancelled',
      sessionId: sid('s-strict'),
    })

    await env.dispose()
  })

  it('preserves visibility across sessionId rebind, releases old reference, and cancels uncommitted old sends without redirecting', async () => {
    const ctrlSessions = createControlledSessions({ autoReady: false })
    const env = await createRuntimeContext(ctrlSessions.sessions)
    const winRef = createRef<AgentChatController>()

    const view = render(
      <AgentChatProvider runtime={env.runtime}>
        <AgentChatWindow ref={winRef} sessionId={sid('s-old')} title="Rebind Test" />
      </AgentChatProvider>,
    )

    // Start a send while ready is pending on s-old (implicitly opens).
    let pendingSend!: Promise<Awaited<ReturnType<AgentChatController['send']>>>
    act(() => {
      pendingSend = winRef.current!.send({ text: 'for old session' })
    })
    expect(ctrlSessions.created).toHaveLength(1)
    expect(ctrlSessions.created[0]!.sessionId).toBe(sid('s-old'))

    // Rebind props to s-new while s-old is still settling!
    view.rerender(
      <AgentChatProvider runtime={env.runtime}>
        <AgentChatWindow ref={winRef} sessionId={sid('s-new')} title="Rebind Test" />
      </AgentChatProvider>,
    )

    // Old send MUST cancel with s-old and NEVER submit to s-new!
    const oldResult = await pendingSend
    expect(oldResult).toEqual({ ok: false, code: 'cancelled', sessionId: sid('s-old') })
    expect(ctrlSessions.created[0]!.releaseSpy).toHaveBeenCalledTimes(1)
    expect(ctrlSessions.created[0]!.promptSpy).not.toHaveBeenCalled()

    // Window stayed visible, so s-new was retained automatically.
    expect(document.querySelector('[data-agent-chat-window]')).not.toBeNull()
    expect(ctrlSessions.created).toHaveLength(2)
    expect(ctrlSessions.created[1]!.sessionId).toBe(sid('s-new'))
    expect(ctrlSessions.created[1]!.promptSpy).not.toHaveBeenCalled()

    // Hide, then rebind to s-third -> stays hidden and does NOT eagerly retain s-third!
    act(() => { winRef.current?.hide() })
    view.rerender(
      <AgentChatProvider runtime={env.runtime}>
        <AgentChatWindow ref={winRef} sessionId={sid('s-third')} title="Rebind Test" />
      </AgentChatProvider>,
    )
    expect(ctrlSessions.created[1]!.releaseSpy).toHaveBeenCalledTimes(1)
    expect(ctrlSessions.created).toHaveLength(2)

    // Rebind to null while open shows no-session state and send returns no-session.
    view.rerender(
      <AgentChatProvider runtime={env.runtime}>
        <AgentChatWindow ref={winRef} sessionId={null} title="Rebind Test" />
      </AgentChatProvider>,
    )
    let noSessionResult: Awaited<ReturnType<AgentChatController['send']>> | undefined
    await act(async () => {
      noSessionResult = await winRef.current?.send({ text: 'hello' })
    })
    expect(noSessionResult).toEqual({ ok: false, code: 'no-session', sessionId: null })
    expect(screen.getByText(en.noSession)).toBeTruthy()

    await env.dispose()
  })

  it('cancels uncommitted sends on Runtime invalidation/replacement while preserving visibility and recovering on demand', async () => {
    const ctrlSessions = createControlledSessions({ autoReady: false })
    const env = await createRuntimeContext(ctrlSessions.sessions)
    const winRef = createRef<AgentChatController>()

    render(
      <AgentChatProvider runtime={env.runtime}>
        <AgentChatWindow ref={winRef} sessionId={sid('s-gen')} title="Gen Test" />
      </AgentChatProvider>,
    )

    let pendingSend!: Promise<Awaited<ReturnType<AgentChatController['send']>>>
    act(() => {
      pendingSend = winRef.current!.send({ text: 'in flight wait' })
    })
    expect(ctrlSessions.created).toHaveLength(1)

    // Runtime drops to unavailable while Window is open.
    act(() => {
      env.dropConversation()
    })
    await expect(pendingSend).resolves.toEqual({ ok: false, code: 'cancelled', sessionId: sid('s-gen') })
    expect(ctrlSessions.created[0]!.releaseSpy).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('alert').textContent).toBe(en.unavailable)

    // Runtime recovers -> open Window automatically re-retains on the new generation.
    const disposeConv2 = await act(async () => env.restoreConversation())
    expect(ctrlSessions.created).toHaveLength(2)

    // available -> available replacement via sessions swap also releases gen2 reference & re-wires to gen3.
    const nextSessions = createControlledSessions({ autoReady: true })
    await act(async () => {
      await env.replaceSessions(nextSessions.sessions)
      await new Promise<void>((resolve) => { queueMicrotask(resolve) })
      await new Promise<void>((resolve) => { queueMicrotask(resolve) })
    })
    expect(ctrlSessions.created[1]!.releaseSpy).toHaveBeenCalledTimes(1)
    expect(nextSessions.created).toHaveLength(1)

    disposeConv2()
    await env.dispose()
  })

  it('does not retract already-dispatched Host prompt on hide or unmount and returns real Host receipt', async () => {
    const promptDeferred = createDeferred<RemoteResult<{ accepted: true }>>()
    const ctrlSessions = createControlledSessions({
      autoReady: true,
      promptImpl: () => promptDeferred.promise,
    })
    const env = await createRuntimeContext(ctrlSessions.sessions)
    const winRef = createRef<AgentChatController>()

    const view = render(
      <AgentChatProvider runtime={env.runtime}>
        <AgentChatWindow ref={winRef} sessionId={sid('s-dispatch')} title="Dispatch Test" />
      </AgentChatProvider>,
    )

    let sendPromise!: Promise<Awaited<ReturnType<AgentChatController['send']>>>
    await act(async () => {
      sendPromise = winRef.current!.send({ text: 'analyze task', delivery: 'steer' })
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(ctrlSessions.created[0]!.beginSubmissionSpy).toHaveBeenCalledWith({
      mode: 'steer',
      text: 'analyze task',
      attachments: [],
    })
    expect(ctrlSessions.created[0]!.promptSpy).toHaveBeenCalledWith(
      [{ type: 'text', text: 'analyze task' }],
      'steer',
      undefined,
      'req-1',
    )

    // Hide AND unmount while Host RPC is in flight -> MUST NOT retract or fake cancellation!
    act(() => { winRef.current?.hide() })
    view.unmount()

    promptDeferred.resolve({ ok: true, value: { accepted: true } })
    await expect(sendPromise).resolves.toEqual({
      ok: true,
      status: 'accepted',
      sessionId: sid('s-dispatch'),
    })

    await env.dispose()
  })

  it('handles per-call AbortSignal, timeout, invalid input, remote errors, thrown errors, and retry cleanly', async () => {
    const ctrlSessions = createControlledSessions({ autoReady: false })
    const env = await createRuntimeContext(ctrlSessions.sessions)
    const dockRef = createRef<AgentChatController>()

    render(
      <AgentChatProvider runtime={env.runtime}>
        <AgentChatDock ref={dockRef} sessionId={sid('s-errors')} title="Errors Dock" readyTimeoutMs={50} />
      </AgentChatProvider>,
    )

    // Pre-aborted signal cancels immediately.
    const preAborted = new AbortController()
    preAborted.abort()
    await expect(dockRef.current!.send({ text: 'hi', signal: preAborted.signal })).resolves.toEqual({
      ok: false,
      code: 'cancelled',
      sessionId: sid('s-errors'),
    })

    // Empty / whitespace text returns invalid-message.
    await expect(dockRef.current!.send({ text: '   ' })).resolves.toEqual({
      ok: false,
      code: 'invalid-message',
      sessionId: sid('s-errors'),
    })

    // Two concurrent sends waiting on the SAME pending reference: aborting call A must NOT break call B!
    const abortA = new AbortController()
    const sendA = dockRef.current!.send({ text: 'call A', signal: abortA.signal })
    const sendB = dockRef.current!.send({ text: 'call B' })
    abortA.abort()
    await expect(sendA).resolves.toEqual({ ok: false, code: 'cancelled', sessionId: sid('s-errors') })

    // Resolve ready -> call B succeeds on the shared reference!
    ctrlSessions.created[0]!.readyDeferred.resolve(ctrlSessions.created[0]!.binding)
    await expect(sendB).resolves.toEqual({ ok: true, status: 'accepted', sessionId: sid('s-errors') })

    // Remote failure classifications: rejected, transport, cancelled.
    ctrlSessions.setPromptImpl(async () => ({
      ok: false,
      error: { code: 'session/agent-busy', message: 'busy' } as RemoteFailure,
    }))
    await expect(dockRef.current!.send({ text: 'busy' })).resolves.toMatchObject({
      ok: false,
      code: 'rejected',
      sessionId: sid('s-errors'),
    })

    ctrlSessions.setPromptImpl(async () => ({
      ok: false,
      error: { code: 'gateway/internal', message: 'down' } as RemoteFailure,
    }))
    await expect(dockRef.current!.send({ text: 'down' })).resolves.toMatchObject({
      ok: false,
      code: 'transport',
      sessionId: sid('s-errors'),
    })

    ctrlSessions.setPromptImpl(async () => ({
      ok: false,
      error: { code: 'gateway/cancelled', message: 'cancelled' } as RemoteFailure,
    }))
    await expect(dockRef.current!.send({ text: 'cancel' })).resolves.toMatchObject({
      ok: false,
      code: 'cancelled',
      sessionId: sid('s-errors'),
    })

    // Thrown transport error calls submission.abandon() and returns transport.
    ctrlSessions.setPromptImpl(async () => { throw new Error('socket closed') })
    await expect(dockRef.current!.send({ text: 'throw' })).resolves.toMatchObject({
      ok: false,
      code: 'transport',
      sessionId: sid('s-errors'),
    })
    expect(ctrlSessions.created[0]!.abandonSpy).toHaveBeenCalled()

    // Thrown AbortError returns cancelled.
    ctrlSessions.setPromptImpl(async () => {
      const abortErr = new Error('aborted')
      abortErr.name = 'AbortError'
      throw abortErr
    })
    await expect(dockRef.current!.send({ text: 'abort throw' })).resolves.toMatchObject({
      ok: false,
      code: 'cancelled',
      sessionId: sid('s-errors'),
    })

    // Removed session blocks dispatch with not-ready and transitions body UI to error with Retry button.
    await act(async () => {
      ctrlSessions.created[0]!.snapCell.set(makeSnapshot(sid('s-errors'), { removed: true }))
      await Promise.resolve()
    })
    expect(screen.getByRole('alert').textContent).toBe(en.sessionError)
    await expect(dockRef.current!.send({ text: 'to removed' })).resolves.toMatchObject({
      ok: false,
      code: 'not-ready',
      sessionId: sid('s-errors'),
    })

    // Clicking Retry releases failed reference and acquires a fresh one; timeout triggers when never ready.
    fireEvent.click(screen.getByRole('button', { name: en.retry }))
    expect(ctrlSessions.created).toHaveLength(2)
    expect(ctrlSessions.created[0]!.releaseSpy).toHaveBeenCalledTimes(1)

    vi.useFakeTimers()
    const timedOut = dockRef.current!.send({ text: 'will timeout' })
    await vi.advanceTimersByTimeAsync(60)
    await expect(timedOut).resolves.toEqual({ ok: false, code: 'timeout', sessionId: sid('s-errors') })
    vi.useRealTimers()

    // Reference.ready rejection returns not-ready and displays error UI.
    ctrlSessions.created[1]!.readyDeferred.reject(new Error('not found'))
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getByRole('alert').textContent).toBe(en.sessionError)

    // Synchronous retain failure returns not-ready cleanly.
    ctrlSessions.setThrowOnRetain(new Error('retain failed'))
    fireEvent.click(screen.getByRole('button', { name: en.retry }))
    await expect(dockRef.current!.send({ text: 'retain fails' })).resolves.toMatchObject({
      ok: false,
      code: 'not-ready',
      sessionId: sid('s-errors'),
    })

    // Open full conversation hides surface, releases reference, and navigates via uiWorkspace.openSession.
    ctrlSessions.setThrowOnRetain(null)
    fireEvent.click(screen.getByRole('button', { name: en.openFull }))
    expect(env.openSessionSpy).toHaveBeenCalledWith(sid('s-errors'))
    expect(document.querySelector('[data-agent-chat-dock-panel]')).toBeNull()

    await env.dispose()
  })

  it('covers direct ChatSessionOwner lifecycle guards and late ready settlement races', async () => {
    const ctrlSessions = createControlledSessions({ autoReady: false })
    const gen = new RuntimeGeneration(ctrlSessions.sessions, vi.fn(), new ObservableCell<string | undefined>('en'))
    const owner = new ChatSessionOwner()
    const labels = { occupied: en.occupied, unavailable: en.unavailable }

    // Unmount before mount, retry when hidden, and openFullConversation when unavailable are safe no-ops.
    owner.unmount()
    owner.retry()
    owner.openFullConversation()

    // Setting visible before mount retains when mount() runs; repeated mount() is idempotent.
    owner.sync(gen, sid('s-direct'), 1_000, labels)
    owner.open()
    owner.mount()
    owner.mount()
    expect(ctrlSessions.created).toHaveLength(1)

    // Same portal target is a no-op.
    const hostEl = document.createElement('div')
    owner.setPortalTarget(hostEl)
    owner.setPortalTarget(hostEl)

    // Late ready resolution & rejection after reference release are ignored cleanly.
    const firstRef = ctrlSessions.created[0]!
    const sendOnFirst = owner.send({ text: 'will fail ready' })
    owner.retry()
    firstRef.readyDeferred.resolve(firstRef.binding)
    await expect(sendOnFirst).resolves.toEqual({ ok: false, code: 'cancelled', sessionId: sid('s-direct') })

    // Non-aborted ready rejection resolves send() as not-ready.
    const secondRef = ctrlSessions.created[1]!
    const sendReject = owner.send({ text: 'reject ready' })
    secondRef.readyDeferred.reject(new Error('open failed'))
    await expect(sendReject).resolves.toMatchObject({ ok: false, code: 'not-ready', sessionId: sid('s-direct') })

    // Releasing before rejection ignores late rejection without changing state.
    owner.retry()
    const thirdRef = ctrlSessions.created[2]!
    owner.sync(gen, sid('s-next'), 1_000, labels)
    thirdRef.readyDeferred.reject(new Error('stale rejection'))
    await Promise.resolve()

    // Non-status-changing snapshot updates do not disturb ready state.
    const fourthRef = ctrlSessions.created[3]!
    fourthRef.snapCell.set(makeSnapshot(sid('s-next'), { openState: 'loading' }))
    fourthRef.readyDeferred.resolve(fourthRef.binding)
    await Promise.resolve()
    fourthRef.snapCell.set(makeSnapshot(sid('s-next'), { openState: 'open', running: true }))
    fourthRef.snapCell.set(makeSnapshot(sid('s-next'), { openState: 'open', running: false }))

    // Already-aborted generation triggers immediate abort cleanup on sync.
    const deadGen = new RuntimeGeneration(ctrlSessions.sessions, vi.fn(), new ObservableCell<string | undefined>('en'))
    deadGen.dispose()
    owner.sync(deadGen, sid('s-next'), 1_000, labels)
    expect(owner.getSnapshot().bodyStatus).toBe('unavailable')

    // Calling send() when ready resolves after abort settles as cancelled.
    const freshGen = new RuntimeGeneration(ctrlSessions.sessions, vi.fn(), new ObservableCell<string | undefined>('en'))
    owner.sync(freshGen, sid('s-race'), 1_000, labels)
    const fifthRef = ctrlSessions.created[4]!
    const abortCtrl = new AbortController()
    const racingSend = owner.send({ text: 'race', signal: abortCtrl.signal })
    fifthRef.readyDeferred.resolve(fifthRef.binding)
    abortCtrl.abort()
    await expect(racingSend).resolves.toEqual({ ok: false, code: 'cancelled', sessionId: sid('s-race') })

    owner.unmount()
    gen.dispose()
    freshGen.dispose()
  })
})
