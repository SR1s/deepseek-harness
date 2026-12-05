// @vitest-environment jsdom
/** Verify public visibility and prompt ownership under committed React lifetimes. */
import { Context } from '@deepseek-ai/cordis'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createRef, StrictMode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { AgentChatDock, AgentChatProvider, AgentChatWindow, install, type AgentChatController } from '../src/client/react.ts'
import { apply } from '../src/client/index.ts'
import { runtimeSource } from '../src/client/runtime/install.ts'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function installResizeObserver() {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
}

function testScope() {
  const ctx = new Context()
  const rootId = 'embedded-agent-chat-test'
  const slots = new SlotRegistry(ctx)
  slots.register({
    name: 'root',
    children: {
      'shell.overlay': { kind: 'list', scope: 'root' },
      'conversation.session': { kind: 'single', scope: 'session' },
    },
  } as never, (() => null) as never)
  ctx.provide('uiSession', {} as never)
  ctx.provide('uiWorkspace', { openSession: vi.fn() } as never)
  const references: ReturnType<typeof session>[] = []
  const retain = vi.fn((id: string) => {
    const record = session(id)
    references.push(record)
    return record.reference
  })
  function session(id: string) {
    const receipt = Promise.withResolvers<{ ok: true; value: { accepted: true } }>()
    const release = vi.fn()
    const prompt = vi.fn(() => receipt.promise)
    const abandon = vi.fn()
    const beginSubmission = vi.fn(() => ({ requestId: rootId, abandon }))
    const binding = { session: { prompt, beginSubmission, getSnapshot: () => ({ openState: 'open', removed: false }) } }
    const ready = Promise.withResolvers<typeof binding>()
    const reference = { sessionId: id, ready: ready.promise, binding, release, [Symbol.dispose]: release }
    return { reference, binding, ready, receipt, release, prompt, beginSubmission }
  }
  const sessions = {
    retain,
    binding: (id: string) => references.findLast(record => record.reference.sessionId === id)?.binding,
  }
  return { ctx, slots, retain, references, sessions }
}

it('opens visibly and returns unavailable when used without a Provider', async () => {
  installResizeObserver()
  const ref = createRef<AgentChatController>()
  render(<AgentChatWindow ref={ref} sessionId="a" title="Task assistant" />)
  expect(screen.queryByRole('region')).toBeNull()
  await act(async () => {
    await expect(ref.current?.send({ text: 'Analyze' })).resolves.toMatchObject({ code: 'unavailable', sessionId: 'a' })
  })
  expect(screen.getByText('Conversation is unavailable')).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: 'Hide conversation' }))
  expect(screen.queryByRole('region')).toBeNull()
})

it('applies and installs one scope, destroys a replaced generation and isolates another scope', async () => {
  const { ctx, slots, sessions } = testScope()
  const fiber = await ctx.plugin(apply)
  const runtime = install(fiber.ctx)
  const source = runtimeSource(runtime)
  expect(install(fiber.ctx)).toBe(runtime)
  expect(source.getSnapshot()).toBeNull()
  const first = ctx.provide('sessions', sessions as never)
  await vi.waitFor(() => { expect(source.getSnapshot()).not.toBeNull() })
  const a = source.getSnapshot()
  expect(slots.entries('shell.overlay')).toHaveLength(1)

  const isolated = ctx.isolate('sessions')
  expect(install(isolated)).not.toBe(runtime)
  expect(runtimeSource(install(isolated)).getSnapshot()).toBeNull()

  const retire = first()
  const second = ctx.provide('sessions', { ...sessions } as never)
  await retire
  await vi.waitFor(() => { expect(source.getSnapshot()).not.toBeNull() })
  expect(source.getSnapshot()).not.toBe(a)
  expect(a?.signal.aborted).toBe(true)
  await second()
  await vi.waitFor(() => { expect(source.getSnapshot()).toBeNull() })
  await fiber.dispose()
  await ctx.fiber.dispose()
})

it('keeps a hidden reference, cancels a waiting send on rebind and returns an already dispatched receipt', async () => {
  installResizeObserver()
  const { ctx, retain, references, sessions } = testScope()
  ctx.provide('sessions', sessions as never)
  const runtime = install(ctx)
  await vi.waitFor(() => { expect(runtimeSource(runtime).getSnapshot()).not.toBeNull() })
  const ref = createRef<AgentChatController>()
  const dock = createRef<AgentChatController>()
  const app = (id: string) => <StrictMode><AgentChatProvider runtime={runtime}>
    <AgentChatWindow ref={ref} sessionId={id} title="Task assistant" />
    <AgentChatDock ref={dock} sessionId={id} title="Task dock" />
  </AgentChatProvider></StrictMode>
  const view = render(app('old'))
  expect(screen.getByRole('button', { name: 'Task dock' }).getAttribute('aria-expanded')).toBe('false')
  act(() => { ref.current?.open() })
  const old = references[0]!
  act(() => { ref.current?.hide(); ref.current?.open() })
  expect(retain).toHaveBeenCalledOnce()
  expect(old.release).not.toHaveBeenCalled()
  const waiting = ref.current!.send({ text: 'old' })
  view.rerender(app('new'))
  await expect(waiting).resolves.toMatchObject({ code: 'cancelled', sessionId: 'old' })
  old.ready.resolve(old.binding)
  expect(old.prompt).not.toHaveBeenCalled()
  expect(old.release).toHaveBeenCalledOnce()
  const next = references[1]!
  const abort = new AbortController()
  let receipt: Promise<unknown> | undefined
  await act(async () => {
    receipt = ref.current!.send({ text: 'new', delivery: 'steer', signal: abort.signal })
    next.ready.resolve(next.binding)
  })
  expect(next.beginSubmission).toHaveBeenCalledWith(expect.objectContaining({ mode: 'steer', text: 'new' }))
  expect(next.prompt).toHaveBeenCalledExactlyOnceWith([{ type: 'text', text: 'new' }], 'steer', undefined, 'embedded-agent-chat-test')
  abort.abort()
  view.unmount()
  expect(next.release).toHaveBeenCalledOnce()
  next.receipt.resolve({ ok: true, value: { accepted: true } })
  await expect(receipt).resolves.toEqual({ ok: true, status: 'accepted', sessionId: 'new' })
  await ctx.fiber.dispose()
})

it('cancels an individual waiter and retires a generation without moving its other waiters', async ({ onTestFinished }) => {
  installResizeObserver()
  const { ctx, references, sessions } = testScope()
  onTestFinished(() => ctx.fiber.dispose())
  const retire = ctx.provide('sessions', sessions as never)
  const runtime = install(ctx)
  await vi.waitFor(() => { expect(runtimeSource(runtime).getSnapshot()).not.toBeNull() })
  const ref = createRef<AgentChatController>()
  render(<AgentChatProvider runtime={runtime}><AgentChatWindow ref={ref} sessionId="a" title="Assistant" /></AgentChatProvider>)
  const signal = new AbortController()
  let first!: Promise<unknown>
  let second!: Promise<unknown>
  act(() => {
    first = ref.current!.send({ text: 'cancel only me', signal: signal.signal })
    second = ref.current!.send({ text: 'owned by old generation' })
  })
  const previous = references[0]!
  expect(references).toHaveLength(1)
  signal.abort()
  await expect(first).resolves.toMatchObject({ code: 'cancelled', sessionId: 'a' })
  expect(previous.release).not.toHaveBeenCalled()
  await act(async () => {
    await retire()
    await vi.waitFor(() => { expect(runtimeSource(runtime).getSnapshot()).toBeNull() })
  })
  await expect(second).resolves.toMatchObject({ code: 'cancelled', sessionId: 'a' })
  expect(previous.release).toHaveBeenCalledOnce()
  expect(screen.getByRole('alert').textContent).toBe('Conversation is unavailable')
  await act(async () => {
    ctx.provide('sessions', { ...sessions } as never)
    await vi.waitFor(() => { expect(references).toHaveLength(2) })
    previous.ready.resolve(previous.binding)
  })
  expect(previous.prompt).not.toHaveBeenCalled()
  expect(references[1]!.prompt).not.toHaveBeenCalled()
})
