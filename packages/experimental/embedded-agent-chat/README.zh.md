---
description: "在工作区浮窗中显示已有 DSH 会话，复用官方会话视图和输入框，支持移动和缩放。"
kind: "package-bundle"
---

# @deepseek-ai/dsh-embedded-agent-chat

[English](README.md) | 中文

## 概述

在 Web 工作区中同时查看任务和对话。业务插件选择已有会话，控制面板何时展开。即使主界面切换到「轨迹」，面板仍显示「会话」。此可选组合包不会在默认配置中增加入口。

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

在 DSH `0.3.0-rc.2` Web 配置中同时启用本组合包和业务插件。[补丁](cordis.patch.yml)加载一个插件。TypeScript 调用方通过 `import type {} from '@deepseek-ai/dsh-embedded-agent-chat/client'` 引入服务声明。业务 Client 插件在 `inject` 中声明 `embeddedAgentChat`，在 `apply` 中从该服务取得 `AgentChatView`。将工作区挂载到 `main` 等 DSH 插槽下，即可直接渲染面板，无需转交渲染器属性。[示例调用方](../../../apps/web/tests/fixtures/plugins/fixture-embedded-chat/client.js)展示了如何挂载工作区。

```tsx ignore-check
const { AgentChatView } = ctx.embeddedAgentChat

function TaskWorkspace({ sessionId }: { sessionId: string | null }) {
  const [open, setOpen] = useState(false)
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <button onClick={() => setOpen(true)}>Chat</button>
      <AgentChatView
        open={open}
        onOpenChange={setOpen}
        sessionId={sessionId}
        title="Task assistant"
        initialPosition={{ x: 24, y: 24 }}
        initialSize={{ width: 560, height: 600 }}
        persistenceKey="tasks.chat"
        draggable
        resizable={['top', 'left', 'top-left']}
      />
    </div>
  )
}
```

点击标题栏的收起按钮会调用 `onOpenChange(false, 'collapse-button')`。在所有会话面板外按下指针时，面板会调用 `onOpenChange(false, 'outside-pointer')`，点击目标仍可正常处理点击。工作区可以直接传入 `setOpen` 接受两种请求，也可以根据第二个参数区分来源。在面板或其 React Portal 内按下指针时，所有面板都保持展开，即使拖动或选取文本时指针移到了面板外。焦点在输入框内时，连续按两次 Esc 可通过官方快捷键中断符合条件的运行中回合，面板保持展开。

父容器须有明确尺寸。按[属性定义](src/client/panel/props.ts)，默认面板固定在 (0, 0)，宽 560、高 600。面板使用二级标题，屏幕阅读器也会用该标题识别面板。可启用标题拖动，设置 `resizable` 为 true 开放全部八个方位，或指定允许的方位。聚焦可拖动的标题或缩放手柄后，用方向键调整。约束冲突时，父容器和 `maxSize` 限制 `minSize`。

从 `@deepseek-ai/dsh-embedded-agent-chat/client` 导入 `AgentChatWindow` 类型。为每个面板分别创建 `useRef<AgentChatWindow>(null)`，传给 `windowRef`。面板展开且容器尺寸有效时，调用 `ref.current?.setWindow({ position: { x: 24, y: 24 }, size: { width: 420, height: 450 } })`。省略任一字段时，在边界允许的范围内保留当前显示值。若设置控件在面板外，需处理 `outside-pointer` 请求，让面板保持展开。

启用任一缩放手柄后，双击标题可循环切换 Small（420 × 450）、Medium（560 × 600）和 Large（700 × 750）。切换时尽量固定靠近容器边缘的角。手动缩放后，双击会选择面积更大的下一档，超过或达到最大档时回到 Small。三档按 14∶15 适配可用空间。约束过紧时，档位可能重合，边界限制优先于宽高比。[查看窗口演示](docs/window-presets.mp4)。

只有提供 `persistenceKey` 且启用了拖动、缩放或 `windowRef` 的面板才会读写布局。浏览器取消拖动或缩放时，面板恢复到操作前的位置和尺寸，不写入存储。没有有效布局时使用初始属性。每套布局使用独立的键。存储失败时面板仍可在内存中使用。切换会话保留布局，更换 React key 则重新初始化实例。

-----

<a id="understand-the-implementation"></a>
## 实现原理

<details>
<summary>实现细节——点击展开</summary>

DSH 扫描 [Host 声明](src/index.ts)，并从 [Client 导出文件](src/client/index.ts)构建浏览器插件。两者分别转接到 [host.ts](src/host.ts) 和 [client.tsx](src/client.tsx)。当前 Host 无需提供服务。[依赖方向测试](tests/boundaries.host.spec.ts)禁止两端互相引用，也禁止内部模块引用入口。只有两端都使用的契约才放在 `shared/`。

[浮窗](src/client/panel/AgentChatView.tsx)处理标题栏操作。`sessionId` 缺省或只含空白时表示未选择会话，其他 ID 原样传给 DSH。[浮窗布局](src/client/panel/floating-layout.tsx)测量容器、处理键盘和指针交互，按[尺寸和位置约束](src/client/panel/layout.ts)调整面板，并在调整完成时保存布局。[会话内容](src/client/conversation/SessionContent.tsx)展示连接状态、处理重试，并在面板内直接渲染编辑器。

[Client 入口](src/client.tsx)在每次安装时创建一个 `AgentChatView`，通过闭包持有本次安装的 `store`。每个面板独立订阅 `store`，从 `AgentChatDependencies` 中取得当前的 `runtime` 和翻译函数 `t`。服务替换时，组件类型保持不变，面板保留布局。缺少渲染器或必要的对话服务时，展开的面板显示错误。依赖恢复后，面板自动重连。

[`injectSlots`](src/client/inject-slots.ts) 在 `conversation.chat.flow` 和 `shell.overlay` 都已声明时注册 [`RendererBridge`](src/client/conversation/Conversation.tsx)。该组件不绘制界面，只通过插件的 [Runtime](src/client/runtime.ts) 提供 `SessionProvider` 和绑定到本次注册的 `renderSlot`，直到组件卸载或注册失效。面板绑定会话引用后就地渲染私有会话插槽。该插槽调用官方 `conversation.content` 工厂，显式选择「会话」。

面板所在的 Cordis 作用域缺少 `locale` 时，面板使用[内置中文文案](src/client/locales.ts)。接入、切换或移除该服务只更新文案，保留会话引用和已挂载的输入框。

面板通过同一个引用请求 `conversation`，由 DSH 将所选会话的历史投影到 Chat。首次展开时，面板会等首轮会话列表加载完成，再自动[获取当前所选会话的引用](src/client/conversation/session.ts)。如果会话不存在，面板会提示重试。收起会卸载输入框，保留已就绪的引用。就绪前收起则取消未完成的引用。切换会话、卸载或必要的对话服务失效都会释放旧引用。打开失败后可点击重试，重新获取引用。

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [渲染器所有权](../../../.agents/notes/implemented/architecture/2026-12-12-embedded-agent-chat.zh.md)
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
