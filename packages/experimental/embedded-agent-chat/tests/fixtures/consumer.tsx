import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { useRef, useState } from 'react'
import { AgentChatDock, AgentChatProvider, AgentChatWindow, type AgentChatController, type AgentChatRuntime } from '../../src/client/index.ts'

function Panel({ runtime, choose }: { runtime: AgentChatRuntime; choose: () => Promise<SessionId> }) {
  const window = useRef<AgentChatController>(null)
  const [id, setId] = useState<SessionId | null>(null)
  function select() {
    void choose().then(setId)
  }
  return <AgentChatProvider runtime={runtime}>
    <div style={{ display: 'flex', flexDirection: 'column', position: 'relative', height: '100%' }}>
      <div>
        <button onClick={() => window.current?.open()}>Open Embedded Window</button>
        <button onClick={select}>Select Test Session</button>
      </div>
      <div style={{ flex: 1 }} />
      <AgentChatWindow ref={window} sessionId={id} title="Embedded Window" />
      <AgentChatDock sessionId={id} title="Embedded Dock" />
    </div>
  </AgentChatProvider>
}

export const inject = ['sessions', 'slots', 'layout', 'embeddedAgentChatRuntime']

export function apply(ctx: Context): void {
  ctx.effect(() => ctx.slots.inject('main', () => {
    const dispose = ctx.slots.register({
      name: 'main', key: 'embedded-chat-smoke',
      inject: () => ({
        runtime: ctx.embeddedAgentChatRuntime,
        choose: async () => ctx.sessions.list.getSnapshot().ids[0] ?? await ctx.sessions.create(),
      }),
    }, Panel as never)
    ctx.layout.selectPanel('embedded-chat-smoke' as never)
    return dispose
  }))
}
