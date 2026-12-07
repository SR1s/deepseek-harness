---
description: "Embed an existing DSH Session conversation inside a business view as a draggable Window or bottom-anchored Dock, using the official Conversation renderer."
kind: "package-bundle"
---

# @deepseek-ai/dsh-embedded-agent-chat

English | [中文](README.zh.md)

## Summary

Embed an existing DeepSeek Harness Session inside any business view through `AgentChatWindow` and `AgentChatDock`, backed by a Cordis-owned Runtime (`apply(ctx)` or `install(ctx)`) and `AgentChatProvider`. Callers bind a `sessionId` prop and control visibility or programmatic submission through an imperative `AgentChatController` ref, without forwarding MainPanel renderer props, constructing a second React root, or duplicating the official Composer. Default profiles do not install this plugin.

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

Install the Runtime through the DSH client plugin entry (`apply(ctx)`) or call `install(ctx)` directly inside a client plugin, then pass the returned `AgentChatRuntime` handle to `AgentChatProvider`:

```tsx
import { useRef } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  AgentChatProvider,
  AgentChatWindow,
  install,
  type AgentChatController,
  type AgentChatRuntime,
} from '@deepseek-ai/dsh-embedded-agent-chat/client'

function TaskAssistant({ runtime, sessionId }: { runtime: AgentChatRuntime; sessionId: SessionId | null }) {
  const controller = useRef<AgentChatController>(null)
  return (
    <AgentChatProvider runtime={runtime}>
      <div style={{ position: 'relative', width: '100%', height: '100%', minHeight: 0 }}>
        <button type="button" onClick={() => controller.current?.open()}>Open</button>
        <button type="button" onClick={() => void controller.current?.send({ text: 'Analyze this task' })}>Analyze</button>
        <AgentChatWindow ref={controller} sessionId={sessionId} title="Task assistant" />
      </div>
    </AgentChatProvider>
  )
}
```

`AgentChatDock` implements the same `sessionId` binding and `AgentChatController` contract (`open`, `hide`, `send`) with a persistent bottom-anchored launcher and an upward-expanding panel. Each mounted Window or Dock owns its own Session reference independently. Mounting acquires no Session reference until `open()` or `send()` runs; `hide()` unmounts the official editor while retaining the Session reference and without retracting submitted Host work; unmounting releases the reference and cancels uncommitted waits.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

[`src/index.ts`](src/index.ts) is the inert Host discovery entry. [`src/client/runtime/runtime.ts`](src/client/runtime/runtime.ts) owns `install(ctx)` and `apply(ctx)`, Cordis dependency injection (`sessions`, `slots`, `uiSession`, `uiWorkspace`), scope isolation, and generation teardown. Each active generation registers one `shell.overlay` occupant and its `embeddedAgentChat.conversation` Session-scoped child slot in [`src/client/runtime/portals.tsx`](src/client/runtime/portals.tsx), which uses React portals to project the official `conversation.content` Factory into visible Window or Dock containers while enforcing a single editable Composer per Session. [`src/client/core/chat-session.ts`](src/client/core/chat-session.ts) owns per-instance visibility, Session reference retention, cancellation epochs, and official `beginSubmission`/`prompt` dispatch. [`src/client/core/layout-math.ts`](src/client/core/layout-math.ts) and [`src/client/core/pointer-gesture.ts`](src/client/core/pointer-gesture.ts) handle container clamping, pointer/keyboard drag and resize, and resilient `localStorage` persistence outside JSX.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Experimental packages](../README.md) — publication and isolation policy.
- [Conversation UI](../../client/ui-conversation/README.md) — the `conversation.content` Factory rendered inside embedded surfaces.
- [UI Renderer](../../client/ui-renderer/README.md) — official Slot registration and `SessionProvider` scope binding.

-----

<a id="model-experience"></a>
## Model Experience

None, as Embedded Agent Chat hosts existing DSH conversations in business surfaces and adds no tools, prompts, or model-facing context.

#### KV Cache effect

None; the package does not modify model requests.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Single editable Composer per Session** — the official Lexical Composer binds one editor root per Session, so opening a second visible surface for the same Session displays an occupied status notice until the first surface hides or navigates away.
- **No built-in multi-tab bar** — callers composing several concurrent Sessions render their own tab strip and bind each mounted Window or Dock via its `sessionId` prop.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
