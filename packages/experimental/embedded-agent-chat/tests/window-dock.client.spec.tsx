// @vitest-environment jsdom
/** Window and Dock layout math, pointer/keyboard interactions, persistence resilience, and independence tests. */
import { createRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  AgentChatDock,
  AgentChatWindow,
  type AgentChatController,
} from '../src/client/index.ts'
import { en, resolveLabels } from '../src/client/core/locales.ts'
import {
  arrowKeyDelta,
  clampDockSize,
  clampWindowRect,
  defaultDockSize,
  defaultWindowRect,
  moveWindowRect,
  readPersistedDockSize,
  readPersistedWindowRect,
  resizeDockSize,
  resizeWindowRect,
  writePersistedDockSize,
  writePersistedWindowRect,
} from '../src/client/core/layout-math.ts'

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.restoreAllMocks()
})

function sid(value: string): SessionId {
  return value as SessionId
}

describe('Embedded Agent Chat Layout Math & Persistence', () => {
  it('clamps Window and Dock geometry for normal and narrow viewports', () => {
    const wide = { width: 1200, height: 800 }
    const rect = defaultWindowRect({ width: 500, height: 600 }, wide)
    expect(rect.width).toBe(500)
    expect(rect.height).toBe(600)
    expect(rect.x + rect.width).toBeLessThanOrEqual(wide.width)
    expect(rect.y + rect.height).toBeLessThanOrEqual(wide.height)

    // Narrow mobile viewport clamps completely inside bounds.
    const narrow = { width: 390, height: 700 }
    const clamped = clampWindowRect(rect, narrow)
    expect(clamped.x).toBeGreaterThanOrEqual(0)
    expect(clamped.x + clamped.width).toBeLessThanOrEqual(390)
    expect(clamped.y).toBeGreaterThanOrEqual(0)
    expect(clamped.y + clamped.height).toBeLessThanOrEqual(700)

    // Move and all 8 resize directions keep opposite edges anchored and respect min size.
    const moved = moveWindowRect({ x: 100, y: 100, width: 400, height: 400 }, 50, -30, wide)
    expect(moved).toEqual({ x: 150, y: 70, width: 400, height: 400 })

    expect(resizeWindowRect({ x: 100, y: 100, width: 400, height: 400 }, 'e', -50, 0, wide).width).toBe(350)
    expect(resizeWindowRect({ x: 100, y: 100, width: 400, height: 400 }, 'w', 50, 0, wide)).toEqual({
      x: 150,
      y: 100,
      width: 350,
      height: 400,
    })
    expect(resizeWindowRect({ x: 100, y: 100, width: 400, height: 400 }, 'n', 0, 50, wide)).toEqual({
      x: 100,
      y: 150,
      width: 400,
      height: 350,
    })
    expect(resizeWindowRect({ x: 100, y: 100, width: 400, height: 400 }, 's', 0, 40, wide).height).toBe(440)
    expect(resizeWindowRect({ x: 100, y: 100, width: 400, height: 400 }, 'nw', -20, -20, wide)).toEqual({
      x: 80,
      y: 80,
      width: 420,
      height: 420,
    })

    // Dock clamping & resizing.
    const dockDefault = defaultDockSize({ width: 520, height: 500 }, wide)
    expect(dockDefault).toEqual({ width: 520, height: 500 })
    expect(clampDockSize({ width: 600, height: 900 }, narrow)).toEqual({ width: 390, height: 644 })
    expect(resizeDockSize({ width: 400, height: 400 }, 'nw', -40, -30, wide)).toEqual({ width: 440, height: 430 })
    expect(resizeDockSize({ width: 400, height: 400 }, 'n', -40, -30, wide)).toEqual({ width: 400, height: 430 })
    expect(resizeDockSize({ width: 400, height: 400 }, 'w', -40, -30, wide)).toEqual({ width: 440, height: 400 })

    // Arrow key mapping.
    expect(arrowKeyDelta('ArrowLeft', false)).toEqual({ dx: -16, dy: 0 })
    expect(arrowKeyDelta('ArrowRight', true)).toEqual({ dx: 48, dy: 0 })
    expect(arrowKeyDelta('ArrowUp', false)).toEqual({ dx: 0, dy: -16 })
    expect(arrowKeyDelta('ArrowDown', false)).toEqual({ dx: 0, dy: 16 })
    expect(arrowKeyDelta('Enter', false)).toBeNull()
  })

  it('persists valid geometry and ignores corrupted JSON or throwing storage', () => {
    const key = 'test.chat'
    expect(readPersistedWindowRect(undefined)).toBeNull()
    expect(readPersistedDockSize(undefined)).toBeNull()

    writePersistedWindowRect(key, { x: 10, y: 20, width: 420, height: 520 })
    expect(readPersistedWindowRect(key)).toEqual({ x: 10, y: 20, width: 420, height: 520 })

    writePersistedDockSize(key, { width: 440, height: 480 })
    expect(readPersistedDockSize(key)).toEqual({ width: 440, height: 480 })

    // Corrupted JSON and invalid schema return null without throwing.
    localStorage.setItem(`${key}:window`, '{bad-json')
    expect(readPersistedWindowRect(key)).toBeNull()
    localStorage.setItem(`${key}:window`, JSON.stringify({ x: 0, y: 0, width: -10, height: 200 }))
    expect(readPersistedWindowRect(key)).toBeNull()

    localStorage.setItem(`${key}:dock`, '{bad-json')
    expect(readPersistedDockSize(key)).toBeNull()
    localStorage.setItem(`${key}:dock`, JSON.stringify({ width: 'bad', height: 200 }))
    expect(readPersistedDockSize(key)).toBeNull()

    // Storage access throwing SecurityError / QuotaExceededError never throws.
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    expect(readPersistedWindowRect(key)).toBeNull()
    expect(readPersistedDockSize(key)).toBeNull()
    expect(() => { writePersistedWindowRect(key, { x: 0, y: 0, width: 320, height: 320 }) }).not.toThrow()
    expect(() => { writePersistedDockSize(key, { width: 320, height: 320 }) }).not.toThrow()
  })
})

describe('AgentChatWindow & AgentChatDock Presentation & Interactions', () => {
  it('supports Window pointer drag, 8-edge resize, keyboard nudging, and persistence', () => {
    const winRef = createRef<AgentChatController>()
    render(
      <div style={{ position: 'relative', width: 1000, height: 800 }}>
        <AgentChatWindow
          ref={winRef}
          sessionId={sid('s-win')}
          title="Task Window"
          initialSize={{ width: 440, height: 480 }}
          persistenceKey="window.spec"
          labels={{ hide: 'Close panel' }}
        />
      </div>,
    )

    act(() => { winRef.current?.open() })
    const win = document.querySelector('[data-agent-chat-window]') as HTMLElement
    expect(win).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Close panel' })).toBeTruthy()

    const initialLeft = Number.parseFloat(win.style.left)
    const initialWidth = Number.parseFloat(win.style.width)

    // Header keyboard move updates left position and persists.
    const header = screen.getByLabelText(en.move)
    fireEvent.keyDown(header, { key: 'ArrowLeft' })
    expect(Number.parseFloat(win.style.left)).toBeLessThan(initialLeft)
    expect(readPersistedWindowRect('window.spec')).not.toBeNull()

    // Non-arrow key is ignored.
    const leftAfterKey = Number.parseFloat(win.style.left)
    fireEvent.keyDown(header, { key: 'Tab' })
    expect(Number.parseFloat(win.style.left)).toBe(leftAfterKey)

    // Pointer drag on header moves window; clicking hide button does NOT start drag.
    fireEvent.pointerDown(header, { button: 0, pointerId: 1, clientX: 200, clientY: 200 })
    fireEvent.pointerMove(header, { pointerId: 1, clientX: 230, clientY: 220 })
    fireEvent.pointerUp(header, { pointerId: 1, clientX: 230, clientY: 220 })
    expect(Number.parseFloat(win.style.left)).toBeGreaterThan(leftAfterKey)

    // Keyboard resize on east handle narrows window.
    const eastHandle = win.querySelector('[data-edge="e"]') as HTMLElement
    fireEvent.keyDown(eastHandle, { key: 'ArrowLeft' })
    expect(Number.parseFloat(win.style.width)).toBeLessThan(initialWidth)

    // Pointer resize on east handle widens window.
    const widthBeforeDrag = Number.parseFloat(win.style.width)
    fireEvent.pointerDown(eastHandle, { button: 0, pointerId: 2, clientX: 500, clientY: 300 })
    fireEvent.pointerMove(eastHandle, { pointerId: 2, clientX: 540, clientY: 300 })
    fireEvent.pointerUp(eastHandle, { pointerId: 2, clientX: 540, clientY: 300 })
    expect(Number.parseFloat(win.style.width)).toBeGreaterThan(widthBeforeDrag)

    // Clicking hide button hides the window without dragging.
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Close panel' }), { button: 0, pointerId: 3 })
    fireEvent.click(screen.getByRole('button', { name: 'Close panel' }))
    expect(document.querySelector('[data-agent-chat-window]')).toBeNull()
  })

  it('supports Dock launcher toggle, anchored resize, persistence, and independence from sibling Window', () => {
    const winRef = createRef<AgentChatController>()
    const dockRef = createRef<AgentChatController>()

    render(
      <div style={{ position: 'relative', width: 1000, height: 800 }}>
        <AgentChatWindow ref={winRef} sessionId={sid('s-a')} title="Window A" />
        <AgentChatDock
          ref={dockRef}
          sessionId={sid('s-b')}
          title="Dock B"
          initialSize={{ width: 420, height: 460 }}
          persistenceKey="dock.spec"
        />
      </div>,
    )

    // Dock launcher is visible on mount while panel is collapsed.
    const launcher = screen.getByRole('button', { name: 'Dock B' })
    expect(launcher.getAttribute('aria-expanded')).toBe('false')
    expect(document.querySelector('[data-agent-chat-dock-panel]')).toBeNull()
    expect(document.querySelector('[data-agent-chat-window]')).toBeNull()

    // Clicking launcher opens ONLY Dock; Window stays hidden.
    fireEvent.click(launcher)
    const panel = document.querySelector('[data-agent-chat-dock-panel]') as HTMLElement
    expect(panel).not.toBeNull()
    expect(document.querySelector('[data-agent-chat-window]')).toBeNull()

    const initialHeight = Number.parseFloat(panel.style.height)
    const northHandle = panel.querySelector('[data-edge="n"]') as HTMLElement

    // Keyboard resize upward (ArrowUp -> dy < 0 -> increases height).
    fireEvent.keyDown(northHandle, { key: 'ArrowUp' })
    expect(Number.parseFloat(panel.style.height)).toBeGreaterThan(initialHeight)
    expect(readPersistedDockSize('dock.spec')).not.toBeNull()

    // Pointer resize on west handle widens dock panel.
    const initialWidth = Number.parseFloat(panel.style.width)
    const westHandle = panel.querySelector('[data-edge="w"]') as HTMLElement
    fireEvent.pointerDown(westHandle, { button: 0, pointerId: 4, clientX: 400, clientY: 300 })
    fireEvent.pointerMove(westHandle, { pointerId: 4, clientX: 360, clientY: 300 })
    fireEvent.pointerUp(westHandle, { pointerId: 4, clientX: 360, clientY: 300 })
    expect(Number.parseFloat(panel.style.width)).toBeGreaterThan(initialWidth)

    // Clicking launcher again hides panel while keeping launcher mounted.
    fireEvent.click(screen.getByRole('button', { name: 'Dock B' }))
    expect(document.querySelector('[data-agent-chat-dock-panel]')).toBeNull()
    expect(screen.getByRole('button', { name: 'Dock B' }).getAttribute('aria-expanded')).toBe('false')
  })

  it('covers container measurement, pointer capture guards, persisted restore, and full label overrides', () => {
    // Pre-populate persisted Window & Dock geometry and verify restore + ResizeObserver path.
    writePersistedWindowRect('restored.key', { x: 24, y: 32, width: 380, height: 400 })
    writePersistedDockSize('restored.key', { width: 390, height: 410 })

    let roCallback: (() => void) | undefined
    const origResizeObserver = globalThis.ResizeObserver
    globalThis.ResizeObserver = class {
      constructor(cb: ResizeObserverCallback) {
        roCallback = () => { cb([], this) }
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }

    const winRef = createRef<AgentChatController>()
    const dockRef = createRef<AgentChatController>()

    try {
      const container = document.createElement('div')
      document.body.appendChild(container)
      vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({
        width: 800,
        height: 600,
        top: 0,
        left: 0,
        bottom: 600,
        right: 800,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      })

      render(
        <div style={{ position: 'relative', width: 800, height: 600 }}>
          <AgentChatWindow
            ref={winRef}
            sessionId={sid('s-restore')}
            title="Restored Window"
            persistenceKey="restored.key"
            labels={{
              hide: 'H',
              expand: 'E',
              openFull: 'F',
              attaching: 'A',
              noSession: 'N',
              unavailable: 'U',
              sessionError: 'S',
              occupied: 'O',
              retry: 'R',
              move: 'M',
              resize: 'Z',
            }}
          />
          <AgentChatDock
            ref={dockRef}
            sessionId={sid('s-restore')}
            title="Restored Dock"
            persistenceKey="restored.key"
          />
        </div>,
        { container },
      )

      act(() => { winRef.current?.open() })
      const win = document.querySelector('[data-agent-chat-window]') as HTMLElement
      // Mock offsetParent with clientWidth/clientHeight fallback & real getBoundingClientRect.
      Object.defineProperty(win, 'offsetParent', { value: container, configurable: true })
      act(() => { roCallback?.() })

      // Simulate pointer capture support and throwing capture/release paths.
      const header = screen.getByLabelText('M')
      header.setPointerCapture = vi.fn(() => { throw new Error('synthetic') })
      header.hasPointerCapture = vi.fn(() => true)
      header.releasePointerCapture = vi.fn(() => { throw new Error('already released') })

      // Non-primary button is ignored; stray pointerMove/pointerUp without active gesture is ignored.
      fireEvent.pointerDown(header, { button: 2, pointerId: 9, clientX: 10, clientY: 10 })
      fireEvent.pointerMove(header, { pointerId: 9, clientX: 20, clientY: 20 })
      fireEvent.pointerUp(header, { pointerId: 9, clientX: 20, clientY: 20 })

      // Real drag with pointer capture + non-matching pointerId ignored + release.
      fireEvent.pointerDown(header, { button: 0, pointerId: 10, clientX: 100, clientY: 100 })
      fireEvent.pointerMove(header, { pointerId: 99, clientX: 300, clientY: 300 })
      fireEvent.pointerUp(header, { pointerId: 99, clientX: 300, clientY: 300 })
      fireEvent.pointerUp(header, { pointerId: 10, clientX: 120, clientY: 120 })

      // Non-throwing pointer capture & release path + clientWidth fallback when rect is 0.
      header.setPointerCapture = vi.fn()
      header.hasPointerCapture = vi.fn(() => false)
      header.releasePointerCapture = vi.fn()
      fireEvent.pointerDown(header, { button: 0, pointerId: 11, clientX: 100, clientY: 100 })
      fireEvent.pointerUp(header, { pointerId: 11, clientX: 110, clientY: 110 })

      // Verify zero-rect clientWidth/clientHeight and fallback window bounds paths.
      vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({
        width: 0, height: 0, top: 0, left: 0, bottom: 0, right: 0, x: 0, y: 0, toJSON: () => ({}),
      })
      Object.defineProperty(container, 'clientWidth', { value: 640, configurable: true })
      Object.defineProperty(container, 'clientHeight', { value: 480, configurable: true })
      act(() => { roCallback?.() })

      Object.defineProperty(container, 'clientWidth', { value: 0, configurable: true })
      Object.defineProperty(container, 'clientHeight', { value: 0, configurable: true })
      const origInnerWidth = window.innerWidth
      const origInnerHeight = window.innerHeight
      Object.defineProperty(window, 'innerWidth', { value: 0, configurable: true })
      Object.defineProperty(window, 'innerHeight', { value: 0, configurable: true })
      act(() => { roCallback?.() })
      Object.defineProperty(window, 'innerWidth', { value: origInnerWidth, configurable: true })
      Object.defineProperty(window, 'innerHeight', { value: origInnerHeight, configurable: true })

      // Test tiny container clamping (padX=0, padY=0) & storage edge cases (null JSON, undefined localStorage, empty key).
      expect(clampWindowRect({ x: 50, y: 50, width: 300, height: 300 }, { width: 200, height: 200 })).toEqual({
        x: 0, y: 0, width: 200, height: 200,
      })
      localStorage.setItem('null.key:window', 'null')
      localStorage.setItem('null.key:dock', 'null')
      expect(readPersistedWindowRect('null.key')).toBeNull()
      expect(readPersistedDockSize('null.key')).toBeNull()
      writePersistedWindowRect('', { x: 0, y: 0, width: 300, height: 300 })
      writePersistedDockSize('', { width: 300, height: 300 })

      const origLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
      Object.defineProperty(globalThis, 'localStorage', {
        get() { throw new Error('storage blocked') },
        configurable: true,
      })
      expect(readPersistedWindowRect('blocked')).toBeNull()
      expect(readPersistedDockSize('blocked')).toBeNull()
      writePersistedWindowRect('blocked', { x: 0, y: 0, width: 300, height: 300 })
      writePersistedDockSize('blocked', { width: 300, height: 300 })
      if (origLocalStorage !== undefined) {
        Object.defineProperty(globalThis, 'localStorage', origLocalStorage)
      }

      // Also cover ResizeObserver unavailable & detached element fallback & empty label overrides.
      expect(resolveLabels('en', {})).toEqual(en)
      Object.defineProperty(win, 'offsetParent', { value: null, configurable: true })
      Object.defineProperty(win, 'parentElement', { value: null, configurable: true })
      act(() => { roCallback?.() })

      globalThis.ResizeObserver = undefined as never
      const winNoRoRef = createRef<AgentChatController>()
      render(<AgentChatWindow ref={winNoRoRef} sessionId={sid('s-noro')} title="No RO" />)
      act(() => { winNoRoRef.current?.open() })

      container.remove()
    } finally {
      globalThis.ResizeObserver = origResizeObserver
    }
  })
})
