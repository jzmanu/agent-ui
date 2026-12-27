export async function readSseData(
  body: ReadableStream<Uint8Array>,
  onData: (data: string) => boolean | void,
  signal?: AbortSignal,
): Promise<void> {
  if (body === null || body === undefined) {
    throw new Error("事件流响应为空");
  }
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let dataLines: string[] = [];
  let finished = false;

  const onAbort = (): void => {
    void reader.cancel().catch(() => undefined);
  };
  if (signal !== undefined) {
    if (signal.aborted) {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
  }

  const dispatch = (): boolean => {
    if (dataLines.length === 0) return true;
    const data = dataLines.join("\n");
    dataLines = [];
    return onData(data) !== false;
  };

  const processLine = (line: string): boolean => {
    if (line === "") return dispatch();
    if (line.startsWith(":")) return true;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "data") dataLines.push(value);
    return true;
  };

  const processBuffer = (flush: boolean): boolean => {
    let index = 0;
    let consumed = 0;
    while (index < buffer.length) {
      const ch = buffer[index]!;
      if (ch === "\n") {
        const line = buffer.slice(consumed, index);
        index += 1;
        consumed = index;
        if (!processLine(line)) return false;
        continue;
      }
      if (ch === "\r") {
        if (index === buffer.length - 1 && !flush) break;
        const line = buffer.slice(consumed, index);
        if (buffer[index + 1] === "\n") index += 2;
        else index += 1;
        consumed = index;
        if (!processLine(line)) return false;
        continue;
      }
      index += 1;
    }
    buffer = buffer.slice(consumed);
    return true;
  };

  try {
    let stopped = false;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        processBuffer(true);
        finished = true;
        break;
      }
      if (value !== undefined) {
        buffer += decoder.decode(value, { stream: true });
        if (!processBuffer(false)) {
          stopped = true;
          break;
        }
      }
    }
    if (stopped) {
      try {
        await reader.cancel();
      } catch {
        // 取消底层流失败不覆盖正常停止。
      }
      finished = true;
    }
  } finally {
    if (signal !== undefined) {
      signal.removeEventListener("abort", onAbort);
    }
    if (!finished) {
      try {
        await reader.cancel();
      } catch {
        // 错误路径尽力取消底层流。
      }
    }
    try {
      reader.releaseLock();
    } catch {
      // reader 已被释放时忽略。
    }
  }
}

export type StreamStatus = "open" | "reconnecting" | "closed";

export interface ReconnectingStreamOptions<TEvent> {
  initialSeq?: number;
  connect: (
    lastSeq: number,
    signal: AbortSignal,
  ) => Promise<Response | ReadableStream<Uint8Array>>;
  parseData: (data: string) => TEvent | null;
  selectSeq: (event: TEvent) => number | null;
  onEvent: (event: TEvent) => boolean | void;
  onStatus?: (status: StreamStatus) => void;
  retry: {
    delayMs: (failureIndex: number) => number;
    maxFailures?: number;
  };
  signal?: AbortSignal;
}

export type StreamEndReason = "terminal" | "aborted" | "retries-exhausted";

export interface ReconnectingStreamResult {
  reason: StreamEndReason;
  lastError: unknown | null;
}

function isReadableStream(
  value: Response | ReadableStream<Uint8Array>,
): value is ReadableStream<Uint8Array> {
  return (
    typeof (value as ReadableStream<Uint8Array>).getReader === "function"
  );
}

function waitDelay(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  if (ms <= 0) return Promise.resolve(true);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      resolve(ok);
    };
    const onAbort = (): void => finish(false);
    const timer = setTimeout(() => finish(true), ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function runReconnectingStream<TEvent>(
  options: ReconnectingStreamOptions<TEvent>,
): Promise<ReconnectingStreamResult> {
  const externalSignal = options.signal;
  const initialSeq = options.initialSeq ?? 0;
  const seen = new Set<number>();
  let lastSeq = initialSeq;
  let failures = 0;
  let statusClosed = false;
  let lastError: unknown | null = null;

  const emitStatus = (status: StreamStatus): void => {
    if (status === "closed") {
      if (statusClosed) return;
      statusClosed = true;
    }
    options.onStatus?.(status);
  };

  if (externalSignal?.aborted) {
    emitStatus("closed");
    return { reason: "aborted", lastError: null };
  }

  try {
    for (;;) {
      if (externalSignal?.aborted) {
        return { reason: "aborted", lastError: null };
      }

      const attempt = new AbortController();
      const onExternalAbort = (): void => attempt.abort();
      externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

      let connectionError: unknown | null = null;
      let terminal = false;
      try {
        const connection = await options.connect(lastSeq, attempt.signal);
        if (attempt.signal.aborted || externalSignal?.aborted) {
          if (isReadableStream(connection)) {
            await connection.cancel().catch(() => undefined);
          } else if (connection.body !== null) {
            await connection.body?.cancel().catch(() => undefined);
          }
          return { reason: "aborted", lastError: null };
        }

        let body: ReadableStream<Uint8Array>;
        if (isReadableStream(connection)) {
          body = connection;
        } else {
          if (!connection.ok) {
            throw new Error(`HTTP ${connection.status}`);
          }
          if (connection.body === null) {
            throw new Error("事件流响应为空");
          }
          body = connection.body;
        }

        emitStatus("open");
        await readSseData(
          body,
          (data) => {
            if (attempt.signal.aborted || externalSignal?.aborted) return false;
            const event = options.parseData(data);
            if (event === null) return true;
            const seq = options.selectSeq(event);
            if (seq !== null) {
              if (seq <= initialSeq || seen.has(seq)) return true;
              seen.add(seq);
              if (seq > lastSeq) lastSeq = seq;
            }
            failures = 0;
            if (options.onEvent(event) === false) {
              terminal = true;
              return false;
            }
            return true;
          },
          attempt.signal,
        );
      } catch (error) {
        connectionError = error;
      } finally {
        externalSignal?.removeEventListener("abort", onExternalAbort);
      }

      if (terminal) {
        return { reason: "terminal", lastError: null };
      }
      if (externalSignal?.aborted || attempt.signal.aborted) {
        return { reason: "aborted", lastError: null };
      }

      failures += 1;
      lastError = connectionError ?? null;
      const maxFailures = options.retry.maxFailures;
      if (maxFailures !== undefined && failures > maxFailures) {
        return { reason: "retries-exhausted", lastError };
      }

      emitStatus("reconnecting");
      const delay = options.retry.delayMs(failures - 1);
      const waited = await waitDelay(Math.max(0, delay), externalSignal);
      if (!waited || externalSignal?.aborted) {
        return { reason: "aborted", lastError: null };
      }
    }
  } finally {
    emitStatus("closed");
  }
}
