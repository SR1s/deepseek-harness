---
description: "Embed an existing DSH Session in a business panel as a floating window or a dock."
kind: "package-bundle"
---

# @deepseek-ai/dsh-embedded-agent-chat

English | [中文](README.zh.md)

## Summary

Embed the official DSH Conversation in a business panel. The panel selects the Session, supplies a title, and can open, hide, or send through the component ref.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

<a id="use-this-package"></a>
## Use this package

Install the Runtime in the business plugin with `install(ctx)`, or load the [optional Web profile patch](cordis.patch.yml) and inject the `embeddedAgentChatRuntime` service into the consuming plugin. Pass the returned handle or the injected service to `AgentChatProvider`.

```tsx
import { useRef } from 'react'
import {
  AgentChatProvider, AgentChatWindow, type AgentChatController,
} from '@deepseek-ai/dsh-embedded-agent-chat/client'

function TaskPanel({ runtime, sessionId }) {
  const assistant = useRef<AgentChatController>(null)
  return (
    <AgentChatProvider runtime={runtime}>
      <div style={{ position: 'relative', height: '100%' }}>
        <button onClick={() => assistant.current?.open()}>Open assistant</button>
        <AgentChatWindow ref={assistant} sessionId={sessionId} title="Task assistant" />
      </div>
    </AgentChatProvider>
  )
}
```

Give the business panel an allocated height. Use `AgentChatDock` in the bottom row of a vertical panel. Its launcher takes up space and the Conversation expands upward over the panel. Supply `labels` from the business locale when localizing the shell, and give each persistent layout a distinct `persistenceKey`. Passing `null` clears the selected Session. Unmount the component to end its lifetime.

<a id="understand-the-implementation"></a>
## Understand the implementation

Hidden surfaces retain a Session they have already opened and unmount the official Composer. A change of Session or Runtime generation releases the previous reference and cancels pending sends before dispatch. The Runtime registers its renderer contribution in the official shell, which uses DSH's Session Provider and the Conversation factory. The editor mounts at the business panel via a React portal. The first visible embedded surface for a Session gets the Composer. The main Conversation takes priority while it is visible.

<a id="further-exploration"></a>
## Further Exploration

- [Slots and Component Factories](../../../docs/subsystems/slots.md)
- [Experimental packages](../README.md)

<a id="model-experience"></a>
## Model Experience

None, as the package submits caller-provided text through the ordinary Session prompt.

#### KV Cache effect

None beyond the ordinary effect of appending a user message.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

- The panel owns Session selection and the placement of multiple docks.
- A plugin that contributes its own editor for the same Session must coordinate its presentation with the embedded surface.

<a id="dev-note"></a>
### Dev Note

The package omits a runtime invariant entry because its Session references and renderer registrations follow their respective owner lifetimes. The [compatibility smoke](tests/compat-smoke.mjs) runs against an installed DSH 0.2.2-rc.5 CLI and the built Client package.
