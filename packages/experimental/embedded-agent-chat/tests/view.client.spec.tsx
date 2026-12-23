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

it.each([false, true])('reports title double-clicks without editing the controlled layout (draggable %s)', (draggable) => {
  const { AgentChatView } = runtime.ctx.embeddedAgentChat
  const onTitleDoubleClick = vi.fn()
  const onRectChange = vi.fn()
  const action = { id: 'custom', label: 'Custom', icon: IconFullscreenOutlineRegular, onClick: vi.fn() }
  render(
    <AgentChatView
      {...props}
      draggable={draggable}
      actions={[action]}
      onTitleDoubleClick={onTitleDoubleClick}
      onRectChange={onRectChange}
    />,
  )
  fireEvent.doubleClick(screen.getByRole('button'))
  fireEvent.doubleClick(screen.getByRole('region').querySelector('[data-handle="bottom"]')!)
  fireEvent.doubleClick(screen.getByRole('heading'))
  expect(onTitleDoubleClick).toHaveBeenCalledExactlyOnceWith({ containerSize: bounds, displayRect: rect })
  expect(onRectChange).not.toHaveBeenCalled()
  expect(screen.getByRole('region').style).toMatchObject({ width: '300px', height: '200px' })
})

const floating = {
  open: true,
  title: 'Task',
  onOpenChange: vi.fn(),
  sizePresets: true,
  initialPosition: { x: 1000, y: 1000 },
  persistenceKey: 'steps',
}
const storageKey = 'dsh.embedded-agent-chat.steps'

it('initializes Medium on the first nonempty measurement and cycles around the displayed lower right', () => {
  const { FloatingAgentChatView } = runtime.ctx.embeddedAgentChat
  const save = vi.spyOn(Storage.prototype, 'setItem')
  bounds = { width: 0, height: 0 }
  const view = render(<FloatingAgentChatView {...floating} />)
  const panel = screen.getByRole('region')
  const cycle = () => fireEvent.doubleClick(screen.getByRole('heading'))
  cycle()
  resize(1200, 750)
  const medium = { left: '640px', top: '150px', width: '560px', height: '600px' }
  expect(panel.style).toMatchObject(medium)
  expect(save).not.toHaveBeenCalled()
  cycle()
  expect(panel.style).toMatchObject({ left: '500px', top: '0px', width: '700px', height: '750px' })
  cycle()
  expect(panel.style).toMatchObject({ left: '752px', top: '270px', width: '448px', height: '480px' })
  expect(JSON.parse(localStorage.getItem(storageKey)!)).toEqual({ x: 752, y: 270, width: 448, height: 480 })
  view.rerender(<FloatingAgentChatView {...floating} open={false} />)
  view.rerender(<FloatingAgentChatView {...floating} />)
  expect(screen.getByRole('region').style.height).toBe('480px')
  cycle()
  expect(screen.getByRole('region').style).toMatchObject(medium)
  expect(save).toHaveBeenCalledTimes(3)
})

it('prefers restored and explicit sizes and steps up from a manual resize without moving a fitting anchor', () => {
  const { FloatingAgentChatView } = runtime.ctx.embeddedAgentChat
  const options = { ...floating, initialSize: { width: 420, height: 360 }, resizable: true }
  localStorage.setItem(storageKey, JSON.stringify({ x: 150, y: 90, width: 350, height: 330 }))
  const view = render(<FloatingAgentChatView {...options} />)
  const panel = screen.getByRole('region')
  expect(panel.style).toMatchObject({ width: '350px', height: '330px' })
  startDrag('bottom-right')()
  expect(panel.style).toMatchObject({ width: '390px', height: '355px' })
  fireEvent.doubleClick(screen.getByRole('heading'))
  expect(panel.style).toMatchObject({ left: '167px', top: '45px', width: '373px', height: '400px' })
  view.rerender(<FloatingAgentChatView {...options} persistenceKey="explicit" />)
  expect(panel.style).toMatchObject({ width: '420px', height: '360px' })
  view.rerender(<FloatingAgentChatView {...floating} persistenceKey="fresh" />)
  expect(panel.style).toMatchObject({ width: '373px', height: '400px' })
  view.rerender(<FloatingAgentChatView {...floating} />)
  expect(panel.style).toMatchObject({ left: '167px', top: '45px', width: '373px', height: '400px' })
})

it('preserves height steps under a width cap and skips duplicate constrained sizes without redundant writes', () => {
  const { FloatingAgentChatView } = runtime.ctx.embeddedAgentChat
  const save = vi.spyOn(Storage.prototype, 'setItem')
  const view = render(<FloatingAgentChatView {...floating} maxSize={{ width: 240, height: 400 }} />)
  const panel = screen.getByRole('region')
  const cycle = () => fireEvent.doubleClick(screen.getByRole('heading'))
  expect(panel.style).toMatchObject({ width: '240px', height: '400px' })
  cycle()
  expect(panel.style).toMatchObject({ width: '240px', height: '320px' })
  cycle()
  expect(panel.style.height).toBe('400px')
  view.rerender(<FloatingAgentChatView {...floating} minSize={{ width: 320, height: 320 }} />)
  resize(230, 200)
  cycle()
  expect(panel.style).toMatchObject({ width: '230px', height: '200px' })
  expect(save).toHaveBeenCalledTimes(2)
  resize(230, 700)
  cycle()
  expect(panel.style).toMatchObject({ width: '230px', height: '448px' })
  cycle()
  expect(panel.style.height).toBe('560px')
  cycle()
  expect(panel.style.height).toBe('700px')
})

it('keeps the fixed default and ignores double-clicks when presets are off', () => {
  const { FloatingAgentChatView } = runtime.ctx.embeddedAgentChat
  bounds = { width: 1200, height: 900 }
  render(<FloatingAgentChatView {...floating} sizePresets={false} draggable />)
  fireEvent.doubleClick(screen.getByRole('heading'))
  expect(screen.getByRole('region').style).toMatchObject({ width: '560px', height: '600px' })
  expect(localStorage.getItem(storageKey)).toBeNull()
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

it('anchors both Dock entries to the restored panel and follows temporary workspace limits', () => {
  const { CodexAgentChatViewDock } = runtime.ctx.embeddedAgentChat
  const key = 'dsh.embedded-agent-chat.dock'
  const saved = JSON.stringify({ x: 25, y: 20, width: 400, height: 350 })
  localStorage.setItem(key, saved)
  render(<CodexAgentChatViewDock title="Task" persistenceKey="dock" />)
  const launcher = screen.getByRole('button', { name: 'Task' })
  expect(launcher.style).toMatchObject({ right: '175px', bottom: '130px' })
  fireEvent.click(launcher)
  const prompt = screen.getByRole('button', { name: '输入消息' })
  resize(220, 180)
  expect(prompt.parentElement?.style).toMatchObject({ right: '0px', bottom: '0px', width: '220px' })
  fireEvent.click(prompt)
  const panel = screen.getByRole('region')
  expect(panel.style).toMatchObject({ width: '220px', height: '180px' })
  resize(600, 500)
  expect(panel.style).toMatchObject({ left: '25px', top: '20px', width: '400px', height: '350px' })
  fireEvent.click(screen.getByRole('button', { name: '最小化' }))
  expect(screen.getByRole('button', { name: 'Task' }).style).toMatchObject({ right: '175px', bottom: '130px' })
  expect(localStorage.getItem(key)).toBe(saved)
})
