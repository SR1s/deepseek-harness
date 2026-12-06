---
description: "Embed an existing DSH Session conversation in a business interface."
kind: "package-reference"
---

# @deepseek-ai/dsh-embedded-agent-chat

English | [中文](README.zh.md)

## Summary

Add the official DSH Conversation to a positioned business panel. A Window floats freely inside the panel. A Dock provides a bottom entry and expands above it. The business selects the Session and controls its own Window or Dock through a ref.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

In the Client plugin's `apply(ctx)`, call `install(ctx)` and pass the returned handle to `AgentChatRuntimeProvider`. To install through the Loader, add `@deepseek-ai/dsh-embedded-agent-chat` to the profile and inject `embeddedAgentChatRuntime` into the business plugin. Pass that handle to the same Provider. Bundle the React import with the consumer so the consumer's stylesheet build includes the view styles.

```tsx
import {
  AgentChatRuntimeProvider, AgentChatWindow, type AgentChatController,
} from '@deepseek-ai/dsh-embedded-agent-chat/client'
import { useRef } from 'react'

function TaskAssistant({ runtime, sessionId }) {
  const assistant = useRef<AgentChatController>(null)
  return (
    <AgentChatRuntimeProvider runtime={runtime}>
      <div className="task-panel">
        <button onClick={() => assistant.current?.open()}>Open assistant</button>
        <AgentChatWindow ref={assistant} sessionId={sessionId} title="Task assistant" />
      </div>
    </AgentChatRuntimeProvider>
  )
}
```

Give the containing panel a position and an allocated size. Pass `null` when the business has no Session selection. `hide()` removes the editor and retains the reference. Removing the React component releases that reference. `persistenceKey` opts into storing geometry. If the integration already stores geometry, pass its existing key.

`send({ text, delivery, signal })` opens the view and targets the current `sessionId`. Delivery defaults to `queue`. A prop change, unmount, expired Runtime generation, or aborted signal cancels a call that is still waiting to dispatch. A dispatched call returns its Host receipt, including when the view is hidden or gone. Acceptance records prompt admission. Handle ambiguous failures at the call site.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Maintainer details — click to expand</summary>

Cordis owns each Runtime generation and registers a Session-scoped child under `shell.overlay`. That official outlet supplies `SessionProvider`, and its child renders `conversation.content`. A React portal places the result inside the business view and retains the renderer tree's context. Each mounted view owns one Session reference and takes the visible Composer seat in opening order. A Session retained by the DSH main view or Sidebar chat keeps its official Composer seat.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Web Client Slots](../../../docs/subsystems/slots.md)
- [Session references](../../api/session-controller/README.md#client-references)

-----

<a id="model-experience"></a>
## Model Experience

### Controller prompts

#### What the model sees

The selected Session receives the text from `send({ text })` as an ordinary user message. The Host owns admission and model selection.

#### Token effect

One submitted message contributes its ordinary user-text tokens. View controls add no prompt text.

#### KV Cache effect

The Host handles cache reuse as for an ordinary prompt in the selected Session. Opening, hiding, and resizing the view leave the model context unchanged.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- While a Session's Composer is occupied, another visible occurrence displays a status and offers navigation to the full Conversation.

-----

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Maintainer details — click to expand</summary>

The package owns no independent Host invariant. Session retention and prompt admission are observable through the Session Controller, and renderer declarations and Composer handoff are checked through the Client view and the published Web profile.

After building the package, run `node packages/experimental/embedded-agent-chat/tests/compat-smoke.mjs /path/to/dsh` with the published DSH `0.2.2-rc.5` executable. Add `--manual` to exercise only explicit installation. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to use a system Chromium.

</details>
