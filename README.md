# @jzmanu/agent-ui

AI / Agent 交互 UI 的通用基础能力：协议安全、零框架依赖、可独立复用。

## 入口

| 子路径 | 内容 | 运行期依赖 |
|---|---|---|
| `@jzmanu/agent-ui` | SSE 解析与可重连事件流客户端、滚动度量/`ScrollHold`/加载更早锚点、composer 键盘/输入历史/斜杠命令匹配 | 无 |
| `@jzmanu/agent-ui/markdown` | 协议优先的安全 Markdown 渲染：原始 HTML 转义、链接/图片协议白名单、高亮钩子、流式容错 | `marked` |
| `@jzmanu/agent-ui/thinking-bot` | 纯 TS 思考机器人动画模型 + Canvas 2D 绘制/挂载（`variant` / `speed` / `glow` 可配，默认不发光、无描边） | 无 |

事件校验、消息投影、状态机与 UI 组件模板/主题由各消费方自行实现；CardKit 与 Jarvis 共用本包。

## 开发

```bash
npm install
npm run build
npm run typecheck
npm test
npm pack
```

- `typecheck`/`test` 包含浏览器安全扫描：`src/` 不得引用 Node 内置模块或 DOM 全局对象。
- `prepack` 自动构建；`npm pack` 产出仅包含 `dist/` 的可发布 tarball。

## 用法示例

```ts
import { runReconnectingStream } from "@jzmanu/agent-ui";
import { renderMarkdown } from "@jzmanu/agent-ui/markdown";
import { mountThinkingBot } from "@jzmanu/agent-ui/thinking-bot";
```

## License

MIT
