import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, "..");
const defaultTarget = resolve(repoRoot, "src");
const target = process.argv[2]
  ? resolve(process.cwd(), process.argv[2])
  : defaultTarget;
const label = process.argv[3] ?? "agent-ui";

const rules = [
  { label: "node: 模块引用", pattern: /node:[a-z0-9_/-]+/i },
  { label: "window 引用", pattern: /\bwindow\b/ },
  { label: "document 引用", pattern: /\bdocument\b/ },
  { label: "process 引用", pattern: /\bprocess\b/ },
  { label: "Buffer 引用", pattern: /\bBuffer\b/ },
  { label: "require 调用", pattern: /\brequire\b/ },
  {
    label: "Node 内置模块 import",
    pattern:
      /(?:from\s*|import\s*\(\s*)["'](?:fs|path|url|os|crypto|child_process|util|buffer|process|stream|events|module)["']/,
  },
];

function collectFiles(directory) {
  const entries = readdirSync(directory, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const files = [];
  for (const entry of entries) {
    const fullPath = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(fullPath));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }
  return files;
}

let stats;
try {
  stats = statSync(target);
} catch {
  console.error(`无法读取待扫描目录: ${target}`);
  process.exit(1);
}
if (!stats.isDirectory()) {
  console.error(`待扫描路径不是目录: ${target}`);
  process.exit(1);
}

const files = collectFiles(target);
if (files.length === 0) {
  console.error(`待扫描目录为空: ${target}`);
  process.exit(1);
}

let violationCount = 0;
for (const file of files) {
  const displayPath = relative(repoRoot, file) || file;
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    for (const rule of rules) {
      const match = line.match(rule.pattern);
      if (match) {
        violationCount += 1;
        console.error(
          `${displayPath}:${index + 1}: ${rule.label}: ${match[0]}`,
        );
      }
    }
  }
}

if (violationCount > 0) {
  console.error(`${label} 浏览器安全扫描失败：发现 ${violationCount} 处违规`);
  process.exit(1);
}

console.log(`${label} 浏览器安全扫描通过：${files.length} 个文件`);
