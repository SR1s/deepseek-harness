---
description: "Show an existing DSH session in a movable, resizable workspace panel with the official Chat view and Composer."
kind: "package-bundle"
---

# @deepseek-ai/dsh-embedded-agent-chat

English | [中文](README.zh.md)

## Summary

Keep a task and its conversation visible together in a Web workspace. Enabling this optional bundle adds a **Session** button to every plugin page in the left sidebar. Other workspaces can embed the same panel and choose their own session.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

## Use this package

Enable this bundle in a DSH `0.3.0-rc.2` Web profile. Its [patch](cordis.patch.yml) loads one plugin. Open a plugin page from the left sidebar and select the round **Session** button in the lower right. Select **Write a message** to expand the panel and focus the Composer. If no session is selected, the panel prompts you to select one. Drag the title to move the panel or drag any edge or corner to resize it. Double-click the title to cycle through Small, Medium and Large. Press outside to return to the compact entry. Further outside presses leave it visible. **Minimize** on either title bar restores the round button. Reopening it on the same page restores your layout. Each plugin page starts collapsed, even when switching directly between pages. Returning to the conversation removes both the panel and its button. Only **Open full session** navigates to the conversation.

To embed a panel elsewhere, load the service declaration with `import type {} from '@deepseek-ai/dsh-embedded-agent-chat/client'`. Declare `embeddedAgentChat` in the business Client plugin's `inject` list. In `apply`, get the panel component from the service. Render it in a workspace under a DSH Slot such as `main`. The workspace can use the view directly without forwarding renderer props. The [example consumer](../../../apps/web/tests/fixtures/plugins/fixture-embedded-chat/client.js) mounts a workspace this way.

For these three states, render `<CodexAgentChatViewDock title={title} sessionId={sessionId} />` in a positioned container with a definite size. This Level 3 component anchors the [entry and window](src/client/dock.tsx) to the same bottom right corner. Pass `persistenceKey` to restore the layout across mounts.

For workspace-owned layout, use [`AgentChatView`](src/client/panel/props.ts) with required `open` and `rect`. Pointer and arrow-key gestures preview locally. On release, `onRectChange(next, start)` reports the changed rectangle and the displayed starting rectangle once. Pass the new value back to accept it or keep the previous value to reject it. Cancellation and container resizing alone produce no request. Read `containerSize` and `displayRect`, including previews, from `layoutRef.current` while open. By default the ref clears to `null` on collapse. The optional `onTitleDoubleClick` handler receives the same layout when you double-click the heading. Title bar buttons are separate.

The heading starts without buttons. Supply `actions` with stable IDs, icon components, translated labels and click handlers. Pass `onClick: undefined` to disable a button and keep its tooltip. Supply `alert` for action errors. The workspace can inspect the native `onOutsidePointerDown` event's `composedPath()` to exclude its own launcher before deciding whether to collapse.

```tsx ignore-check
const { AgentChatView } = ctx.embeddedAgentChat

function ControlledChat({ sessionId }: { sessionId: string }) {
  const [rect, setRect] = useState({ x: 24, y: 24, width: 560, height: 600 })
  return <AgentChatView open rect={rect} onRectChange={setRect} title="Task" sessionId={sessionId} draggable />
}
```

For built-in actions and layout storage, use [`FloatingAgentChatView`](src/client/floating.tsx). The workspace controls opening, closing and reopening.

```tsx ignore-check
const { FloatingAgentChatView } = ctx.embeddedAgentChat

function TaskWorkspace({ sessionId }: { sessionId: string | null }) {
  const [open, setOpen] = useState(false)
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <button onClick={() => setOpen(true)}>Chat</button>
      <FloatingAgentChatView
        open={open}
        onOpenChange={setOpen}
        sessionId={sessionId}
        title="Task assistant"
        initialPosition={{ x: 24, y: 24 }}
        sizePresets
        persistenceKey="tasks.chat"
        draggable
        resizable={['top', 'left', 'top-left']}
      />
    </div>
  )
}
```

The title bar calls `onOpenChange(false, 'collapse-button')`. Pressing outside all chat panels calls `onOpenChange(false, 'outside-pointer')` and leaves the target free to handle the click. Pass `setOpen` directly to accept both requests or use the second argument to distinguish them. Presses inside a panel or its React portals leave every panel open, even when a drag or selection ends outside. With focus in the Composer, the official Esc Esc shortcut stops an eligible running turn and leaves the panel open.

Give the parent a definite size. `FloatingAgentChatView` defaults to a fixed 560 × 600 panel at (0, 0). The title is a level-two heading and names the panel for screen readers. Enable dragging on the title, and set `resizable` to true for all eight handles or select individual directions. Focus a handle or the movable title and press the arrow keys. The parent and `maxSize` cap `minSize` when they conflict.

Set `sizePresets` to enable the [title double-click behavior](src/client/behaviors/size-presets.ts) used on plugin pages. A saved layout takes precedence over `initialSize`, followed by Medium on the first nonempty measurement. Small, Medium and Large use 64%, 80% and 100% of the current parent height. Width follows a 14:15 ratio until it reaches a width limit. Each double-click selects the next taller size or wraps to Small, skipping duplicates after constraints. The lower-right corner stays in place when possible. Switching sizes keeps the editor, draft and running turn intact.

A `FloatingAgentChatView` with a `persistenceKey` and dragging, resizing or presets enabled saves only the four coordinates and dimensions in browser `localStorage` under `dsh.embedded-agent-chat.<persistenceKey>`. Omit the key to stop reads and writes. Remove the stored item to forget the layout. If the browser cancels a move or resize, the panel returns to its starting position and size without writing to storage. The initial props apply when no valid layout exists. Choose a unique key per layout. Storage failures leave the panel usable in memory. Changing the session preserves the layout. A new React key initializes a new instance.

-----

## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

DSH discovers the [Host declaration](src/index.ts) and builds the [Client export](src/client/index.ts). They forward to [host.ts](src/host.ts) and [client.tsx](src/client.tsx). The Host needs no services. The [import test](tests/boundaries.host.spec.ts) keeps each side independent and prevents internal modules from importing either entry. Reserve `shared/` for contracts used by both sides.

The [Client entry](src/client.tsx) binds three components once per installation. [`FloatingAgentChatView`](src/client/floating.tsx) composes behaviors and renders [`AgentChatView`](src/client/panel/AgentChatView.tsx). `AgentChatView` subscribes to the installation's runtime and translations, retains the Session and by default mounts `AgentChatViewInternal` only while open. A blank ID clears selection. Other IDs pass through unchanged. [Session content](src/client/conversation/SessionContent.tsx) shows connection feedback, handles retries and renders the official editor. A missing renderer or required service shows an error until the panel reconnects.

[Gestures](src/client/panel/panel-layout.tsx) start from the displayed rectangle and apply [geometry constraints](src/client/panel/layout.ts) to previews. [Layout behavior](src/client/behaviors/layout.ts) accepts and saves completed edits. Temporary container shrinkage affects display alone. The [navigation action](src/client/behaviors/actions.ts) uses the current installation's `openSession` and supports retry in place.

[`injectSlots`](src/client/inject-slots.ts) registers [`RendererBridge`](src/client/conversation/Conversation.tsx) while both `conversation.chat.flow` and `shell.overlay` are declared. The bridge renders no UI. It supplies `SessionProvider` and the bound `renderSlot` through the plugin’s [Runtime](src/client/runtime.ts) until the bridge unmounts or its registration ends. The panel binds its reference and renders the private Session slot in place. That slot calls the official `conversation.content` factory and selects Chat explicitly.

[PluginsChat](src/client/plugins-chat/index.ts) registers a separate `shell.overlay` entry. It matches the active panel ID from `layout.panelInfo` against the IDs registered in `sidebar.panellist` and follows the Session retained by `mainView` through `useSessions`. Collapsing the sidebar leaves the selection unchanged. Each page mounts a `CodexAgentChatViewDock` that owns all three states and controls `open` on `FloatingAgentChatView`. The panel starts in the lower right and stays within the available viewport. Leaving the page discards the layout.

The panel uses [built-in Chinese text](src/client/locales.ts) when its Cordis scope lacks `locale`. Adding, changing or removing that binding updates the text while preserving the Session reference and mounted Composer.

The same reference requests the `conversation` facet so DSH projects the selected history for Chat. On first open, the panel waits for the initial session list before [retaining the selected session](src/client/conversation/session.ts). When the list arrives, the panel opens the current selection automatically. If the session is missing, the panel offers a retry. Collapse keeps a ready reference and unmounts the Composer by default. The Dock supplies `renderClosed` to keep the hidden editor and draft mounted and show an entry within the same layout. Closing before readiness cancels the pending reference. Changing the session, unmounting or losing a required conversation service releases the old reference. Retry acquires a fresh reference after an open failure.

</details>

-----

## Further Exploration

- [View, behavior and renderer ownership](../../../.agents/notes/implemented/architecture/2026-12-12-embedded-agent-chat.md)
- [Web integration test](../../../apps/web/tests/embedded-agent-chat.e2e.ts)

## Model Experience

None, as this plugin only displays an existing session whose messages, drafts, permissions and execution stay with DSH.

#### KV Cache effect

Panel interactions add no tokens and leave model request prefixes unchanged.

## Known Limitations and Deferred Work

- Mount the panel in the DSH renderer’s React tree. A separate React root lacks the renderer’s context. Composer events propagate through the workspace’s React components.
- The workspace owns session selection, reopening and any restriction on simultaneous editors for the same session. Opening the full session only calls `uiWorkspace.openSession`.
- DSH `0.3.0-rc.2` requires `locale` in the host scopes of [Conversation](../../client/ui-conversation/src/client/apply.ts) and [Chat](../../client/ui-chat/src/client/apply.ts). Without those plugins the panel cannot display the official editor.

### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

No independent runtime invariant is exposed. Reference counts belong to the Session Controller and slot ownership belongs to the renderer.

</details>
