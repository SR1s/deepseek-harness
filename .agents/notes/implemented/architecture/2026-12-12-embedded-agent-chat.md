# Agent Note: Renderer ownership for embedded Chat

Status: implemented

English | [中文](2026-12-12-embedded-agent-chat.zh.md)

## Problem

A workspace can host an editor without owning a Session-scoped slot. The renderer authorizes child dispatch at a specific registration, and the default Conversation follows the main tab for that Session.

## Decision

On each [`apply`](../../../../packages/experimental/embedded-agent-chat/src/client.tsx), `agentChatViewFor` binds `AgentChatView` to the installation’s snapshot. The component keeps its identity when services change. `FloatingAgentChatView` obtains navigation and translations from the same snapshot, composes behaviors and renders `AgentChatView` directly. Each layer subscribes to the snapshot. Only `AgentChatView` calls `useChatSession`.

| Question | Ownership and decision | Implementation |
| --- | --- | --- |
| How do the two views declare their inputs? | The controlled view selects public rendering fields and adds `open` and the optional `sessionId`. The floating window selects the fields it forwards and adds layout options and a collapse callback. | `AgentChatViewInternalProps` and `AgentChatViewProps` in `panel/props.ts`, `FloatingAgentChatViewProps` in `floating.tsx`. Each explicit service field uses its factory’s `ReturnType` |
| What survives collapse? | The bound view keeps a ready Session reference across opens. Collapse unmounts the editor, measurement and gesture preview. | In `panel/AgentChatView.tsx`, `AgentChatView` calls `useChatSession` before checking `open` and renders the private `AgentChatViewInternal` only while open |
| Who chooses the title actions? | Level 1 renders ordered buttons, tooltips and a separate alert. Level 2 selects actions, labels and availability. A disabled action keeps its tooltip. | `AgentChatAction` in `panel/props.ts`, `PanelHeading` and `HeaderAction` in `panel/AgentChatView.tsx`, `FloatingAgentChatView` in `floating.tsx` |
| Which presses count as outside? | React capture marks native events in any panel, including portals. The document listener reports only unmarked presses during bubbling. The owner can exclude its launcher using the event path. | `panelPresses` and `listenForOutsidePresses` in `AgentChatViewInternal` recognize presses. `collapseBehavior` supplies the `onOutsidePointerDown` handler |
| How does a resize commit position and size together? | The workspace supplies the sole committed `rect`. A gesture starts from the display and proposes the target and start together on release. Cancellation, capture loss and rejection discard the preview. | `Grip`, `usePanelLayout` and temporary `preview` in `panel/panel-layout.tsx`, `PanelTransform` and `transformRect` in `panel/layout.ts` |
| Does a smaller container change desired layout? | Measurement constrains display only. `layoutRef` exposes available space and current display. A vertical move preserves constrained horizontal geometry and vice versa. | `ResizeObserver` updates `containerSize`. `clampLength`, `placeRect` and `clampRect` determine `displayRect`. Floating behavior merges edits by axis |
| Who owns navigation and retry? | The floating window passes the selected ID, the bound navigation function and the translator to `useSessionNavigation`. Failure follows the Session and clears on success. Replacing `uiWorkspace` still retires the runtime and releases its references. | `registerConversation` in `client.tsx`, `useSessionNavigation` and `failedNavigationId` in `behaviors/actions.ts`, `useChatSession` in `conversation/session.ts` |
| What does the floating window combine? | The workspace opens, toggles and accepts collapse requests. Floating behavior requests collapse, manages navigation and owns committed layout. Storage key changes reload layout while preserving the Session. | In `behaviors/layout.ts`, `useStoredLayout` enables storage only with a key and at least one move or resize handle. Otherwise `initialLayout` uses the initial position and size |

The [Client plugin](../../../../packages/experimental/embedded-agent-chat/README.md) registers a bridge in `shell.overlay` that declares a Session child and renders no UI. While mounted, it shares its `SessionProvider` and authorized `renderSlot` through the installation’s Runtime. The panel binds its Session reference and renders the child in the workspace. The child selects Chat through the official Conversation factory’s local views slot.

## Alternatives considered

A portal preserves the shell’s renderer context across React roots but requires tracking each panel’s DOM destination and routes React events through the shell. Wrapping every workspace registration would tie business plugins to renderer setup. The bridge keeps that setup in the public plugin and lets the workspace receive Composer events.

## Consequences

The workspace must be inside the DSH renderer’s React tree. Losing the bridge or its registration withdraws the renderer and releases the reference. An open panel reconnects when a replacement mounts, retaining its layout. Optional locale changes update panel text without replacing the editor. [Lifecycle tests](../../../../packages/experimental/embedded-agent-chat/tests/session.client.spec.tsx) cover replacement and event propagation. [Browser coverage](../../../../apps/web/tests/embedded-agent-chat.e2e.ts) exercises independent bundles with the main view on Trajectory.

[Controlled interaction tests](../../../../packages/experimental/embedded-agent-chat/tests/view.client.spec.tsx) cover mixed panels and portals, rejected or interrupted edits, recovery after shrinkage and per-axis persistence. [Geometry tests](../../../../packages/experimental/embedded-agent-chat/tests/layout.client.spec.ts) cover eight handles, conflicting limits and storage failure.
