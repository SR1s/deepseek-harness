// @vitest-environment jsdom
/** Workspace inputs, event delivery and gesture feedback on the controlled view. */
import { createRef } from 'react'
import { createPortal } from 'react-dom'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SlotTestRuntime } from '@deepseek-ai/dsh-client-test-runtime'
import { IconFullscreenOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import * as plugin from '../src/client/index.ts'

const rect = { x: 20, y: 30, width: 300, height: 200 }
const props = { open: true, rect, title: 'Task', draggable: true, resizable: true }
let runtime: SlotTestRuntime
let measure: () => void
let bounds: { width: number; height: number }

beforeEach(async () => {
  bounds = { width: 600, height: 500 }
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => bounds.width)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(() => bounds.height)
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) {
      measure = callback
    }
    observe() {}
    disconnect() {}
  })
  runtime = await SlotTestRuntime.create()
  await runtime.mount(plugin)
})

afterEach(async () => {
  cleanup()
  await runtime.dispose()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
})

function resize(width: number, height: number) {
  bounds = { width, height }
  act(measure)
}

function startDrag(handle = 'move') {
  const grip = screen.getByRole('region').querySelector<HTMLElement>(`[data-handle="${handle}"]`)!
  grip.setPointerCapture = vi.fn()
  grip.hasPointerCapture = () => false
  const end = { pointerId: 1, buttons: 0, clientX: 140, clientY: 125 }
  fireEvent.pointerDown(grip, { ...end, buttons: 1, clientX: 100, clientY: 100 })
  fireEvent.pointerMove(grip, { ...end, buttons: 1 })
  return () => fireEvent.pointerUp(grip, end)
}

it('renders only supplied actions and leaves outside press policy to each owner', () => {
  const { AgentChatView, FloatingAgentChatView } = runtime.ctx.embeddedAgentChat
  const outside = vi.fn()
  const onOpenChange = vi.fn()
  const press = vi.fn()
  const action = { id: 'custom', label: 'Custom', icon: IconFullscreenOutlineRegular, onClick: press }
  const portal = createPortal(<button>Menu</button>, document.body)
  const view = render(<AgentChatView {...props} />)
  expect(screen.queryByRole('button')).toBeNull()
  fireEvent.pointerDown(document.body)
  expect(screen.getByRole('region')).toBeDefined()
  view.rerender(
    <>
      <AgentChatView {...props} actions={[action]} alert="Action failed" icon={portal} onOutsidePointerDown={outside} />
      <FloatingAgentChatView open title="Sibling" onOpenChange={onOpenChange} />
    </>,
  )
  expect(screen.getByText('Action failed').getAttribute('role')).toBe('alert')
  fireEvent.click(screen.getByRole('button', { name: 'Custom' }))
  expect(press).toHaveBeenCalledOnce()
  fireEvent.pointerDown(screen.getByText('Menu'))
  fireEvent.pointerDown(screen.getByText('Sibling'))
  expect(outside).not.toHaveBeenCalled()
  expect(onOpenChange).not.toHaveBeenCalled()
  const event = new PointerEvent('pointerdown', { bubbles: true, cancelable: true })
  expect(fireEvent(document.body, event)).toBe(true)
  expect(outside).toHaveBeenCalledExactlyOnceWith(event)
  expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false, 'outside-pointer')
  expect(screen.getAllByRole('region')).toHaveLength(2)
})

it('proposes a rectangle once on release and displays only what the owner accepts', () => {
  const { AgentChatView } = runtime.ctx.embeddedAgentChat
  const onRectChange = vi.fn()
  const layoutRef = createRef<plugin.AgentChatLayout>()
  const read = vi.spyOn(Storage.prototype, 'getItem')
  const write = vi.spyOn(Storage.prototype, 'setItem')
  const panel = { ...props, onRectChange, layoutRef }
  const view = render(<AgentChatView {...panel} />)
  const region = screen.getByRole('region')
  const finish = startDrag()
  const target = { ...rect, x: 60, y: 55 }
  expect(layoutRef.current).toEqual({ containerSize: bounds, displayRect: target })
  expect(onRectChange).not.toHaveBeenCalled()
  finish()
  expect(onRectChange).toHaveBeenCalledExactlyOnceWith(target, rect)
  expect(region.style).toMatchObject({ left: '20px', top: '30px' })
  view.rerender(<AgentChatView {...panel} rect={target} />)
  expect(region.style).toMatchObject({ left: '60px', top: '55px' })
  const corner = region.querySelector('[data-handle="bottom-right"]')!
  const arrow = { key: 'ArrowRight' }
  fireEvent.keyDown(corner, arrow)
  expect(region.style.width).toBe('310px')
  expect(onRectChange).toHaveBeenCalledOnce()
  fireEvent.keyUp(corner, arrow)
  expect(onRectChange).toHaveBeenLastCalledWith({ ...target, width: 310 }, target)
  expect(region.style.width).toBe('300px')
  view.rerender(<AgentChatView {...panel} open={false} />)
  expect(layoutRef.current).toBeNull()
  expect(read).not.toHaveBeenCalled()
  expect(write).not.toHaveBeenCalled()
})

it('discards a preview on replacement, grip removal or close and ignores late release', () => {
  const { AgentChatView } = runtime.ctx.embeddedAgentChat
  const onRectChange = vi.fn()
  const layoutRef = createRef<plugin.AgentChatLayout>()
  const panel = { ...props, onRectChange, layoutRef }
  const view = render(<AgentChatView {...panel} />)
  const release = startDrag()
  view.rerender(<AgentChatView {...panel} rect={{ ...rect, x: 90 }} />)
  release()
  expect(screen.getByRole('region').style.left).toBe('90px')
  startDrag('bottom-right')
  view.rerender(<AgentChatView {...panel} rect={{ ...rect, x: 90 }} resizable={false} />)
  expect(screen.getByRole('region').style.width).toBe('300px')
  startDrag()
  expect(layoutRef.current?.displayRect.x).toBe(130)
  view.rerender(<AgentChatView {...panel} open={false} />)
  expect(layoutRef.current).toBeNull()
  view.rerender(<AgentChatView {...panel} />)
  expect(layoutRef.current?.displayRect).toEqual(rect)
  expect(screen.getByRole('region').style.left).toBe('20px')
  expect(onRectChange).not.toHaveBeenCalled()
})

it('reports available space separately and restores desired geometry after a temporary constraint', () => {
  const { AgentChatView } = runtime.ctx.embeddedAgentChat
  const layoutRef = createRef<plugin.AgentChatLayout>()
  const onRectChange = vi.fn()
  render(<AgentChatView {...props} layoutRef={layoutRef} onRectChange={onRectChange} />)
  resize(230, 150)
  expect(layoutRef.current).toEqual({ containerSize: bounds, displayRect: { x: 0, y: 0, ...bounds } })
  startDrag()()
  resize(600, 500)
  expect(layoutRef.current?.displayRect).toEqual(rect)
  expect(onRectChange).not.toHaveBeenCalled()
})

it('keeps a saved layout when a constrained gesture is cancelled or cannot move', () => {
  const { FloatingAgentChatView } = runtime.ctx.embeddedAgentChat
  const key = 'dsh.embedded-agent-chat.constrained'
  localStorage.setItem(key, JSON.stringify(rect))
  const persist = vi.spyOn(Storage.prototype, 'setItem')
  render(<FloatingAgentChatView open title="Task" onOpenChange={vi.fn()} persistenceKey="constrained" draggable resizable />)
  const region = screen.getByRole('region')
  resize(230, 150)
  startDrag()()
  startDrag()
  fireEvent.pointerCancel(region.querySelector('[data-handle="move"]')!, { pointerId: 1 })
  resize(600, 500)
  expect(region.style).toMatchObject({ left: '20px', top: '30px', width: '300px', height: '200px' })
  expect(persist).not.toHaveBeenCalled()

  resize(230, 500)
  startDrag()()
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ ...rect, y: 55 })
  resize(600, 500)
  expect(region.style).toMatchObject({ left: '20px', top: '55px', width: '300px', height: '200px' })

  resize(230, 150)
  const corner = region.querySelector('[data-handle="bottom-right"]')!
  fireEvent.keyDown(corner, { key: 'ArrowLeft' })
  fireEvent.keyUp(corner, { key: 'ArrowLeft' })
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ x: 0, y: 55, width: 220, height: 200 })
  expect(region.style.left).toBe('0px')
})
