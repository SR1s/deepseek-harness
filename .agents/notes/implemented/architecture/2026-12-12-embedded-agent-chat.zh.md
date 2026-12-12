# Agent Note: 嵌入式对话的渲染器所有权

Status: implemented

[English](2026-12-12-embedded-agent-chat.md) | 中文

## Problem

工作区可能需要在没有会话作用域子插槽的情况下嵌入编辑器。渲染器只授权特定注册者分派子插槽，而默认对话会跟随该会话的主界面标签。

## Decision

[公共 Client 插件](../../../../packages/experimental/embedded-agent-chat/README.zh.md)通过同一 Cordis 实例提供 Provider 和视图。附加的 shell 浮层声明会话子插槽，用 Portal 将内容投放至视图。子插槽通过官方对话工厂的局部 views 插槽选择「会话」。

## Alternatives considered

转交工作区注册时获得的渲染函数，会要求每个工作区声明适当的子插槽。独立的 React 根会丢失渲染器作用域。模块级共享运行时会混淆不同安装实例，也无法跟踪 Cordis 替换。

## Consequences

对话服务替换时旧 Portal 和引用一起撤销，面板保留布局。面板可选的 `locale` 服务只更新文案。两个私有插槽注册项都从面板读取文案，渲染器无需绑定国际化命名空间即可挂载它们。插件需要 shell 浮层与官方会话视图。[浏览器测试](../../../../apps/web/tests/embedded-agent-chat.e2e.ts)验证两个独立包在主界面切换到「轨迹」时的行为。
