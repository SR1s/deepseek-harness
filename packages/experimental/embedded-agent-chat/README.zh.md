---
description: "在可移动浮窗或底部停靠入口中嵌入业务选定的 DSH 会话。"
kind: "package-reference"
---

# @deepseek-ai/dsh-embedded-agent-chat

[English](README.md) | 中文

## 概述

在业务视图中嵌入选定会话的官方对话界面。浮窗默认隐藏，支持移动和八向缩放。停靠窗先在业务布局中显示入口，打开后从入口向上展开。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延后工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

<a id="use-this-package"></a>
## 使用本包

通过 `@deepseek-ai/dsh-embedded-agent-chat/client/react` 导入 `install(ctx)`，在 DSH Client 插件的 `apply(ctx)` 中安装 Runtime。Web profile 也可把本包作为 Client 插件加载，业务插件注入 `embeddedAgentChat` 后从 `ctx.embeddedAgentChat` 取得 Runtime。将 Runtime 传给业务 React 树中的 `AgentChatProvider`。

渲染 `<AgentChatWindow ref={controller} sessionId={sessionId} title="任务助手" />`，或使用相同 props 渲染 `AgentChatDock`。用 `useRef<AgentChatController>(null)` 创建 ref。更新 `sessionId` 即可换绑，传入 `null` 清除所选会话。浮窗直接放在有实际宽高且已定位的容器中。停靠窗放在有尺寸的业务布局底部，例如纵向 flex 容器的最后一项。

通过 `controller.current?.open()` 或 `hide()` 切换展示。业务关闭实例时卸载组件。用 `send({ text, delivery, signal })` 展开并提交普通文本。接受回执表示 Host 已接受。换绑、卸载和 Runtime 失效会取消仍在等待的调用，已派发的调用返回 Host 回执。`initialSize` 指定初始尺寸，`persistenceKey` 可指定保存布局的 localStorage 键。

<a id="understand-the-implementation"></a>
## 理解实现

[Runtime](src/client/runtime/install.ts) 在每个有效 Cordis 服务代际中注册有权限的外壳覆盖层。它使用官方 `SessionProvider` 建立会话作用域，并通过 React Portal 将 `conversation.content` Factory 放进业务视图。每次挂载独立拥有一个[会话引用](src/client/view/session.ts)。隐藏后继续持有引用，卸载其中的 Composer。多个嵌入视图同时展示同一会话时，先请求的视图持有编辑器，直到它退出。可见的主对话优先。

本包省略 `./invariant`。Cordis 服务代际拥有注册，其取消信号统一使相关会话目标失效。[Client 测试](tests/chat.client.spec.tsx)覆盖生命周期及引用释放。

<a id="further-exploration"></a>
## 延伸阅读

- [Slots](../../../docs/subsystems/slots.zh.md)说明注册、授权与会话作用域。
- [对话界面](../../client/ui-conversation/README.zh.md)提供 Conversation Factory 和 Composer。

<a id="model-experience"></a>
## 模型体验

间接影响来自会话的普通文本提交，提示词由调用方提供。

#### KV Cache 影响

无。本包不修改模型请求。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延后工作

- **第三方 Composer 宿主。** 若业务组合通过其他插件挂载官方 Composer，各可编辑实例必须使用不同的会话 ID。

<a id="dev-note"></a>
### 开发备注

兼容性 smoke test 针对 DSH 0.2.2-rc.5。可通过 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指定系统 Chromium。构建 Client bundle 并准备 Chromium 后，运行 `node packages/experimental/embedded-agent-chat/tests/compat-smoke.mjs /path/to/dsh`。
