// @vitest-environment jsdom
/** Real Cordis scopes, Slot declarations and controlled Session opening barriers. */
import { StrictMode } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, assert, beforeEach, expect, it, onTestFinished, vi } from 'vitest'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import type { OpenState } from '@deepseek-ai/dsh-api-session-controller/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots'
import * as conversation from '@deepseek-ai/dsh-client-ui-conversation/client'
import { SlotTestRuntime, usePinnedBrowserLanguages, stubConfigForm } from '@deepseek-ai/dsh-client-test-runtime'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '../src/client/conversation/Conversation.tsx'
import { ConversationTarget } from '../src/client/conversation/SessionContent.tsx'
import * as host from '../src/index.ts'
import * as plugin from '../src/client/index.ts'

usePinnedBrowserLanguages('en-US')
let runtime: SlotTestRuntime
const onOpenChange = vi.fn()
const openSession = vi.fn()

beforeEach(async () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  runtime = await SlotTestRuntime.create()
})

afterEach(async () => {
  cleanup()
  localStorage.clear()
  await runtime.dispose()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

function installLocale() {
  const { ctx, slots } = runtime
  const locale = new LocaleRuntime(ctx)
  ctx.provide('locale', locale)
  slots.installLocale(locale)
}

function chatFlowSlot() {
  return {
    kind: 'single',
    scope: 'session',
    inject: { hooks: { groupAction: vi.fn(), groupHeaderAction: vi.fn() } },
  } as const
}

async function declareShell() {
  await runtime.root.declare(
    {
      'shell.overlay': { kind: 'list', scope: 'root' },
      main: { kind: 'keyed', scope: 'root' },
      'conversation.chat.flow': chatFlowSlot(),
    },
    ({ renderSlot }: PropsRenderSlots<'shell.overlay'>) => <>{renderSlot('shell.overlay', {})}</>,
  )
}

async function setup() {
  installLocale()
  await declareShell()
  const { ctx, sessions } = runtime
  ctx.provide('uiConversation', {})
  const feature = await runtime.mount(plugin)
  const { AgentChatProvider, AgentChatView } = ctx.embeddedAgentChat
  const retain = vi.spyOn(sessions, 'retain')
  const count = (id: SessionId) => sessions.retainInfo(id).getSnapshot().referenceCount
  const connect = () => ctx.provide('uiWorkspace', { openSession })
  const panel = (sessionId: string | null, open = true, key = 'controlled') => (
    <AgentChatProvider>
      <AgentChatView key={key} open={open} sessionId={sessionId} title="Task" onOpenChange={onOpenChange} />
    </AgentChatProvider>
  )
  return { feature, panel, connect, count, retain }
}

it('keeps the browser service absent when only the Host entry is mounted', async () => {
  await runtime.mount(host)
  expect(runtime.ctx.get('embeddedAgentChat')).toBeUndefined()
})

it('renders a controlled fallback with no provider and never invents a collapsed entry', () => {
  const props = { title: 'Task', onOpenChange, sessionId: 'a' }
  const view = render(<plugin.AgentChatView {...props} open />)
  expect(screen.getByRole('alert').textContent).toContain('对话服务暂不可用')
  fireEvent.click(screen.getByRole('button', { name: '收起' }))
  expect(onOpenChange).toHaveBeenCalledWith(false)
  expect(screen.getByRole('region')).toBeDefined()
  view.rerender(<plugin.AgentChatView {...props} open={false} />)
  expect(view.container.childElementCount).toBe(0)
})

it('registers only while both the Chat flow and shell overlay are declared', async () => {
  const { ctx, slots } = runtime
  await runtime.root.declare({ main: { kind: 'keyed', scope: 'root' } }, () => null)
  const declareChat = () =>
    slots.register(
      { name: 'main', key: 'chat', children: { 'conversation.chat.flow': chatFlowSlot() } },
      (_props: PropsRenderSlots<'conversation.chat.flow'>) => null,
    )
  const declareOverlay = () =>
    slots.register(
      { name: 'main', key: 'shell', children: { 'shell.overlay': { kind: 'list', scope: 'root' } } },
      (_props: PropsRenderSlots<'shell.overlay'>) => null,
    )
  ctx.provide('uiWorkspace', { openSession })
  ctx.provide('uiConversation', {})
  const feature = await runtime.mount(plugin)
  const entries = () => slots.entries('embeddedAgentChat.conversation')

  const removeOverlay = declareOverlay()
  expect(entries()).toHaveLength(0)
  const removeChat = declareChat()
  expect(entries()).toHaveLength(1)

  removeOverlay()
  expect(entries()).toHaveLength(0)
  declareOverlay()
  expect(entries()).toHaveLength(1)
  removeChat()
  expect(entries()).toHaveLength(0)
  const removeRestoredChat = declareChat()
  expect(entries()).toHaveLength(1)

  removeRestoredChat()
  await feature.dispose()
  declareChat()
  expect(entries()).toHaveLength(0)
})

it('retires the injected renderer and reference on service loss, recovery, replacement and disposal', async () => {
  const { panel, feature, count, retain, connect } = await setup()
  const a = await runtime.sessions.add({ id: 'a' })
  render(panel(a))
  expect(screen.getByRole('alert').textContent).toContain('Chat unavailable')
  let disconnect = connect()
  await waitFor(() => {
    expect(count(a)).toBe(1)
  })
  expect(runtime.slots.entries('embeddedAgentChat.conversation')).toHaveLength(1)
  const first = retain.mock.results[0]!
  assert(first.type === 'return')
  await act(async () => {
    disconnect()
  })
  await waitFor(() => {
    expect(count(a)).toBe(0)
  })
  expect(() => first.value.binding).toThrow()
  expect(screen.getByRole('alert')).toBeDefined()
  expect(runtime.slots.entries('shell.overlay')).toHaveLength(0)
  disconnect = connect()
  await waitFor(() => {
    expect(count(a)).toBe(1)
  })
  const second = retain.mock.results[1]!
  assert(second.type === 'return')
  await act(async () => {
    disconnect()
    connect()
  })
  await waitFor(() => {
    expect(retain).toHaveBeenCalledTimes(3)
  })
  expect(() => second.value.binding).toThrow()
  expect(count(a)).toBe(1)
  await feature.dispose()
  expect(count(a)).toBe(0)
  expect(runtime.slots.entries('shell.overlay')).toHaveLength(0)
  expect(runtime.slots.spec('embeddedAgentChat.conversation')).toBeUndefined()
  expect(screen.getByRole('alert')).toBeDefined()
})

it('retains once across collapses, drops hidden selections and remounts only for the new key', async () => {
  const { panel, connect, count, retain } = await setup()
  connect()
  const a = await runtime.sessions.add({ id: 'a' })
  const b = await runtime.sessions.add({ id: 'b' })
  const view = render(panel(a, false))
  expect(retain).not.toHaveBeenCalled()
  view.rerender(panel(null))
  await screen.findByText('Select a session')
  view.rerender(panel(a))
  await waitFor(() => {
    expect(screen.queryByRole('status')).toBeNull()
  })
  fireEvent.click(screen.getByRole('button', { name: 'Open full session' }))
  expect(openSession).toHaveBeenCalledExactlyOnceWith(a)
  expect(onOpenChange).not.toHaveBeenCalled()
  for (let i = 0; i < 2; i++) {
    view.rerender(panel(a, false))
    expect(view.container.innerHTML).toBe('')
    expect(count(a)).toBe(1)
    view.rerender(panel(a))
  }
  expect(retain).toHaveBeenCalledExactlyOnceWith(a, { source: 'embeddedAgentChat' })
  view.rerender(panel(b, false))
  expect(count(a)).toBe(0)
  expect(count(b)).toBe(0)
  view.rerender(panel(b))
  expect(count(b)).toBe(1)
  view.rerender(panel(a, true, 'remount'))
  expect(count(b)).toBe(0)
  expect(count(a)).toBe(1)
  view.unmount()
  expect(count(a)).toBe(0)
})

it('ignores late readiness after Strict Mode replay, changes, collapse, replacement and unmount', async () => {
  const { panel, connect, count } = await setup()
  let disconnect = connect()
  const pending = Promise.withResolvers<undefined>()
  const a = await runtime.sessions.add({ id: 'pending', initialOpen: () => pending.promise })
  const b = await runtime.sessions.add({ id: 'ready' })
  const tree = (id: string, open = true) => <StrictMode>{panel(id, open)}</StrictMode>
  const view = render(tree(a))
  await screen.findByText('Connecting to session…')
  expect(count(a)).toBe(1)
  view.rerender(tree(a, false))
  expect(count(a)).toBe(0)
  view.rerender(tree(a))
  await act(async () => {
    disconnect()
    disconnect = connect()
  })
  await waitFor(() => {
    expect(count(a)).toBe(1)
  })
  view.rerender(tree(b))
  await waitFor(() => {
    expect(screen.queryByRole('status')).toBeNull()
  })
  expect(count(a)).toBe(0)
  expect(count(b)).toBe(1)
  await act(async () => {
    pending.resolve(undefined)
  })
  expect(screen.queryByRole('alert')).toBeNull()
  expect(count(b)).toBe(1)
  const last = Promise.withResolvers<undefined>()
  const c = await runtime.sessions.add({ id: 'last', initialOpen: () => last.promise })
  view.rerender(tree(c))
  expect(count(c)).toBe(1)
  view.unmount()
  expect(count(c)).toBe(0)
  await act(async () => {
    last.reject(new Error('late failure'))
  })
  expect(count(b)).toBe(0)
})

it('offers a fresh acquisition after retain, ready and remote open failures', async () => {
  const { panel, connect, count, retain } = await setup()
  connect()
  const a = await runtime.sessions.add({
    id: 'a',
    initialOpen: vi.fn().mockRejectedValueOnce(new Error('offline')),
  })
  retain.mockImplementationOnce(() => {
    throw new Error('invalid')
  })
  const view = render(panel(a))
  const retry = () => screen.findByRole('button', { name: 'Retry' })
  fireEvent.click(await retry())
  fireEvent.click(await retry())
  await waitFor(() => {
    expect(screen.queryByRole('status')).toBeNull()
  })
  expect(count(a)).toBe(1)
  expect(retain).toHaveBeenCalledTimes(3)
  const b = await runtime.sessions.add({ id: 'unknown', snapshot: { openState: 'error' } })
  view.rerender(panel(b))
  await retry()
  expect(count(a)).toBe(0)
  expect(count(b)).toBe(0)
})

it('renders both plugin slots and allows navigation with no locale service or renderer locale', async () => {
  await declareShell()
  const { ctx, sessions } = runtime
  ctx.provide('uiWorkspace', { openSession })
  ctx.provide('uiConversation', {})
  await runtime.mount(plugin)
  const id = await sessions.add({ id: 'local', snapshot: { openState: 'loading' } })
  const { AgentChatProvider, AgentChatView } = ctx.embeddedAgentChat
  runtime.renderRoot()
  render(
    <AgentChatProvider>
      <AgentChatView open onOpenChange={onOpenChange} title="Task" sessionId={id} />
    </AgentChatProvider>,
  )
  await screen.findByText('正在连接会话…')
  await sessions.updateSessionSnapshot(id, (draft) => {
    draft.openState = 'error'
  })
  await screen.findByRole('button', { name: '重试' })
  fireEvent.click(screen.getByRole('button', { name: '打开完整会话' }))
  expect(openSession).toHaveBeenCalledExactlyOnceWith(id)
  expect(sessions.retainInfo(id).getSnapshot().referenceCount).toBe(1)
})

async function renderConversation(panelScope = runtime.ctx) {
  // jsdom does not implement the font events observed by the official Composer.
  const fonts = Object.getOwnPropertyDescriptor(document, 'fonts')
  Object.defineProperty(document, 'fonts', { configurable: true, value: new EventTarget() })
  onTestFinished(() => {
    if (fonts) Object.defineProperty(document, 'fonts', fonts)
    else Reflect.deleteProperty(document, 'fonts')
  })
  installLocale()
  await declareShell()
  const { ctx, sessions } = runtime
  ctx.provide('uiWorkspace', { openSession })
  ctx.provide('configForms', {
    developerTools: { enabled: createSnapshotStore(true) },
    get: () => stubConfigForm().scope,
  })
  ctx.provide('shortcuts', { catalog: createSnapshotStore([]) })
  await runtime.mount({ inject: [...conversation.inject], apply: conversation.apply })
  await panelScope.plugin(plugin).await()
  const retain = vi.spyOn(sessions, 'retain')
  const id = await sessions.add({ id: 'existing', snapshot: { blank: false, openState: 'loading' } })
  const { AgentChatProvider, AgentChatView } = ctx.embeddedAgentChat
  const panel = (open: boolean) => (
    <AgentChatProvider>
      <AgentChatView open={open} onOpenChange={onOpenChange} title="Task" sessionId={id} />
    </AgentChatProvider>
  )
  runtime.renderRoot()
  const view = render(panel(true))
  const state = (openState: OpenState) =>
    sessions.updateSessionSnapshot(id, (draft) => {
      draft.openState = openState
    })
  const input = () => view.container.querySelector('[data-composer-input]')
  return { id, view, panel, state, input, retain }
}

it('preserves the official editor and reference while panel translations appear, change and disappear', async () => {
  // The official Conversation requires its own locale. Only the panel starts without one.
  const panelScope = runtime.ctx.isolate('locale')
  const { id, state, input, retain } = await renderConversation(panelScope)
  await screen.findByText('正在连接会话…')
  await state('open')
  await waitFor(() => {
    expect(input()).toBeTruthy()
  })
  const editor = input()
  const locale = new LocaleRuntime(panelScope)
  const removeLocale = panelScope.provide('locale', locale)
  await screen.findByRole('button', { name: 'Collapse' })
  expect(input()).toBe(editor)
  act(() => {
    locale.setLocale('zh')
  })
  await screen.findByRole('button', { name: '收起' })
  act(() => {
    locale.setLocale('en')
  })
  await screen.findByRole('button', { name: 'Collapse' })
  await act(async () => {
    removeLocale()
  })
  await screen.findByRole('button', { name: '收起' })
  expect(input()).toBe(editor)
  panelScope.provide('locale', locale)
  await screen.findByRole('button', { name: 'Collapse' })
  expect(input()).toBe(editor)
  expect(retain).toHaveBeenCalledExactlyOnceWith(id, { source: 'embeddedAgentChat' })
})

it('mounts the registered Conversation in the panel, follows open state and removes only its editor', async () => {
  const { ctx, sessions } = runtime
  const { id, state, input, panel, view } = await renderConversation()
  await screen.findByText('Connecting to session…')
  await state('open')
  await waitFor(() => {
    expect(input()).toBeTruthy()
  })
  await state('error')
  expect(input()).toBeNull()
  expect(screen.getByRole('button', { name: 'Retry' })).toBeDefined()
  await state('open')
  await waitFor(() => {
    expect(input()).toBeTruthy()
  })
  const before = input()!
  view.rerender(panel(false))
  expect(before.isConnected).toBe(false)
  expect(sessions.retainInfo(id).getSnapshot().referenceCount).toBe(1)
  view.rerender(panel(true))
  await waitFor(() => {
    expect(input()).toBeTruthy()
  })
  expect(input()).not.toBe(before)
  view.rerender(panel(false))
  const absent = ctx.uiSession.bindingSource(undefined)
  const binding = vi.spyOn(ctx.uiSession, 'bindingSource').mockReturnValue(absent)
  view.rerender(panel(true))
  expect(input()).toBeNull()
  const retry = await screen.findByRole('button', { name: 'Retry' })
  binding.mockRestore()
  fireEvent.click(retry)
  await waitFor(() => {
    expect(input()).toBeTruthy()
  })
})

it('ignores a destination whose service generation ended before the layout effect', async () => {
  const { connect } = await setup()
  connect()
  const { sessions, ctx } = runtime
  const id = await sessions.add({ id: 'retired' })
  const mount = vi.fn()
  const chat = { sessions, uiWorkspace: ctx.uiWorkspace, signal: AbortSignal.abort(), mount }
  await sessions.using(id, { source: 'embeddedAgentChat' }, async (reference) => {
    const view = render(<ConversationTarget chat={chat} reference={reference} retry={vi.fn()} />)
    expect(mount).not.toHaveBeenCalled()
    view.unmount()
  })
})

it('can retry full-session navigation without changing the panel or its reference', async () => {
  const { panel, connect, retain } = await setup()
  connect()
  const id = await runtime.sessions.add({ id: 'jump' })
  render(panel(id))
  await waitFor(() => {
    expect(screen.queryByRole('status')).toBeNull()
  })
  openSession.mockImplementationOnce(() => {
    throw new Error('not available')
  })
  const button = screen.getByRole('button', { name: 'Open full session' })
  fireEvent.click(button)
  expect(screen.getByRole('alert').textContent).toContain('Could not navigate')
  fireEvent.click(button)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(retain).toHaveBeenCalledTimes(1)
  expect(onOpenChange).not.toHaveBeenCalled()
})

it('persists only completed gestures, changes namespaces and ignores input in a zero-size parent', () => {
  const renderPanel = (key: string) => (
    <plugin.AgentChatView
      open
      title="Task"
      onOpenChange={onOpenChange}
      persistenceKey={key}
      initialPosition={{ x: 15, y: 20 }}
      initialSize={{ width: 300, height: 200 }}
      draggable
      resizable={['bottom-right']}
    />
  )
  const { rerender } = render(renderPanel('hidden'))
  const panel = screen.getByRole('region')
  const move = screen.getByLabelText('用方向键移动面板')
  const arrow = { key: 'ArrowRight' }
  fireEvent.keyDown(move, arrow)
  fireEvent.keyUp(move, arrow)
  expect(localStorage.getItem('dsh.embedded-agent-chat.hidden')).toBeNull()
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(600)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(500)
  localStorage.setItem('dsh.embedded-agent-chat.visible', JSON.stringify({ x: 14, y: 30, width: 310, height: 225 }))
  rerender(<plugin.AgentChatView open={false} title="Task" onOpenChange={onOpenChange} />)
  rerender(renderPanel('visible'))
  expect(panel.isConnected).toBe(false)
  const title = screen.getByLabelText('用方向键移动面板')
  const corner = screen.getByLabelText('调整右下角')
  const saved = (): unknown => JSON.parse(localStorage.getItem('dsh.embedded-agent-chat.visible')!)
  fireEvent.keyDown(title, arrow)
  expect(saved()).toMatchObject({ x: 14 })
  fireEvent.keyUp(title, arrow)
  expect(saved()).toEqual({ x: 24, y: 30, width: 310, height: 225 })
  // jsdom emits pointer events but does not implement pointer capture.
  corner.setPointerCapture = vi.fn()
  corner.hasPointerCapture = () => false
  fireEvent.pointerDown(corner, { pointerId: 1, buttons: 1, clientX: 330, clientY: 250 })
  fireEvent.pointerMove(corner, { pointerId: 1, buttons: 1, clientX: 350, clientY: 265 })
  fireEvent.pointerUp(corner, { pointerId: 1, buttons: 0, clientX: 350, clientY: 265 })
  expect(saved()).toEqual({ x: 24, y: 30, width: 330, height: 240 })
  rerender(renderPanel('other'))
  expect(screen.getByRole('region').style.left).toBe('15px')
})
