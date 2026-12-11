/** A business workspace that embeds the public React component. */
window.__ModuleLoader__.load({
  id: '@fixture/embedded-agent-chat',
  factory(require) {
    const { createElement: h, StrictMode, useState } = require('react')
    const { AgentChatProvider, AgentChatView } = require('@deepseek-ai/dsh-client-ui-embedded-agent-chat/client')

    function Workspace({ runtime }) {
      const [open, setOpen] = useState(true)
      return h(StrictMode, null, h(AgentChatProvider, { runtime },
        h('div', {
          'data-chat-workspace': '',
          style: { height: 430, width: 'min(620px, 100%)', position: 'relative' },
        },
        h('button', { type: 'button', onClick: () => setOpen(true) }, 'Show task chat'),
        h(AgentChatView, {
          open, onOpenChange: setOpen, title: 'Task chat', sessionId: 'embedded-agent-chat-web',
          initialPosition: { x: 24, y: 24 }, initialSize: { width: 450, height: 360 },
          minSize: { width: 260, height: 240 }, persistenceKey: 'embedded-agent-chat-web',
          draggable: true, resizable: ['top', 'left', 'top-left'],
        }))),
      )
    }

    return {
      inject: ['slots', 'embeddedAgentChat'],
      apply(ctx) {
        ctx.slots.inject('shell.bottom', () => ctx.slots.register({
          name: 'shell.bottom',
          inject: () => ({ runtime: ctx.embeddedAgentChat }),
        }, Workspace))
      },
    }
  },
})
