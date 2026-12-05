# Agent Note: 嵌入式对话的 renderer 所有权

Status: implemented

[English](2026-12-04-embedded-agent-chat-renderer.md) | 中文

## 问题

业务视图需要嵌入已有会话的对话界面，并独立于主会话面板的注册。Renderer 将会话作用域和组件工厂调用绑定到已注册的组件。官方 Composer 为每个会话绑定一个 Lexical 编辑器根节点。

## 决策

[Embedded Agent Chat](../../../../packages/experimental/embedded-agent-chat/README.zh.md) 通过 Cordis 管理 `shell.overlay` 中的注册。声明的会话子插槽提供官方作用域，React Portal 将对话放进业务组件。Runtime 按请求顺序决定哪个嵌入实例显示 Composer。每个业务组件负责自己的会话引用和等待中的发送。

## 考虑过的替代方案

**转交主面板的 renderer 回调。** 主面板外的调用方无法取得主面板的注册，绑定主面板回调也会使无关的面板切换终止嵌入的编辑器。

**创建新的 React 根。** 第二个根需要重新组装 renderer 和作用域 Provider。应用现有的渲染树已经提供这两项能力。

## 后果

嵌入包使用已安装的 renderer 和兼容的会话作用域。隐藏视图会交出 Composer，由仍保留引用的会话保存草稿。发布版 smoke test 在官方 DSH 0.2.2-rc.5 CLI 启动的 Web profile 中验证这项行为。
