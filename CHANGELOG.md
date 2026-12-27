# Changelog

本文件格式遵循 [Keep a Changelog 1.1.0](https://keepachangelog.com/)，版本号遵循 [Semantic Versioning 2.0.0](https://semver.org/)。

## [Unreleased]

## [0.1.0] - 2026-12-27

### Added

- 主入口 `@jzmanu/agent-ui`：`readSseData` / `runReconnectingStream` 通用 SSE 解析与可重连事件流客户端、滚动度量/`ScrollHold`/加载更早锚点工具、composer 键盘/IME 判定/输入历史/斜杠命令匹配（零运行期依赖）。
- 子入口 `@jzmanu/agent-ui/markdown`：协议优先的安全 Markdown 渲染（原始 HTML 转义、链接/图片协议白名单、代码高亮钩子、流式容错，`marked@18.1.1`）。
- 子入口 `@jzmanu/agent-ui/thinking-bot`：纯 TS 球形思考机器人状态模型与 Canvas 2D 绘制/挂载，支持 `figure8` / `inspect` / `sway` 三种动画预设、`speed` 速度倍率、默认关闭的可配置 `glow`，遵循 `prefers-reduced-motion`（零运行期依赖）。
- 浏览器安全扫描脚本与 59 个 Vitest 单测。
- 中英文 README 与版本/发布规则。

[Unreleased]: https://github.com/jzmanu/agent-ui/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/jzmanu/agent-ui/releases/tag/v0.1.0
