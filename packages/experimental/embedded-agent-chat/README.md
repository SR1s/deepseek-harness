---
description: "Embed an existing DSH Conversation in a floating Window or a bottom Dock."
kind: "package-bundle"
---

# @deepseek-ai/dsh-embedded-agent-chat

English | [中文](README.zh.md)

## Summary

Embedded Agent Chat provides a movable Window and a bottom-anchored Dock for a Session the business already selected. Both render the official DSH Conversation and Composer. This optional bundle targets Web clients.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Compatibility check](#compatibility-check)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

<a id="use-this-package"></a>
## Use this package

Install the [bundle](cordis.patch.yml) into a Web profile, then declare `embeddedAgentChatRuntime` in the consuming Client plugin's Cordis dependencies. Pass that service to `AgentChatProvider`. Alternatively, call `install(ctx)` in the consuming plugin's Client `apply(ctx)` and pass its return value to the Provider. Use the browser bundler's normal React externals for a DSH client plugin.

```tsx
import { useRef } from 'react'
import {
  AgentChatProvider, AgentChatWindow,
  type AgentChatController, type AgentChatRuntime,
} from '@deepseek-ai/dsh-embedded-agent-chat/client/react'

function TaskAssistant({ runtime, sessionId }: {
  runtime: AgentChatRuntime
  sessionId: string | null
}) {
  const chat = useRef<AgentChatController>(null)
  return <div style={{ position: 'relative', width: '100%', height: '100%' }}>
    <button onClick={() => { chat.current?.open() }}>Open task assistant</button>
    <AgentChatProvider runtime={runtime}>
      <AgentChatWindow ref={chat} title="Task assistant" sessionId={sessionId} />
    </AgentChatProvider>
  </div>
}
```

Select the ID from `ctx.sessions`. A `null` ID shows the selection prompt. Use `AgentChatDock` in the bottom row of a sized container with the same props and ref. The component starts collapsed and keeps its entrance visible. Pass localized `labels` to match the surrounding business UI. Supply a distinct `persistenceKey` for each geometry to save. A valid saved layout takes precedence over `initialSize` and is constrained to the current container.

Call `send({ text, delivery?, signal? })` to reveal the conversation and submit plain text. The result reports Host admission. Cancelling while waiting, changing the Session ID, unmounting, or losing the Runtime interrupts a send that has yet to dispatch. Once dispatched, the call reports its actual admission result. Timeout and transport failures never trigger a resend.

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals</summary>

The Runtime owns its registration under `shell.overlay` through Cordis. The registered entry obtains the renderer's `SessionProvider` and renders `conversation.content` into the component's committed target in the same React tree. One visible occurrence can edit a given Session. A second Window or Dock shows a status until the first relinquishes the editor. Hiding releases the editor and keeps the Session reference and draft. Changing the Session ID or unmounting releases the reference.

The `client/runtime/` modules own installation, the React Provider and the official renderer integration. The `client/chat/` modules own each Window and Dock instance, including its Session reference, pending sends and layout.

</details>

<a id="compatibility-check"></a>
## Compatibility check

Run the release smoke with `node packages/experimental/embedded-agent-chat/tests/compat-smoke.mjs /absolute/path/to/dsh` from the repository root. The command checks the 0.2.2-rc.5 binary and uses an isolated Web profile and a Chromium installation.

<a id="model-experience"></a>
## Model Experience

### Programmatic user prompts

#### What the model sees

`send` submits ordinary user text through the same Session prompt method as the official Composer. The Host records accepted input through its existing Session journal.

#### Token effect

The caller supplies the complete user text. The package adds no tools or auxiliary text to that input.

#### KV Cache effect

Accepted text enters ordinary Session history and the package adds no request prefix.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- While the main Conversation or a retained sidebar chat owns the same Session, embedded occurrences make their Composer available after it releases the editor. Imported layouts are constrained to the containing work area.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers</summary>

None.

</details>
