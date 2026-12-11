// @vitest-environment jsdom
import { StrictMode } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionListState, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { AgentChatProvider, AgentChatView } from '../src/client/AgentChatView.tsx'
import { layoutKey } from '../src/client/layout.ts'
import { CHAT_RUNTIME_SOURCE, createChatGeneration, createConversationMounts, UNAVAILABLE_CHAT, type ChatRuntimeSnapshot } from '../src/client/runtime.ts'
import type { AgentChatViewProps } from '../src/client/types.ts'

const defaults: AgentChatViewProps = { open: true, onOpenChange: vi.fn(), title: 'Task assistant', sessionId: 'first' }
const settings = {
  draggable: true,
  resizable: ['top', 'left', 'top-left'],
  initialPosition: { x: 24, y: 24 },
  initialSize: { width: 300, height: 260 },
  minSize: { width: 220, height: 180 },
  maxSize: { width: 320, height: 310 },
  persistenceKey: 'task',
} satisfies Partial<AgentChatViewProps>

function deferredReference(sessionId: SessionId) {
  const wait = Promise.withResolvers<SessionReference['binding']>()
  const binding = { session: { getSnapshot: () => ({ openState: 'open' }) } } as SessionReference['binding']
  const release = vi.fn()
  const reference: SessionReference = {
    sessionId, binding, ready: wait.promise, release, [Symbol.dispose]: release,
  }
  return { reference, release, finish: () => { wait.resolve(binding) }, fail: wait.reject }
}

function host() {
  const calls: ReturnType<typeof deferredReference>[] = []
  const retain = vi.fn((id: SessionId) => {
    const request = deferredReference(id)
    calls.push(request)
    return request.reference
  })
  const openSession = vi.fn()
  const mounts = createConversationMounts()
  const list = createSnapshotStore<SessionListState>({ ids: [], byId: {}, phase: 'ready', projectionsBySession: {} })
  const refresh = vi.fn(() => Promise.resolve())
  const connection = createSnapshotStore<ReturnType<ConnectionHandle['generation']['getSnapshot']>>(undefined)
  const generation = createChatGeneration({ retain, list, refresh }, { openSession }, connection, mounts)
  return { generation, mounts, calls, retain, openSession, list, refresh, connection }
}

function fixture(properties: Partial<AgentChatViewProps> = {}, available = host()) {
  const runtime = createSnapshotStore<ChatRuntimeSnapshot>({ ...UNAVAILABLE_CHAT, generation: available.generation })
  const handle = { [CHAT_RUNTIME_SOURCE]: runtime }
  const tree = (props: Partial<AgentChatViewProps> = {}, key?: string) => (
    <StrictMode>
      <AgentChatProvider runtime={handle}>
        <AgentChatView key={key} {...defaults} {...properties} {...props} />
      </AgentChatProvider>
    </StrictMode>
  )
  const view = render(tree())
  return { ...available, runtime, tree, view }
}

async function complete(...requests: ReturnType<typeof deferredReference>[]) {
  await act(async () => { requests.forEach((request) => { request.finish() }) })
}

let flushSize: ResizeObserverCallback | undefined
let width: number
let height: number

beforeEach(() => {
  width = 500
  height = 400
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => height)
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) { flushSize = callback }
    observe() {}
    disconnect() {}
  })
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('visibility and reference lifetime', () => {
  it('shows unavailable without a Provider, and uses controlled collapse', () => {
    const onOpenChange = vi.fn()
    render(<AgentChatView {...defaults} onOpenChange={onOpenChange} />)
    expect(screen.getByRole('alert').textContent).toBe('Embedded chat is unavailable.')
    fireEvent.click(screen.getByRole('button', { name: 'Collapse chat' }))
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false)
    expect(screen.getByRole('region', { name: 'Task assistant' })).toBeTruthy()
  })

  it('retains only on open, unmounts the official outlet on close, and reuses its ready reference', async () => {
    const chat = fixture({ open: false })
    expect(screen.queryByRole('region')).toBeNull()
    expect(chat.retain).not.toHaveBeenCalled()
    chat.view.rerender(chat.tree({ open: true }))
    await complete(chat.calls[0]!)
    expect(chat.mounts.getSnapshot().map(mount => mount.reference.sessionId)).toEqual(['first'])
    fireEvent.click(screen.getByRole('button', { name: 'Open full session' }))
    expect(chat.openSession).toHaveBeenCalledExactlyOnceWith('first')

    chat.view.rerender(chat.tree({ open: false }))
    expect(chat.mounts.getSnapshot()).toEqual([])
    expect(chat.calls[0]!.release).not.toHaveBeenCalled()
    chat.view.rerender(chat.tree({ open: true }))
    expect(chat.mounts.getSnapshot()).toHaveLength(1)
    expect(chat.retain).toHaveBeenCalledTimes(1)
    chat.view.unmount()
    expect(chat.calls[0]!.release).toHaveBeenCalledTimes(1)
    expect(chat.mounts.getSnapshot()).toEqual([])
  })

  it('releases pending references on Strict Mode replay, collapse, and selection changes', async () => {
    const chat = fixture()
    expect(chat.calls[0]!.release).toHaveBeenCalledTimes(1)
    chat.view.rerender(chat.tree({ open: false }))
    expect(chat.calls[1]!.release).toHaveBeenCalledTimes(1)
    await complete(...chat.calls)
    expect(chat.mounts.getSnapshot()).toEqual([])

    chat.view.rerender(chat.tree())
    const stale = chat.calls.at(-1)!
    chat.view.rerender(chat.tree({ sessionId: 'second' }))
    expect(stale.release).toHaveBeenCalledTimes(1)
    await complete(stale, chat.calls.at(-1)!)
    expect(chat.mounts.getSnapshot().map(mount => mount.reference.sessionId)).toEqual(['second'])

    const second = chat.calls.at(-1)!
    chat.view.rerender(chat.tree({}, 'remounted'))
    await complete(...chat.calls)
    expect(second.release).toHaveBeenCalledTimes(1)
    expect(chat.mounts.getSnapshot().map(mount => mount.reference.sessionId)).toEqual(['first'])
  })

  it('clears an old generation and reconnects while preserving controlled intent on replacement and recovery', async () => {
    const chat = fixture()
    await complete(...chat.calls)
    const old = chat.calls.at(-1)!
    const replacement = host()
    act(() => {
      chat.generation[Symbol.dispose]()
      chat.runtime.set({ ...UNAVAILABLE_CHAT, generation: replacement.generation })
    })
    expect(old.release).toHaveBeenCalledTimes(1)
    expect(chat.mounts.getSnapshot()).toEqual([])
    await complete(replacement.calls[0]!)
    expect(replacement.mounts.getSnapshot()).toHaveLength(1)

    act(() => {
      replacement.generation[Symbol.dispose]()
      chat.runtime.set(UNAVAILABLE_CHAT)
    })
    expect(screen.getByRole('alert').textContent).toBe('Embedded chat is unavailable.')
    const recovered = host()
    act(() => { chat.runtime.set({ ...UNAVAILABLE_CHAT, generation: recovered.generation }) })
    await complete(recovered.calls[0]!)
    expect(recovered.mounts.getSnapshot()).toHaveLength(1)
    expect(chat.mounts.getSnapshot()).toEqual([])
    expect(replacement.mounts.getSnapshot()).toEqual([])
  })

  it('waits for a cold Session catalog and cancels the pending acquisition when collapsed', async () => {
    const available = host()
    available.list.set({ ...available.list.getSnapshot(), phase: 'pending' })
    const chat = fixture({}, available)
    expect(screen.getByRole('status').textContent).toBe('Connecting to session…')
    expect(chat.retain).not.toHaveBeenCalled()
    expect(available.refresh).not.toHaveBeenCalled()
    chat.view.rerender(chat.tree({ open: false }))
    await act(async () => { available.connection.set({ id: 1, host: { home: '/home/test' } }) })
    expect(available.refresh).not.toHaveBeenCalled()
    expect(chat.retain).not.toHaveBeenCalled()
    available.refresh.mockImplementation(async () => {
      available.list.set({ ...available.list.getSnapshot(), phase: 'ready' })
    })
    await act(async () => { chat.view.rerender(chat.tree()) })
    expect(available.refresh).toHaveBeenCalledTimes(1)
    await complete(chat.calls[0]!)
    expect(chat.mounts.getSnapshot()[0]?.reference.sessionId).toBe('first')
  })

  it('reports an unknown Session after the catalog settles and offers retry', () => {
    const available = host()
    available.retain.mockImplementation(() => { throw new Error('unknown Session') })
    fixture({}, available)
    expect(screen.getByRole('alert').textContent).toBe('This session could not be found.')
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
  })

  it('renders unselected and failed Sessions, and acquires again on retry', async () => {
    const chat = fixture({ sessionId: null })
    expect(screen.getByRole('status').textContent).toBe('Select a session to start.')
    expect(chat.retain).not.toHaveBeenCalled()
    chat.view.rerender(chat.tree({ sessionId: 'first' }))
    expect(screen.getByRole('status').textContent).toBe('Connecting to session…')
    const request = chat.calls[0]!
    await act(async () => { request.fail(new Error('disconnected')) })
    expect(screen.getByRole('alert').textContent).toBe('Could not load the session.')
    expect(request.release).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await complete(chat.calls[1]!)
    expect(chat.mounts.getSnapshot().map(mount => mount.reference.sessionId)).toEqual(['first'])
  })

  it('does not remount a disposed reference when a closed view switches away and back', async () => {
    const chat = fixture()
    await complete(...chat.calls)
    const first = chat.calls.at(-1)!
    chat.view.rerender(chat.tree({ sessionId: 'second', open: false }))
    chat.view.rerender(chat.tree({ open: false }))
    chat.view.rerender(chat.tree())
    expect(first.release).toHaveBeenCalledTimes(1)
    expect(chat.mounts.getSnapshot()).toEqual([])
    expect(screen.getByRole('status').textContent).toBe('Connecting to session…')
    const replacement = chat.calls.at(-1)!
    await complete(replacement)
    expect(chat.mounts.getSnapshot()[0]?.reference).toBe(replacement.reference)
  })
})

describe('layout', () => {
  const panel = () => screen.getByRole('region', { name: 'Task assistant' }).style

  it('moves and resizes only at enabled handles, persists geometry, and re-clamps on parent resize', () => {
    const chat = fixture({ ...settings, sessionId: null })
    const drag = screen.getByLabelText('Move chat panel with the arrow keys')
    const corner = screen.getByRole('button', { name: 'Resize top-left corner with the arrow keys' })
    expect(screen.queryByRole('button', { name: 'Resize right edge with the arrow keys' })).toBeNull()
    fireEvent.keyDown(drag, { key: 'ArrowRight' })
    fireEvent.keyDown(corner, { key: 'ArrowLeft' })
    fireEvent.keyDown(corner, { key: 'ArrowUp', shiftKey: true })
    expect([panel().left, panel().top, panel().width, panel().height]).toEqual(['24px', '23px', '310px', '261px'])
    chat.view.rerender(chat.tree({ open: false }))
    chat.view.rerender(chat.tree({ sessionId: 'second' }))
    expect(panel().height).toBe('261px')
    chat.view.rerender(chat.tree({ initialSize: { width: 250, height: 250 } }, 'remount'))
    expect(panel().width).toBe('310px')

    width = 200
    height = 150
    act(() => { flushSize?.([], {} as ResizeObserver) })
    expect([panel().left, panel().top, panel().width, panel().height]).toEqual(['0px', '0px', '200px', '150px'])
  })

  it('falls back to defaults when storage is corrupt or inaccessible', () => {
    localStorage.setItem(layoutKey({ ...defaults, ...settings })!, '{invalid JSON')
    const chat = fixture({ ...settings, sessionId: null })
    expect(panel().width).toBe('300px')
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    fireEvent.keyDown(screen.getByLabelText('Move chat panel with the arrow keys'), { key: 'ArrowRight' })
    expect(panel().left).toBe('34px')
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    chat.view.rerender(chat.tree({}, 'remount'))
    expect(panel().left).toBe('24px')
  })

  it('keeps the fixed panel inside maximum dimensions without restoring stored geometry', () => {
    localStorage.setItem(layoutKey({ ...defaults, ...settings })!, JSON.stringify({ x: 150, y: 45, width: 250, height: 220 }))
    fixture({ ...settings, draggable: false, resizable: [], initialSize: { width: 1000, height: 1000 }, sessionId: null })
    expect([panel().left, panel().width, panel().height]).toEqual(['24px', '320px', '310px'])
    expect(screen.queryByLabelText('Move chat panel with the arrow keys')).toBeNull()
  })
})
