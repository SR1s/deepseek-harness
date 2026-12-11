import { Context } from '@deepseek-ai/cordis'
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { expect, it, onTestFinished, vi } from 'vitest'
import { apply } from '../src/client/index.ts'
import { CHAT_RUNTIME_SOURCE } from '../src/client/runtime.ts'

it('releases old generations as Cordis dependencies and the official Chat registration change', async () => {
  const ctx = new Context()
  const plugin = ctx.plugin({ apply })
  onTestFinished(async () => { await ctx.fiber.dispose() })
  await plugin.await()
  const runtime = ctx.embeddedAgentChat[CHAT_RUNTIME_SOURCE]
  expect(runtime.getSnapshot().generation).toBeUndefined()

  const slots = new SlotRegistry(ctx)
  slots.register({
    name: 'root',
    children: {
      'shell.overlay': { kind: 'list', scope: 'root' },
      'conversation.view': { kind: 'list', scope: 'session' },
    },
  }, (_props: PropsRenderSlots<'shell.overlay' | 'conversation.view'>) => null)
  ctx.provide('connection', {})
  ctx.provide('locale', {
    bind: () => (key: string) => key,
    register: () => () => {},
    subscribe: () => () => {},
  })
  ctx.provide('uiSession', {})
  ctx.provide('uiConversation', {})

  const id = SessionId('existing-session')
  const binding = {} as SessionReference['binding']
  const release = vi.fn()
  const reference: SessionReference = {
    sessionId: id, binding, ready: Promise.resolve(binding), release, [Symbol.dispose]: release,
  }
  const retain = vi.fn(() => reference)
  ctx.provide('sessions', { retain })
  const openSession = vi.fn()
  const removeNavigation = ctx.reflect.provide('uiWorkspace', { openSession })

  await vi.waitFor(() => { expect(slots.entries('shell.overlay')).toHaveLength(1) })
  expect(runtime.getSnapshot().generation).toBeUndefined()
  const registerChat = () => slots.register({
    name: 'conversation.view', id: 'chat', order: 0, label: () => 'Chat', inject: () => ({}),
  }, () => null)
  const disposeChat = registerChat()
  await vi.waitFor(() => { expect(runtime.getSnapshot().generation).toBeDefined() })
  const first = runtime.getSnapshot().generation!
  first.retain(id)
  first.openSession(id)
  expect(openSession).toHaveBeenCalledExactlyOnceWith(id)
  expect(retain).toHaveBeenCalledExactlyOnceWith(id, { source: 'embeddedAgentChat', signal: first.signal })

  disposeChat()
  registerChat()
  await vi.waitFor(() => { expect(runtime.getSnapshot().generation).not.toBe(first) })
  const second = runtime.getSnapshot().generation!
  expect(second).toBeDefined()
  expect(first.signal.aborted).toBe(true)
  expect(release).toHaveBeenCalledTimes(1)
  second.retain(id)

  await removeNavigation()
  await vi.waitFor(() => { expect(runtime.getSnapshot().generation).toBeUndefined() })
  expect(second.signal.aborted).toBe(true)
  expect(release).toHaveBeenCalledTimes(2)
  expect(slots.entries('shell.overlay')).toEqual([])

  ctx.reflect.provide('uiWorkspace', { openSession: vi.fn() })
  await vi.waitFor(() => { expect(runtime.getSnapshot().generation).toBeDefined() })
  const recovered = runtime.getSnapshot().generation!
  expect(recovered).not.toBe(second)
  recovered.retain(id)
  await plugin.dispose()
  expect(recovered.signal.aborted).toBe(true)
  expect(release).toHaveBeenCalledTimes(3)
  expect(slots.entries('shell.overlay')).toEqual([])
})
