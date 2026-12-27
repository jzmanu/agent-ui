# @jzmanu/agent-ui

English | [简体中文](./README.md)

Shared building blocks for AI / agent interaction UIs: **protocol-first, framework-agnostic, independently reusable**. It powers streaming connections, scroll behavior, composer helpers, safe Markdown rendering and the thinking bot for consumers such as CardKit and Jarvis, without coupling to any app or backend.

## Features

- **Zero runtime dependencies in the main entry**: SSE parsing and reconnecting event stream client, scroll metrics/`ScrollHold`/prepend anchors, composer keyboard handling/input history/slash command matching.
- **Protocol-first safe Markdown** (`./markdown`): GFM parsing via `marked` with our own safe serialization; raw HTML is always escaped, link/image protocol allowlists strip unsafe URLs to plain text, a highlight hook is supported, and partial streaming Markdown is tolerated.
- **Pure-TS thinking bot** (`./thinking-bot`): deterministic state model + Canvas 2D renderer/mounter, no framework or third-party renderer; three mixed-axis animation presets, configurable speed, glow off by default with configurable radius, respects `prefers-reduced-motion`.
- **Browser-safe**: `src/` does not use Node built-ins or DOM globals; `typecheck`/`test` include a browser-safety scan.
- **Self-contained tests**: Vitest covers SSE framing/reconnect/dedupe/abort, scroll anchors, input history/IME, Markdown XSS/protocol allowlists, and thinking-bot frames/Canvas mounting.

## Install

Requires Node >= 22 (build/test only; runs in the browser).

```bash
npm install @jzmanu/agent-ui
```

Or install the packed tarball from a GitHub Release:

```bash
npm install https://github.com/jzmanu/agent-ui/releases/download/v0.1.0/jzmanu-agent-ui-0.1.0.tgz
```

## Entry points

| Entry | Contents | Runtime dependencies |
|---|---|---|
| `@jzmanu/agent-ui` | `readSseData` / `runReconnectingStream`, scroll helpers, composer helpers | none |
| `@jzmanu/agent-ui/markdown` | `renderMarkdown` and Markdown protocol constants/types | `marked@18.1.1` |
| `@jzmanu/agent-ui/thinking-bot` | `thinkingBotFrameAt`, `drawThinkingBot`, `mountThinkingBot` | none |

Event validation, message projection, state machines, Vue/React components and theme styles stay in each consumer.

## Usage

### Streaming: `@jzmanu/agent-ui`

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
      return null; // null = ignore a malformed frame
    }
  },
  selectSeq: (event) => event.seq, // null = live-only event, not deduped
  onEvent: (event) => {
    handleEvent(event);
    return event.type === "done" ? false : true; // false = normal termination
  },
  onStatus: (status) => setStatus(status), // open | reconnecting | closed
  retry: {
    delayMs: (failureIndex) => [300, 600, 1200][failureIndex] ?? 1200,
    maxFailures: 3, // omit for unlimited reconnects
  },
  signal: controller.signal,
});

// result.reason: "terminal" | "aborted" | "retries-exhausted"
// result.lastError: last connection error (null for a natural close)
```

- Reconnect resumes from the largest numeric `seq` seen; duplicate `seq` values are not dispatched, out-of-order larger `seq` values are.
- `parseData` returning `null` ignores the frame; thrown errors and non-2xx responses count as failures, and receiving a valid event resets the failure count.
- `onEvent` returning `false` cancels the current reader and stops reconnecting; `AbortSignal` aborts clear reads and pending timers.
- Use `readSseData(body, onData, signal)` directly when you only need raw SSE `data:` frames.

### Scroll helpers: `@jzmanu/agent-ui`

```ts
import {
  capturePrependAnchor,
  createScrollHold,
  isNearBottom,
  restorePrependAnchor,
  showScrollDownFor,
} from "@jzmanu/agent-ui";

const hold = createScrollHold();

// On user scroll
if (!hold.active()) showButton.value = showScrollDownFor(el);

// Decide whether to stick to bottom when new content arrives
if (isNearBottom(el)) el.scrollTop = el.scrollHeight;

// Keep the viewport stable while loading older messages
const anchor = capturePrependAnchor(el);
await loadOlderTurns();
await nextTick();
restorePrependAnchor(el, anchor);
```

Default thresholds: `SCROLL_DOWN_PX = 200` (scroll-down button) and `STICK_BOTTOM_PX = 80` (stick-to-bottom); both accept a custom threshold. `createScrollHold()` supports nested holds, idempotent release and `reset()` epoch invalidation.

### Composer helpers: `@jzmanu/agent-ui`

```ts
import {
  shouldSubmitOnKeydown,
  createInputHistory,
  parseSlashQuery,
  matchSlashCommands,
} from "@jzmanu/agent-ui";

// Enter to send / Ctrl(Cmd)+Enter to send; IME composition is ignored
if (shouldSubmitOnKeydown(event, "enter")) send();

const history = createInputHistory({
  limit: 50,
  storage: localStorage,
  storageKey: "my-app.prompt.history",
});
history.record(prompt);
history.mergeSeeds(threadUserMessages);
const nav = history.navigate(prompt, "older"); // { text, index } | null
history.resetNavigation();

const query = parseSlashQuery(text); // only when the whole input is /xxx
const commands = matchSlashCommands(allCommands, query ?? "");
```

- `'enter'`: Enter sends, Shift+Enter inserts a newline; `'ctrl-enter'`: Ctrl/Meta+Enter sends, Enter inserts a newline.
- Input history dedupes, trims, truncates to `limit`, and silently tolerates storage failures (private mode friendly).

### Safe Markdown: `@jzmanu/agent-ui/markdown`

```ts
import {
  MARKDOWN_PROTOCOL_VERSION,
  renderMarkdown,
} from "@jzmanu/agent-ui/markdown";

const html = renderMarkdown(source, {
  breaks: true, // default true
  allowImages: true, // default true; false keeps escaped alt text only
  highlight: (code, language) => highlightSafely(code, language) ?? null,
});

container.innerHTML = html;
```

Security and protocol guarantees (`MARKDOWN_PROTOCOL_VERSION = 1`):

- Common GFM syntax: paragraphs, headings, lists/task lists, blockquotes, tables, inline/fenced code, bold/italic/strikethrough, links, images, horizontal rules.
- **Raw HTML is always escaped**; no scripts, tags or attributes pass through.
- Links allow explicit `http:` / `https:` / `mailto:` only by default; safe links always get `target="_blank" rel="noopener noreferrer"`. `javascript:`, `data:`, relative paths, protocol-relative URLs and anchors are stripped to plain text.
- Images allow explicit `http:` / `https:` only by default and get `loading="lazy"` and `referrerpolicy="no-referrer"`; unsafe URLs keep escaped alt text only.
- Code block languages are normalized; without `highlight`, code is escaped plain text; if `highlight` returns `null` or throws, it falls back automatically.
- Partial streaming Markdown (unclosed fences/emphasis/links) never throws or leaks raw HTML; every render uses an isolated instance so options never leak.

### Thinking bot: `@jzmanu/agent-ui/thinking-bot`

```ts
import { mountThinkingBot } from "@jzmanu/agent-ui/thinking-bot";

const handle = mountThinkingBot(canvas, {
  variant: "figure8", // "figure8" | "inspect" | "sway", default figure8
  speed: 1, // speed multiplier, 0.1–4, default 1
  glow: { enabled: false, radius: 0.5 }, // glow disabled by default
  palette: { eye: "#7ee7ff" }, // optional palette overrides
});

handle.setVariant("inspect");
handle.setSpeed(1.5);
handle.setGlow({ enabled: true, radius: 0.6 }); // radius is a ratio of the shorter edge
handle.destroy();
```

- Presets: `figure8` (figure-eight scanning), `inspect` (four-direction inspection), `sway` (bouncy sway); all combine horizontal and vertical motion.
- The sphere has no border, outline or glow by default; `glow.enabled` must be explicitly turned on to draw the halo and shadow blur.
- `mountThinkingBot` manages DPR, `requestAnimationFrame`, `ResizeObserver`, `prefers-reduced-motion` (static frame) and cleanup.
- Pure helpers are available directly: `thinkingBotFrameAt(timeMs, { variant, speed, reducedMotion })` and `drawThinkingBot(ctx, frame, width, height, options)`.

## Design principles

- **Protocol-first**: shared contracts, deterministic algorithms and security rules live here once; apps only add their own event validation, projection, state machines, component templates and themes.
- **Isolated entries**: the main entry has zero dependencies and no DOM; only `./markdown` adds `marked`; `./thinking-bot` is fully standalone.
- **Browser-safe**: no Node APIs, `window`, `document`, etc.; browser capabilities (Canvas/rAF/ResizeObserver/`matchMedia`) are feature-detected.

## Development

```bash
npm install
npm run build
npm run typecheck
npm test
npm pack
```

- `typecheck` / `test` include `scripts/check-browser-safety.mjs`.
- `prepack` builds automatically; `npm pack` produces a tarball containing `dist/` only.
## Versioning and release rules

Following industry standards: [Semantic Versioning 2.0.0](https://semver.org/), [Conventional Commits 1.0.0](https://www.conventionalcommits.org/) and [Keep a Changelog 1.1.0](https://keepachangelog.com/).

- **Versions**: `MAJOR.MINOR.PATCH`, prereleases `X.Y.Z-beta.N`. Before 1.0, follow the SemVer 0.y.z convention: incompatible changes bump MINOR, features and fixes bump PATCH. From 1.0 on: breaking MAJOR, feature MINOR, fix PATCH.
- **Commits**: `type(scope): summary`, using `feat` / `fix` / `docs` / `refactor` / `perf` / `test` / `build` / `ci` / `chore` / `revert`; mark breaking changes with `!` or a `BREAKING CHANGE:` footer; release notes are derived from commits.
- **Tags**: `vX.Y.Z` (prerelease `vX.Y.Z-beta.N`), annotated or signed (`git tag -a vX.Y.Z -m "vX.Y.Z"`), exactly matching `package.json` `version`. Never move or overwrite a published tag.
- **Release source**: only from a clean `main` where `npm run typecheck`, `npm test`, `npm run build` and `npm pack` all pass; mark prereleases on GitHub.
- **Changelog**: maintain `CHANGELOG.md` in Keep a Changelog format (Added / Changed / Deprecated / Removed / Fixed / Security), dates `YYYY-MM-DD`, with unreleased changes under `Unreleased`.
- **Distribution**: upload the `jzmanu-agent-ui-X.Y.Z.tgz` produced by `npm pack` as the matching GitHub Release asset. Consumers pin the exact Release tarball URL or version and never depend on `main`.

## License

[MIT](./LICENSE)
