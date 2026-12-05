---
description: "Embed a selected DSH Session in a movable Window or an anchored Dock."
kind: "package-reference"
---

# @deepseek-ai/dsh-embedded-agent-chat

English | [中文](README.zh.md)

## Summary

Embed the official Conversation for a Session that the business view selects. The Window starts hidden and supports movement and eight-direction resizing. The Dock starts as an entry in the business layout and expands upwards.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

## Use this package

Install the Runtime in a DSH Client plugin's `apply(ctx)` by calling `install(ctx)` from `@deepseek-ai/dsh-embedded-agent-chat/client/react`. A Web profile can also load the package as a Client plugin, in which case the business plugin injects `embeddedAgentChat` and takes its Runtime from `ctx.embeddedAgentChat`. Pass the handle to `AgentChatProvider` in the business React tree.

Render `<AgentChatWindow ref={controller} sessionId={sessionId} title="Task assistant" />` or use the same props with `AgentChatDock`. Create the ref with `useRef<AgentChatController>(null)`. Change `sessionId` to switch targets or pass `null` to clear the selection. Put the Window directly in a positioned element with an allocated width and height. Place the Dock at the bottom of a sized layout, for example as the last child of a flex column.

Call `controller.current?.open()` or `hide()` to change visibility. Unmount the surface when its business owner closes it. Use `send({ text, delivery, signal })` to open and submit ordinary text. An accepted result confirms Host admission. A change of Session, unmount or Runtime loss cancels pending waits. A dispatched call returns its Host result. `initialSize` sets the initial geometry and `persistenceKey` optionally stores it under the given localStorage key.

## Understand the implementation

The [Runtime](src/client/runtime/install.ts) registers an authorized overlay in the DSH shell for each active Cordis generation. The overlay binds its dedicated Session area with the official `SessionProvider` and places the `conversation.content` Factory in each view through a React portal. Each mounted surface owns a [Session reference](src/client/view/session.ts). The reference survives hiding, while the portaled Composer unmounts. When several embedded surfaces show the same Session, the first active request owns the editor until it leaves. The primary Conversation takes precedence while it is visible.

The package registers no `./invariant`. The Cordis generation owns the registration, and its abort signal invalidates every associated Session target. The lifecycle and release behavior are exercised in the [Client tests](tests/chat.client.spec.tsx).

## Further Exploration

- [Slots](../../../docs/subsystems/slots.md) explains registration, authorization and Session scope.
- [Conversation UI](../../client/ui-conversation/README.md) owns the Conversation Factory and Composer.

## Model Experience

Indirectly, through ordinary Session text submission with the prompt supplied by the caller.

#### KV Cache effect

None. The package does not modify model requests.

## Known Limitations and Deferred Work

- **Third-party Composer hosts.** A business composition that mounts the official Composer through another plugin must keep its editable instances separate by Session ID.

### Dev Note

The compatibility smoke targets DSH 0.2.2-rc.5. To select a system Chromium, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to its executable. Run `node packages/experimental/embedded-agent-chat/tests/compat-smoke.mjs /path/to/dsh` after building the Client bundle with a Chromium installation available.
