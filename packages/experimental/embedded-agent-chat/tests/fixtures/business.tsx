/** Business integration loaded by the compatibility Web profile. */
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { useRef, useState } from 'react'
import { AgentChatDock, AgentChatProvider, AgentChatWindow, install } from '@deepseek-ai/dsh-embedded-agent-chat/client/react'
import type { AgentChatController, AgentChatRuntime } from '@deepseek-ai/dsh-embedded-agent-chat/client/react'
import type {} from '../../src/client/index.ts'

export const inject = ['sessions', 'slots', 'embeddedAgentChat']

function Business({ create, runtime, localRuntime }: {
  create: () => Promise<SessionId>
  runtime: AgentChatRuntime
  localRuntime: AgentChatRuntime
}) {
  const [id, setId] = useState<SessionId | null>(null)
  const [outcome, setOutcome] = useState('')
  const window = useRef<AgentChatController>(null)
  const dock = useRef<AgentChatController>(null)

  function selectSession() {
    void create().then(setId, (error: unknown) => { setOutcome(String(error)) })
  }

  function recordResult(text: string) {
    void window.current?.send({ text }).then((result) => {
      setOutcome(result.ok ? result.status : result.code)
    })
  }

  function invalidMessage() { recordResult(' ') }
  function sendMessage() { recordResult('Check the embedded chat connection.') }

  return (
    <div data-chat-fixture="" style={{
      position: 'fixed', left: 64, top: 64, width: 'min(740px, calc(100vw - 76px))',
      height: 'min(650px, calc(100vh - 76px))', zIndex: 15,
      display: 'flex', flexDirection: 'column', alignItems: 'stretch', pointerEvents: 'none',
    }}>
      <style>{'[data-chat-fixture] [data-agent-chat-window], [data-chat-fixture] [data-agent-chat-dock] { pointer-events: auto; }'}</style>
      <div style={{ alignSelf: 'start', pointerEvents: 'auto' }}>
        <button type="button" onClick={selectSession}>Select test session</button>
        <button type="button" onClick={() => window.current?.open()}>Open task assistant</button>
        <button type="button" onClick={invalidMessage}>Send empty message</button>
        <button type="button" onClick={sendMessage}>Send test message</button>
        <output>{outcome}</output>
      </div>
      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        <AgentChatProvider runtime={runtime}>
          <AgentChatWindow ref={window} title="Task assistant" sessionId={id} persistenceKey="fixture-window" />
        </AgentChatProvider>
      </div>
      <div style={{ position: 'absolute', inset: '0', display: 'flex', flexDirection: 'column', justifyContent: 'end' }}>
        <div style={{ position: 'absolute', inset: '0', display: 'flex', flexDirection: 'column' }}>
          <AgentChatProvider runtime={localRuntime}>
            <AgentChatDock ref={dock} title="Task dock" sessionId={id} initialSize={{ width: 310, height: 330 }} />
          </AgentChatProvider>
        </div>
      </div>
    </div>
  )
}

/**
 * Mount fixture controls with both supported Runtime installations.
 * @param ctx - fixture's Cordis Client scope.
 */
export function apply(ctx: Context) {
  const localRuntime = install(ctx)
  const runtime = ctx.embeddedAgentChat
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay', id: 'embedded-chat-fixture',
  }, () => <Business create={() => ctx.sessions.create()} runtime={runtime} localRuntime={localRuntime} />))
}
