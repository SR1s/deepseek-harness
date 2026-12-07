// @vitest-environment jsdom
import { Context } from '@deepseek-ai/cordis'
import type { SessionBinding, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createRef, StrictMode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AgentChatProvider, AgentChatWindow, apply, install, type AgentChatController } from '../src/client/index.ts'

const roots: Context[] = []
const firstId = 'first' as SessionId
const secondId = 'second' as SessionId

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
})

afterEach(async () => {
  cleanup()
  await Promise.all(roots.splice(0).map(ctx => ctx.fiber.dispose()))
  vi.unstubAllGlobals()
})

function session(id: SessionId, pending = false) {
  const ready = Promise.withResolvers<SessionBinding>()
  const receipt = Promise.withResolvers<{ ok: true; value: { accepted: true } }>()
  const dispatched = Promise.withResolvers<undefined>()
  const prompt = vi.fn(() => {
    dispatched.resolve(undefined)
    return receipt.promise
  })
  const abandon = vi.fn()
  const beginSubmission = vi.fn(() => ({ requestId: id, abandon }))
  const binding: SessionBinding = {
    sessionId: id,
    ctx: new Context() as SessionBinding['ctx'],
    eventSource: {} as never,
    session: { getSnapshot: () => ({ openState: 'open', removed: false }), beginSubmission, prompt } as never,
  }
  const release = vi.fn()
  const reference: SessionReference = { sessionId: id, binding, ready: ready.promise, release, [Symbol.dispose]: release }
  const open = () => { ready.resolve(binding) }
  if (!pending) open()
  return { reference, release, prompt, dispatched, open, receipt }
}

async function harness() {
  const ctx = new Context()
  roots.push(ctx)
  await ctx.plugin(SlotRegistry).await()
  const slots = ctx.slots
  slots.register({
    name: 'root', children: { 'shell.overlay': { kind: 'list', scope: 'root' } },
  }, ({ renderSlot }: PropsRenderSlots<'shell.overlay'>) => renderSlot('shell.overlay', {}))
  const openSession = vi.fn()
  ctx.provide('uiWorkspace', { openSession } as never)
  ctx.provide('uiSession', {} as never)
  return { ctx, slots, openSession }
}

it('opens with an unavailable notice and rejects sending without a provider', async () => {
  const ref = createRef<AgentChatController>()
  render(<AgentChatWindow ref={ref} sessionId={firstId} title="Assistant" />)
  expect(screen.queryByRole('region', { name: 'Assistant' })).toBeNull()
  await act(async () => {
    await expect(ref.current!.send({ text: 'test' })).resolves.toMatchObject({ ok: false, code: 'unavailable' })
  })
  expect(screen.getByText('Conversation is unavailable')).toBeTruthy()
})

it('installs once in a scope and retains only after opening, including under Strict Mode', async () => {
  const { ctx, slots } = await harness()
  const test = session(firstId)
  const retain = vi.fn(() => test.reference)
  ctx.provide('sessions', { retain } as never)
  apply(ctx)
  const runtime = install(ctx)
  expect(install(ctx)).toBe(runtime)
  expect(ctx.embeddedAgentChatRuntime).toBe(runtime)
  const other = ctx.isolate('sessions')
  expect(install(other)).not.toBe(runtime)
  await vi.waitFor(() => { expect(slots.entries('shell.overlay')).toHaveLength(1) })

  const ref = createRef<AgentChatController>()
  const view = render(<StrictMode><AgentChatProvider runtime={runtime}>
    <AgentChatWindow ref={ref} sessionId={firstId} title="Assistant" />
  </AgentChatProvider></StrictMode>)
  expect(retain).not.toHaveBeenCalled()
  await act(async () => { ref.current!.open() })
  await act(async () => { ref.current!.hide() })
  await act(async () => { ref.current!.open() })
  expect(retain).toHaveBeenCalledTimes(1)
  expect(test.release).not.toHaveBeenCalled()
  view.unmount()
  expect(test.release).toHaveBeenCalledTimes(1)
})

it('cancels captured sends on rebinding and leaves an already dispatched receipt intact on unmount', async () => {
  const { ctx, slots } = await harness()
  const old = session(firstId, true)
  const current = session(secondId)
  const retain = vi.fn((id: SessionId) => id === firstId ? old.reference : current.reference)
  ctx.provide('sessions', { retain } as never)
  const runtime = install(ctx)
  await vi.waitFor(() => { expect(slots.entries('shell.overlay')).toHaveLength(1) })
  const ref = createRef<AgentChatController>()
  const viewFor = (id: SessionId) => <AgentChatProvider runtime={runtime}>
    <AgentChatWindow ref={ref} sessionId={id} title="Assistant" />
  </AgentChatProvider>
  const view = render(viewFor(firstId))
  const sending = Promise.withResolvers<ReturnType<AgentChatController['send']>>()
  act(() => {
    sending.resolve(ref.current!.send({ text: 'old' }))
  })
  view.rerender(viewFor(secondId))
  await expect(sending.promise).resolves.toMatchObject({ ok: false, code: 'cancelled', sessionId: firstId })
  old.open()
  expect(old.release).toHaveBeenCalledTimes(1)
  expect(old.prompt).not.toHaveBeenCalled()

  const pending = Promise.withResolvers<ReturnType<AgentChatController['send']>>()
  await act(async () => {
    pending.resolve(ref.current!.send({ text: 'new', delivery: 'steer' }))
    await current.dispatched.promise
  })
  expect(current.prompt).toHaveBeenCalledWith([{ type: 'text', text: 'new' }], 'steer', undefined, secondId)
  view.unmount()
  current.receipt.resolve({ ok: true, value: { accepted: true } })
  await expect(pending.promise).resolves.toEqual({ ok: true, status: 'accepted', sessionId: secondId })
  expect(current.release).toHaveBeenCalledTimes(1)
})

it('cancels waiting on a retired Runtime generation and reconnects an open Window when services recover', async () => {
  const { ctx, slots } = await harness()
  const old = session(firstId, true)
  const newer = session(firstId)
  const dispose = ctx.provide('sessions', { retain: () => old.reference } as never)
  const runtime = install(ctx)
  await vi.waitFor(() => { expect(slots.entries('shell.overlay')).toHaveLength(1) })
  const ref = createRef<AgentChatController>()
  render(<AgentChatProvider runtime={runtime}>
    <AgentChatWindow ref={ref} sessionId={firstId} title="Assistant" />
  </AgentChatProvider>)
  const sending = Promise.withResolvers<ReturnType<AgentChatController['send']>>()
  act(() => { sending.resolve(ref.current!.send({ text: 'old generation' })) })
  await act(async () => { dispose() })
  await expect(sending.promise).resolves.toMatchObject({ ok: false, code: 'cancelled' })
  expect(screen.getByText('Conversation is unavailable')).toBeTruthy()
  expect(old.release).toHaveBeenCalledTimes(1)
  old.open()

  const retain = vi.fn(() => newer.reference)
  await act(async () => {
    ctx.provide('sessions', { retain } as never)
    await vi.waitFor(() => { expect(slots.entries('shell.overlay')).toHaveLength(1) })
  })
  expect(retain).toHaveBeenCalledExactlyOnceWith(firstId, {
    source: 'embeddedAgentChat', facets: { conversation: true },
  })
  expect(screen.queryByText('Conversation is unavailable')).toBeNull()
  expect(old.prompt).not.toHaveBeenCalled()
})

it('aborts one waiter without cancelling another send on the same reference', async () => {
  const { ctx, slots } = await harness()
  const target = session(firstId, true)
  const retain = vi.fn(() => target.reference)
  ctx.provide('sessions', { retain } as never)
  const runtime = install(ctx)
  await vi.waitFor(() => { expect(slots.entries('shell.overlay')).toHaveLength(1) })
  const ref = createRef<AgentChatController>()
  render(<AgentChatProvider runtime={runtime}>
    <AgentChatWindow ref={ref} sessionId={firstId} title="Assistant" />
  </AgentChatProvider>)
  const cancel = new AbortController()
  const first = Promise.withResolvers<ReturnType<AgentChatController['send']>>()
  const second = Promise.withResolvers<ReturnType<AgentChatController['send']>>()
  act(() => {
    first.resolve(ref.current!.send({ text: 'cancel me', signal: cancel.signal }))
    second.resolve(ref.current!.send({ text: 'keep me' }))
  })
  cancel.abort()
  await expect(first.promise).resolves.toMatchObject({ ok: false, code: 'cancelled' })
  await act(async () => {
    target.open()
    await target.dispatched.promise
    target.receipt.resolve({ ok: true, value: { accepted: true } })
  })
  expect(retain).toHaveBeenCalledTimes(1)
  expect(target.prompt).toHaveBeenCalledExactlyOnceWith([{ type: 'text', text: 'keep me' }], 'queue', undefined, firstId)
  await expect(second.promise).resolves.toMatchObject({ ok: true, status: 'accepted' })
})

it('hands the renderer outlet to a live installation when its owner leaves', async () => {
  const { ctx, slots } = await harness()
  const target = session(firstId)
  ctx.provide('sessions', { retain: () => target.reference } as never)
  const first = ctx.plugin((scope) => { install(scope) })
  await first.await()
  const second = ctx.plugin((scope) => { install(scope) })
  await second.await()
  await vi.waitFor(() => { expect(slots.entries('shell.overlay')).toHaveLength(1) })
  const initialOutlet = slots.entries('shell.overlay')[0]
  await first.dispose()
  await vi.waitFor(() => {
    expect(slots.entries('shell.overlay')).toHaveLength(1)
    expect(slots.entries('shell.overlay')[0]).not.toBe(initialOutlet)
  })
  await second.dispose()
  expect(slots.entries('shell.overlay')).toHaveLength(0)
})

it('navigates to the exact Session and restores the visible frame on navigation failure', async () => {
  const { ctx, slots, openSession } = await harness()
  const target = session(firstId)
  ctx.provide('sessions', { retain: () => target.reference } as never)
  const runtime = install(ctx)
  await vi.waitFor(() => { expect(slots.entries('shell.overlay')).toHaveLength(1) })
  const ref = createRef<AgentChatController>()
  render(<AgentChatProvider runtime={runtime}>
    <AgentChatWindow ref={ref} sessionId={firstId} title="Assistant" />
  </AgentChatProvider>)
  await act(async () => { ref.current!.open() })
  openSession.mockImplementationOnce(() => { throw new Error('could not navigate') })
  fireEvent.click(screen.getByRole('button', { name: 'Open full conversation' }))
  expect(screen.getByRole('alert').textContent).toBe('Could not open the full conversation')
  expect(openSession).toHaveBeenLastCalledWith(firstId)
  expect(target.release).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button', { name: 'Open full conversation' }))
  expect(screen.queryByRole('region', { name: 'Assistant' })).toBeNull()
  expect(openSession).toHaveBeenLastCalledWith(firstId)
  expect(target.release).toHaveBeenCalledTimes(1)
})
