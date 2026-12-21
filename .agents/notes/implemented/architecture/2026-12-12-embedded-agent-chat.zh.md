# Agent Note: 嵌入式对话的渲染器所有权

Status: implemented

[English](2026-12-12-embedded-agent-chat.md) | 中文

## Problem

工作区可能需要在没有会话作用域子插槽的情况下嵌入编辑器。渲染器只授权特定注册者分派子插槽，而默认对话会跟随该会话的主界面标签。

## Decision

每次调用 [`apply`](../../../../packages/experimental/embedded-agent-chat/src/client.tsx) 时，`agentChatViewsFor` 将 `AgentChatView` 和 `FloatingAgentChatView` 绑定到本次安装的同一个 `store`。每个面板通过 `usePanelDependencies` 独立订阅一次。两种入口共享 `ChatPanel`，服务替换只更新快照，组件类型保持不变。

| 问题 | 职责与决策 | 对应实现 |
| --- | --- | --- |
| 谁决定标题栏操作？ | Level 1 按顺序渲染按钮、提示和独立错误提示。Level 2 指定操作、文案和可用性。没有处理函数的操作仍可查看提示。 | `panel/props.ts` 的 `AgentChatAction`、`panel/AgentChatView.tsx` 的 `PanelHeading` 和 `HeaderAction`、`floating/behavior.ts` 的 `useFloatingBehavior` |
| 点击哪里才算外部？ | 任一面板的 React 捕获阶段标记原生事件，包含 Portal。文档冒泡时只上报未标记的按下事件。业务方可用事件路径排除入口。 | `VisiblePanel` 的 `panelPresses` 和 `listenForOutsidePresses` 负责识别，浮窗的 `onOutsidePointerDown` 请求收起 |
| 缩放同时改变位置和尺寸时如何提交？ | 工作区提供唯一的 `rect`。手势从显示矩形开始，释放时一次上报目标和起点。取消、失去捕获或拒绝时丢弃预览。 | `panel/floating-layout.tsx` 的 `Grip`、`useFloatingLayout` 和临时 `preview`，`panel/layout.ts` 的 `PanelTransform`、`transformRect` |
| 容器缩小是否改变期望布局？ | 测量仅约束显示，`layoutRef` 提供可用空间及当前显示矩形。垂直移动保留受限的横向布局，反之亦然。 | `ResizeObserver` 更新 `containerSize`，`clampLength`、`placeRect` 和 `clampRect` 计算 `displayRect`，浮窗按轴合并变更 |
| 谁负责导航和重试？ | 入口只向浮窗传入本次安装的导航函数和翻译。导航失败按会话显示，成功清除。替换 `uiWorkspace` 仍使旧 Runtime 退役并释放引用。 | `client.tsx` 的 `registerConversation`、`useFloatingBehavior` 的 `navigate` 和 `failedNavigationId`、`conversation/session.ts` 的 `useChatSession` |
| 内置浮窗组合哪些行为？ | 工作区决定打开、切换和是否接受收起。浮窗请求收起、管理导航和已提交布局，存储键变化时重新加载布局，保留会话。 | `floating/behavior.ts` 的 `layout`，`floating/layout.ts` 的 `layoutStorageKey`、`initialRect`、`saveRect`，视图用 `resizeHandles` 解析手柄 |

[Client 插件](../../../../packages/experimental/embedded-agent-chat/README.zh.md)在 `shell.overlay` 注册桥接组件，声明会话子插槽，不绘制界面。桥接组件挂载期间，通过本次安装的 Runtime 提供 `SessionProvider` 和获得授权的 `renderSlot`。面板在工作区内绑定会话引用并渲染子插槽。子插槽通过官方对话工厂的局部 views 插槽选择「会话」。

## Alternatives considered

Portal 可以跨 React 根保留 shell 的渲染器上下文，但需要跟踪每个面板的目标 DOM 节点，且 React 事件会沿 shell 组件树传播。逐个包装工作区注册入口则需要业务插件参与渲染器接线。桥接组件让公共插件独立完成接线，工作区也能收到输入框事件。

## Consequences

工作区须位于 DSH 渲染器的 React 树内。桥接组件卸载或注册失效时，插件撤销渲染能力并释放会话引用。新的桥接组件挂载后，展开的面板自动重连并保留布局。可选的语言服务变化时，面板更新文案并保留编辑器。[生命周期测试](../../../../packages/experimental/embedded-agent-chat/tests/session.client.spec.tsx)覆盖代际替换和事件传播。[浏览器测试](../../../../apps/web/tests/embedded-agent-chat.e2e.ts)验证两个独立包在主界面切换到「轨迹」时的行为。

[受控交互测试](../../../../packages/experimental/embedded-agent-chat/tests/view.client.spec.tsx)覆盖混合窗口和 Portal、拒绝或中断手势、缩小后恢复和按轴持久化。[几何测试](../../../../packages/experimental/embedded-agent-chat/tests/layout.client.spec.ts)覆盖八个手柄、冲突约束和存储故障。
