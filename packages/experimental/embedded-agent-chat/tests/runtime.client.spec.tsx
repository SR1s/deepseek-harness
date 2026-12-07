// @vitest-environment jsdom
/** Runtime installation paths, Cordis lifecycle/isolation, and real official renderer portal tests. */
import { createRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { Context } from '@deepseek-ai/cordis'
import type {
  ISessions,
  SessionBinding,
  SessionReference,
  SessionRetainInfo,
  SessionSnapshot,
} from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { apply as applyRenderer, type SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { PropsRenderSlots, PropsRuntime, SlotScopeAdapter, StandardSourceBinding } from '@deepseek-ai/dsh-client-ui-slots/client'
import {
  AgentChatDock,
  AgentChatProvider,
  AgentChatWindow,
  apply,
  install,
  type AgentChatController,
} from '../src/client/index.ts'
import { en, ja, zh } from '../src/client/core/locales.ts'
import { CONVERSATION_SLOT } from '../src/client/runtime/portals.tsx'
import { observeRuntime } from '../src/client/runtime/runtime.ts'
import { apply as hostApply } from '../src/index.ts'

afterEach(() => {
  cleanup()
  document.documentElement.lang = ''
})

function sid(value: string): SessionId {
  return value as SessionId
}

function makeSessionSnapshot(sessionId: SessionId, overrides: Partial<SessionSnapshot> = {}): SessionSnapshot {
  return {
    sessionId,
    pendingSubmissions: [],
    running: false,
    subagent: null,
    removed: false,
    openState: 'open',
    openError: null,
    hasMore: false,
    historyWasPartial: false,
    loadingOlder: false,
    historyLoadStatus: 'idle',
    promptError: null,
    blank: false,
    lastAgentError: null,
    promptAttempted: false,
    awaitingFirstTurn: false,
    ...overrides,
  }
}

interface FakeSessionHarness {
  readonly sessions: ISessions
  readonly retainSpy: ReturnType<typeof vi.fn>
  readonly releaseSpy: ReturnType<typeof vi.fn>
  setExternalRetain(sessionId: SessionId, retainedBy: SessionRetainInfo['retainedBy']): void
  setOpenState(sessionId: SessionId, openState: SessionSnapshot['openState']): void
}

function createFakeSessions(): FakeSessionHarness {
  const retainInfoSources = new Map<string, SnapshotStore<SessionRetainInfo>>()
  const externalRetains = new Map<string, SessionRetainInfo['retainedBy']>()
  const sessionSources = new Map<string, SnapshotStore<SessionSnapshot>>()
  const localCounts = new Map<string, number>()

  const getSessionSource = (sessionId: SessionId): SnapshotStore<SessionSnapshot> => {
    let cell = sessionSources.get(sessionId)
    if (cell === undefined) {
      cell = createSnapshotStore(makeSessionSnapshot(sessionId))
      sessionSources.set(sessionId, cell)
    }
    return cell
  }

  const getRetainSource = (sessionId: SessionId): SnapshotStore<SessionRetainInfo> => {
    let cell = retainInfoSources.get(sessionId)
    if (cell === undefined) {
      cell = createSnapshotStore<SessionRetainInfo>({ referenceCount: 0, retainedBy: {} })
      retainInfoSources.set(sessionId, cell)
    }
    return cell
  }

  const publishRetain = (sessionId: SessionId): void => {
    const ext = externalRetains.get(sessionId) ?? {}
    const local = localCounts.get(sessionId) ?? 0
    const retainedBy: Record<string, number> = {}
    let total = local
    for (const [k, v] of Object.entries(ext)) {
      if (v !== undefined && v > 0) {
        retainedBy[k] = v
        total += v
      }
    }
    if (local > 0) retainedBy.embeddedAgentChat = local
    getRetainSource(sessionId).set({
      referenceCount: total,
      retainedBy,
    })
  }

  const releaseSpy = vi.fn()
  const retainSpy = vi.fn((target: SessionId): SessionReference => {
    const id = target
    localCounts.set(id, (localCounts.get(id) ?? 0) + 1)
    publishRetain(id)
    const snapCell = getSessionSource(id)
    const binding = {
      sessionId: id,
      ctx: {},
      session: {
        sessionId: id,
        getSnapshot: () => snapCell.getSnapshot(),
        subscribe: (listener: () => void) => snapCell.subscribe(listener),
        beginSubmission: vi.fn(() => ({ requestId: 'req-1' as never, abandon: vi.fn() })),
        prompt: vi.fn(() => Promise.resolve({ ok: true as const, value: { accepted: true as const } })),
      },
    } as never as SessionBinding

    let released = false
    const release = (): void => {
      if (released) return
      released = true
      releaseSpy(id)
      const next = Math.max(0, (localCounts.get(id) ?? 1) - 1)
      localCounts.set(id, next)
      publishRetain(id)
    }

    return {
      sessionId: id,
      binding,
      ready: Promise.resolve(binding),
      release,
      [Symbol.dispose]: release,
    }
  })

  const sessions = {
    retain: retainSpy,
    retainInfo: (id: SessionId) => getRetainSource(id),
  } as never as ISessions

  return {
    sessions,
    retainSpy,
    releaseSpy,
    setExternalRetain(sessionId, retainedBy) {
      externalRetains.set(sessionId, retainedBy)
      publishRetain(sessionId)
    },
    setOpenState(sessionId, openState) {
      const cell = getSessionSource(sessionId)
      cell.set({ ...cell.getSnapshot(), openState })
    },
  }
}

interface RendererHarness {
  readonly ctx: Context
  readonly slots: SlotRegistry
  readonly fakeSessions: FakeSessionHarness
  readonly openSessionSpy: ReturnType<typeof vi.fn>
  readonly panelInfo: SnapshotStore<{ activePanelId: string | null }>
  readonly locale: LocaleRuntime
  readonly replaceSessions: (next: ISessions) => Promise<void>
  readonly mountShell: () => () => void
  readonly mountConversationFactory: (options?: { omitFactory?: boolean }) => () => void
  readonly renderAppTree: () => ReturnType<SlotRegistry['renderSlot']>
}

function createOfficialRendererHarness(): RendererHarness {
  const ctx = new Context()
  applyRenderer(ctx)
  const slots = ctx.slots

  const fakeSessions = createFakeSessions()
  const openSessionSpy = vi.fn()
  const panelInfo = createSnapshotStore<{ activePanelId: string | null }>({ activePanelId: 'business-panel' })
  const locale = new LocaleRuntime(ctx)
  locale.addLanguage({ id: 'ja', label: '日本語', fallback: 'en' })
  locale.setLocale('en')

  const bindingCache = new WeakMap<SessionReference, StandardSourceBinding>()
  const sessionAdapter: SlotScopeAdapter = {
    current: createSnapshotStore<StandardSourceBinding>({ key: undefined, hooks: {}, keyedHooks: {}, props: {} }),
    bindingSource: (target: unknown) => {
      const ref = target as SessionReference | undefined
      if (ref === undefined) {
        return createSnapshotStore<StandardSourceBinding>({ key: undefined, hooks: {}, keyedHooks: {}, props: {} })
      }
      let binding = bindingCache.get(ref)
      if (binding === undefined) {
        binding = {
          key: ref.sessionId,
          ctx: ref.binding.ctx,
          hooks: { session: ref.binding.session },
          keyedHooks: {},
          props: { sessionId: ref.sessionId },
        } as StandardSourceBinding
        bindingCache.set(ref, binding)
      }
      return createSnapshotStore(binding)
    },
    renderArea: (binding, props) => (binding.key === undefined ? (props.empty?.() ?? null) : props.children),
  }

  slots.installLocale(locale)
  slots.provideRoot({
    hooks: { panelInfo },
    keyedHooks: {
      sessionRetainInfo: (sessionId: string) => fakeSessions.sessions.retainInfo(sid(sessionId)),
    },
  })
  slots.installScope('session', sessionAdapter)

  let disposeSessions = ctx.reflect.provide('sessions', fakeSessions.sessions)
  ctx.reflect.provide('uiSession', {})
  ctx.reflect.provide('uiWorkspace', { openSession: openSessionSpy })
  ctx.reflect.provide('locale', locale)
  const replaceSessions = async (next: ISessions): Promise<void> => {
    const prev = disposeSessions
    await prev()
    disposeSessions = ctx.reflect.provide('sessions', next)
  }

  function RootShell({ renderSlot }: PropsRuntime<'root'> & PropsRenderSlots<'shell.overlay'>) {
    return <div data-test-shell="">{renderSlot('shell.overlay', {})}</div>
  }

  function FakeConversationContent({
    sessionId,
    phase,
    variant,
    useFactorySlot,
    onWorkspaceSelected,
  }: {
    sessionId?: SessionId
    phase: string
    variant: string
    useFactorySlot: (name: string, fallback: () => null) => React.FC<Record<string, never>>
    onWorkspaceSelected: (id: string, adopt: () => void) => Promise<void>
  }) {
    const Views = useFactorySlot('views', () => null)
    return (
      <div
        data-official-conversation=""
        data-session-id={sessionId}
        data-phase={phase}
        data-variant={variant}
      >
        <Views />
        <div data-composer-input="" contentEditable suppressContentEditableWarning />
        <button type="button" onClick={() => { void onWorkspaceSelected('ws-1', () => {}) }}>
          pick-ws
        </button>
      </div>
    )
  }

  function FakeConversationSession({ view }: { view?: string }) {
    return <div data-conversation-view={view ?? 'default'} />
  }

  function EmptyConvOwner(_props: PropsRenderSlots<'conversation.session'>) {
    return null
  }

  const mountShell = (): (() => void) => slots.register({
    name: 'root',
    children: { 'shell.overlay': { kind: 'list', scope: 'root' } },
  }, RootShell)

  const mountConversationFactory = (options?: { omitFactory?: boolean }): (() => void) => {
    if (options?.omitFactory === true) {
      return slots.register({
        name: 'shell.overlay',
        id: 'conversation-session-only',
        children: { 'conversation.session': { kind: 'single', scope: 'session' } },
      }, EmptyConvOwner)
    }
    const disposeFactory = slots.registerFactory({
      name: 'conversation.content',
      scope: 'session-maybe',
      locale: 'conversation',
      children: {
        'conversation.session': { kind: 'single', scope: 'session' },
        'conversation.composer': { kind: 'chain', scope: 'session' },
        'conversation.composer.bar': { kind: 'single', scope: 'session-maybe' },
        'conversation.input.dock': { kind: 'list', scope: 'session' },
        'conversation.hero.frame': { kind: 'hoc', scope: 'root' },
        'conversation.hero.brand.mark': { kind: 'single', scope: 'root' },
        'conversation.hero.workspace': { kind: 'single', scope: 'root' },
        'conversation.hero.agentPreset': { kind: 'single', scope: 'session-maybe' },
        'conversation.hero.options': { kind: 'list', scope: 'session' },
      },
      slots: { views: { scope: 'session' }, widthControls: { scope: 'root' } },
      inject: () => ({
        hooks: { composerBlock: { getSnapshot: () => undefined, subscribe: () => () => {} } },
        moveDraft: () => {},
      }),
    }, FakeConversationContent as never)
    const disposeSessionSlot = slots.register({
      name: 'conversation.session',
    }, FakeConversationSession as never)
    return () => {
      disposeSessionSlot()
      disposeFactory()
    }
  }

  return {
    ctx,
    slots,
    fakeSessions,
    openSessionSpy,
    panelInfo,
    locale,
    replaceSessions,
    mountShell,
    mountConversationFactory,
    renderAppTree: () => slots.renderSlot('root', {}),
  }
}

describe('Embedded Agent Chat Runtime & Official Renderer Bridge', () => {
  const flushCordis = async (): Promise<void> => {
    await new Promise<void>((resolve) => { queueMicrotask(resolve) })
    await new Promise<void>((resolve) => { queueMicrotask(resolve) })
  }

  it('supports host apply no-op and reuses installation across apply(ctx) and install(ctx) in compatible scopes', async () => {
    expect(() => { hostApply() }).not.toThrow()

    const harness = createOfficialRendererHarness()
    harness.mountShell()
    harness.mountConversationFactory()

    apply(harness.ctx)
    const fromApply = harness.ctx.get('embeddedAgentChatRuntime')
    expect(fromApply).toBeDefined()
    if (fromApply === undefined) throw new Error('expected runtime from apply')
    expect(install(harness.ctx)).toBe(fromApply)

    const childScope = harness.ctx.extend()
    expect(install(childScope)).toBe(fromApply)
    await flushCordis()
    expect(observeRuntime(fromApply).getSnapshot().status).toBe('available')

    await harness.ctx.fiber.dispose()
    expect(observeRuntime(fromApply).getSnapshot().status).toBe('unavailable')
  })

  it('isolates incompatible Cordis scopes and activates a waiting Runtime when the previous slot owner disposes', async () => {
    const harness = createOfficialRendererHarness()
    harness.mountShell()
    harness.mountConversationFactory()

    const rt1 = install(harness.ctx)
    await flushCordis()
    expect(observeRuntime(rt1).getSnapshot().status).toBe('available')

    // Isolated sessions scope must NOT reuse rt1 even though it inherits the service key.
    const isolatedCtx = harness.ctx.isolate('sessions')
    const isolatedSessions = createFakeSessions()
    isolatedCtx.reflect.provide('sessions', isolatedSessions.sessions)

    const rt2 = install(isolatedCtx)
    await flushCordis()
    expect(rt2).not.toBe(rt1)
    // Shares the same slots registry while CONVERSATION_SLOT is owned by rt1, so rt2 stays unavailable until rt1 frees it.
    expect(observeRuntime(rt2).getSnapshot().status).toBe('unavailable')

    // Dispose rt1 via a dedicated sub-fiber scenario to verify handoff on the same slots registry.
    const root2 = createOfficialRendererHarness()
    root2.mountShell()
    root2.mountConversationFactory()

    const pluginA = root2.ctx.plugin((subCtx) => {
      install(subCtx)
    })
    await flushCordis()
    const rtA = root2.ctx.get('embeddedAgentChatRuntime')
    if (rtA === undefined) throw new Error('expected rtA')
    expect(observeRuntime(rtA).getSnapshot().status).toBe('available')

    const isolatedB = root2.ctx.isolate('sessions')
    isolatedB.reflect.provide('sessions', createFakeSessions().sessions)
    const rtB = install(isolatedB)
    await flushCordis()
    expect(observeRuntime(rtB).getSnapshot().status).toBe('unavailable')

    await pluginA.dispose()
    await flushCordis()
    expect(observeRuntime(rtB).getSnapshot().status).toBe('available')

    await harness.ctx.fiber.dispose()
    await root2.ctx.fiber.dispose()
  })

  it('transitions unavailable -> available -> unavailable -> available and replaces generation on available -> available service swap', async () => {
    const harness = createOfficialRendererHarness()
    const runtime = install(harness.ctx)
    const source = observeRuntime(runtime)
    await flushCordis()

    // Missing shell.overlay and conversation.session -> unavailable
    expect(source.getSnapshot().status).toBe('unavailable')

    const disposeShell = harness.mountShell()
    await flushCordis()
    expect(source.getSnapshot().status).toBe('unavailable')

    const disposeConversation = harness.mountConversationFactory()
    await flushCordis()
    const first = source.getSnapshot()
    expect(first.status).toBe('available')
    if (first.status !== 'available') throw new Error('expected available')
    const gen1 = first.generation
    expect(gen1.signal.aborted).toBe(false)

    // Removing conversation.session drops back to unavailable and aborts gen1.
    disposeConversation()
    expect(gen1.signal.aborted).toBe(true)
    expect(source.getSnapshot().status).toBe('unavailable')

    // Recovering conversation.session creates a fresh generation.
    const disposeConversation2 = harness.mountConversationFactory()
    await flushCordis()
    const second = source.getSnapshot()
    expect(second.status).toBe('available')
    if (second.status !== 'available') throw new Error('expected available')
    const gen2 = second.generation
    expect(gen2).not.toBe(gen1)

    // Replacing a Cordis service triggers available -> available generational replacement.
    const replacementSessions = createFakeSessions()
    await harness.replaceSessions(replacementSessions.sessions)
    await flushCordis()
    const third = source.getSnapshot()
    expect(third.status).toBe('available')
    if (third.status !== 'available') throw new Error('expected available')
    expect(gen2.signal.aborted).toBe(true)
    expect(third.generation).not.toBe(gen2)
    expect(third.generation.sessions).toBe(replacementSessions.sessions)

    // Mounting portal after disposal is a safe no-op.
    gen2.dispose()
    const noopCleanup = gen2.mountPortal({
      id: 'dead',
      reference: replacementSessions.sessions.retain(sid('s1'), { source: 'embeddedAgentChat' }),
      target: document.createElement('div'),
      occupiedLabel: en.occupied,
      unavailableLabel: en.unavailable,
    })
    expect(() => { noopCleanup() }).not.toThrow()

    disposeConversation2()
    disposeShell()
    await harness.ctx.fiber.dispose()
  })

  it('portals official Conversation through real SlotRenderer and enforces single editable Composer per Session', async () => {
    const harness = createOfficialRendererHarness()
    harness.mountShell()
    harness.mountConversationFactory()
    const runtime = install(harness.ctx)
    await flushCordis()

    const winRef = createRef<AgentChatController>()
    const dockRef = createRef<AgentChatController>()
    const sessionId = sid('session-shared')

    const view = render(
      <AgentChatProvider runtime={runtime}>
        {harness.renderAppTree()}
        <div style={{ position: 'relative', width: 900, height: 700 }}>
          <AgentChatWindow ref={winRef} sessionId={sessionId} title="Assistant Window" />
          <AgentChatDock ref={dockRef} sessionId={sessionId} title="Assistant Dock" />
        </div>
      </AgentChatProvider>,
    )

    // Open Window first -> mounts official Conversation and Composer.
    await act(async () => {
      winRef.current?.open()
      await flushCordis()
    })
    expect(document.querySelectorAll('[data-composer-input]').length).toBe(1)
    const officialNode = document.querySelector('[data-official-conversation]')
    expect(officialNode?.getAttribute('data-variant')).toBe('embedded')
    expect(officialNode?.getAttribute('data-phase')).toBe('active')
    expect(document.querySelector('[data-conversation-view]')?.getAttribute('data-conversation-view')).toBe('chat')

    // Open Dock on the SAME session -> Dock shows occupied notice; still exactly ONE Composer!
    await act(async () => {
      dockRef.current?.open()
      await flushCordis()
    })
    expect(document.querySelectorAll('[data-composer-input]').length).toBe(1)
    expect(screen.getByText(en.occupied)).toBeTruthy()

    // Hide Window -> Window unmounts editor (retaining reference), Dock immediately acquires Composer!
    await act(async () => {
      winRef.current?.hide()
      await flushCordis()
    })
    expect(document.querySelectorAll('[data-composer-input]').length).toBe(1)
    expect(document.querySelector('[data-agent-chat-dock] [data-composer-input]')).not.toBeNull()
    expect(harness.fakeSessions.releaseSpy).not.toHaveBeenCalled()

    // External mainView holding the same session while main conversation panel is active occupies Composer.
    await act(async () => {
      harness.fakeSessions.setExternalRetain(sessionId, { mainView: 1 })
      harness.panelInfo.set({ activePanelId: null })
      await flushCordis()
    })
    expect(document.querySelectorAll('[data-composer-input]').length).toBe(0)
    expect(screen.getByText(en.occupied)).toBeTruthy()

    // Navigating main panel away releases Composer back to Dock.
    await act(async () => {
      harness.panelInfo.set({ activePanelId: 'business-panel' })
      await flushCordis()
    })
    expect(document.querySelectorAll('[data-composer-input]').length).toBe(1)

    // Loading state maps to settling phase inside EmbeddedConversationBody.
    await act(async () => {
      harness.fakeSessions.setOpenState(sessionId, 'loading')
      await flushCordis()
    })
    // Switching back to open re-mounts cleanly; also test clicking workspace pick callback no-op.
    await act(async () => {
      harness.fakeSessions.setOpenState(sessionId, 'open')
      await flushCordis()
    })
    const pickBtn = document.querySelector('[data-official-conversation] button') as HTMLButtonElement | null
    pickBtn?.click()

    view.unmount()
    await harness.ctx.fiber.dispose()
  })

  it('renders localized fallback when conversation.content factory is absent and reacts to locale changes', async () => {
    const harness = createOfficialRendererHarness()
    harness.mountShell()
    harness.mountConversationFactory({ omitFactory: true })
    const runtime = install(harness.ctx)
    await flushCordis()

    const winRef = createRef<AgentChatController>()
    const view = render(
      <AgentChatProvider runtime={runtime}>
        {harness.renderAppTree()}
        <AgentChatWindow ref={winRef} sessionId={sid('s-no-factory')} title="Fallback Test" />
      </AgentChatProvider>,
    )

    await act(async () => {
      winRef.current?.open()
      await flushCordis()
    })
    expect(screen.getByRole('alert').textContent).toBe(en.unavailable)

    // Locale switches (en -> zh -> ja) reactively update labels through ctx.locale.bind/register.
    await act(async () => {
      harness.locale.setLocale('zh')
      await flushCordis()
    })
    expect(screen.getByRole('alert').textContent).toBe(zh.unavailable)

    await act(async () => {
      harness.locale.setLocale('ja')
      await flushCordis()
    })
    expect(screen.getByRole('alert').textContent).toBe(ja.unavailable)

    // Unrelated dictionary revisions leave the resolved labels reference untouched.
    const state = observeRuntime(runtime).getSnapshot()
    expect(state.status).toBe('available')
    const beforeUnrelatedRevision = state.status === 'available' ? state.generation.labels.getSnapshot() : null
    const disposeUnrelated = harness.locale.register('common', 'en', { cancel: 'Cancel' })
    expect(state.status === 'available' ? state.generation.labels.getSnapshot() : null).toBe(beforeUnrelatedRevision)
    disposeUnrelated()

    view.unmount()
    await harness.ctx.fiber.dispose()
  })

  it('rolls back shell.overlay registration if registering CONVERSATION_SLOT throws', async () => {
    const harness = createOfficialRendererHarness()
    harness.mountShell()
    harness.mountConversationFactory()

    const originalRegister = harness.slots.register.bind(harness.slots)
    vi.spyOn(harness.slots, 'register').mockImplementation(((options: { name: string }, component: unknown) => {
      if (options.name === CONVERSATION_SLOT) {
        throw new Error('simulated child slot registration failure')
      }
      return originalRegister(options as never, component as never)
    }) as typeof harness.slots.register)

    const runtime = install(harness.ctx)
    await flushCordis()
    expect(observeRuntime(runtime).getSnapshot().status).toBe('unavailable')
    expect(harness.slots.entries('shell.overlay').some(entry => entry.options.id === 'embedded-agent-chat')).toBe(false)

    await harness.ctx.fiber.dispose()
  })

  it('falls back to English labels when locale service is absent and binds live when locale mounts/unmounts', async () => {
    document.documentElement.lang = 'zh-CN'
    const ctx = new Context()
    applyRenderer(ctx)
    const slots = ctx.slots
    const fakeSessions = createFakeSessions()
    const sessionAdapter: SlotScopeAdapter = {
      current: createSnapshotStore<StandardSourceBinding>({ key: undefined, hooks: {}, keyedHooks: {}, props: {} }),
      bindingSource: () => createSnapshotStore<StandardSourceBinding>({ key: undefined, hooks: {}, keyedHooks: {}, props: {} }),
      renderArea: (_b, props) => props.children,
    }
    slots.installScope('session', sessionAdapter)
    ctx.reflect.provide('sessions', fakeSessions.sessions)
    ctx.reflect.provide('uiSession', {})
    ctx.reflect.provide('uiWorkspace', { openSession: vi.fn() })
    function StubShell(_props: PropsRenderSlots<'shell.overlay'>) { return null }
    function StubConv(_props: PropsRenderSlots<'conversation.session'>) { return null }
    slots.register({ name: 'root', children: { 'shell.overlay': { kind: 'list', scope: 'root' } } }, StubShell)
    slots.register({
      name: 'shell.overlay',
      id: 'conv',
      children: { 'conversation.session': { kind: 'single', scope: 'session' } },
    }, StubConv)

    const runtime = install(ctx)
    await flushCordis()
    const state = observeRuntime(runtime).getSnapshot()
    expect(state.status).toBe('available')
    if (state.status === 'available') {
      expect(state.generation.labels.getSnapshot()).toEqual(en)

      const locale = new LocaleRuntime(ctx)
      locale.setLocale('zh')
      const disposeLocale = ctx.reflect.provide('locale', locale)
      await flushCordis()
      expect(state.generation.labels.getSnapshot()).toEqual(zh)

      await disposeLocale()
      await flushCordis()
      expect(state.generation.labels.getSnapshot()).toEqual(en)
    }
    await ctx.fiber.dispose()
  })
})
