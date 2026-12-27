import { describe, expect, it } from "vitest";
import {
  DEFAULT_HISTORY_KEY,
  createInputHistory,
  isImeComposing,
  matchSlashCommands,
  parseSlashQuery,
  shouldSubmitOnKeydown,
  type HistoryStorage,
  type KeydownLike,
} from "../src/composer.js";

function key(
  overrides: Partial<KeydownLike> & Pick<KeydownLike, "key">,
): KeydownLike {
  return {
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    isComposing: false,
    ...overrides,
  };
}

describe("shouldSubmitOnKeydown", () => {
  it("enter mode submits plain Enter only", () => {
    expect(shouldSubmitOnKeydown(key({ key: "Enter" }), "enter")).toBe(true);
    expect(
      shouldSubmitOnKeydown(key({ key: "Enter", shiftKey: true }), "enter"),
    ).toBe(false);
    expect(
      shouldSubmitOnKeydown(key({ key: "Enter", ctrlKey: true }), "enter"),
    ).toBe(false);
    expect(
      shouldSubmitOnKeydown(key({ key: "Enter", metaKey: true }), "enter"),
    ).toBe(false);
    expect(
      shouldSubmitOnKeydown(key({ key: "Enter", altKey: true }), "enter"),
    ).toBe(false);
    expect(shouldSubmitOnKeydown(key({ key: "a" }), "enter")).toBe(false);
  });

  it("ctrl-enter mode submits Ctrl/Meta+Enter only", () => {
    expect(
      shouldSubmitOnKeydown(key({ key: "Enter", ctrlKey: true }), "ctrl-enter"),
    ).toBe(true);
    expect(
      shouldSubmitOnKeydown(key({ key: "Enter", metaKey: true }), "ctrl-enter"),
    ).toBe(true);
    expect(shouldSubmitOnKeydown(key({ key: "Enter" }), "ctrl-enter")).toBe(
      false,
    );
    expect(
      shouldSubmitOnKeydown(
        key({ key: "Enter", ctrlKey: true, shiftKey: true }),
        "ctrl-enter",
      ),
    ).toBe(false);
    expect(
      shouldSubmitOnKeydown(
        key({ key: "Enter", ctrlKey: true, altKey: true }),
        "ctrl-enter",
      ),
    ).toBe(false);
    expect(
      shouldSubmitOnKeydown(key({ key: "a", ctrlKey: true }), "ctrl-enter"),
    ).toBe(false);
  });

  it("never submits while IME is composing", () => {
    const composing = key({ key: "Enter", isComposing: true });
    expect(isImeComposing(composing)).toBe(true);
    expect(isImeComposing(key({ key: "Enter" }))).toBe(false);
    expect(shouldSubmitOnKeydown(composing, "enter")).toBe(false);
    expect(
      shouldSubmitOnKeydown(
        key({ key: "Enter", ctrlKey: true, isComposing: true }),
        "ctrl-enter",
      ),
    ).toBe(false);
  });
});

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  const storage: HistoryStorage = {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
  return { storage, map };
}

describe("createInputHistory", () => {
  it("uses the agent-ui default storage key", () => {
    expect(DEFAULT_HISTORY_KEY).toBe("agent-ui.input-history");
  });

  it("loads stored strings, ignores invalid JSON and limits entries", () => {
    const { storage, map } = memoryStorage({
      "chat.history": JSON.stringify(["one", 2, "two", "three"]),
    });
    const history = createInputHistory({
      limit: 2,
      storage,
      storageKey: "chat.history",
    });
    expect(history.entries()).toEqual(["two", "three"]);
    history.record("four");
    expect(history.entries()).toEqual(["three", "four"]);
    expect(JSON.parse(map.get("chat.history")!)).toEqual(["three", "four"]);
  });

  it("dedupes on record, trims, ignores blank and survives storage failures", () => {
    const failing: HistoryStorage = {
      getItem: () => {
        throw new Error("private mode");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };
    const history = createInputHistory({ limit: 5, storage: failing });
    expect(history.entries()).toEqual([]);
    history.record("  hi  ");
    history.record("hi");
    history.record("   ");
    history.record("there");
    expect(history.entries()).toEqual(["hi", "there"]);
  });

  it("merges seed texts without duplicating existing entries", () => {
    const { storage } = memoryStorage({
      "chat.history": JSON.stringify(["old", "shared"]),
    });
    const history = createInputHistory({
      limit: 4,
      storage,
      storageKey: "chat.history",
    });
    history.mergeSeeds([" seed ", "shared", "seed", "", "new"]);
    expect(history.entries()).toEqual(["seed", "new", "old", "shared"]);
  });

  it("navigates older/newer with draft restore and resetNavigation", () => {
    const history = createInputHistory({ limit: 10 });
    history.record("first");
    history.record("second");
    expect(history.navigate("current draft", "newer")).toBeNull();
    expect(history.navigate("current draft", "older")).toEqual({
      text: "second",
      index: 1,
    });
    expect(history.navigate("second", "older")).toEqual({
      text: "first",
      index: 0,
    });
    expect(history.navigate("first", "older")).toEqual({
      text: "first",
      index: 0,
    });
    expect(history.navigate("first", "newer")).toEqual({
      text: "second",
      index: 1,
    });
    expect(history.navigate("second", "newer")).toEqual({
      text: "current draft",
      index: null,
    });
    expect(history.navigate("current draft", "newer")).toBeNull();
    history.navigate("draft", "older");
    history.resetNavigation();
    expect(history.navigate("draft", "older")).toEqual({
      text: "second",
      index: 1,
    });
  });

  it("returns null from navigation on empty history", () => {
    const history = createInputHistory({ limit: 10 });
    expect(history.navigate("", "older")).toBeNull();
  });
});

describe("slash commands", () => {
  const commands = [
    { name: "workspace", desc: "新建独立工作区" },
    { name: "review", desc: "Show diff review" },
    { name: "retry", desc: "Re-run last command" },
  ];

  it("parses slash query only for a single slash token", () => {
    expect(parseSlashQuery("/")).toBe("");
    expect(parseSlashQuery("/wor")).toBe("wor");
    expect(parseSlashQuery("/Workspace")).toBe("Workspace");
    expect(parseSlashQuery("/workspace arg")).toBeNull();
    expect(parseSlashQuery(" /work")).toBeNull();
    expect(parseSlashQuery("/work\n")).toBeNull();
    expect(parseSlashQuery("hello")).toBeNull();
  });

  it("matches case-insensitive name prefix or description substring in order", () => {
    expect(matchSlashCommands(commands, "RE")).toEqual([
      commands[1],
      commands[2],
    ]);
    expect(matchSlashCommands(commands, "wor")).toEqual([commands[0]]);
    expect(matchSlashCommands(commands, "DIFF")).toEqual([commands[1]]);
    expect(matchSlashCommands(commands, "work")).toEqual([commands[0]]);
    expect(matchSlashCommands(commands, "nope")).toEqual([]);
  });
});
