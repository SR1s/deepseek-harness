---
description: "以可拖动浮窗或底栏锚定 Dock 形式在业务视图内嵌入已有 DSH 会话对话，并复用官方 Conversation 渲染器。"
kind: "package-bundle"
---

# @deepseek-ai/dsh-embedded-agent-chat

[English](README.md) | 中文

## 概述

通过 `AgentChatWindow` 和 `AgentChatDock` 在任意业务视图内嵌入已有的 DeepSeek Harness 会话，并由 Cordis 驱动的 Runtime（`apply(ctx)` 或 `install(ctx)`）与 `AgentChatProvider` 提供能力。调用方仅通过 `sessionId` 属性绑定目标会话，并通过 `AgentChatController` ref 控制显隐与程序化发送，无需转交 MainPanel 渲染属性、无需新建第二个 React 根，也不复制官方 Composer。默认 profile 不安装此插件。

## 目录

- [使用本包](#use-this-package)
- [了解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与后续工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

通过 DSH 客户端插件入口（`apply(ctx)`）安装 Runtime，或在客户端插件内主动调用 `install(ctx)`，再将返回的 `AgentChatRuntime` 句柄传入 `AgentChatProvider`：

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

`AgentChatDock` 采用相同的 `sessionId` 绑定与 `AgentChatController` 契约（`open`、`hide`、`send`），提供常驻底栏入口与向上展开的锚定面板。每个已挂载的 Window 或 Dock 独立拥有各自的会话引用。挂载时不提前获取引用，直到调用 `open()` 或 `send()`；`hide()` 卸载官方编辑器并保留会话引用，不撤回已提交的 Host 任务；卸载组件时释放引用并取消未提交的等待。

-----

<a id="understand-the-implementation"></a>
## 了解实现

<details>
<summary>实现细节——点击展开</summary>

[`src/index.ts`](src/index.ts) 是无副作用的 Host 发现入口。[`src/client/runtime/runtime.ts`](src/client/runtime/runtime.ts) 负责 `install(ctx)` 与 `apply(ctx)`、Cordis 依赖注入（`sessions`、`slots`、`uiSession`、`uiWorkspace`）、作用域隔离与代际清理。每个活跃代际在 [`src/client/runtime/portals.tsx`](src/client/runtime/portals.tsx) 中注册一个 `shell.overlay` 条目及其 `embeddedAgentChat.conversation` 会话级子插槽，通过 React portal 将官方 `conversation.content` 工厂投影到可见 Window 或 Dock 容器内，并保证同一会话同时最多挂载一个可编辑 Composer。[`src/client/core/chat-session.ts`](src/client/core/chat-session.ts) 拥有单实例展示意图、会话引用保留、取消代际以及官方 `beginSubmission`/`prompt` 提交管线。[`src/client/core/layout-math.ts`](src/client/core/layout-math.ts) 与 [`src/client/core/pointer-gesture.ts`](src/client/core/pointer-gesture.ts) 在 JSX 之外实现容器边界约束、指针与键盘拖拽缩放以及容错的 `localStorage` 持久化。

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [实验性包目录](../README.zh.md)——发布与隔离策略。
- [Conversation UI](../../client/ui-conversation/README.zh.md)——嵌入视图内部渲染的 `conversation.content` 工厂。
- [UI Renderer](../../client/ui-renderer/README.zh.md)——官方 Slot 注册与 `SessionProvider` 作用域绑定。

-----

<a id="model-experience"></a>
## 模型体验

无。Embedded Agent Chat 仅在业务视图内承载已有 DSH 会话对话，不添加工具、提示词或模型可见上下文。

#### KV Cache 影响

无；本包不修改模型请求。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

- **同会话单可编辑 Composer**——官方 Lexical Composer 为每个会话绑定唯一编辑器根，因此为同一会话打开第二个可见表面时会显示占用提示，直至第一个表面隐藏或切离。
- **不内置多标签管理器**——组合多个并发会话的调用方自行绘制标签栏，并通过 `sessionId` 属性绑定各已挂载的 Window 或 Dock。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

无。

</details>
