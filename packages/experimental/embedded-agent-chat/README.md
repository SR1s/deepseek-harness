---
description: "Show an existing DSH session in a movable, resizable workspace panel with the official Chat view and Composer."
kind: "package-bundle"
---

# @deepseek-ai/dsh-embedded-agent-chat

English | [中文](README.zh.md)

## Summary

Keep a task and its conversation visible together in a Web workspace. A business plugin chooses an existing session and controls when the panel opens. The panel stays on Chat when the main view switches to Trajectory. This optional bundle adds no launcher to the default profile.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

## Use this package

Enable this bundle alongside the business plugin in a DSH `0.2.2-rc.5` Web profile. Its [patch](cordis.patch.yml) loads one plugin. TypeScript consumers load the service declaration with `import type {} from '@deepseek-ai/dsh-embedded-agent-chat/client'`. Declare `embeddedAgentChat` in the business Client plugin's `inject` list. In `apply`, get `AgentChatView` from the service. Render it in a workspace under a DSH Slot such as `main`. The workspace can use the view directly without forwarding renderer props. The [example consumer](../../../apps/web/tests/fixtures/plugins/fixture-embedded-chat/client.js) mounts a workspace this way.

```tsx ignore-check
const { AgentChatView } = ctx.embeddedAgentChat

function TaskWorkspace({ sessionId }: { sessionId: string | null }) {
  const [open, setOpen] = useState(false)
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <button onClick={() => setOpen(true)}>Chat</button>
      <AgentChatView
        open={open}
        onOpenChange={setOpen}
        sessionId={sessionId}
        title="Task assistant"
        initialPosition={{ x: 24, y: 24 }}
        initialSize={{ width: 560, height: 600 }}
        persistenceKey="tasks.chat"
        draggable
        resizable={['top', 'left', 'top-left']}
      />
    </div>
  )
}
```

Give the parent a definite size. [Props](src/client/panel/props.ts) default to a fixed 560 × 600 panel at (0, 0). Enable dragging on the title, and set `resizable` to true for all eight handles or select individual directions. Focus a handle or the movable title and press the arrow keys. The parent and `maxSize` cap `minSize` when they conflict.

Only interactive panels with a `persistenceKey` restore and save a rectangle. The initial props apply when no valid layout exists. Choose a unique key per layout. Storage failures leave the panel usable in memory. Changing the session preserves the layout. A new React key initializes a new instance.

-----

## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

DSH discovers the [Host declaration](src/index.ts) and builds the [Client export](src/client/index.ts). They forward to [host.ts](src/host.ts) and [client.tsx](src/client.tsx). The Host needs no services. The [import test](tests/boundaries.host.spec.ts) keeps each side independent and prevents internal modules from importing either entry. Reserve `shared/` for contracts used by both sides.

The [panel](src/client/panel/AgentChatView.tsx) owns title actions and keyboard and pointer gestures. Its [layout](src/client/panel/layout.ts), [props](src/client/panel/props.ts) and [styles](src/client/panel/panel.module.css) live beside it. The [Session content](src/client/conversation/SessionContent.tsx) shows connection feedback, handles retries and renders the editor inside the panel.

[The Client entry](src/client.tsx) creates one `AgentChatView` per installation. The component closes over the installation’s store. Each panel subscribes to the store for changes to its `AgentChatDependencies`, which include the current `runtime` and translation function `t`. When services change, React keeps the same component type and preserves the panel layout. An open panel shows an error if the renderer or a required conversation service is missing. The panel reconnects when its dependencies return.

[`injectSlots`](src/client/inject-slots.ts) registers [`RendererBridge`](src/client/conversation/Conversation.tsx) while both `conversation.chat.flow` and `shell.overlay` are declared. The bridge renders no UI. It supplies `SessionProvider` and the bound `renderSlot` through the plugin’s [Runtime](src/client/runtime.ts) until the bridge unmounts or its registration ends. The panel binds its reference and renders the private Session slot in place. That slot calls the official `conversation.content` factory and selects Chat explicitly.

The panel uses [built-in Chinese text](src/client/locales.ts) when its Cordis scope lacks `locale`. Adding, changing or removing that binding updates the text while preserving the Session reference and mounted Composer.

[Session retention](src/client/conversation/session.ts) starts on first open. Collapse unmounts the Composer and keeps a ready reference. Closing before readiness cancels the pending reference. Changing the session, unmounting or losing a required conversation service releases the old reference. Retry acquires a fresh reference after an open failure.

</details>

-----

## Further Exploration

- [Renderer ownership](../../../.agents/notes/implemented/architecture/2026-12-12-embedded-agent-chat.md)
- [Web integration test](../../../apps/web/tests/embedded-agent-chat.e2e.ts)

## Model Experience

None, as this plugin only displays an existing session whose messages, drafts, permissions and execution stay with DSH.

#### KV Cache effect

Panel interactions add no tokens and leave model request prefixes unchanged.

## Known Limitations and Deferred Work

- Mount the panel in the DSH renderer’s React tree. A separate React root lacks the renderer’s context. Composer events propagate through the workspace’s React components.
- The workspace owns session selection, reopening and any restriction on simultaneous editors for the same session. Opening the full session only calls `uiWorkspace.openSession`.
- DSH `0.2.2-rc.5` requires `locale` in the host scopes of [Conversation](../../client/ui-conversation/src/client/apply.ts) and [Chat](../../client/ui-chat/src/client/apply.ts). Without those plugins the panel cannot display the official editor.

### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

No independent runtime invariant is exposed. Reference counts belong to the Session Controller and slot ownership belongs to the renderer.

</details>
