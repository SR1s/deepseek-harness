---
kind: upgrade-guide
description: "AgentChatView requires a controlled rectangle and moves built-in window actions and storage to FloatingAgentChatView."
---

# Choose a controlled or floating embedded chat panel

English | [中文](guide.zh.md)

## Change

Workspace plugins using `ctx.embeddedAgentChat.AgentChatView` must supply `rect` alongside `open`. The controlled view has no default actions, outside dismissal or browser storage. `FloatingAgentChatView` accepts the previous visibility, layout and storage options.

## Migration

1. To keep the existing behavior, replace `AgentChatView` with `FloatingAgentChatView` on the service and in JSX. Replace explicit `AgentChatViewProps` annotations with `FloatingAgentChatViewProps` from `@deepseek-ai/dsh-embedded-agent-chat/client`. Keep the same `persistenceKey` to reuse saved rectangles.
2. To own layout instead, keep `AgentChatView`. Replace `initialPosition`, `initialSize` and `persistenceKey` with a parent-owned `rect` and handle `onRectChange`. Replace `onOpenChange` with explicit `actions` and `onOutsidePointerDown` as needed. See the [examples](../../../../packages/experimental/embedded-agent-chat/README.md#use-this-package).
3. Type-check the workspace. Move the panel, collapse and reopen it, then confirm that the accepted position and the selected Session are preserved.
