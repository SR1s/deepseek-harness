// @vitest-environment jsdom
/** Real Cordis scopes, Slot declarations and controlled Session opening barriers. */
import { useLayoutEffect, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, assert, beforeEach, expect, it, onTestFinished, vi } from 'vitest'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import type { OpenState } from '@deepseek-ai/dsh-api-session-controller/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { PropsRenderFactories, PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots/client'
import * as conversation from '@deepseek-ai/dsh-client-ui-conversation/client'
import { SlotTestRuntime, syncedConfig, usePinnedBrowserLanguages, stubConfigForm } from '@deepseek-ai/dsh-client-test-runtime'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { Conversation } from '../src/client/conversation/Conversation.tsx'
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

function declareChat() {
  return runtime.slots.register(
    { name: 'main', key: 'chat', children: { 'conversation.chat.flow': chatFlowSlot() } },
    (_props: PropsRenderSlots<'conversation.chat.flow'>) => null,
  )
}

async function declareShell() {
  await runtime.root.declare(
    {
      'shell.overlay': { kind: 'list', scope: 'root' },
      main: { kind: 'keyed', scope: 'root' },
    },
    ({ renderSlot }: PropsRenderSlots<'main' | 'shell.overlay'>) => (
      <>
        {renderSlot('main', {}, { entryKey: 'task' })}
        {renderSlot('shell.overlay', {})}
      </>
    ),
  )
  return declareChat()
}

// Let tests update workspace content without remounting the DSH shell.
function renderWorkspace(panel: ReactNode, strict = false) {
  const content = createSnapshotStore(panel)
  const subscribe = content.subscribe.bind(content)
  const getSnapshot = content.getSnapshot.bind(content)
  runtime.slots.register({ name: 'main', key: 'task' }, function Workspace() {
    return useSyncExternalStore(subscribe, getSnapshot)
  })
  const view = render(runtime.slots.renderSlot('root', {}), { reactStrictMode: strict })
  return {
    container: view.container,
    unmount: view.unmount,
    rerender(next: ReactNode) {
      act(() => {
        content.set(next)
      })
    },
  }
}

async function setup(panelScope = runtime.ctx) {
  // jsdom does not implement the font events observed by the official Composer.
  const fonts = Object.getOwnPropertyDescriptor(document, 'fonts')
  Object.defineProperty(document, 'fonts', { configurable: true, value: new EventTarget() })
  onTestFinished(() => {
    if (fonts) Object.defineProperty(document, 'fonts', fonts)
    else Reflect.deleteProperty(document, 'fonts')
  })
  installLocale()
  const removeChat = await declareShell()
  const { ctx, sessions } = runtime
  const connect = () => ctx.provide('uiWorkspace', { openSession })
  const disconnect = connect()
  ctx.provide('configForms', {
    developerTools: { enabled: createSnapshotStore(true) },
    get: () => stubConfigForm().scope,
  })
  ctx.provide('shortcuts', { catalog: createSnapshotStore([]) })
  await runtime.mount(
    { inject: [...conversation.inject], apply: conversation.apply },
    syncedConfig({ busyEnter: 'queue', maxConcurrentFileUploads: 2 }),
  )
  const feature = panelScope.plugin(plugin)
  await feature.await()
  const { AgentChatView } = ctx.embeddedAgentChat
  const retain = vi.spyOn(sessions, 'retain')
  const count = (id: SessionId) => sessions.retainInfo(id).getSnapshot().referenceCount
  const panel = (sessionId: string | null, open = true, key?: string) => (
    <AgentChatView key={key} open={open} sessionId={sessionId} title="Task" onOpenChange={onOpenChange} />
  )
  return { feature, panel, connect, disconnect, removeChat, count, retain }
}

it('keeps the browser service absent when only the Host entry is mounted', async () => {
  await runtime.mount(host)
  expect(runtime.ctx.get('embeddedAgentChat')).toBeUndefined()
})

it('exposes only the bound view and shows a controlled fallback before services are ready', async () => {
  await runtime.mount(plugin)
  expect(Object.keys(runtime.ctx.embeddedAgentChat)).toEqual(['AgentChatView'])
  expect(plugin).not.toHaveProperty('AgentChatView')
  const { AgentChatView } = runtime.ctx.embeddedAgentChat
  const props = { title: 'Task', onOpenChange, sessionId: 'a' }
  const view = render(<AgentChatView {...props} open />)
  expect(screen.getByRole('alert').textContent).toContain('对话服务暂不可用')
  fireEvent.click(screen.getByRole('button', { name: '收起' }))
  expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false, 'collapse-button')
  expect(screen.getByRole('region')).toBeDefined()
  view.rerender(<AgentChatView {...props} open={false} />)
  expect(view.container.childElementCount).toBe(0)
})

it('labels each fixed or draggable panel with its own heading even when titles match', async () => {
  await runtime.mount(plugin)
  const { AgentChatView } = runtime.ctx.embeddedAgentChat
  render(
    <>
      <AgentChatView open title="Task" onOpenChange={onOpenChange} icon={<span>Icon</span>} />
      <AgentChatView open title="Task" onOpenChange={onOpenChange} draggable />
    </>,
  )

  const panels = screen.getAllByRole('region', { name: 'Task' })
  expect(panels).toHaveLength(2)
  for (const panel of panels) {
    const heading = within(panel).getByRole('heading', { name: 'Task', level: 2 })
    expect(document.getElementById(panel.getAttribute('aria-labelledby')!)).toBe(heading)
  }
})

it('leaves both panels open for presses in either panel and its portals, including selections ending outside', async () => {
  await runtime.mount(plugin)
  const { AgentChatView } = runtime.ctx.embeddedAgentChat
  const other = vi.fn()
  const action = vi.fn()
  const menu = createPortal(<button onClick={action}>Menu item</button>, document.body)
  render(
    <>
      <AgentChatView open title="First" onOpenChange={onOpenChange} icon={menu} />
      <AgentChatView open title="Second" onOpenChange={other} />
    </>,
  )
  const item = screen.getByText('Menu item')
  fireEvent.pointerDown(item)
  fireEvent.click(item)
  expect(action).toHaveBeenCalledOnce()
  for (const heading of screen.getAllByRole('heading')) {
    fireEvent.pointerDown(heading)
    fireEvent.pointerMove(document.body)
    fireEvent.pointerUp(document.body)
    fireEvent.click(document.body)
  }
  expect(onOpenChange).not.toHaveBeenCalled()
  expect(other).not.toHaveBeenCalled()
  fireEvent.pointerDown(document.body)
  expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false, 'outside-pointer')
  expect(other).toHaveBeenCalledExactlyOnceWith(false, 'outside-pointer')
})

it('requests collapse once per outside press only while mounted and open, without consuming the click', async () => {
  await runtime.mount(plugin)
  const { AgentChatView } = runtime.ctx.embeddedAgentChat
  const action = vi.fn()
  const workspace = (open: boolean) => (
    <>
      <button onClick={action}>Workspace</button>
      <AgentChatView open={open} title="Task" onOpenChange={onOpenChange} />
    </>
  )
  const view = render(workspace(true), { reactStrictMode: true })
  const button = screen.getByText('Workspace')
  for (const count of [1, 2]) {
    view.rerender(workspace(true))
    expect(fireEvent.pointerDown(button)).toBe(true)
    fireEvent.click(button)
    expect(action).toHaveBeenCalledTimes(count)
    expect(screen.getByRole('region')).toBeDefined()
    view.rerender(workspace(false))
    fireEvent.pointerDown(button)
    expect(onOpenChange).toHaveBeenCalledTimes(count)
  }
  view.rerender(workspace(true))
  view.unmount()
  fireEvent.pointerDown(document.body)
  expect(onOpenChange).toHaveBeenCalledTimes(2)
})

it('keeps panels in the same React tree bound to their own Client installations', async () => {
  const { panel, count } = await setup()
  const id = await runtime.sessions.add({ id: 'local', snapshot: { blank: false, openState: 'open' } })
  const other = await SlotTestRuntime.create()
  onTestFinished(() => other.dispose())
  await other.mount(plugin)
  const { AgentChatView: OtherChat } = other.ctx.embeddedAgentChat
  const view = renderWorkspace(
    <>
      {panel(id)}
      <OtherChat open sessionId={id} title="Other" onOpenChange={onOpenChange} />
    </>,
  )
  await waitFor(() => {
    expect(screen.getByRole('region', { name: 'Task' }).querySelector('[data-composer-input]')).toBeTruthy()
  })
  expect(screen.getByRole('region', { name: 'Other' }).textContent).toContain('对话服务暂不可用')
  expect(count(id)).toBe(1)
  expect(other.sessions.retainInfo(id).getSnapshot().referenceCount).toBe(0)
  view.unmount()
  expect(count(id)).toBe(0)
})

it('registers only while both the Chat flow and shell overlay are declared', async () => {
  const { ctx, slots } = runtime
  await runtime.root.declare({ main: { kind: 'keyed', scope: 'root' } }, () => null)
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
  const { panel, feature, count, retain, connect, disconnect } = await setup()
  disconnect()
  const a = await runtime.sessions.add({ id: 'a' })
  renderWorkspace(panel(a))
  expect(screen.getByRole('alert').textContent).toContain('Chat unavailable')
  const removeFirst = connect()
  await waitFor(() => {
    expect(count(a)).toBe(1)
  })
  expect(runtime.slots.entries('embeddedAgentChat.conversation')).toHaveLength(1)
  const first = retain.mock.results[0]!
  assert(first.type === 'return')
  await act(async () => {
    removeFirst()
  })
  await waitFor(() => {
    expect(count(a)).toBe(0)
  })
  expect(() => first.value.binding).toThrow()
  expect(screen.getByRole('alert')).toBeDefined()
  expect(runtime.slots.entries('shell.overlay')).toHaveLength(0)
  const removeSecond = connect()
  await waitFor(() => {
    expect(count(a)).toBe(1)
  })
  const second = retain.mock.results[1]!
  assert(second.type === 'return')
  await act(async () => {
    removeSecond()
    connect()
  })
  await waitFor(() => {
    expect(retain).toHaveBeenCalledTimes(3)
  })
  expect(() => second.value.binding).toThrow()
  expect(count(a)).toBe(1)
  await act(async () => {
    await feature.dispose()
  })
  expect(count(a)).toBe(0)
  expect(runtime.slots.entries('shell.overlay')).toHaveLength(0)
  expect(runtime.slots.spec('embeddedAgentChat.conversation')).toBeUndefined()
  expect(screen.getByRole('alert')).toBeDefined()
})

it('waits for the first catalog and acquires only the current selection once', async () => {
  const { panel, retain, count } = await setup()
  const { sessions } = runtime
  const { list } = sessions
  list.update((draft) => {
    draft.phase = 'pending'
  })
  const view = renderWorkspace(panel('previous'), true)
  expect(screen.getByRole('status').textContent).toContain('Connecting to session')
  view.rerender(panel('selected'))
  await sessions.add({ id: 'previous' })
  expect(retain).not.toHaveBeenCalled()
  const id = await sessions.add({ id: 'selected', snapshot: { openState: 'open' } })
  act(() => {
    list.update((draft) => {
      draft.phase = 'ready'
    })
  })
  await waitFor(() => {
    expect(view.container.querySelector('[data-composer-input]')).toBeTruthy()
  })
  await sessions.add({ id: 'unrelated' })
  expect(retain).toHaveBeenCalledExactlyOnceWith(id, { source: 'embeddedAgentChat', facets: { conversation: true } })
  view.unmount()
  expect(count(id)).toBe(0)
})

it('stops waiting on collapse and reports a missing session only with a ready catalog', async () => {
  const { panel, retain } = await setup()
  const { list } = runtime.sessions
  list.update((draft) => {
    draft.phase = 'pending'
  })
  const view = renderWorkspace(panel('missing'))
  expect(screen.queryByRole('alert')).toBeNull()
  view.rerender(panel('missing', false))
  act(() => {
    list.update((draft) => {
      draft.phase = 'ready'
    })
  })
  expect(retain).not.toHaveBeenCalled()
  view.rerender(panel('missing'))
  await screen.findByRole('button', { name: 'Retry' })
  expect(retain).toHaveBeenCalledTimes(1)
})

it('retains once across collapses, drops hidden selections and remounts only for the new key', async () => {
  const { panel, count, retain } = await setup()
  const a = await runtime.sessions.add({ id: 'a' })
  const b = await runtime.sessions.add({ id: 'b' })
  const view = renderWorkspace(panel(a, false))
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
    expect(screen.queryByRole('region')).toBeNull()
    expect(count(a)).toBe(1)
    expect(runtime.sessions.retainInfo(a).getSnapshot().retainedFacets?.conversation).toBe(1)
    view.rerender(panel(a))
  }
  expect(retain).toHaveBeenCalledExactlyOnceWith(a, { source: 'embeddedAgentChat', facets: { conversation: true } })
  view.rerender(panel(b, false))
  expect(runtime.sessions.retainInfo(a).getSnapshot().retainedFacets?.conversation).toBeUndefined()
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
  const { panel, connect, disconnect, count } = await setup()
  const pending = Promise.withResolvers<undefined>()
  const a = await runtime.sessions.add({ id: 'pending', initialOpen: () => pending.promise })
  const b = await runtime.sessions.add({ id: 'ready' })
  const view = renderWorkspace(panel(a), true)
  await screen.findByText('Connecting to session…')
  expect(count(a)).toBe(1)
  view.rerender(panel(a, false))
  expect(count(a)).toBe(0)
  view.rerender(panel(a))
  await act(async () => {
    disconnect()
    connect()
  })
  await waitFor(() => {
    expect(count(a)).toBe(1)
  })
  view.rerender(panel(b))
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
  view.rerender(panel(c))
  expect(count(c)).toBe(1)
  view.unmount()
  expect(count(c)).toBe(0)
  await act(async () => {
    last.reject(new Error('late failure'))
  })
  expect(count(b)).toBe(0)
})

it('offers a fresh acquisition after retain, ready and remote open failures', async () => {
  const { panel, count, retain } = await setup()
  const a = await runtime.sessions.add({
    id: 'a',
    initialOpen: vi.fn().mockRejectedValueOnce(new Error('offline')),
  })
  retain.mockImplementationOnce(() => {
    throw new Error('invalid')
  })
  const view = renderWorkspace(panel(a))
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
  const { AgentChatView } = ctx.embeddedAgentChat
  renderWorkspace(<AgentChatView open onOpenChange={onOpenChange} title="Task" sessionId={id} />)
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
  const { panel, retain } = await setup(panelScope)
  const { sessions } = runtime
  const id = await sessions.add({ id: 'existing', snapshot: { blank: false, openState: 'loading' } })
  const workspace = (open: boolean) => panel(id, open)
  const view = renderWorkspace(workspace(true))
  const state = (openState: OpenState) =>
    sessions.updateSessionSnapshot(id, (draft) => {
      draft.openState = openState
    })
  const input = () => view.container.querySelector('[data-composer-input]')
  return { id, view, panel: workspace, state, input, retain }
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
  expect(retain).toHaveBeenCalledExactlyOnceWith(id, { source: 'embeddedAgentChat', facets: { conversation: true } })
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
  fireEvent.keyDown(before, { key: 'Escape', code: 'Escape' })
  expect(onOpenChange).not.toHaveBeenCalled()
  fireEvent.pointerDown(document.body)
  expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false, 'outside-pointer')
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

it('binds two inline editors to their own Sessions and releases each with its panel', async () => {
  const { panel, count } = await setup()
  const first = await runtime.sessions.add({ id: 'first', snapshot: { blank: false, openState: 'open' } })
  const second = await runtime.sessions.add({ id: 'second', snapshot: { blank: false, openState: 'open' } })
  const workspace = (showFirst: boolean) => (
    <>
      {showFirst && panel(first)}
      {panel(second)}
    </>
  )
  const view = renderWorkspace(workspace(true))
  const input = (id: SessionId) =>
    view.container.querySelector(`[data-conversation-session="${id}"] [data-composer-input]`)
  await waitFor(() => {
    expect(input(first)).toBeTruthy()
    expect(input(second)).toBeTruthy()
  })
  const editor = input(second)
  view.rerender(workspace(false))
  expect(count(first)).toBe(0)
  expect(input(first)).toBeNull()
  expect(count(second)).toBe(1)
  expect(input(second)).toBe(editor)
  view.unmount()
  expect(count(second)).toBe(0)
})

it('keeps Composer events in the workspace React tree across a renderer replacement', async () => {
  const { panel, connect, disconnect, count } = await setup()
  const id = await runtime.sessions.add({ id: 'inline', snapshot: { blank: false, openState: 'open' } })
  const capture = vi.fn()
  const view = renderWorkspace(<div onClickCapture={capture}>{panel(id)}</div>)
  const editor = () => view.container.querySelector('[data-composer-input]')
  await waitFor(() => {
    expect(editor()).toBeTruthy()
  })
  const first = editor()!
  const { AgentChatView } = runtime.ctx.embeddedAgentChat
  const region = screen.getByRole('region')
  // React capture follows the component tree even when a portal puts its DOM inside this div.
  fireEvent.click(first)
  expect(capture).toHaveBeenCalledTimes(1)
  await act(async () => {
    disconnect()
    connect()
  })
  await waitFor(() => {
    expect(editor()).toBeTruthy()
  })
  expect(runtime.ctx.embeddedAgentChat.AgentChatView).toBe(AgentChatView)
  expect(screen.getByRole('region')).toBe(region)
  expect(first.isConnected).toBe(false)
  expect(count(id)).toBe(1)
  fireEvent.click(editor()!)
  expect(capture).toHaveBeenCalledTimes(2)
})

it('ignores a bridge whose registration was retired before its layout effect', async () => {
  const { panel, removeChat, retain } = await setup()
  const id = await runtime.sessions.add({ id: 'retired' })
  function Workspace() {
    // main commits before shell.overlay in this frame.
    useLayoutEffect(() => {
      removeChat()
    }, [])
    return panel(id)
  }
  renderWorkspace(<Workspace />)
  expect(screen.getByRole('alert').textContent).toContain('Chat unavailable')
  expect(retain).not.toHaveBeenCalled()
  await act(async () => {
    declareChat()
  })
  await waitFor(() => {
    expect(retain).toHaveBeenCalledTimes(1)
  })
})

it('withdraws the renderer while the bridge is unmounted and reconnects the same panel', async () => {
  const { id, state, input, retain } = await renderConversation()
  await state('open')
  await waitFor(() => {
    expect(input()).toBeTruthy()
  })
  const editor = input()!
  const panel = screen.getByRole('region')
  const count = () => runtime.sessions.retainInfo(id).getSnapshot().referenceCount
  let restore: () => void
  await act(async () => {
    restore = runtime.slots.register({ name: 'shell.overlay', id: 'embedded-agent-chat', priority: -1 }, () => null)
  })
  expect(screen.getByRole('alert').textContent).toContain('Chat unavailable')
  expect(editor.isConnected).toBe(false)
  expect(count()).toBe(0)
  await act(async () => {
    restore()
  })
  await waitFor(() => {
    expect(input()).toBeTruthy()
  })
  expect(screen.getByRole('region')).toBe(panel)
  expect(retain).toHaveBeenCalledTimes(2)
  expect(count()).toBe(1)
})

it('treats whitespace alone as no selection and uses a nonblank ID verbatim for both views', async () => {
  const { panel, retain } = await setup()
  const id = await runtime.sessions.add({ id: ' task ' })
  const view = renderWorkspace(panel('   '))
  await screen.findByText('Select a session')
  const button = screen.getByRole('button', { name: 'Open full session' })
  expect(button.hasAttribute('disabled')).toBe(true)
  expect(retain).not.toHaveBeenCalled()

  view.rerender(panel(id))
  await waitFor(() => {
    expect(screen.queryByRole('status')).toBeNull()
  })
  expect(retain).toHaveBeenCalledExactlyOnceWith(' task ', { source: 'embeddedAgentChat', facets: { conversation: true } })
  fireEvent.click(button)
  expect(openSession).toHaveBeenCalledExactlyOnceWith(' task ')
})

it('can retry full-session navigation without changing the panel or its reference', async () => {
  const { panel, retain } = await setup()
  const id = await runtime.sessions.add({ id: 'jump' })
  renderWorkspace(panel(id))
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

it.each([
  ['move', 'pointerCancel', 'left', '60px'],
  ['bottom-right', 'pointerCancel', 'width', '340px'],
  ['move', 'lostPointerCapture', 'left', '60px'],
] as const)('rolls back %s on %s without saving the preview', async (handle, cancel, property, preview) => {
  await runtime.mount(plugin)
  const { AgentChatView } = runtime.ctx.embeddedAgentChat
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(600)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(500)
  const key = 'dsh.embedded-agent-chat.cancel'
  const saved = JSON.stringify({ x: 20, y: 30, width: 300, height: 200 })
  localStorage.setItem(key, saved)
  const persist = vi.spyOn(Storage.prototype, 'setItem')
  render(<AgentChatView open onOpenChange={onOpenChange} title="Task" persistenceKey="cancel" draggable resizable />)
  const panel = screen.getByRole('region')
  const grip = panel.querySelector<HTMLElement>(`[data-handle="${handle}"]`)!
  grip.setPointerCapture = vi.fn()
  grip.hasPointerCapture = () => false
  fireEvent.pointerDown(grip, { pointerId: 1, buttons: 1, clientX: 100, clientY: 100 })
  fireEvent.pointerMove(grip, { pointerId: 1, buttons: 1, clientX: 140, clientY: 125 })
  expect(panel.style[property]).toBe(preview)
  fireEvent[cancel](grip, { pointerId: 1, buttons: 0, clientX: 140, clientY: 125 })
  expect(panel.style).toMatchObject({ left: '20px', top: '30px', width: '300px', height: '200px' })
  expect(persist).not.toHaveBeenCalled()
  expect(localStorage.getItem(key)).toBe(saved)
})

it('persists only completed gestures, changes namespaces and ignores input in a zero-size parent', async () => {
  await runtime.mount(plugin)
  const { AgentChatView } = runtime.ctx.embeddedAgentChat
  const renderPanel = (key: string) => (
    <AgentChatView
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
  rerender(<AgentChatView open={false} title="Task" onOpenChange={onOpenChange} />)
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
  expect(onOpenChange).not.toHaveBeenCalled()
  expect(saved()).toEqual({ x: 24, y: 30, width: 330, height: 240 })
  rerender(renderPanel('other'))
  expect(screen.getByRole('region').style.left).toBe('15px')
})

it('leaves draft ownership with the selected Session even if the content factory reports a workspace pick', async () => {
  const renderFactorySlot = vi.fn()
  const props = { useSession: vi.fn().mockReturnValue('open'), renderFactorySlot, retry: vi.fn(), t: vi.fn() }
  render(<Conversation {...props as Parameters<typeof Conversation>[0]} />)
  const { onWorkspaceSelected } = renderFactorySlot.mock.calls[0]![1] as {
    onWorkspaceSelected: conversation.WorkspaceSelectedHandler
  }
  const adopt = vi.fn()
  const { workspaceId } = await runtime.workspaces.create({ path: '/project' })
  await onWorkspaceSelected(workspaceId, adopt)
  expect(adopt).not.toHaveBeenCalled()
})

it('follows fullscreen and the mounted Session without navigating or holding references after exit', async () => {
  const { ctx, sessions, panelInfo } = runtime
  const first = await sessions.add({ id: 'first', snapshot: { blank: false, openState: 'open' } })
  const second = await sessions.add({ id: 'second', snapshot: { blank: false, openState: 'open' } })
  const mounted = createSnapshotStore<SessionId | undefined>(first)
  const fullscreen = createSnapshotStore(false)
  // Like LayoutController, notify for geometry reports even when the main panel is unchanged.
  let subscriptions = 0
  ctx.provide('layout', {
    panelInfo: {
      getSnapshot: () => panelInfo.getSnapshot(),
      subscribe(listener: () => void) {
        const off = fullscreen.subscribe(listener)
        subscriptions++
        return () => {
          off()
          subscriptions--
        }
      },
    },
  })
  ctx.provide('sidebarRight', { mounted, isFullscreen: () => fullscreen.getSnapshot() })
  const { count, retain, feature } = await setup()
  runtime.slots.register({ name: 'main', key: 'task' }, function Workspace({ renderFactorySlot }: PropsRenderFactories) {
    return (
      <>
        <button>Workspace</button>
        {renderFactorySlot('conversation.content', {
          variant: 'main', phase: 'active', hero: false, onWorkspaceSelected: vi.fn(),
        })}
      </>
    )
  })
  const view = render(runtime.slots.renderSlot('root', {}), { reactStrictMode: true })
  const workspace = screen.getByText('Workspace')
  const main = document.querySelector<HTMLElement>('[data-conversation-variant="main"] [data-slot-children="conversation.hero.frame"]')!
  expect(main.style.display).not.toBe('none')
  const launcher = () => screen.queryByRole('button', { name: 'Current chat' })
  const editors = () => document.querySelectorAll('[data-conversation-variant="embedded"] [data-composer-input]')
  const editor = () => editors().item(0)
  const show = (value: boolean) => act(() => { fullscreen.set(value) })
  expect(launcher()).toBeNull()
  show(true)
  expect(retain).not.toHaveBeenCalled()
  fireEvent.click(launcher()!)
  await waitFor(() => { expect(editor()).toBeTruthy() })
  expect(main.style.display).toBe('none')
  expect(screen.queryByRole('button', { name: 'Open full session' })).toBeNull()
  expect(count(first)).toBe(1)
  fireEvent.click(screen.getByRole('button', { name: 'Collapse' }))
  expect(editor()).toBeNull()
  expect(main.style.display).not.toBe('none')
  expect(count(first)).toBe(1)
  fireEvent.click(launcher()!)
  expect(editor()).toBeTruthy()
  expect(retain).toHaveBeenCalledOnce()
  act(() => { mounted.set(second) })
  await waitFor(() => { expect(editor()).toBeTruthy() })
  expect(count(first)).toBe(0)
  expect(count(second)).toBe(1)
  expect(editor().closest('[data-conversation-session]')?.getAttribute('data-conversation-session')).toBe(second)
  for (let i = 0; i < 3; i++) {
    show(false)
    expect(launcher()).toBeNull()
    expect(editor()).toBeNull()
    expect(count(second)).toBe(0)
    expect(main.style.display).not.toBe('none')
    expect(main.isConnected).toBe(true)
    show(true)
    fireEvent.click(launcher()!)
    await waitFor(() => { expect(editor()).toBeTruthy() })
    expect(count(second)).toBe(1)
    expect(editors()).toHaveLength(1)
    expect(subscriptions).toBe(1)
  }
  act(() => { mounted.set(undefined) })
  expect(launcher()).toBeNull()
  expect(count(second)).toBe(0)
  act(() => { mounted.set(first) })
  fireEvent.click(launcher()!)
  await waitFor(() => { expect(editor()).toBeTruthy() })
  expect(screen.getByText('Workspace')).toBe(workspace)
  expect(openSession).not.toHaveBeenCalled()
  await act(async () => { await feature.dispose() })
  expect(count(first)).toBe(0)
  expect(editor()).toBeNull()
  expect(runtime.slots.entries('shell.overlay')).toHaveLength(0)
  expect(subscriptions).toBe(0)
  view.unmount()
})
