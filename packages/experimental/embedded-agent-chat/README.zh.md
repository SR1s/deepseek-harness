---
description: "在浮窗或底部停靠栏中嵌入已有的 DSH 会话。"
kind: "package-bundle"
---

# @deepseek-ai/dsh-embedded-agent-chat

[English](README.md) | 中文

## 概述

Embedded Agent Chat 为业务已选定的会话提供可移动的浮窗和底部停靠栏，两者均渲染 DSH 官方 Conversation 和 Composer。这个可选 Bundle 适用于 Web 客户端。

## 目录

- [使用本包](#use-this-package)
- [了解实现](#understand-the-implementation)
- [兼容性检查](#compatibility-check)
- [模型体验](#model-experience)
- [已知限制和延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

<a id="use-this-package"></a>
## 使用本包

将 [Bundle](cordis.patch.yml) 安装到 Web profile，在消费方的 Client 插件中声明 Cordis 依赖 `embeddedAgentChatRuntime`，再将服务交给 `AgentChatProvider`。也可以在 Client 插件的 `apply(ctx)` 中调用 `install(ctx)`，然后把返回值交给 Provider。DSH Client 插件按浏览器构建工具的常规配置共享宿主提供的 React。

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

从 `ctx.sessions` 选择 ID。传入 `null` 时组件显示选择会话提示。将接收相同 props 和 ref 的 `AgentChatDock` 放在有尺寸的容器底部，组件默认收起并保留入口。可通过 `labels` 传入业务界面的本地化文案。保存几何布局时，每个实例使用独立的 `persistenceKey`。有效的已保存布局优先于 `initialSize`，最终受当前容器约束。

调用 `send({ text, delivery?, signal? })` 会展开会话并提交纯文本，结果表示 Host 的接收状态。等待期间取消、换绑、卸载或 Runtime 失效会终止尚未提交的发送。已提交的调用返回实际接收结果。超时或传输失败时不会自动重发。

<a id="understand-the-implementation"></a>
## 了解实现

<details>
<summary>实现细节</summary>

Runtime 通过 Cordis 管理 `shell.overlay` 下的注册。注册入口从 renderer 取得 `SessionProvider`，并在同一棵 React 树中将 `conversation.content` 渲染到已提交的目标节点。同一会话只有一个可编辑实例。第二个浮窗或停靠栏显示状态提示，直到第一个交出编辑器。隐藏会卸载编辑器并保留会话引用和草稿。会话 ID 变化或组件卸载时释放引用。

`client/runtime/` 负责安装、React Provider 和官方 renderer 接入。`client/chat/` 负责各个浮窗和停靠栏实例，包括实例的会话引用、待发送请求和布局。

</details>

<a id="compatibility-check"></a>
## 兼容性检查

从仓库根目录运行 `node packages/experimental/embedded-agent-chat/tests/compat-smoke.mjs /absolute/path/to/dsh` 验证发布版。脚本检查 0.2.2-rc.5 版本，并使用隔离的 Web profile 和 Chromium。

<a id="model-experience"></a>
## 模型体验

### 程序化用户消息

#### 模型看到的内容

`send` 通过官方 Composer 使用的 Session prompt 方法提交普通用户文本。Host 通过现有的会话日志记录已接受的输入。

#### Token 影响

调用方提供完整的用户文本。本包不添加工具或辅助文本。

#### KV Cache 影响

已接受的文本进入普通会话历史，本包不添加请求前缀。

## 已知限制和延期工作

<a id="known-limitations-and-deferred-work"></a>

- 当主会话界面或保留引用的侧栏对话占用同一会话时，嵌入组件在对方释放编辑器后提供 Composer。恢复的布局受所在工作区容器约束。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护工作记录</summary>

无。

</details>
