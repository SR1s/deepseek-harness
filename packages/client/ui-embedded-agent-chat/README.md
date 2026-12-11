---
description: "Embed the official Chat and Composer for an existing DSH Session in a React workspace."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-embedded-agent-chat

English | [中文](README.zh.md)

## Summary

`AgentChatView` embeds the official Chat transcript and Composer of a selected Session. The business workspace owns the title, selection, and visibility. The view owns its Session reference, panel geometry, and optional layout persistence.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

## Use this package

Enable the `embedded-agent-chat` entry in the DSH Web profile for `0.2.2-rc.5`. Add the following to the profile's `cordis.patch.yml`.

```yaml
- id: embedded-agent-chat
  disabled: false
```

In the business Client plugin, declare the Cordis dependency `embeddedAgentChat` and list `@deepseek-ai/dsh-client-ui-embedded-agent-chat/client` in `dsh.client.external`. Pass the `ctx.embeddedAgentChat` handle from the Client registration into `AgentChatProvider` at the composition root. The Provider passes that handle to its descendants. Business components import `AgentChatView` from the same Client entry.

```tsx
<AgentChatProvider runtime={runtime}>
  <div style={{ position: 'relative', width: 800, height: 680 }}>
    <AgentChatView
      open={open}
      onOpenChange={setOpen}
      sessionId={sessionId}
      title="Task assistant"
      persistenceKey="my-plugin.task-chat"
      initialPosition={{ x: 24, y: 24 }}
      initialSize={{ width: 560, height: 600 }}
      draggable
      resizable={['top', 'left', 'top-left']}
    />
  </div>
</AgentChatProvider>
```

The panel starts at `(24, 24)` with a size of `560 × 600` CSS pixels by default. Its position and size fit the positioned parent's available space. A parent smaller than the requested minimum takes precedence. With dragging or resizing enabled, a supplied `persistenceKey` restores previously saved geometry and writes new geometry after each completed interaction. Focus the title area or an enabled resize handle to use the arrow keys. Hold Shift for one-pixel adjustments.

Collapse requests a visibility change through `onOpenChange(false)`. Keep the opening control in the business workspace. Closing a ready panel unmounts the Composer and keeps its Session reference until selection changes, the Runtime changes, or the view unmounts. Closing while the Session is connecting cancels that pending reference.

## Understand the implementation

The Client plugin registers an outlet under `shell.overlay`. The outlet renders the official `conversation.content` Factory inside the renderer's `SessionProvider`, then places that subtree inside the panel with a React portal. Its local `views` component selects `view: 'chat'` explicitly. The main Conversation can switch to Trajectory for the same Session while the embedded view continues to show Chat.

Runtime availability follows the Cordis services and the installed Chat view. Each replacement revokes the outgoing generation's outlets and references. An expanded panel reacquires its selection against the replacement. Session acquisition, readiness, and the renderer registration are covered by the package lifecycle tests and the DSH Web smoke test.

## Model Experience

### Embedded Conversation

#### What the model sees

DSH records submitted messages as `user/message` in the selected Session and uses its normal model input path.

#### Token effect

The panel adds zero tokens to the model request.

#### KV Cache effect

Opening, moving, and closing the panel preserve the request prefix.

## Known Limitations and Deferred Work

- The business workspace coordinates concurrent presentation of the same Session. Both surfaces use the DSH-owned draft and Session state.
- The plugin has no runtime invariant companion. Its Renderer outlets and Session references share one generation owner and are checked through lifecycle and real-composition tests.

## Dev Note

The [package tests](tests/) exercise reference ownership and panel layout. The [DSH Web smoke test](../../../apps/web/tests/embedded-agent-chat.e2e.ts) exercises the built plugin and the official Conversation renderer.
