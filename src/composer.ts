export type SendKeyMode = "enter" | "ctrl-enter";

export interface KeydownLike {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  isComposing: boolean;
}

export function isImeComposing(e: KeydownLike): boolean {
  return e.isComposing === true;
}

export function shouldSubmitOnKeydown(
  e: KeydownLike,
  mode: SendKeyMode,
): boolean {
  if (isImeComposing(e)) return false;
  if (e.key !== "Enter") return false;
  if (e.shiftKey || e.altKey) return false;
  if (mode === "enter") {
    return !e.ctrlKey && !e.metaKey;
  }
  return e.ctrlKey || e.metaKey;
}

export interface HistoryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface InputHistoryOptions {
  limit: number;
  storage?: HistoryStorage;
  storageKey?: string;
}

export type HistoryDirection = "older" | "newer";

export interface HistoryNavigation {
  text: string;
  index: number | null;
}

export interface InputHistory {
  entries(): string[];
  record(text: string): void;
  mergeSeeds(texts: readonly string[]): void;
  navigate(current: string, direction: HistoryDirection): HistoryNavigation | null;
  resetNavigation(): void;
}

export const DEFAULT_HISTORY_KEY = "chat-kit.input-history";

export function createInputHistory(options: InputHistoryOptions): InputHistory {
  const limit =
    Number.isFinite(options.limit) && options.limit >= 1
      ? Math.floor(options.limit)
      : 1;
  const storageKey = options.storageKey ?? DEFAULT_HISTORY_KEY;
  const storage = options.storage;

  function load(): string[] {
    if (storage === undefined) return [];
    try {
      const raw = storage.getItem(storageKey);
      if (raw === null) return [];
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((item): item is string => typeof item === "string")
        .slice(-limit);
    } catch {
      return [];
    }
  }

  function save(entries: string[]): void {
    if (storage === undefined) return;
    try {
      storage.setItem(storageKey, JSON.stringify(entries));
    } catch {
      // 隐私模式/配额不足：本次会话内仍可翻历史。
    }
  }

  let entries = load();
  let navIndex: number | null = null;
  let draft = "";

  return {
    entries: () => [...entries],
    record(text: string) {
      const trimmed = text.trim();
      if (trimmed.length === 0) return;
      entries = [...entries.filter((item) => item !== trimmed), trimmed].slice(
        -limit,
      );
      save(entries);
    },
    mergeSeeds(texts: readonly string[]) {
      const existing = new Set(entries);
      const unseen: string[] = [];
      for (const raw of texts) {
        const trimmed = raw.trim();
        if (trimmed.length === 0 || existing.has(trimmed)) continue;
        existing.add(trimmed);
        unseen.push(trimmed);
      }
      if (unseen.length === 0) return;
      entries = [...unseen, ...entries].slice(-limit);
      save(entries);
    },
    navigate(
      current: string,
      direction: HistoryDirection,
    ): HistoryNavigation | null {
      if (entries.length === 0) return null;
      if (direction === "older") {
        if (navIndex === null) {
          draft = current;
          navIndex = entries.length - 1;
        } else if (navIndex > 0) {
          navIndex -= 1;
        }
        return { text: entries[navIndex]!, index: navIndex };
      }
      if (navIndex === null) return null;
      const next = navIndex + 1;
      if (next >= entries.length) {
        navIndex = null;
        return { text: draft, index: null };
      }
      navIndex = next;
      return { text: entries[navIndex]!, index: navIndex };
    },
    resetNavigation() {
      navIndex = null;
      draft = "";
    },
  };
}

export function parseSlashQuery(text: string): string | null {
  if (!/^\/[^\s]*$/.test(text)) return null;
  return text.slice(1);
}

export function matchSlashCommands<T extends { name: string; desc?: string }>(
  commands: readonly T[],
  query: string,
): T[] {
  const q = query.toLowerCase();
  return commands.filter((command) => {
    if (command.name.toLowerCase().startsWith(q)) return true;
    return (command.desc ?? "").toLowerCase().includes(q);
  });
}
