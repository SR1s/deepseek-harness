---
description: "在工作区浮窗中显示已有 DSH 会话，复用官方会话视图和输入框，支持移动和缩放。"
kind: "package-bundle"
---

# @deepseek-ai/dsh-embedded-agent-chat

[English](README.md) | 中文

## 概述

在 Web 工作区中同时查看任务和对话。启用此可选组合包后，左侧栏的每个插件页面都会显示「会话」按钮。其他工作区也可以嵌入同一面板，自行选择会话。

## 目录

- [使用本包](#use-this-package)
- [实现原理](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与后续工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

在 DSH `0.3.0-rc.2` Web 配置中启用本组合包。[补丁](cordis.patch.yml)加载一个插件。从左侧栏打开任一插件页面，点击右下角的圆形「会话」按钮，再点击「输入消息」，即可展开面板并聚焦输入框。没有选中会话时，面板会提示选择会话。拖动标题可移动面板，拖动任一边缘或角可调整大小。双击标题可按小、中、大三档循环切换。点击面板外部会回到紧凑入口，再次点击外部仍保留入口。两种标题栏的最小化按钮都可返回圆形入口。在同一页面重新展开时，面板保留调整后的位置和大小。进入每个插件页面时，面板都默认收起，直接切换插件页面时也一样。回到会话页面后，面板和按钮一起消失。只有「打开完整会话」会跳转到会话页面。

在其他工作区嵌入面板时，TypeScript 调用方通过 `import type {} from '@deepseek-ai/dsh-embedded-agent-chat/client'` 引入服务声明。业务 Client 插件在 `inject` 中声明 `embeddedAgentChat`，在 `apply` 中从该服务取得所需的面板组件。将工作区挂载到 `main` 等 DSH 插槽下，即可直接渲染面板，无需转交渲染器属性。[示例调用方](../../../apps/web/tests/fixtures/plugins/fixture-embedded-chat/client.js)展示了如何挂载工作区。

需要上述三态交互时，在有明确尺寸和定位的容器中渲染 `<CodexAgentChatViewDock title={title} sessionId={sessionId} />`。这个三级组件让[入口和浮窗](src/client/dock.tsx)共用显示矩形的右下角。可传入 `persistenceKey` 跨挂载保存布局。

工作区自行控制布局时，使用 [`AgentChatView`](src/client/panel/props.ts)。传入必填的 `open` 和 `rect`。按下指针或方向键后，面板先预览调整效果。释放时若矩形有变化，`onRectChange(next, start)` 收到一次目标矩形和手势起始时的显示矩形。回传新值即接受，保留原值即拒绝。取消操作或仅改变容器尺寸不会触发请求。可从 `layoutRef.current` 读取当前 `containerSize` 和含预览的 `displayRect`，默认收起后该值为 `null`。双击标题时，可选的 `onTitleDoubleClick` 回调会收到相同的布局信息。标题栏按钮单独处理点击。

标题栏默认没有操作按钮。通过 `actions` 提供按钮的稳定 ID、图标组件、已翻译的标签和点击回调。传入 `onClick: undefined` 可禁用按钮并保留提示。用 `alert` 展示操作错误。`onOutsidePointerDown` 收到原生事件，工作区可按 `event.composedPath()` 排除自己的入口，再决定是否收起。

```tsx ignore-check
const { AgentChatView } = ctx.embeddedAgentChat

function ControlledChat({ sessionId }: { sessionId: string }) {
  const [rect, setRect] = useState({ x: 24, y: 24, width: 560, height: 600 })
  return <AgentChatView open rect={rect} onRectChange={setRect} title="Task" sessionId={sessionId} draggable />
}
```

如需内置的浮窗操作和布局存储，使用 [`FloatingAgentChatView`](src/client/floating.tsx)。工作区控制展开、收起和重新打开。

```tsx ignore-check
const { FloatingAgentChatView } = ctx.embeddedAgentChat

function TaskWorkspace({ sessionId }: { sessionId: string | null }) {
  const [open, setOpen] = useState(false)
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <button onClick={() => setOpen(true)}>Chat</button>
      <FloatingAgentChatView
        open={open}
        onOpenChange={setOpen}
        sessionId={sessionId}
        title="Task assistant"
        initialPosition={{ x: 24, y: 24 }}
        sizePresets
        persistenceKey="tasks.chat"
        draggable
        resizable={['top', 'left', 'top-left']}
      />
    </div>
  )
}
```

点击标题栏的收起按钮会调用 `onOpenChange(false, 'collapse-button')`。在所有会话面板外按下指针时，面板会调用 `onOpenChange(false, 'outside-pointer')`，点击目标仍可正常处理点击。工作区可以直接传入 `setOpen` 接受两种请求，也可以根据第二个参数区分来源。在面板或其 React Portal 内按下指针时，所有面板都保持展开，即使拖动或选取文本时指针移到了面板外。焦点在输入框内时，连续按两次 Esc 可通过官方快捷键中断符合条件的运行中回合，面板保持展开。

父容器须有明确尺寸。`FloatingAgentChatView` 默认固定在 (0, 0)，宽 560、高 600。面板使用二级标题，屏幕阅读器也会用该标题识别面板。可启用标题拖动，设置 `resizable` 为 true 开放全部八个方位，或指定允许的方位。聚焦可拖动的标题或缩放手柄后，用方向键调整。约束冲突时，父容器和 `maxSize` 限制 `minSize`。

设置 `sizePresets` 可启用插件页面使用的[标题双击行为](src/client/behaviors/size-presets.ts)。优先恢复已保存的布局，其次采用 `initialSize`，两者都没有时在首次测得有效尺寸后使用中档。小、中、大三档分别取当前父容器高度的 64%、80% 和 100%。宽度按 14:15 的宽高比推导，宽度受限时保留高度。每次双击切换到比当前显示高度更高的下一档，达到最大档后回到小档，自动跳过约束后尺寸相同的档位。空间允许时，面板右下角保持原位。切换尺寸会保留编辑器、草稿和运行中的回合。

启用拖动、缩放或预设尺寸的 `FloatingAgentChatView` 仅在提供 `persistenceKey` 时使用浏览器 `localStorage`，键为 `dsh.embedded-agent-chat.<persistenceKey>`，仅保存坐标和宽高。省略该属性即停止读写，删除对应存储项可清除布局。浏览器取消拖动或缩放时，面板恢复到操作前的位置和尺寸，不写入存储。没有有效布局时使用初始属性。每套布局使用独立的键。存储失败时面板仍可在内存中使用。切换会话保留布局，更换 React key 则重新初始化实例。

-----

<a id="understand-the-implementation"></a>
## 实现原理

<details>
<summary>实现细节——点击展开</summary>

DSH 扫描 [Host 声明](src/index.ts)，并从 [Client 导出文件](src/client/index.ts)构建浏览器插件。两者分别转接到 [host.ts](src/host.ts) 和 [client.tsx](src/client.tsx)。当前 Host 无需提供服务。[依赖方向测试](tests/boundaries.host.spec.ts)禁止两端互相引用，也禁止内部模块引用入口。只有两端都使用的契约才放在 `shared/`。

[Client 入口](src/client.tsx)为每次安装绑定三个稳定的组件。[`FloatingAgentChatView`](src/client/floating.tsx) 组合行为后直接渲染 [`AgentChatView`](src/client/panel/AgentChatView.tsx)。`AgentChatView` 订阅当前安装实例的 Runtime 和翻译，持有会话引用，默认仅在展开时挂载 `AgentChatViewInternal`。空白 ID 清除选择，其他 ID 原样使用。[会话内容](src/client/conversation/SessionContent.tsx)显示连接状态、处理重试并渲染官方编辑器。渲染器或必要服务失效时，面板显示错误，服务恢复后自动重连。

[手势处理](src/client/panel/panel-layout.tsx)从显示矩形开始，按[几何约束](src/client/panel/layout.ts)限制预览。[布局行为](src/client/behaviors/layout.ts)接收并保存用户提交的调整。临时缩小容器只影响显示。[标题栏操作](src/client/behaviors/actions.ts)通过当前安装实例提供的 `openSession` 跳转，失败后可在原面板重试。

[`injectSlots`](src/client/inject-slots.ts) 在 `conversation.chat.flow` 和 `shell.overlay` 都已声明时注册 [`RendererBridge`](src/client/conversation/Conversation.tsx)。该组件不绘制界面，只通过插件的 [Runtime](src/client/runtime.ts) 提供 `SessionProvider` 和绑定到本次注册的 `renderSlot`，直到组件卸载或注册失效。面板绑定会话引用后就地渲染私有会话插槽。该插槽调用官方 `conversation.content` 工厂，显式选择「会话」。

[PluginsChat](src/client/plugins-chat/index.ts) 单独注册到 `shell.overlay`。它将 `layout.panelInfo` 返回的当前主面板 ID 与 `sidebar.panellist` 注册的入口 ID 匹配，通过 `useSessions` 跟随 `mainView` 持有的会话。收起左侧栏不改变当前选择。每个页面挂载一个 `CodexAgentChatViewDock`，由它管理三态并控制 `FloatingAgentChatView` 的 `open` 属性。面板初始位于右下角，移动和缩放范围受可用视口限制。离开当前页面后，布局重置。

面板所在的 Cordis 作用域缺少 `locale` 时，面板使用[内置中文文案](src/client/locales.ts)。接入、切换或移除该服务只更新文案，保留会话引用和已挂载的输入框。

面板通过同一个引用请求 `conversation`，由 DSH 将所选会话的历史投影到 Chat。首次展开时，面板会等首轮会话列表加载完成，再自动[获取当前所选会话的引用](src/client/conversation/session.ts)。如果会话不存在，面板会提示重试。收起会保留已就绪的引用。默认卸载输入框。Dock 传入 `renderClosed`，使面板在隐藏时保留编辑器和草稿，并在同一布局中显示入口。就绪前收起则取消未完成的引用。切换会话、卸载或必要的对话服务失效都会释放旧引用。打开失败后可点击重试，重新获取引用。

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [视图、行为和渲染器的职责划分](../../../.agents/notes/implemented/architecture/2026-12-12-embedded-agent-chat.zh.md)
- [Web 集成测试](../../../apps/web/tests/embedded-agent-chat.e2e.ts)

<a id="model-experience"></a>
## 模型体验

无。本插件仅展示已有会话。消息、草稿、权限和执行均由 DSH 管理。

#### KV 缓存影响

面板交互不增加 token，也不改变模型请求前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与后续工作

- 面板须挂载在 DSH 渲染器的 React 树内。独立 React 根缺少渲染器上下文。输入框事件会沿工作区的 React 组件树传播。
- 工作区负责选择会话、提供重新展开入口，并自行决定是否限制同一会话同时打开多个编辑器。「打开完整会话」仅调用 `uiWorkspace.openSession`。
- DSH `0.3.0-rc.2` 的 [Conversation](../../client/ui-conversation/src/client/apply.ts) 和 [Chat](../../client/ui-chat/src/client/apply.ts) 需要宿主在各自的作用域提供 `locale`。这两个官方插件未能启动时，面板无法显示官方输入框。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作背景——点击展开</summary>

本包没有独立的运行时不变量。引用计数归会话控制器，插槽所有权归渲染器。

</details>
