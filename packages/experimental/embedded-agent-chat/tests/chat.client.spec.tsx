// @vitest-environment jsdom
import { Context } from '@deepseek-ai/cordis'
import type { ISessions, SessionBinding, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { PropsRenderSlots, StandardSourceBinding } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { act, cleanup, render, screen } from '@testing-library/react'
import { createRef, StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apply } from '../src/client/index.ts'
import { AgentChatDock, AgentChatProvider, AgentChatWindow, install } from '../src/client/react.ts'
import type { AgentChatController, ChatSendResult } from '../src/client/react.ts'
import { runtimeSource } from '../src/client/runtime/install.ts'

const a = 'session-a' as SessionId
const b = 'session-b' as SessionId
const roots: Context[] = []

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
})

afterEach(async () => {
  cleanup()
  await Promise.all(roots.splice(0).map(root => root.fiber.dispose()))
  vi.unstubAllGlobals()
})

function sessionTransport() {
  const references: ReturnType<typeof referenceFor>[] = []
  const retain = vi.fn((id: SessionId) => {
    const owned = referenceFor(id)
    references.push(owned)
    return owned.reference
  })
  const info = createSnapshotStore({ referenceCount: 1, retainedBy: {} })
  return { references, service: { retain, retainInfo: () => info } satisfies Pick<ISessions, 'retain' | 'retainInfo'> }
}

function referenceFor(id: SessionId) {
  const open = Promise.withResolvers<SessionBinding>()
  const receipt = Promise.withResolvers<{ ok: true; value: { accepted: true } }>()
  const snapshot = createSnapshotStore<ReturnType<SessionBinding['session']['getSnapshot']>>({
    sessionId: id, pendingSubmissions: [], running: false, subagent: null,
    removed: false, openState: 'open', openError: null, hasMore: false,
    historyWasPartial: false, loadingOlder: false, historyLoadStatus: 'idle',
    promptError: null, blank: false, lastAgentError: null, promptAttempted: false, awaitingFirstTurn: false,
  })
  const prompt = vi.fn(() => receipt.promise)
  const abandon = vi.fn()
  type Submission = ReturnType<SessionBinding['session']['beginSubmission']>
  const beginSubmission = vi.fn((): Submission => ({ requestId: ('request-' + id) as Submission['requestId'], abandon }))
  const partial: Pick<SessionBinding, 'sessionId'> & { session: Partial<SessionBinding['session']> } = {
    sessionId: id,
    session: { getSnapshot: () => snapshot.getSnapshot(), subscribe: listener => snapshot.subscribe(listener), prompt, beginSubmission },
  }
  const binding = partial as SessionBinding
  const release = vi.fn()
  const reference: SessionReference = {
    sessionId: id, binding, release, ready: open.promise, [Symbol.dispose]: release,
  }
  return { reference, release, snapshot, prompt, beginSubmission, abandon,
    ready: () => { open.resolve(binding) },
    accept: () => { receipt.resolve({ ok: true, value: { accepted: true } }) },
  }
}

function Shell({ renderSlot }: PropsRenderSlots<'shell.overlay'>) {
  return renderSlot('shell.overlay', {})
}

async function context(withTransport = true) {
  const ctx = new Context()
  roots.push(ctx)
  await ctx.plugin(SlotRegistry)
  const slots = ctx.get('slots') as SlotRegistry
  const shell = slots.register({ name: 'root', children: { 'shell.overlay': { kind: 'list', scope: 'root' } } }, Shell)
  ctx.provide('locale', new LocaleRuntime(ctx))
  ctx.provide('layout', {})
  ctx.provide('uiConversation', {})
  ctx.provide('uiWorkspace', { openSession: vi.fn() })
  ctx.provide('uiSession', { adapter: { current: createSnapshotStore<StandardSourceBinding>({
    key: undefined, hooks: {}, keyedHooks: {}, props: {},
  }) } })
  const transport = sessionTransport()
  const removeTransport = withTransport ? ctx.provide('sessions', transport.service) : undefined
  return { ctx, slots, transport, removeTransport, shell }
}

async function installed(ctx: Context) {
  const runtime = install(ctx)
  await vi.waitFor(() => { expect(runtime[runtimeSource].getSnapshot().status).toBe('available') })
  return runtime
}

describe('Runtime installation', () => {
  it('joins duplicate installs, waits for dependencies, cleans up with its Cordis scope', async () => {
    const { ctx, slots, transport } = await context(false)
    const runtime = install(ctx)
    expect(install(ctx)).toBe(runtime)
    expect(runtime[runtimeSource].getSnapshot().status).toBe('unavailable')
    const remove = ctx.provide('sessions', transport.service)
    await vi.waitFor(() => { expect(runtime[runtimeSource].getSnapshot().status).toBe('available') })
    expect(slots.entries('shell.overlay')).toHaveLength(1)
    remove()
    await vi.waitFor(() => { expect(runtime[runtimeSource].getSnapshot().status).toBe('unavailable') })
    expect(slots.entries('shell.overlay')).toHaveLength(0)

    const isolated = ctx.isolate('sessions')
    expect(install(isolated)).not.toBe(runtime)
    const standalone = ctx.plugin({ apply })
    await standalone
    expect(ctx.get('embeddedAgentChat')).toBeDefined()
    expect(ctx.get('embeddedAgentChat')).not.toBe(runtime)
    await standalone.dispose()
    expect(ctx.get('embeddedAgentChat')).toBeUndefined()
  })

  it('follows the actual shell slot declaration', async () => {
    const { ctx, slots, shell } = await context()
    const source = install(ctx)[runtimeSource]
    await vi.waitFor(() => { expect(source.getSnapshot().status).toBe('available') })
    shell()
    expect(source.getSnapshot().status).toBe('unavailable')
    expect(slots.entries('shell.overlay')).toHaveLength(0)
    slots.register({ name: 'root', children: { 'shell.overlay': { kind: 'list', scope: 'root' } } }, Shell)
    await vi.waitFor(() => { expect(source.getSnapshot().status).toBe('available') })
  })
})

describe('Window and Dock', () => {
  it('opens with an error without a provider, including when send opens a hidden window', async () => {
    const ref = createRef<AgentChatController>()
    const view = render(<AgentChatWindow ref={ref} sessionId={null} title="Assistant" />)
    expect(view.queryByRole('region')).toBeNull()
    await act(async () => {
      expect(await ref.current!.send({ text: 'hello' })).toEqual({ ok: false, code: 'unavailable', sessionId: null })
    })
    expect(screen.getByRole('alert').textContent).toBe('Conversation is unavailable')
  })

  it('retains lazily across hide, gives each surface its own reference and releases on unmount', async () => {
    const { ctx, transport } = await context()
    const runtime = await installed(ctx)
    const window = createRef<AgentChatController>()
    const dock = createRef<AgentChatController>()
    const view = render(
      <StrictMode><AgentChatProvider runtime={runtime}>
        <AgentChatWindow ref={window} sessionId={a} title="Assistant" />
        <AgentChatDock ref={dock} sessionId={a} title="Dock" />
      </AgentChatProvider></StrictMode>,
    )
    expect(screen.getByRole('button', { name: 'Dock' })).toBeDefined()
    expect(transport.service.retain).not.toHaveBeenCalled()
    await act(async () => { window.current!.open(); window.current!.hide(); window.current!.open() })
    expect(transport.service.retain).toHaveBeenCalledTimes(1)
    await act(async () => { window.current!.hide(); dock.current!.open() })
    const [first, second] = transport.references
    expect(first!.release).not.toHaveBeenCalled()
    expect(second!.reference.sessionId).toBe(a)

    view.unmount()
    expect(first!.release).toHaveBeenCalledTimes(1)
    expect(second!.release).toHaveBeenCalledTimes(1)
  })

  it('cancels a captured target when props switch and never redirects its send', async () => {
    const { ctx, transport } = await context()
    const runtime = await installed(ctx)
    const ref = createRef<AgentChatController>()
    const app = (id: SessionId) => <AgentChatProvider runtime={runtime}><AgentChatWindow ref={ref} sessionId={id} title="Assistant" /></AgentChatProvider>
    const view = render(app(a))
    let operation!: Promise<ChatSendResult>
    await act(async () => { operation = ref.current!.send({ text: 'for A' }) })
    view.rerender(app(b))
    await act(async () => { transport.references.forEach((item) => { item.ready() }) })
    expect(await operation).toMatchObject({ ok: false, code: 'cancelled', sessionId: a })
    const [old, fresh] = transport.references
    expect(old!.release).toHaveBeenCalledTimes(1)
    expect(old!.prompt).not.toHaveBeenCalled()
    expect(fresh!.prompt).not.toHaveBeenCalled()
    expect(screen.getByRole('region', { name: 'Assistant' })).toBeDefined()
  })

  it('keeps submitted work pending for its receipt after unmount and cancels waiting work', async () => {
    const { ctx, transport } = await context()
    const runtime = await installed(ctx)
    const sentRef = createRef<AgentChatController>()
    const waitingRef = createRef<AgentChatController>()
    const view = render(<AgentChatProvider runtime={runtime}>
      <AgentChatWindow ref={sentRef} sessionId={a} title="Dispatched" />
      <AgentChatWindow ref={waitingRef} sessionId={b} title="Waiting" />
    </AgentChatProvider>)
    let sent!: Promise<ChatSendResult>
    let waiting!: Promise<ChatSendResult>
    await act(async () => {
      sent = sentRef.current!.send({ text: 'message', delivery: 'steer' })
      waiting = waitingRef.current!.send({ text: 'still waiting' })
      transport.references[0]!.ready()
    })
    const [dispatched, pending] = transport.references
    expect(dispatched!.prompt).toHaveBeenCalledWith([{ type: 'text', text: 'message' }], 'steer', undefined, 'request-' + a)
    view.unmount()
    expect(await waiting).toMatchObject({ ok: false, code: 'cancelled', sessionId: b })
    pending!.ready()
    expect(pending!.prompt).not.toHaveBeenCalled()
    dispatched!.accept()
    expect(await sent).toEqual({ ok: true, status: 'accepted', sessionId: a })
  })

  it('cancels only the requesting caller while sharing Session readiness', async () => {
    const { ctx, transport } = await context()
    const runtime = await installed(ctx)
    const ref = createRef<AgentChatController>()
    render(<AgentChatProvider runtime={runtime}><AgentChatWindow ref={ref} sessionId={a} title="Assistant" /></AgentChatProvider>)
    const abort = new AbortController()
    let cancelled!: Promise<ChatSendResult>
    let remaining!: Promise<ChatSendResult>
    await act(async () => {
      cancelled = ref.current!.send({ text: 'cancel this', signal: abort.signal })
      remaining = ref.current!.send({ text: 'keep this' })
      abort.abort()
      transport.references[0]!.ready()
    })
    expect(await cancelled).toMatchObject({ ok: false, code: 'cancelled', sessionId: a })
    expect(transport.service.retain).toHaveBeenCalledTimes(1)
    const [retained] = transport.references
    expect(retained!.prompt).toHaveBeenCalledTimes(1)
    expect(retained!.beginSubmission).toHaveBeenCalledWith({ text: 'keep this', mode: 'queue', attachments: [] })
    retained!.accept()
    expect(await remaining).toMatchObject({ ok: true, status: 'accepted', sessionId: a })
  })

  it('keeps an open Dock visible during dependency loss and reacquires only on recovery', async () => {
    const { ctx, transport, removeTransport } = await context()
    const runtime = await installed(ctx)
    const ref = createRef<AgentChatController>()
    render(<AgentChatProvider runtime={runtime}><AgentChatDock ref={ref} sessionId={a} title="Assistant" /></AgentChatProvider>)
    await act(async () => { ref.current!.open() })
    await act(async () => { removeTransport!() })
    expect(screen.getByRole('alert').textContent).toBe('Conversation is unavailable')
    expect(transport.references[0]!.release).toHaveBeenCalledTimes(1)
    expect(await ref.current!.send({ text: 'temporarily offline' })).toMatchObject({ ok: false, code: 'unavailable' })
    const recovered = sessionTransport()
    await act(async () => {
      ctx.provide('sessions', recovered.service)
      await vi.waitFor(() => { expect(runtime[runtimeSource].getSnapshot().status).toBe('available') })
    })
    expect(screen.getByRole('status').textContent).toBe('Opening conversation…')
    expect(recovered.service.retain).toHaveBeenCalledTimes(1)
  })

  it('replaces an available generation and cancels its old wait even before React refreshes', async () => {
    const { ctx, transport, removeTransport } = await context()
    const runtime = await installed(ctx)
    const ref = createRef<AgentChatController>()
    render(<AgentChatProvider runtime={runtime}><AgentChatWindow ref={ref} sessionId={a} title="Assistant" /></AgentChatProvider>)
    let previous!: Promise<ChatSendResult>
    await act(async () => { previous = ref.current!.send({ text: 'old generation' }) })
    const replacement = sessionTransport()
    await act(async () => {
      removeTransport!()
      ctx.provide('sessions', replacement.service)
      transport.references[0]!.ready()
    })
    expect(await previous).toMatchObject({ ok: false, code: 'cancelled' })
    expect(transport.references[0]!.release).toHaveBeenCalledTimes(1)
    expect(transport.references[0]!.prompt).not.toHaveBeenCalled()
    expect(replacement.service.retain).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('region', { name: 'Assistant' })).toBeDefined()
  })
})
