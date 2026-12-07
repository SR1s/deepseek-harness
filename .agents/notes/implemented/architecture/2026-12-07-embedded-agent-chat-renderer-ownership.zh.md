# Agent Note：Embedded Agent Chat 使用官方 renderer

状态：已实现

[English](2026-12-07-embedded-agent-chat-renderer-ownership.md) | 中文

## 问题

业务面板需要为所选 Session 展示官方对话。Renderer 通过注册位置提供 Session Provider 和组件工厂渲染函数。如果借用面板的标准属性，每个业务调用方都要负责渲染接线，嵌入组件也会依赖调用方的注册。

## 决策

[Runtime](../../../../packages/experimental/embedded-agent-chat/src/client/runtime.tsx) 向 `shell.overlay` 注册贡献，通过具有 Session 作用域的子 Slot 渲染官方对话。Portal 将 renderer 拥有的子树投射到业务面板，同时保留原有 React 上下文。Cordis 拥有注册资源。依赖变化会使当前代际失效，并在使用新代际之前释放组件的引用。

嵌入组件管理展示和 Session 引用。发送在派发前绑定到该所有者，派发后返回 Host 回执。Composer、草稿和本地提交回显由 DSH 管理。主对话的可见性以及嵌入入口的顺序决定哪个嵌入编辑器可以挂载。

## 考虑过的方案

通过业务面板传递 renderer 标准属性会使嵌入组件依赖面板的注册。创建独立 React 根则需要重新建立应用的 renderer 上下文。

## 后果

依赖代际可能在面板仍挂载时结束。面板保留展示意图，renderer 恢复后可重新获取所选 Session。

## 测试

[兼容性冒烟测试](../../../../packages/experimental/embedded-agent-chat/tests/compat-smoke.mjs) 启动安装版 DSH Web profile，验证真实 Composer 和草稿交接。[生命周期测试](../../../../packages/experimental/embedded-agent-chat/tests/session.client.spec.tsx) 通过控制就绪和回执时机验证所有权边界。
