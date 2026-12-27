import { describe, expect, it } from "vitest";
import {
  DEFAULT_MARKDOWN_IMAGE_PROTOCOLS,
  DEFAULT_MARKDOWN_LINK_PROTOCOLS,
  MARKDOWN_PROTOCOL_VERSION,
  renderMarkdown,
} from "../src/markdown.js";

describe("markdown protocol constants", () => {
  it("exposes protocol version and default protocol allowlists", () => {
    expect(MARKDOWN_PROTOCOL_VERSION).toBe(1);
    expect(DEFAULT_MARKDOWN_LINK_PROTOCOLS).toEqual([
      "http:",
      "https:",
      "mailto:",
    ]);
    expect(DEFAULT_MARKDOWN_IMAGE_PROTOCOLS).toEqual(["http:", "https:"]);
  });
});

describe("renderMarkdown", () => {
  it("renders common GFM blocks and inline syntax", () => {
    const html = renderMarkdown(
      [
        "## 标题",
        "",
        "**粗体** *斜体* ~~删除~~ `行内`",
        "",
        "- 一",
        "- 二",
        "",
        "1. 甲",
        "2. 乙",
        "",
        "- [x] 完成",
        "- [ ] 待办",
        "",
        "> 引用",
        "",
        "| 列A | 列B |",
        "| --- | --- |",
        "| a | b |",
        "",
        "---",
      ].join("\n"),
    );
    expect(html).toContain("<h2>标题</h2>");
    expect(html).toContain("<strong>粗体</strong>");
    expect(html).toContain("<em>斜体</em>");
    expect(html).toContain("<del>删除</del>");
    expect(html).toContain("<code>行内</code>");
    expect(html).toContain("<ul>");
    expect(html).toContain("<ol>");
    expect(html).toContain("<li>一</li>");
    expect(html).toContain('type="checkbox"');
    expect(html).toContain("disabled");
    expect(html).toContain("<blockquote>");
    expect(html).toContain("<table>");
    expect(html).toContain("<th");
    expect(html).toContain("<td");
    expect(html).toContain("<hr");
  });

  it("escapes all raw HTML instead of passing it through", () => {
    const html = renderMarkdown(
      'hello <script>alert(1)</script> <img src=x onerror=alert(2)> <b onclick="x">raw</b>',
    );
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("&lt;img src=x onerror=alert(2)&gt;");
    expect(html).toContain("&lt;b onclick=&quot;x&quot;&gt;raw&lt;/b&gt;");
  });

  it("renders safe links with external attributes and escaped attributes", () => {
    const html = renderMarkdown(
      '[文档](https://example.com/a?x=1&y=2 "标题") [邮件](mailto:a@example.com)',
    );
    expect(html).toContain(
      '<a href="https://example.com/a?x=1&amp;y=2" title="标题" target="_blank" rel="noopener noreferrer">文档</a>',
    );
    expect(html).toContain(
      '<a href="mailto:a@example.com" target="_blank" rel="noopener noreferrer">邮件</a>',
    );
  });

  it("removes unsafe or relative link targets but keeps inner text", () => {
    const cases = [
      "[点我](javascript:alert(1))",
      "[点我](data:text/html,<script>alert(1)</script>)",
      "[点我](vbscript:msgbox(1))",
      "[点我](java\nscript:alert(1))",
      "[点我](//evil.example/path)",
      "[点我](/relative/path)",
      "[点我](#anchor)",
    ];
    for (const source of cases) {
      const html = renderMarkdown(source);
      expect(html, source).not.toContain("<a");
      expect(html, source).not.toContain("href=");
      expect(html, source).not.toContain("javascript:");
      expect(html, source).toContain("点我");
    }
  });

  it("honors custom link protocol allowlists", () => {
    const html = renderMarkdown("[ftp](ftp://example.com/file)", {
      allowedLinkProtocols: ["ftp:"],
    });
    expect(html).toContain(
      '<a href="ftp://example.com/file" target="_blank" rel="noopener noreferrer">ftp</a>',
    );
    expect(renderMarkdown("[x](ftp://example.com)")).not.toContain("<a");
  });

  it("renders safe images with lazy loading and dropped unsafe images", () => {
    const html = renderMarkdown(
      '![猫](https://example.com/cat.png "图") ![坏](javascript:alert(1)) ![数据](data:image/png;base64,AAAA)',
    );
    expect(html).toContain(
      '<img src="https://example.com/cat.png" alt="猫" title="图" loading="lazy" referrerpolicy="no-referrer">',
    );
    expect((html.match(/<img/g) ?? []).length).toBe(1);
    expect(html).toContain("坏");
    expect(html).toContain("数据");
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("data:image");
  });

  it("can disable images and escape alt text", () => {
    const html = renderMarkdown('![<b>猫</b>](https://example.com/cat.png)', {
      allowImages: false,
    });
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;b&gt;猫&lt;/b&gt;");
  });

  it("escapes code blocks and uses the language class safely", () => {
    const html = renderMarkdown(
      '```js\nconst a = 1 < 2\n```\n\n```js" onclick="x\nx\n```',
    );
    expect(html).toContain(
      '<pre><code class="language-js">const a = 1 &lt; 2\n</code></pre>',
    );
    expect(html).not.toContain('onclick="x"');
    expect((html.match(/onclick/g) ?? []).length).toBe(0);
    expect(renderMarkdown("`<b>`")).toContain("<code>&lt;b&gt;</code>");
  });

  it("supports a trusted highlight hook with fallback on failure", () => {
    const calls: Array<{ code: string; language: string }> = [];
    const highlighted = renderMarkdown("```ts\nconst a = 1\n```", {
      highlight: (code, language) => {
        calls.push({ code, language });
        return `<span class="hl" data-lang="${language}">${code}</span>`;
      },
    });
    expect(calls).toEqual([{ code: "const a = 1", language: "ts" }]);
    expect(highlighted).toContain(
      '<pre><code class="language-ts"><span class="hl" data-lang="ts">const a = 1</span>\n</code></pre>',
    );

    const fallback = renderMarkdown("```ts\nconst a = 1 < 2\n```", {
      highlight: () => {
        throw new Error("highlighter down");
      },
    });
    expect(fallback).toContain(
      '<pre><code class="language-ts">const a = 1 &lt; 2\n</code></pre>',
    );
    const noResult = renderMarkdown("```ts\nconst a = 1\n```", {
      highlight: () => null,
    });
    expect(noResult).toContain(
      '<pre><code class="language-ts">const a = 1\n</code></pre>',
    );
  });

  it("converts single newlines to br by default and allows disabling breaks", () => {
    expect(renderMarkdown("第一行\n第二行")).toContain("<br>");
    expect(renderMarkdown("第一行\n第二行", { breaks: false })).not.toContain(
      "<br>",
    );
    expect(renderMarkdown("第一行\n第二行")).toContain("<br>");
  });

  it("handles streaming partial markdown without throwing or leaking raw HTML", () => {
    expect(renderMarkdown("")).toBe("");
    const partialFence = renderMarkdown("```js\nconst x = '<script>'");
    expect(partialFence).toContain('<pre><code class="language-js">');
    expect(partialFence).not.toContain("<script");
    expect(partialFence).toContain("&lt;script&gt;");

    const partialInline = renderMarkdown("**未闭合 <script>alert(1)</script>");
    expect(partialInline).not.toContain("<script");
    expect(partialInline).toContain("&lt;script&gt;");
  });
});
