# @jzmanu/agent-ui

[English](./README.en.md) | 简体中文

AI / Agent 交互 UI 的通用基础能力：**协议优先、框架无关、可独立复用**。用于 CardKit、Jarvis 等消费方共享流式连接、滚动交互、输入辅助、安全 Markdown 渲染和思考机器人，不绑定具体应用或后端。

## 特性

- **主入口零运行期依赖**：SSE 解析与可重连事件流客户端、滚动度量/`ScrollHold`/加载更早锚点、composer 键盘/输入历史/斜杠命令。
- **协议优先的安全 Markdown**（`./markdown`）：使用 `marked` 做 GFM 解析，自己控制安全序列化；原始 HTML 一律转义，链接/图片协议白名单，非法地址剥离只留文本，支持代码高亮钩子与流式半截语法容错。
- **纯 TS 思考机器人**（`./thinking-bot`）：确定性状态模型 + Canvas 2D 绘制/挂载，无框架、无三方渲染库；三种混合方向动画预设，速度可配，发光默认关闭且可配置半径，遵循 `prefers-reduced-motion`。
- **浏览器安全**：`src/` 不引用 Node 内置模块或 DOM 全局对象；`typecheck`/`test` 内置浏览器安全扫描。
- **自带完整单测**：Vitest 覆盖流式分帧/重连/去重/中止、滚动锚点、输入历史/IME、Markdown XSS/协议白名单、思考机器人帧与 Canvas 挂载。

## 安装

要求 Node >= 22（仅构建/测试需要；运行在浏览器环境）。

```bash
npm install @jzmanu/agent-ui
```

或从 GitHub Release 安装打包好的 tarball：

```bash
npm install https://github.com/jzmanu/agent-ui/releases/download/v0.1.0/jzmanu-agent-ui-0.1.0.tgz
```

## 入口

| 入口 | 内容 | 运行期依赖 |
|---|---|---|
| `@jzmanu/agent-ui` | `readSseData` / `runReconnectingStream`、滚动工具、composer 工具 | 无 |
| `@jzmanu/agent-ui/markdown` | `renderMarkdown` 与 Markdown 协议常量/类型 | `marked@18.1.1` |
| `@jzmanu/agent-ui/thinking-bot` | `thinkingBotFrameAt`、`drawThinkingBot`、`mountThinkingBot` | 无 |

事件校验、消息投影、状态机、Vue/React 组件与主题样式留给各消费方。

## 使用

### 流式连接：`@jzmanu/agent-ui`

```ts
import { runReconnectingStream, readSseData } from "@jzmanu/agent-ui";

interface MyEvent {
  seq: number | null;
  type: string;
  data: Record<string, unknown>;
}

const controller = new AbortController();

const result = await runReconnectingStream<MyEvent>({
  initialSeq: 0,
  connect: (lastSeq, signal) =>
    fetch(`/api/events?after=${lastSeq}`, { signal }),
  parseData: (raw) => {
    try {
      return JSON.parse(raw) as MyEvent;
    } catch {
      return null; // 返回 null 忽略坏帧
    }
  },
  selectSeq: (event) => event.seq, // null = 仅实时事件，不去重
  onEvent: (event) => {
    handleEvent(event);
    return event.type === "done" ? false : true; // false = 正常终止
  },
  onStatus: (status) => setStatus(status), // open | reconnecting | closed
  retry: {
    delayMs: (failureIndex) => [300, 600, 1200][failureIndex] ?? 1200,
    maxFailures: 3, // 省略表示无限重连
  },
  signal: controller.signal,
});

// result.reason: "terminal" | "aborted" | "retries-exhausted"
// result.lastError: 最后一次连接失败的错误（自然结束为 null）
```

- 断线重连自动携带已见数字 `seq` 的最大值；重复 `seq` 不重复派发，乱序的更大 `seq` 正常派发。
- `parseData` 返回 `null` 忽略该帧；抛错或非 2xx 响应按失败处理，收到有效事件后失败计数清零。
- `onEvent` 返回 `false` 取消当前 reader 并停止重连；`AbortSignal` 中止会清理读取和等待定时器。
- 需要只解析原始 SSE `data:` 帧时可直接使用 `readSseData(body, onData, signal)`。

### 滚动交互：`@jzmanu/agent-ui`

```ts
import {
  capturePrependAnchor,
  createScrollHold,
  isNearBottom,
  restorePrependAnchor,
  showScrollDownFor,
} from "@jzmanu/agent-ui";

const hold = createScrollHold();

// 用户滚动时
if (!hold.active()) showButton.value = showScrollDownFor(el);

// 新内容到达时决定是否贴底
if (isNearBottom(el)) el.scrollTop = el.scrollHeight;

// 加载更早消息前后保持视口
const anchor = capturePrependAnchor(el);
await loadOlderTurns();
await nextTick();
restorePrependAnchor(el, anchor);
```

默认阈值：`SCROLL_DOWN_PX = 200`（下滚按钮）、`STICK_BOTTOM_PX = 80`（贴底自动跟随），均可传阈值参数覆盖。`createScrollHold()` 支持嵌套持有、幂等释放与 `reset()` epoch 失效。

### 输入框辅助：`@jzmanu/agent-ui`

```ts
import {
  shouldSubmitOnKeydown,
  createInputHistory,
  parseSlashQuery,
  matchSlashCommands,
} from "@jzmanu/agent-ui";

// Enter 发送 / Ctrl(Cmd)+Enter 发送；自动忽略输入法组合态
if (shouldSubmitOnKeydown(event, "enter")) send();

const history = createInputHistory({
  limit: 50,
  storage: localStorage,
  storageKey: "my-app.prompt.history",
});
history.record(prompt);
history.mergeSeeds(threadUserMessages);
const nav = history.navigate(prompt, "older"); // 返回 { text, index } 或 null
history.resetNavigation();

const query = parseSlashQuery(text); // 仅整段输入为 /xxx 时返回 query
const commands = matchSlashCommands(allCommands, query ?? "");
```

- `'enter'` 模式：Enter 发送、Shift+Enter 换行；`'ctrl-enter'` 模式：Ctrl/Meta+Enter 发送、Enter 换行。
- 输入历史自动去重、裁剪空白、按 `limit` 截断、存储异常静默（隐私模式可用）。

### 安全 Markdown：`@jzmanu/agent-ui/markdown`

```ts
import {
  MARKDOWN_PROTOCOL_VERSION,
  renderMarkdown,
} from "@jzmanu/agent-ui/markdown";

const html = renderMarkdown(source, {
  breaks: true, // 默认 true
  allowImages: true, // 默认 true；关闭时只输出 alt 文本
  highlight: (code, language) => highlightSafely(code, language) ?? null,
});

container.innerHTML = html;
```

安全与协议约定（`MARKDOWN_PROTOCOL_VERSION = 1`）：

- 支持 GFM 常用语法：段落、标题、列表/任务列表、引用、表格、行内/围栏代码、粗斜体、删除线、链接、图片、分隔线。
- **原始 HTML 一律转义**，不透传任何脚本/标签/属性。
- 链接默认只允许显式 `http:` / `https:` / `mailto:`，安全链接固定 `target="_blank" rel="noopener noreferrer"`；`javascript:`、`data:`、相对路径、协议相对地址和锚点被剥离，只保留文字。
- 图片默认只允许显式 `http:` / `https:`，带 `loading="lazy"` 与 `referrerpolicy="no-referrer"`；非法地址只保留 alt 文本。
- 代码块语言标识规范化；未提供 `highlight` 时转义为纯文本；`highlight` 返回 `null` 或抛错时自动回退。
- 流式半截文本（未闭合代码围栏/强调/链接）不抛错、不泄漏原始 HTML；每次渲染独立实例，选项互不污染。

### 思考机器人：`@jzmanu/agent-ui/thinking-bot`

```ts
import { mountThinkingBot } from "@jzmanu/agent-ui/thinking-bot";

const handle = mountThinkingBot(canvas, {
  variant: "figure8", // "figure8" | "inspect" | "sway"，默认 figure8
  speed: 1, // 动画倍率，0.1–4，默认 1
  glow: { enabled: false, radius: 0.5 }, // 默认关闭发光
  palette: { eye: "#7ee7ff" }, // 可选调色覆盖
});

handle.setVariant("inspect");
handle.setSpeed(1.5);
handle.setGlow({ enabled: true, radius: 0.6 }); // radius 为画布短边比例
handle.destroy();
```

- 动画预设：`figure8`（8 字扫描）、`inspect`（四向巡视）、`sway`（摇摆弹跳），均同时包含左右与上下方向变化。
- 球体默认无边框、无描边、无发光；`glow.enabled` 显式开启后才绘制外光晕与阴影模糊。
- `mountThinkingBot` 自动管理 DPR、`requestAnimationFrame`、`ResizeObserver`、`prefers-reduced-motion`（静态帧）与销毁。
- 纯逻辑模型可直接使用：`thinkingBotFrameAt(timeMs, { variant, speed, reducedMotion })`、`drawThinkingBot(ctx, frame, width, height, options)`。

## 设计原则

- **协议优先**：通用契约、确定性算法和安全规则在本包维护一份；各应用只补自己的事件校验、投影、状态机、组件模板和主题样式。
- **入口隔离**：主入口零依赖无 DOM；`./markdown` 才引入 `marked`；`./thinking-bot` 完全独立不引其他入口。
- **浏览器安全**：不使用 Node API、`window`、`document` 等；依赖浏览器能力时（Canvas/rAF/ResizeObserver/`matchMedia`）均做能力判断。

## 开发

```bash
npm install
npm run build
npm run typecheck
npm test
npm pack
```

- `typecheck` / `test` 包含 `scripts/check-browser-safety.mjs` 扫描。
- `prepack` 会自动构建；`npm pack` 产出只包含 `dist/` 的发布 tarball。
## 版本与发布规则

遵循业界通用约定：[Semantic Versioning 2.0.0](https://semver.org/)、[Conventional Commits 1.0.0](https://www.conventionalcommits.org/)、[Keep a Changelog 1.1.0](https://keepachangelog.com/)。

- **版本**：`MAJOR.MINOR.PATCH`，预发布 `X.Y.Z-beta.N`；1.0 之前按 SemVer 0.y.z 惯例，不兼容变更递增 MINOR，功能与修复递增 PATCH；1.0 之后不兼容升 MAJOR、功能升 MINOR、修复升 PATCH。
- **提交**：`type(scope): 中文描述`，类型使用 `feat` / `fix` / `docs` / `refactor` / `perf` / `test` / `build` / `ci` / `chore` / `revert`；不兼容变更用 `!` 或 footer `BREAKING CHANGE:` 标记；release notes 从提交生成。
- **Tag**：`vX.Y.Z`（预发布 `vX.Y.Z-beta.N`），使用 annotated 或签名 tag（`git tag -a vX.Y.Z -m "vX.Y.Z"`），必须与 `package.json` 的 `version` 完全一致；已发布 tag 不移动、不覆盖。
- **发布来源**：只能从干净的 `main` 发布，且 `npm run typecheck`、`npm test`、`npm run build`、`npm pack` 全部通过；预发布在 GitHub Release 标记 prerelease。
- **Changelog**：`CHANGELOG.md` 按 Keep a Changelog 维护（Added / Changed / Deprecated / Removed / Fixed / Security），日期 `YYYY-MM-DD`，未发布变更放 `Unreleased`。
- **分发**：将 `npm pack` 生成的 `jzmanu-agent-ui-X.Y.Z.tgz` 上传为同名 GitHub Release 的 asset；消费方锁定对应的 Release tarball URL 或精确版本，不依赖 `main` 分支。

## License

[MIT](./LICENSE)
