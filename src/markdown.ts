import { Marked, type RendererObject } from "marked";

/** 当前 Markdown 渲染协议版本；协议行为变化时递增。 */
export const MARKDOWN_PROTOCOL_VERSION = 1;

export const DEFAULT_MARKDOWN_LINK_PROTOCOLS = [
  "http:",
  "https:",
  "mailto:",
] as const;

export const DEFAULT_MARKDOWN_IMAGE_PROTOCOLS = ["http:", "https:"] as const;

export type MarkdownHighlight = (
  code: string,
  language: string,
) => string | null;

export interface MarkdownRenderOptions {
  /** 单个换行是否转为 `<br>`；默认 true。 */
  breaks?: boolean;
  /** 是否渲染图片；默认 true，关闭时只保留转义后的 alt 文本。 */
  allowImages?: boolean;
  /** 链接协议白名单；默认 http/https/mailto，必须显式带协议。 */
  allowedLinkProtocols?: readonly string[];
  /** 图片地址协议白名单；默认 http/https，必须显式带协议。 */
  allowedImageProtocols?: readonly string[];
  /**
   * 代码块高亮钩子。返回可信任的安全 HTML（例如 highlight.js 的转义结果）；
   * 返回 null 或抛错时回退为转义后的纯文本代码。
   */
  highlight?: MarkdownHighlight;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function safeUrl(
  raw: string | null | undefined,
  allowedProtocols: readonly string[],
): string | null {
  if (typeof raw !== "string") return null;
  const href = raw.trim();
  if (href.length === 0) return null;
  if (/[\u0000-\u001f\u007f]/.test(href)) return null;
  // 只接受显式协议；相对路径与协议相对地址一律拒绝。
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(href)) return null;
  let protocol: string;
  try {
    protocol = new URL(href).protocol.toLowerCase();
  } catch {
    return null;
  }
  const allowed = new Set(
    allowedProtocols.map((item) => item.trim().toLowerCase()),
  );
  return allowed.has(protocol) ? href : null;
}

function normalizeLanguage(lang: string | null | undefined): string {
  const first = (lang ?? "").trim().split(/\s+/)[0] ?? "";
  const lower = first.toLowerCase();
  return /^[a-z0-9_+-]+$/.test(lower) ? lower : "";
}

export function renderMarkdown(
  source: string,
  options: MarkdownRenderOptions = {},
): string {
  if (source.length === 0) return "";
  const linkProtocols = options.allowedLinkProtocols ?? DEFAULT_MARKDOWN_LINK_PROTOCOLS;
  const imageProtocols =
    options.allowedImageProtocols ?? DEFAULT_MARKDOWN_IMAGE_PROTOCOLS;
  const allowImages = options.allowImages ?? true;
  const highlight = options.highlight;

  const renderer: RendererObject = {
    html({ text }) {
      return escapeHtml(text);
    },
    code({ text, lang }) {
      const code = text.endsWith("\n") ? text.slice(0, -1) : text;
      const language = normalizeLanguage(lang);
      let body: string | null = null;
      if (highlight !== undefined) {
        try {
          const result = highlight(code, language);
          if (typeof result === "string") body = result;
        } catch {
          body = null;
        }
      }
      if (body === null) body = escapeHtml(code);
      const cls = language.length > 0 ? ` class="language-${language}"` : "";
      const content = code.length > 0 ? `${body}\n` : "";
      return `<pre><code${cls}>${content}</code></pre>\n`;
    },
    link(token) {
      const inner = this.parser.parseInline(token.tokens);
      const href = safeUrl(token.href, linkProtocols);
      if (href === null) return inner;
      const title =
        token.title !== null && token.title !== undefined
          ? ` title="${escapeHtml(token.title)}"`
          : "";
      return `<a href="${escapeHtml(href)}"${title} target="_blank" rel="noopener noreferrer">${inner}</a>`;
    },
    image(token) {
      const altText = token.text ?? "";
      const src = safeUrl(token.href, imageProtocols);
      if (!allowImages || src === null) return escapeHtml(altText);
      const title =
        token.title !== null && token.title !== undefined
          ? ` title="${escapeHtml(token.title)}"`
          : "";
      return `<img src="${escapeHtml(src)}" alt="${escapeHtml(altText)}"${title} loading="lazy" referrerpolicy="no-referrer">`;
    },
  };

  const marked = new Marked({ renderer });
  const html = marked.parse(source, {
    gfm: true,
    breaks: options.breaks ?? true,
    async: false,
  });
  return typeof html === "string" ? html : "";
}
