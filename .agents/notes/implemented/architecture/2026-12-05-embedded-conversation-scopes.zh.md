# Agent Note: 嵌入式对话的会话作用域

Status: implemented

[English](2026-12-05-embedded-conversation-scopes.md) | 中文

## 问题

业务视图拥有会话 ID 和 React 容器。Conversation Factory 依赖 renderer 管理的会话作用域，官方 Composer 为每个活跃 Client 会话使用一个编辑器。

## 决策

[Embedded Agent Chat](../../../../packages/experimental/embedded-agent-chat/README.zh.md) 为每次 Cordis 安装在自己的 `shell.overlay` 注册中声明私有会话子插槽。Renderer 授权子插槽使用官方会话作用域。Portal 将对话放入业务容器。多个 Runtime 作用域即使共享外壳插槽注册表，也各自拥有注册。嵌入视图根据实际 Client 会话绑定协调编辑器归属，多个作用域指向同一会话时共享该绑定。

## 考虑过的替代方案

**使用业务面板的 renderer 函数。** 授权会依赖该面板的注册，面板注册之外的 React 视图无法嵌入对话。

**组装第二个 renderer 根。** 第二个根需要另行管理作用域和 Provider 树。现有外壳注册在同一棵 React 树中提供所需能力。

## 后果

Composer 和会话引用的所有权具有不同生命周期。打开完整对话时先卸载嵌入式编辑器。工作区导航先取得自己的引用，嵌入式引用随后释放，使草稿留在原有会话绑定中。
