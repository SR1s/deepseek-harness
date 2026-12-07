---
description: "在业务面板中以浮窗或底栏形式嵌入现有 DSH Session。"
kind: "package-bundle"
---

# @deepseek-ai/dsh-embedded-agent-chat

[English](README.md) | 中文

## 概述

在业务面板中嵌入 DSH 官方对话。面板选择 Session、提供标题，并通过组件 ref 打开、隐藏或发送消息。

## 目录

- [使用此包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延后工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

<a id="use-this-package"></a>
## 使用此包

在业务插件中调用 `install(ctx)` 安装 Runtime，或加载[可选 Web profile 补丁](cordis.patch.yml)，让消费插件注入 `embeddedAgentChatRuntime` 服务。将安装返回的句柄或注入的服务传给 `AgentChatProvider`。

```tsx
import { useRef } from 'react'
import {
  AgentChatProvider, AgentChatWindow, type AgentChatController,
} from '@deepseek-ai/dsh-embedded-agent-chat/client'

function TaskPanel({ runtime, sessionId }) {
  const assistant = useRef<AgentChatController>(null)
  return (
    <AgentChatProvider runtime={runtime}>
      <div style={{ position: 'relative', height: '100%' }}>
        <button onClick={() => assistant.current?.open()}>Open assistant</button>
        <AgentChatWindow ref={assistant} sessionId={sessionId} title="Task assistant" />
      </div>
    </AgentChatProvider>
  )
}
```

业务面板需要分配实际高度。将 `AgentChatDock` 放在纵向面板的底部。入口占据一行，对话向上展开并覆盖面板内容。通过业务语言包提供 `labels` 即可本地化外壳，为每个需要持久化的布局提供独立的 `persistenceKey`。传入 `null` 会清除所选 Session。卸载组件即可结束实例生命周期。

<a id="understand-the-implementation"></a>
## 理解实现

隐藏会卸载官方 Composer，并保留已打开的 Session 引用。Session 或 Runtime 代际变化会释放旧引用并取消尚未派发的发送。Runtime 在官方 shell 中注册渲染贡献，使用 DSH 的 Session Provider 和 Conversation 工厂，并通过 React portal 将编辑器挂载到业务面板。第一个可见的嵌入实例获得该 Session 的 Composer。主对话可见时优先使用 Composer。

<a id="further-exploration"></a>
## 进一步探索

- [Slot 与组件工厂](../../../docs/subsystems/slots.zh.md)
- [实验包](../README.zh.md)

<a id="model-experience"></a>
## 模型体验

无，因为该包通过常规 Session prompt 提交调用方提供的文本。

#### KV 缓存影响

与常规追加用户消息相同。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延后工作

- Session 选择和多个底栏的摆放由业务面板负责。
- 为同一 Session 提供独立编辑器的插件需要与嵌入实例协调展示时机。

<a id="dev-note"></a>
### 开发备注

Session 引用和 renderer 注册均由各自的所有者管理生命周期，因此包不提供运行时不变量入口。[兼容性冒烟测试](tests/compat-smoke.mjs)使用安装版 DSH 0.2.2-rc.5 CLI 和编译后的 Client 包。
