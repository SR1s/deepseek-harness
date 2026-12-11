---
description: "在 React 业务工作区中嵌入已有 DSH 会话的官方对话与编辑器。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-embedded-agent-chat

[English](README.md) | 中文

<a id="summary"></a>
## 概述

`AgentChatView` 嵌入指定会话的官方消息列表和 Composer。业务工作区控制标题、会话选择与显隐。组件管理会话引用、面板布局及可选的布局持久化。

<a id="table-of-contents"></a>
## 目录

- [使用此包](#use-this-package)
- [实现方式](#understand-the-implementation)
- [模型体验](#model-experience)
- [已知限制与后续工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用此包

在 DSH `0.2.2-rc.5` 的 Web Profile 中启用 `embedded-agent-chat` 条目。将以下配置加入 Profile 的 `cordis.patch.yml`。

```yaml
- id: embedded-agent-chat
  disabled: false
```

在业务 Client 插件中声明 Cordis 依赖 `embeddedAgentChat`，并在 `dsh.client.external` 中列出 `@deepseek-ai/dsh-client-ui-embedded-agent-chat/client`。在业务 UI 树的入口将注册阶段取得的 `ctx.embeddedAgentChat` 句柄交给 `AgentChatProvider`。Provider 将句柄传给子组件。业务组件从同一个 Client 入口导入 `AgentChatView`。

```tsx
<AgentChatProvider runtime={runtime}>
  <div style={{ position: 'relative', width: 800, height: 680 }}>
    <AgentChatView
      open={open}
      onOpenChange={setOpen}
      sessionId={sessionId}
      title="Task assistant"
      persistenceKey="my-plugin.task-chat"
      initialPosition={{ x: 24, y: 24 }}
      initialSize={{ width: 560, height: 600 }}
      draggable
      resizable={['top', 'left', 'top-left']}
    />
  </div>
</AgentChatProvider>
```

面板默认位于 `(24, 24)`，尺寸为 `560 × 600` CSS 像素。位置和尺寸受已定位父容器的可用空间约束。父容器比配置的最小尺寸更小时，以父容器的尺寸为准。启用拖动或缩放并提供 `persistenceKey` 后，面板恢复已保存的布局，并在每次交互完成后保存。键盘焦点位于标题区域或启用的缩放手柄时，可以使用方向键操作。按住 Shift 可逐像素调整。

点击收起调用 `onOpenChange(false)`。展开入口由业务工作区渲染。会话已就绪时，收起会卸载 Composer，引用保留至会话选择变化、Runtime 换代或组件卸载。连接过程中收起会取消待就绪的引用。

<a id="understand-the-implementation"></a>
## 实现方式

Client 插件在 `shell.overlay` 下注册渲染出口。出口在 renderer 的 `SessionProvider` 中渲染官方 `conversation.content` Factory，再通过 React Portal 将该子树放入面板。`views` 局部组件显式选择 `view: 'chat'`。当主界面将同一会话切换到「轨迹」时，浮窗继续显示「会话」。

Runtime 可用性取决于 Cordis 服务和已注册的会话视图。换代时会清理上一代的渲染出口和会话引用。展开的面板会通过新一代 Runtime 重新获取会话。包内生命周期测试和 DSH Web smoke test 覆盖会话获取、就绪及 renderer 注册行为。

<a id="model-experience"></a>
## 模型体验

<a id="embedded-conversation"></a>
### 嵌入式对话

<a id="what-the-model-sees"></a>
#### 模型看到的内容

DSH 将提交的消息记录为所选会话的 `user/message`，并沿正常的模型输入路径发送。

<a id="token-effect"></a>
#### Token 影响

面板为模型请求增加零个 Token。

<a id="kv-cache-effect"></a>
#### KV Cache 影响

展开、移动和收起面板时，请求前缀保持原样。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与后续工作

- 同一会话的多处展示由业务工作区协调。各视图使用 DSH 管理的草稿及会话状态。
- renderer 出口和会话引用归同一 Runtime 代际管理，由生命周期测试和真实组装测试验证。

<a id="dev-note"></a>
## 开发备注

[包内测试](tests/)覆盖会话引用的所有权和面板布局。[DSH Web smoke test](../../../apps/web/tests/embedded-agent-chat.e2e.ts)验证构建后的插件和官方 Conversation renderer。
