/** Test-only business panel driven through the public React entry. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import { useRef, useState } from 'react'
import { AgentChatDock, AgentChatProvider, AgentChatWindow, install, type AgentChatController } from '../../src/client/react.ts'

/**
 * Contribute a business consumer to the real DSH browser used by the smoke.
 * @param ctx - Fixture Client context.
 */
export function apply(ctx: Context): void {
  ctx.inject(['embeddedAgentChatRuntime', 'sessions', 'slots'], (scoped) => {
    const runtime = scoped.embeddedAgentChatRuntime
    if (runtime !== install(scoped)) throw new Error('Runtime installation was duplicated')
    const sessions = scoped.sessions
    scoped.slots.inject('shell.overlay', () => scoped.slots.register({
      name: 'shell.overlay',
      id: 'embedded-agent-chat-smoke',
    }, function Fixture() {
      const window = useRef<AgentChatController>(null)
      const dock = useRef<AgentChatController>(null)
      const [sessionId, setSessionId] = useState<string | null>(null)
      const [result, setResult] = useState('')
      return <div data-embedded-chat-fixture="" style={{
        display: 'flex', flexDirection: 'column', position: 'absolute', top: 64, right: 12, bottom: 16,
        width: 'min(610px, calc(100% - 24px))', pointerEvents: 'auto',
      }}>
        <div style={{ flex: 1 }}>
          <button type="button" onClick={() => {
            void sessions.create().then(setSessionId, (error: unknown) => { setResult(String(error)) })
          }}>Select test session</button>
          <button type="button" onClick={() => { window.current?.open() }}>Open window</button>
          <button type="button" onClick={() => { window.current?.hide() }}>Hide window</button>
          <button type="button" onClick={() => {
            void dock.current?.send({ text: ' ' }).then((value) => { setResult(value.ok ? value.status : value.code) })
          }}>Send invalid</button>
          <output>{sessionId === null ? '' : 'Session selected'} {result}</output>
        </div>
        <AgentChatProvider runtime={runtime}>
          <AgentChatWindow ref={window} sessionId={sessionId} title="Task assistant" initialSize={{ width: 395, height: 480 }} />
          <AgentChatDock ref={dock} sessionId={sessionId} title="Task dock" />
        </AgentChatProvider>
      </div>
    }))
  })
}
