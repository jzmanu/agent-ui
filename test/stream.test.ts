import { describe, expect, it } from "vitest";
import {
  readSseData,
  runReconnectingStream,
  type ReconnectingStreamOptions,
  type StreamStatus,
} from "../src/stream.js";

const encoder = new TextEncoder();

function streamFromText(text: string): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(text));
      controller.close();
    },
  });
}

function streamFromChunks(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

async function collectData(
  body: ReadableStream<Uint8Array> | null,
): Promise<string[]> {
  const data: string[] = [];
  await readSseData(body as ReadableStream<Uint8Array>, (value) => {
    data.push(value);
  });
  return data;
}

describe("readSseData", () => {
  it("parses multiline data, comments, mixed line endings and ignores id/event fields", async () => {
    const text =
      ": ping\n\n" +
      "id: 1\nevent: msg\nretry: 10\ndata: line1\ndata:line2\n\n" +
      ": keepalive\r\n\r\n" +
      "data: crlf\r\n\r\n" +
      "data: cr\r\r";
    await expect(collectData(streamFromText(text))).resolves.toEqual([
      "line1\nline2",
      "crlf",
      "cr",
    ]);
  });

  it("handles CRLF split across chunks and split multi-byte UTF-8", async () => {
    const text = "data: 中文🙂\r\n\r\ndata: ok\n\n";
    const raw = encoder.encode(text);
    const boundary = encoder.encode("data: ").length + 1;
    const chunks: Uint8Array[] = [];
    for (let offset = 0; offset < raw.length; offset += boundary) {
      chunks.push(raw.slice(offset, offset + boundary));
    }
    await expect(collectData(streamFromChunks(chunks))).resolves.toEqual([
      "中文🙂",
      "ok",
    ]);
  });

  it("stops on false, cancels the reader and releases the lock", async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("data: one\n\ndata: two\n\n"));
      },
      cancel() {
        cancelled = true;
      },
    });
    const seen: string[] = [];
    await readSseData(body, (value) => {
      seen.push(value);
      return false;
    });
    expect(seen).toEqual(["one"]);
    expect(cancelled).toBe(true);
    expect(body.locked).toBe(false);
  });

  it("cancels and unlocks when callback throws", async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("data: one\n\n"));
      },
      cancel() {
        cancelled = true;
      },
    });
    await expect(
      readSseData(body, () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(cancelled).toBe(true);
    expect(body.locked).toBe(false);
  });

  it("rejects null body", async () => {
    await expect(collectData(null)).rejects.toBeInstanceOf(Error);
  });
});

interface Event {
  seq: number | null;
  label: string;
}

function sse(event: Event): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

function parseEvent(data: string): Event {
  return JSON.parse(data) as Event;
}

interface ScriptedConnection {
  stream?: ReadableStream<Uint8Array> | (() => ReadableStream<Uint8Array>)
  response?: Response
  error?: unknown
}

function scriptedClient(
  connections: ScriptedConnection[],
  calls: number[],
  statuses: StreamStatus[],
) {
  let index = 0;
  const options: ReconnectingStreamOptions<Event> = {
    connect: async (lastSeq) => {
      calls.push(lastSeq);
      const connection = connections[Math.min(index, connections.length - 1)]!;
      index += 1;
      if (connection.error !== undefined) throw connection.error;
      if (connection.response !== undefined) return connection.response;
      const stream = connection.stream;
      return typeof stream === "function" ? stream() : stream!;
    },
    parseData: parseEvent,
    selectSeq: (event) => event.seq,
    onEvent: () => undefined,
    onStatus: (status) => statuses.push(status),
    retry: { delayMs: () => 0 },
  };
  return options;
}

describe("runReconnectingStream", () => {
  it("reconnects from max seq, dedupes seq, dispatches seq-less events and stops on terminal", async () => {
    const calls: number[] = [];
    const statuses: StreamStatus[] = [];
    const seen: Event[] = [];
    let terminal = false;
    const options = scriptedClient(
      [
        {
          stream: streamFromText(
            sse({ seq: 1, label: "a" }) +
              sse({ seq: null, label: "live-1" }) +
              sse({ seq: 2, label: "b" }),
          ),
        },
        {
          stream: () =>
            new ReadableStream<Uint8Array>({
              start(controller) {
                controller.enqueue(
                  encoder.encode(
                    sse({ seq: 2, label: "dup" }) +
                      sse({ seq: null, label: "live-2" }) +
                      sse({ seq: 4, label: "d" }) +
                      sse({ seq: 3, label: "c" }) +
                      sse({ seq: 5, label: "end" }),
                  ),
                );
                // 保持打开，验证 terminal 会主动取消流。
              },
            }),
        },
      ],
      calls,
      statuses,
    );
    options.onEvent = (event) => {
      seen.push(event);
      if (event.label === "end") {
        terminal = true;
        return false;
      }
      return true;
    };

    const result = await runReconnectingStream(options);

    expect(result).toEqual({ reason: "terminal", lastError: null });
    expect(calls).toEqual([0, 2]);
    expect(seen.map((event) => event.label)).toEqual([
      "a",
      "live-1",
      "b",
      "live-2",
      "d",
      "c",
      "end",
    ]);
    expect(statuses).toEqual(["open", "reconnecting", "open", "closed"]);
  });

  it("ignores frames whose parseData returns null and retries when parseData throws", async () => {
    const calls: number[] = [];
    const statuses: StreamStatus[] = [];
    const seen: Event[] = [];
    const attempts: ScriptedConnection[] = [
      { stream: streamFromText("data: ignore\n\n") },
      { stream: streamFromText("data: bad\n\n") },
      { stream: streamFromText(sse({ seq: 1, label: "ok" })) },
      { stream: streamFromText(sse({ seq: 2, label: "end" })) },
    ];
    let attempt = 0;
    const result = await runReconnectingStream({
      connect: async (lastSeq) => {
        calls.push(lastSeq);
        const current = attempts[attempt]!;
        attempt += 1;
        const stream = current.stream!;
        return typeof stream === "function" ? stream() : stream;
      },
      parseData: (data) => {
        if (data === "ignore") return null;
        if (data === "bad") throw new Error("bad json");
        return parseEvent(data);
      },
      selectSeq: (event) => event.seq,
      onEvent: (event) => {
        seen.push(event);
        return event.label === "end" ? false : true;
      },
      onStatus: (status) => statuses.push(status),
      retry: { delayMs: () => 0 },
    });

    expect(result.reason).toBe("terminal");
    expect(calls).toEqual([0, 0, 0, 1]);
    expect(seen.map((event) => event.label)).toEqual(["ok", "end"]);
    expect(statuses).toEqual([
      "open",
      "reconnecting",
      "open",
      "reconnecting",
      "open",
      "reconnecting",
      "open",
      "closed",
    ]);
  });

  it("resets failure count after receiving a valid event", async () => {
    const delayCalls: number[] = [];
    let attempt = 0;
    const seen: Event[] = [];
    const result = await runReconnectingStream({
      connect: async () => {
        attempt += 1;
        if (attempt === 1) throw new Error("fail-1");
        if (attempt === 2) {
          return new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(encoder.encode(sse({ seq: 1, label: "a" })));
              controller.close();
            },
          });
        }
        if (attempt === 3) throw new Error("fail-after-event");
        return streamFromText(sse({ seq: 2, label: "end" }));
      },
      parseData: parseEvent,
      selectSeq: (event) => event.seq,
      onEvent: (event) => {
        seen.push(event);
        return event.label === "end" ? false : true;
      },
      retry: {
        delayMs: (failureIndex) => {
          delayCalls.push(failureIndex);
          return 0;
        },
      },
    });

    expect(result.reason).toBe("terminal");
    expect(seen.map((event) => event.label)).toEqual(["a", "end"]);
    // 第 2 次连接收到事件后失败计数清零：自然结束记为第 1 次失败（索引 0），
    // 第 3 次连接未收到事件即抛错，记为连续第 2 次失败（索引 1）。
    expect(delayCalls).toEqual([0, 0, 1]);
  });

  it("returns retries-exhausted with last error and stops retrying", async () => {
    const calls: number[] = [];
    const delayCalls: number[] = [];
    const statuses: StreamStatus[] = [];
    const errors = [new Error("one"), new Error("two"), new Error("three")];
    let attempt = 0;
    const result = await runReconnectingStream({
      connect: async (lastSeq) => {
        calls.push(lastSeq);
        const error = errors[Math.min(attempt, errors.length - 1)]!;
        attempt += 1;
        throw error;
      },
      parseData: parseEvent,
      selectSeq: (event) => event.seq,
      onEvent: () => undefined,
      onStatus: (status) => statuses.push(status),
      retry: {
        maxFailures: 2,
        delayMs: (failureIndex) => {
          delayCalls.push(failureIndex);
          return 0;
        },
      },
    });

    expect(result.reason).toBe("retries-exhausted");
    expect(result.lastError).toBe(errors[2]);
    expect(calls).toEqual([0, 0, 0]);
    expect(delayCalls).toEqual([0, 1]);
    expect(statuses).toEqual(["reconnecting", "reconnecting", "closed"]);
  });

  it("treats non-2xx Response as failure and natural close without terminal as failure", async () => {
    const calls: number[] = [];
    let attempt = 0;
    const result = await runReconnectingStream({
      connect: async (lastSeq) => {
        calls.push(lastSeq);
        attempt += 1;
        if (attempt === 1) {
          return new Response("nope", { status: 503 });
        }
        return streamFromText("");
      },
      parseData: parseEvent,
      selectSeq: (event) => event.seq,
      onEvent: () => undefined,
      retry: { maxFailures: 1, delayMs: () => 0 },
    });

    expect(result.reason).toBe("retries-exhausted");
    expect(result.lastError).toBeNull();
    expect(calls).toEqual([0, 0]);
  });

  it("aborts during reconnect wait without waiting for the timer", async () => {
    const controller = new AbortController();
    const statuses: StreamStatus[] = [];
    const promise = runReconnectingStream({
      connect: async () => {
        throw new Error("down");
      },
      parseData: parseEvent,
      selectSeq: (event) => event.seq,
      onEvent: () => undefined,
      onStatus: (status) => {
        statuses.push(status);
        if (status === "reconnecting") controller.abort();
      },
      retry: { delayMs: () => 60_000 },
      signal: controller.signal,
    });
    const result = await promise;
    expect(result.reason).toBe("aborted");
    expect(statuses).toEqual(["reconnecting", "closed"]);
  });

  it("aborts an open stream promptly and releases its lock", async () => {
    const controller = new AbortController();
    let cancelled = false;
    let releaseLocked: boolean | null = null;
    const statuses: StreamStatus[] = [];
    const result = await runReconnectingStream({
      connect: async () => {
        return new ReadableStream<Uint8Array>({
          start(stream) {
            stream.enqueue(encoder.encode(sse({ seq: 1, label: "a" })));
          },
          cancel() {
            cancelled = true;
          },
        });
      },
      parseData: parseEvent,
      selectSeq: (event) => event.seq,
      onEvent: () => {
        controller.abort();
        return true;
      },
      onStatus: (status) => statuses.push(status),
      retry: { delayMs: () => 0 },
      signal: controller.signal,
    });
    releaseLocked = cancelled;
    expect(result.reason).toBe("aborted");
    expect(releaseLocked).toBe(true);
    expect(statuses).toEqual(["open", "closed"]);
  });

  it("returns aborted immediately when signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const statuses: StreamStatus[] = [];
    let connected = false;
    const result = await runReconnectingStream({
      connect: async () => {
        connected = true;
        return streamFromText("");
      },
      parseData: parseEvent,
      selectSeq: (event) => event.seq,
      onEvent: () => undefined,
      onStatus: (status) => statuses.push(status),
      retry: { delayMs: () => 0 },
      signal: controller.signal,
    });
    expect(result.reason).toBe("aborted");
    expect(connected).toBe(false);
    expect(statuses).toEqual(["closed"]);
  });

  it("continues reconnecting indefinitely when maxFailures is omitted", async () => {
    let attempt = 0;
    const calls: number[] = [];
    const result = await runReconnectingStream({
      connect: async (lastSeq) => {
        calls.push(lastSeq);
        attempt += 1;
        if (attempt <= 4) throw new Error(`fail-${attempt}`);
        return streamFromText(sse({ seq: 9, label: "end" }));
      },
      parseData: parseEvent,
      selectSeq: (event) => event.seq,
      onEvent: (event) => (event.label === "end" ? false : true),
      retry: { delayMs: () => 0 },
    });
    expect(result.reason).toBe("terminal");
    expect(calls).toHaveLength(5);
  });

  it("ignores seq values at or below initialSeq", async () => {
    const seen: Event[] = [];
    const result = await runReconnectingStream({
      initialSeq: 5,
      connect: async () =>
        streamFromText(
          sse({ seq: 4, label: "old" }) +
            sse({ seq: 5, label: "same" }) +
            sse({ seq: 6, label: "new" }) +
            sse({ seq: 7, label: "end" }),
        ),
      parseData: parseEvent,
      selectSeq: (event) => event.seq,
      onEvent: (event) => {
        seen.push(event);
        return event.label === "end" ? false : true;
      },
      retry: { delayMs: () => 0 },
    });
    expect(result.reason).toBe("terminal");
    expect(seen.map((event) => event.label)).toEqual(["new", "end"]);
  });
});
