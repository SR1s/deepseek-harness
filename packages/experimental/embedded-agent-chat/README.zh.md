---
description: "在业务界面中嵌入已有 DSH Session 的对话。"
kind: "package-reference"
---

# @deepseek-ai/dsh-embedded-agent-chat

[English](README.md) | 中文

## 概述

在有定位的业务面板内显示 DSH 官方对话。Window 可在面板内自由浮动。Dock 在底部提供入口，点击后向上展开。业务选择 Session，并通过 ref 控制各自的 Window 或 Dock。

## 目录

- [使用本包](#use-this-package)
- [了解实现](#understand-the-implementation)
- [扩展阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制和延期事项](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

在 Client 插件的 `apply(ctx)` 中调用 `install(ctx)`，将返回值传给 `AgentChatRuntimeProvider`。通过 Loader 安装时，在 profile 中添加 `@deepseek-ai/dsh-embedded-agent-chat`，然后在业务插件注入 `embeddedAgentChatRuntime`，将该值传给同一个 Provider。由业务包构建 React 导入及视图样式。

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

给业务面板设置定位及可用尺寸。没有选中 Session 时传入 `null`。`hide()` 卸载编辑器并保留引用。卸载 React 组件时释放引用。传入 `persistenceKey` 可保存布局。业务已保存布局时，继续使用原有 key。

`send({ text, delivery, signal })` 打开视图并使用调用时的 `sessionId`。默认投递方式为 `queue`。Props 换绑、组件卸载、Runtime 代际失效或信号取消时，调用会结束尚未派发的等待。已派发的调用会返回 Host 回执，隐藏或卸载后也能取得回执。接受回执表示 Host 已接收消息。结果不明确时由业务决定如何处理。

-----

<a id="understand-the-implementation"></a>
## 了解实现

<details>
<summary>展开维护细节</summary>

Cordis 拥有每一代 Runtime，并在 `shell.overlay` 下注册 Session 作用域的子位置。官方 renderer 提供 `SessionProvider`，子位置渲染 `conversation.content`。React Portal 将结果放到业务视图，保留 renderer 树的上下文。每个视图拥有一个 Session 引用，并按展开顺序取得可见 Composer 的使用权。DSH 主视图或侧栏对话持有该 Session 时，官方视图优先使用 Composer。

</details>

-----

<a id="further-exploration"></a>
## 扩展阅读

- [Web Client Slots](../../../docs/subsystems/slots.zh.md)
- [Session 引用](../../api/session-controller/README.zh.md#client-references)

-----

<a id="model-experience"></a>
## 模型体验

### Controller 提示词

#### 模型看到什么

选中的 Session 收到 `send({ text })` 传入的普通用户文本消息。Host 负责提示词接收和模型选择。

#### Token 影响

每条已提交消息产生普通用户文本的 Token。视图操作不添加提示词。

#### KV 缓存影响

Host 按选中 Session 的普通提示词处理缓存复用。打开、隐藏和调整视图尺寸维持原有模型上下文。

## 已知限制和延期事项

<a id="known-limitations-and-deferred-work"></a>

- Session 的 Composer 已占用时，其他可见视图显示当前状态，并保留打开完整对话的操作。

-----

<a id="dev-note"></a>
### 开发备注

<details>
<summary>展开维护细节</summary>

本包没有单独的 Host invariant。Session Controller 提供引用和提示词接收的观察点。Client 测试和发布版 Web profile 验证 renderer 注册与 Composer 交接。

构建后，用发布版 DSH `0.2.2-rc.5` 执行 `node packages/experimental/embedded-agent-chat/tests/compat-smoke.mjs /path/to/dsh`。添加 `--manual` 可单独验证主动安装。使用系统 Chromium 时设置 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`。

</details>
