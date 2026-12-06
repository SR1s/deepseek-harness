// @vitest-environment jsdom
import { Context } from '@deepseek-ai/cordis'
import type { SessionRequestId } from '@deepseek-ai/dsh-api-session-controller/types'
import { TestSessions } from '@deepseek-ai/dsh-client-test-runtime'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots/client'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { createRef, StrictMode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { runtimeSource } from '../src/client/runtime.ts'
import { apply } from '../src/client/index.ts'
import {
  AgentChatDock,
  AgentChatRuntimeProvider,
  AgentChatWindow,
  install,
  type AgentChatController,
} from '../src/client/react.ts'

class MockResizeObserver {
  observe() {}
  disconnect() {}
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function TestShell({ renderSlot }: PropsRenderSlots<'shell.overlay' | 'conversation.session'>) {
  return renderSlot('shell.overlay', {})
}

async function setup({ load = false } = {}) {
  vi.stubGlobal('ResizeObserver', MockResizeObserver)
  const ctx = new Context()
  const sessions = new TestSessions(async (action) => {
    await action()
  }, ctx)
  const slots = new SlotRegistry(ctx)
  const registration = slots.register(
    {
      name: 'root',
      children: {
        'shell.overlay': { kind: 'list', scope: 'root' },
        'conversation.session': { kind: 'single', scope: 'session' },
      },
    },
    TestShell,
  )
  ctx.provide('uiSession', {} as Context['uiSession'])
  ctx.provide('uiWorkspace', { openSession: vi.fn() } as Partial<Context['uiWorkspace']> as Context['uiWorkspace'])
  ctx.provide('uiConversation', {} as Context['uiConversation'])
  let runtime: ReturnType<typeof install> | undefined
  const fiber = ctx.plugin((scope) => {
    if (load) apply(scope)
    else {
      runtime = install(scope)
      expect(install(scope)).toBe(runtime)
    }
  })
  const stop = ctx.provide('sessions', sessions)
  await fiber
  runtime ??= ctx.get('embeddedAgentChatRuntime')
  if (runtime === undefined) throw new Error('Embedded Agent Chat Runtime did not install')
  return {
    ctx,
    fiber,
    slots,
    sessions,
    stop,
    registration,
    runtime,
    async close() {
      cleanup()
      await sessions.disposeScopes()
      await ctx.fiber.dispose()
    },
  }
}

it('opens an error view and resolves an explicit submission failure without a Provider', async () => {
  vi.stubGlobal('ResizeObserver', MockResizeObserver)
  const ref = createRef<AgentChatController>()
  render(<AgentChatWindow ref={ref} sessionId={null} title="Task assistant" />)
  expect(screen.queryByRole('region')).toBeNull()
  await act(async () => {
    expect(await ref.current!.send({ text: 'Inspect the task' })).toEqual({
      ok: false,
      code: 'unavailable',
      sessionId: null,
    })
  })
  expect(screen.getByRole('alert').textContent).toBe('Chat is unavailable')
})

it('installs once through the explicit entry, invalidates the old generation, and recovers', async () => {
  const harness = await setup()
  try {
    const runtime = runtimeSource(harness.runtime)
    const old = runtime.getSnapshot()
    expect(old).toBeDefined()
    expect(harness.slots.entries('shell.overlay')).toHaveLength(1)

    harness.stop()
    await waitFor(() => {
      expect(runtime.getSnapshot()).toBeUndefined()
    })
    expect(old?.signal.aborted).toBe(true)
    expect(harness.slots.entries('shell.overlay')).toHaveLength(0)
    const replacement = new TestSessions(async (action) => {
      await action()
    }, harness.ctx)
    harness.ctx.provide('sessions', replacement)
    await waitFor(() => {
      expect(runtime.getSnapshot()).toBeDefined()
    })
    expect(runtime.getSnapshot()).not.toBe(old)
    expect(runtime.getSnapshot()?.sessions).toBe(replacement)
    expect(harness.slots.entries('shell.overlay')).toHaveLength(1)
  } finally {
    await harness.close()
  }
})

it('makes the Loader entry visible to compatible contexts and disposes its outlet', async () => {
  const harness = await setup({ load: true })
  try {
    const runtime = runtimeSource(harness.runtime)
    expect(runtime.getSnapshot()).toBeDefined()
    const isolated = harness.ctx.isolate('sessions')
    const isolatedRuntime = install(isolated)
    expect(install(isolated)).toBe(isolatedRuntime)
    expect(runtimeSource(isolatedRuntime).getSnapshot()).toBeUndefined()
    expect(isolatedRuntime).not.toBe(harness.runtime)
    await harness.fiber.dispose()
    expect(runtime.getSnapshot()).toBeUndefined()
    expect(harness.slots.entries('shell.overlay')).toHaveLength(0)
  } finally {
    await harness.close()
  }
})

it('shares no Session references between Strict Mode Window and Dock mounts', async () => {
  const harness = await setup({ load: true })
  try {
    const id = await harness.sessions.add({ id: 'task-one' })
    const windowRef = createRef<AgentChatController>()
    const dockRef = createRef<AgentChatController>()
    const mounted = render(
      <StrictMode>
        <AgentChatRuntimeProvider runtime={harness.runtime}>
          <AgentChatWindow ref={windowRef} sessionId={id} title="Window assistant" />
          <AgentChatDock ref={dockRef} sessionId={id} title="Dock assistant" />
        </AgentChatRuntimeProvider>
      </StrictMode>,
    )
    const count = () => harness.sessions.retainInfo(id).getSnapshot().referenceCount
    expect(count()).toBe(0)
    const controller = windowRef.current!
    act(() => {
      controller.open()
      dockRef.current!.open()
    })
    await waitFor(() => {
      expect(count()).toBe(2)
    })
    act(() => {
      controller.hide()
      dockRef.current!.hide()
    })
    expect(screen.queryAllByRole('region')).toHaveLength(0)
    expect(count()).toBe(2)
    act(() => {
      controller.open()
      controller.hide()
      controller.open()
    })
    expect(windowRef.current).toBe(controller)
    expect(count()).toBe(2)
    mounted.unmount()
    expect(count()).toBe(0)
    expect(await controller.send({ text: 'stale' })).toMatchObject({ ok: false, code: 'cancelled' })
  } finally {
    await harness.close()
  }
})

it('captures the target before readiness, cancels obsolete waits, and awaits real dispatched receipts', async () => {
  const harness = await setup()
  const barrier = Promise.withResolvers<undefined>()
  const receipt = Promise.withResolvers<{ ok: true; value: { accepted: true } }>()
  try {
    const begin = vi.fn(() => ({ requestId: 'submit-one' as SessionRequestId, abandon: vi.fn() }))
    const late = vi.fn()
    const prompt = vi.fn(() => receipt.promise)
    const old = await harness.sessions.add({
      id: 'old',
      initialOpen: async () => {
        await barrier.promise
      },
      session: { prompt: late },
    })
    const next = await harness.sessions.add({ id: 'next', session: { beginSubmission: begin, prompt } })
    const ref = createRef<AgentChatController>()
    const tree = (id: typeof old) => (
      <AgentChatRuntimeProvider runtime={harness.runtime}>
        <AgentChatWindow ref={ref} sessionId={id} title="Task assistant" />
      </AgentChatRuntimeProvider>
    )
    const mounted = render(tree(old))
    const controller = ref.current!
    const abort = new AbortController()
    let cancelled!: ReturnType<AgentChatController['send']>
    let replaced!: ReturnType<AgentChatController['send']>
    act(() => {
      cancelled = controller.send({ text: 'cancel me', signal: abort.signal })
      replaced = controller.send({ text: 'old target' })
      abort.abort()
    })
    expect(await cancelled).toMatchObject({ ok: false, code: 'cancelled', sessionId: old })
    expect(harness.sessions.retainInfo(old).getSnapshot().referenceCount).toBe(1)
    mounted.rerender(tree(next))
    barrier.resolve(undefined)
    expect(await replaced).toMatchObject({ ok: false, code: 'cancelled', sessionId: old })
    expect(late).not.toHaveBeenCalled()

    let sent!: ReturnType<AgentChatController['send']>
    act(() => {
      sent = controller.send({ text: 'Exact text', delivery: 'steer' })
    })
    await waitFor(() => {
      expect(prompt).toHaveBeenCalledOnce()
    })
    expect(prompt).toHaveBeenCalledWith([{ type: 'text', text: 'Exact text' }], 'steer', undefined, 'submit-one')
    mounted.unmount()
    receipt.resolve({ ok: true, value: { accepted: true } })
    expect(await sent).toEqual({ ok: true, status: 'accepted', sessionId: next })
    expect(harness.sessions.retainInfo(next).getSnapshot().referenceCount).toBe(0)
  } finally {
    barrier.resolve(undefined)
    receipt.resolve({ ok: true, value: { accepted: true } })
    await harness.close()
  }
})

it('releases a waiting reference and reconnects a visible Window after service replacement', async () => {
  const harness = await setup()
  const barrier = Promise.withResolvers<undefined>()
  const replacement = new TestSessions(async (action) => {
    await action()
  }, harness.ctx)
  try {
    const stalePrompt = vi.fn()
    const id = await harness.sessions.add({
      id: 'same',
      initialOpen: async () => {
        await barrier.promise
      },
      session: { prompt: stalePrompt },
    })
    await replacement.add({ id: 'same' })
    const ref = createRef<AgentChatController>()
    render(
      <AgentChatRuntimeProvider runtime={harness.runtime}>
        <AgentChatWindow ref={ref} sessionId={id} title="Task assistant" />
      </AgentChatRuntimeProvider>,
    )
    const oldGeneration = runtimeSource(harness.runtime).getSnapshot()
    let pending!: ReturnType<AgentChatController['send']>
    act(() => {
      pending = ref.current!.send({ text: 'Pending before replacement' })
    })
    expect(harness.sessions.retainInfo(id).getSnapshot().referenceCount).toBe(1)
    await act(async () => {
      harness.stop()
      harness.ctx.provide('sessions', replacement)
    })

    expect(oldGeneration?.signal.aborted).toBe(true)
    expect(runtimeSource(harness.runtime).getSnapshot()?.sessions).toBe(replacement)
    expect(harness.sessions.retainInfo(id).getSnapshot().referenceCount).toBe(0)
    expect(replacement.retainInfo(id).getSnapshot().referenceCount).toBe(1)
    expect(screen.getByRole('region', { name: 'Task assistant' })).toBeDefined()
    expect(await pending).toEqual({ ok: false, code: 'cancelled', sessionId: id })
    barrier.resolve(undefined)
    expect(stalePrompt).not.toHaveBeenCalled()
  } finally {
    barrier.resolve(undefined)
    cleanup()
    await replacement.disposeScopes()
    await harness.close()
  }
})
