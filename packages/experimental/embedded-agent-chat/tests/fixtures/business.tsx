/** An optional DSH Client plugin that binds an actual Session through the public React API. */
import type { Context } from '@deepseek-ai/cordis'
import type { ISessions } from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { useRef, useState } from 'react'
import {
  AgentChatDock,
  AgentChatRuntimeProvider,
  AgentChatWindow,
  install,
  type AgentChatController,
} from '@deepseek-ai/dsh-embedded-agent-chat/client'

declare const __EMBEDDED_CHAT_EXPLICIT_INSTALL__: boolean
declare const __EMBEDDED_CHAT_RECORDED_SESSION__: SessionId

function Business({
  createSession,
  recordedSession,
}: {
  createSession: ISessions['create']
  recordedSession: SessionId | null
}) {
  const [id, select] = useState<SessionId | null>(null)
  const [receipt, setReceipt] = useState('')
  const window = useRef<AgentChatController>(null)

  async function selectSession() {
    select(await createSession())
  }

  async function send() {
    const controller = window.current
    if (controller === null) return
    const result = await controller.send({ text: 'Embedded Agent Chat release smoke' })
    setReceipt(result.ok ? result.status : result.code)
  }

  function chooseSession() {
    void selectSession()
  }
  function chooseRecording() {
    select(recordedSession)
  }
  function submitPrompt() {
    void send()
  }

  return (
    <div
      data-test-business
      style={{
        position: 'absolute',
        inset: '68px 8px 8px',
        display: 'flex',
        flexDirection: 'column',
        pointerEvents: 'none',
        zIndex: 50,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, pointerEvents: 'auto', alignSelf: 'flex-end' }}>
        <button
          onClick={() => {
            window.current?.open()
          }}
        >
          Open test window
        </button>
        <button onClick={chooseSession}>Choose test session</button>
        <button onClick={chooseRecording} disabled={recordedSession === null}>
          Choose recorded session
        </button>
        <button onClick={submitPrompt}>Submit test prompt</button>
        <output>{receipt}</output>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)' }}>
        <div style={{ position: 'relative' }}>
          <AgentChatWindow ref={window} title="Test window" sessionId={id} />
        </div>
        <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
          <AgentChatDock title="Test dock" sessionId={id} />
        </div>
      </div>
    </div>
  )
}

export function apply(ctx: Context) {
  const manual = __EMBEDDED_CHAT_EXPLICIT_INSTALL__
  const requires = ['sessions', 'slots', ...(manual ? [] : ['embeddedAgentChatRuntime'])]
  ctx.inject(requires, (scope) => {
    const runtime = manual ? install(scope) : scope.get('embeddedAgentChatRuntime')
    const create = scope.sessions.create.bind(scope.sessions)
    function BusinessEntry({ useSessions }: PropsRuntime<'shell.overlay'>) {
      const recordedSession = useSessions(state => state.byId[__EMBEDDED_CHAT_RECORDED_SESSION__]?.id ?? null)
      return (
        <AgentChatRuntimeProvider runtime={runtime}>
          <Business createSession={create} recordedSession={recordedSession} />
        </AgentChatRuntimeProvider>
      )
    }
    scope.slots.inject('shell.overlay', () =>
      scope.slots.register(
        {
          name: 'shell.overlay',
          id: 'embedded-agent-chat.test-business',
        },
        BusinessEntry,
      ),
    )
  })
}
