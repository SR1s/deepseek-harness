/** An independent consumer. No renderer props or Session service enter the workspace. */
window.__ModuleLoader__.load({
  id: '@fixture/embedded-chat',
  factory(require) {
    const { createElement: h, useState } = require('react')
    const { Button } = require('@deepseek-ai/dsh-client-ui-primitives')
    return {
      inject: ['slots', 'embeddedAgentChat'],
      apply(ctx) {
        const { AgentChatProvider, AgentChatView } = ctx.embeddedAgentChat
        function Workspace() {
          const [open, setOpen] = useState(true)
          const [sessionId, select] = useState(null)
          return h(
            'div',
            {
              'data-workspace-fixture': '',
              style: { position: 'absolute', right: 16, top: 80, width: 600, height: 680, pointerEvents: 'none' },
            },
            h(
              Button,
              { variant: 'outline', size: 'sm', style: { pointerEvents: 'auto' }, onClick: () => setOpen(true) },
              'Reopen',
            ),
            h(
              Button,
              {
                variant: 'outline',
                size: 'sm',
                style: { pointerEvents: 'auto' },
                onClick: () => select('embedded-session'),
              },
              'Select',
            ),
            h(
              Button,
              {
                variant: 'outline',
                size: 'sm',
                style: { pointerEvents: 'auto' },
                onClick: () => select('missing-session'),
              },
              'Invalid',
            ),
            h(AgentChatView, {
              open,
              onOpenChange: setOpen,
              sessionId,
              title: 'Task assistant',
              draggable: true,
              initialPosition: { x: 24, y: 40 },
              initialSize: { width: 540, height: 560 },
              minSize: { width: 300, height: 280 },
              maxSize: { width: 560, height: 600 },
              resizable: ['top', 'left', 'top-left'],
              persistenceKey: 'test.workspace',
            }),
          )
        }
        function Entry() {
          return h(AgentChatProvider, null, h(Workspace))
        }
        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            {
              name: 'shell.overlay',
              id: 'workspace-fixture',
            },
            Entry,
          ),
        )
      },
    }
  },
})
