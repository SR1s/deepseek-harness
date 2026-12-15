# Agent Note: 嵌入式对话的渲染器所有权

Status: implemented

[English](2026-12-12-embedded-agent-chat.md) | 中文

## Problem

工作区可能需要在没有会话作用域子插槽的情况下嵌入编辑器。渲染器只授权特定注册者分派子插槽，而默认对话会跟随该会话的主界面标签。

## Decision

每次调用 `apply` 时，插件都创建一个 `AgentChatView`，通过闭包持有本次安装的 `store`。工作区从 `ctx.embeddedAgentChat` 取得该组件。每个面板独立订阅快照。替换 `runtime` 时，快照更新，组件类型保持不变。

[Client 插件](../../../../packages/experimental/embedded-agent-chat/README.zh.md)在 `shell.overlay` 注册桥接组件，声明会话子插槽，不绘制界面。桥接组件挂载期间，通过本次安装的 Runtime 提供 `SessionProvider` 和获得授权的 `renderSlot`。面板在工作区内绑定会话引用并渲染子插槽。子插槽通过官方对话工厂的局部 views 插槽选择「会话」。

## Alternatives considered

Portal 可以跨 React 根保留 shell 的渲染器上下文，但需要跟踪每个面板的目标 DOM 节点，且 React 事件会沿 shell 组件树传播。逐个包装工作区注册入口则需要业务插件参与渲染器接线。桥接组件让公共插件独立完成接线，工作区也能收到输入框事件。

## Consequences

工作区须位于 DSH 渲染器的 React 树内。桥接组件卸载或注册失效时，插件撤销渲染能力并释放会话引用。新的桥接组件挂载后，展开的面板自动重连并保留布局。可选的语言服务变化时，面板更新文案并保留编辑器。[生命周期测试](../../../../packages/experimental/embedded-agent-chat/tests/session.client.spec.tsx)覆盖代际替换和事件传播。[浏览器测试](../../../../apps/web/tests/embedded-agent-chat.e2e.ts)验证两个独立包在主界面切换到「轨迹」时的行为。
