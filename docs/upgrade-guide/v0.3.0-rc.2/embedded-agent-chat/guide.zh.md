---
kind: upgrade-guide
description: "AgentChatView 要求传入受控矩形，内置窗口操作和布局存储迁至 FloatingAgentChatView。"
---

# 选择受控或内置浮窗模式的嵌入式会话面板

[English](guide.md) | 中文

## 变更

使用 `ctx.embeddedAgentChat.AgentChatView` 的工作区插件必须同时传入 `rect` 和 `open`。受控视图没有默认按钮、外部点击收起策略或浏览器存储。`FloatingAgentChatView` 接受原有的可见性、布局和存储选项。

## 迁移

1. 要保留原有行为，将服务取值和 JSX 中的 `AgentChatView` 改为 `FloatingAgentChatView`。将显式的 `AgentChatViewProps` 类型标注改为从 `@deepseek-ai/dsh-embedded-agent-chat/client` 引入的 `FloatingAgentChatViewProps`。保留原来的 `persistenceKey` 即可复用已保存的矩形。
2. 要自行管理布局，继续使用 `AgentChatView`。用父组件持有的 `rect` 替换 `initialPosition`、`initialSize` 和 `persistenceKey`，并处理 `onRectChange`。按需用 `actions` 和 `onOutsidePointerDown` 替换 `onOpenChange`。参见[示例](../../../../packages/experimental/embedded-agent-chat/README.zh.md#use-this-package)。
3. 对工作区运行类型检查。移动面板，收起后重新打开，确认已接受的位置和选中的会话均保留。
