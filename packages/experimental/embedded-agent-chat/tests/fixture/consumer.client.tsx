/** Real DSH consumer fixture using only Embedded Agent Chat Public API v2. */
import { useRef, useState } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {
  AgentChatController,
  AgentChatRuntime,
  ChatSendResult,
} from '../../src/client/index.ts'
import {
  AgentChatDock,
  AgentChatProvider,
  AgentChatWindow,
  install,
} from '../../src/client/index.ts'

interface FixtureProps {
  readonly runtime: AgentChatRuntime
  readonly createTestSession: () => Promise<SessionId>
}

function BusinessConsumerView({ runtime, createTestSession }: FixtureProps) {
  const windowRef = useRef<AgentChatController>(null)
  const dockRef = useRef<AgentChatController>(null)
  const [sessionId, setSessionId] = useState<SessionId | null>(null)
  const [sendStatus, setSendStatus] = useState('')

  const handleSelectSession = (): void => {
    void createTestSession().then((id) => {
      setSessionId(id)
    })
  }

  const handleSendInvalid = (): void => {
    void windowRef.current?.send({ text: '   ' }).then((result: ChatSendResult) => {
      setSendStatus(result.ok ? result.status : result.code)
    })
  }

  return (
    <AgentChatProvider runtime={runtime}>
      <div
        data-embedded-chat-fixture=""
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 20,
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--dsw-alias-bg-base)',
          color: 'var(--dsw-alias-label-primary)',
          pointerEvents: 'auto',
        }}
      >
        <div style={{ display: 'flex', gap: 8, padding: 12, flex: 'none' }}>
          <button type="button" onClick={() => { windowRef.current?.open() }}>
            Open window
          </button>
          <button type="button" onClick={() => { dockRef.current?.open() }}>
            Open dock
          </button>
          <button type="button" onClick={handleSelectSession}>
            Select test session
          </button>
          <button type="button" onClick={handleSendInvalid}>
            Send invalid
          </button>
          <span data-send-status="">{sendStatus}</span>
        </div>
        <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <div style={{ flex: 1, minHeight: 0 }} />
          <AgentChatWindow
            ref={windowRef}
            sessionId={sessionId}
            title="Task Window"
            initialSize={{ width: 520, height: 520 }}
            persistenceKey="compat.window"
          />
          <AgentChatDock
            ref={dockRef}
            sessionId={sessionId}
            title="Task Dock"
            initialSize={{ width: 520, height: 420 }}
            persistenceKey="compat.dock"
          />
        </div>
      </div>
    </AgentChatProvider>
  )
}

export const inject = ['sessions', 'slots', 'layout']

export function apply(ctx: Context): void {
  // Reuse the Runtime already installed by the standalone plugin (or install if absent).
  const runtime = install(ctx)
  const createTestSession = async (): Promise<SessionId> => {
    const existing = ctx.sessions.list.getSnapshot().ids[0]
    if (existing !== undefined) return existing
    return ctx.sessions.create()
  }

  ctx.slots.inject('main', () => {
    const dispose = ctx.slots.register({
      name: 'main',
      key: 'embedded-chat-compat',
      inject: () => ({ runtime, createTestSession }),
    }, BusinessConsumerView as never)
    ctx.layout.selectPanel('embedded-chat-compat' as never)
    return dispose
  })
}
