import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_THINKING_BOT_GLOW,
  DEFAULT_THINKING_BOT_PALETTE,
  DEFAULT_THINKING_BOT_SPEED,
  DEFAULT_THINKING_BOT_VARIANT,
  THINKING_BOT_MOTION_VARIANTS,
  drawThinkingBot,
  mountThinkingBot,
  thinkingBotFrameAt,
} from "../src/thinking-bot.js";

function isFiniteFrame(frame: ReturnType<typeof thinkingBotFrameAt>): boolean {
  const values = [
    frame.timeMs,
    frame.head.rotateX,
    frame.head.rotateY,
    frame.head.rotateZ,
    frame.head.translateX,
    frame.head.translateY,
    frame.eyes.x,
    frame.eyes.y,
    frame.eyes.openness,
    frame.eyes.glow,
    frame.antenna.sway,
    frame.antenna.glow,
    frame.thought.angle,
    frame.thought.pulse,
  ];
  return values.every((value) => Number.isFinite(value));
}

describe("thinkingBotFrameAt", () => {
  it("is deterministic, finite and bounded over time", () => {
    const samples = Array.from({ length: 400 }, (_, index) =>
      thinkingBotFrameAt(index * 25),
    );
    for (const frame of samples) {
      expect(isFiniteFrame(frame)).toBe(true);
      expect(Math.abs(frame.head.rotateY)).toBeLessThanOrEqual(0.45);
      expect(Math.abs(frame.head.rotateX)).toBeLessThanOrEqual(0.25);
      expect(Math.abs(frame.head.rotateZ)).toBeLessThanOrEqual(0.15);
      expect(Math.abs(frame.head.translateY)).toBeLessThanOrEqual(0.6);
      expect(frame.eyes.x).toBeGreaterThanOrEqual(-1);
      expect(frame.eyes.x).toBeLessThanOrEqual(1);
      expect(frame.eyes.y).toBeGreaterThanOrEqual(-1);
      expect(frame.eyes.y).toBeLessThanOrEqual(1);
      expect(frame.eyes.openness).toBeGreaterThanOrEqual(0);
      expect(frame.eyes.openness).toBeLessThanOrEqual(1);
      expect(frame.eyes.glow).toBeGreaterThanOrEqual(0);
      expect(frame.eyes.glow).toBeLessThanOrEqual(1);
      expect(Math.abs(frame.antenna.sway)).toBeLessThanOrEqual(1);
      expect(frame.antenna.glow).toBeGreaterThanOrEqual(0);
      expect(frame.antenna.glow).toBeLessThanOrEqual(1);
      expect(frame.thought.pulse).toBeGreaterThanOrEqual(0);
      expect(frame.thought.pulse).toBeLessThanOrEqual(1);
    }
    expect(thinkingBotFrameAt(1234)).toEqual(thinkingBotFrameAt(1234));
  });

  it("moves head, scans eyes, blinks and pulses over time", () => {
    const samples = Array.from({ length: 1000 }, (_, index) =>
      thinkingBotFrameAt(index * 20),
    );
    expect(new Set(samples.map((frame) => frame.head.rotateY)).size).toBeGreaterThan(20);
    expect(Math.min(...samples.map((frame) => frame.eyes.x))).toBeLessThan(-0.3);
    expect(Math.max(...samples.map((frame) => frame.eyes.x))).toBeGreaterThan(0.3);
    expect(Math.min(...samples.map((frame) => frame.eyes.openness))).toBeLessThan(0.2);
    const openSamples = samples.filter((frame) => frame.eyes.openness > 0.8);
    expect(openSamples.length).toBeGreaterThan(samples.length * 0.8);
    expect(new Set(samples.map((frame) => frame.thought.angle)).size).toBeGreaterThan(20);
  });

  it("exposes selectable motion variants with a default and distinct bounded animation", () => {
    expect(DEFAULT_THINKING_BOT_VARIANT).toBe("figure8");
    expect(THINKING_BOT_MOTION_VARIANTS).toEqual([
      "figure8",
      "inspect",
      "sway",
    ]);
    expect(thinkingBotFrameAt(1000)).toEqual(
      thinkingBotFrameAt(1000, { variant: DEFAULT_THINKING_BOT_VARIANT }),
    );
    const atSameTime = THINKING_BOT_MOTION_VARIANTS.map((variant) =>
      JSON.stringify(thinkingBotFrameAt(1000, { variant })),
    );
    expect(new Set(atSameTime).size).toBe(THINKING_BOT_MOTION_VARIANTS.length);
    for (const variant of THINKING_BOT_MOTION_VARIANTS) {
      const samples = Array.from({ length: 250 }, (_, index) =>
        thinkingBotFrameAt(index * 20, { variant }),
      );
      for (const frame of samples) {
        expect(isFiniteFrame(frame), variant).toBe(true);
        expect(Number.isFinite(frame.head.scaleX), variant).toBe(true);
        expect(Number.isFinite(frame.head.scaleY), variant).toBe(true);
        expect(frame.head.scaleX, variant).toBeGreaterThan(0.7);
        expect(frame.head.scaleX, variant).toBeLessThan(1.4);
        expect(frame.head.scaleY, variant).toBeGreaterThan(0.7);
        expect(frame.head.scaleY, variant).toBeLessThan(1.4);
      }
    }
  });

  it("supports mixed horizontal and vertical motion variants", () => {
    for (const variant of THINKING_BOT_MOTION_VARIANTS) {
      const samples = Array.from({ length: 300 }, (_, index) =>
        thinkingBotFrameAt(index * 20, { variant }),
      );
      for (const frame of samples) {
        expect(Number.isFinite(frame.head.translateX), variant).toBe(true);
        expect(Number.isFinite(frame.head.translateY), variant).toBe(true);
        expect(isFiniteFrame(frame), variant).toBe(true);
      }
      const xs = samples.map((frame) => frame.eyes.x);
      const ys = samples.map((frame) => frame.eyes.y);
      expect(Math.max(...xs) - Math.min(...xs), variant).toBeGreaterThan(0.5);
      expect(Math.max(...ys) - Math.min(...ys), variant).toBeGreaterThan(0.25);
      const bob = samples.map((frame) => frame.head.translateY);
      expect(Math.max(...bob) - Math.min(...bob), variant).toBeGreaterThan(0.3);
      const sway = samples.map((frame) => frame.head.translateX);
      expect(Math.max(...sway) - Math.min(...sway), variant).toBeGreaterThan(0.3);
    }
  });

  it("supports configurable speed with clamping and default 1x", () => {
    expect(DEFAULT_THINKING_BOT_SPEED).toBe(1);
    const fast = thinkingBotFrameAt(500, { speed: 2 });
    const normal = thinkingBotFrameAt(1000, { speed: 1 });
    expect(fast.head).toEqual(normal.head);
    expect(fast.eyes).toEqual(normal.eyes);
    expect(fast.antenna).toEqual(normal.antenna);
    expect(fast.thought).toEqual(normal.thought);
    expect(thinkingBotFrameAt(500, { speed: 1 })).toEqual(
      thinkingBotFrameAt(500, { speed: DEFAULT_THINKING_BOT_SPEED }),
    );
    const invalid = thinkingBotFrameAt(500, { speed: Number.NaN });
    expect(invalid.head).toEqual(thinkingBotFrameAt(500, { speed: 1 }).head);
    expect(thinkingBotFrameAt(500, { speed: -2 }).head).toEqual(
      thinkingBotFrameAt(500, { speed: 0.1 }).head,
    );
    expect(thinkingBotFrameAt(500, { speed: 100 }).head).toEqual(
      thinkingBotFrameAt(500, { speed: 4 }).head,
    );
    const reduced = thinkingBotFrameAt(0, {
      reducedMotion: true,
      speed: 3,
    });
    expect(reduced.eyes.openness).toBe(1);
    expect(reduced.head.rotateY).toBe(0);
  });

  it("returns a calm static frame in reduced-motion mode", () => {
    const first = thinkingBotFrameAt(0, { reducedMotion: true });
    const later = thinkingBotFrameAt(5000, { reducedMotion: true });
    expect(later).toEqual(first);
    expect(first.timeMs).toBe(0);
    expect(first.head.rotateX).toBe(0);
    expect(first.head.rotateY).toBe(0);
    expect(first.head.rotateZ).toBe(0);
    expect(first.head.translateX).toBe(0);
    expect(first.head.translateY).toBe(0);
    expect(first.eyes.openness).toBe(1);
    expect(first.antenna.sway).toBe(0);
  });
});

function createFakeCtx() {
  const calls: unknown[] = [];
  const target: Record<string, unknown> = {};
  const numericMethods = new Set([
    "translate",
    "scale",
    "rotate",
    "moveTo",
    "lineTo",
    "arc",
    "ellipse",
    "createLinearGradient",
    "createRadialGradient",
    "arcTo",
    "quadraticCurveTo",
    "bezierCurveTo",
  ]);
  const methods = [
    "save",
    "restore",
    "beginPath",
    "closePath",
    "fill",
    "stroke",
    "arc",
    "ellipse",
    "moveTo",
    "lineTo",
    "roundRect",
    "rect",
    "fillRect",
    "strokeRect",
    "translate",
    "scale",
    "rotate",
    "clip",
    "setLineDash",
    "clearRect",
    "setTransform",
    "createLinearGradient",
    "createRadialGradient",
  ];
  for (const name of methods) {
    target[name] = (...args: unknown[]) => {
      calls.push([name, ...args]);
      if (numericMethods.has(name)) {
        for (const arg of args) {
          if (typeof arg === "number") {
            if (!Number.isFinite(arg)) throw new Error(`${name} got ${arg}`);
          }
        }
      }
      if (name === "createLinearGradient" || name === "createRadialGradient") {
        return { addColorStop: () => undefined };
      }
      return undefined;
    };
  }
  for (const prop of [
    "fillStyle",
    "strokeStyle",
    "lineWidth",
    "globalAlpha",
    "shadowColor",
    "shadowBlur",
    "lineCap",
    "lineJoin",
  ]) {
    let value: unknown;
    Object.defineProperty(target, prop, {
      get: () => value,
      set: (next) => {
        value = next;
        calls.push(["set:" + prop, next]);
      },
    });
  }
  return { ctx: target as unknown as CanvasRenderingContext2D, calls };
}

describe("drawThinkingBot", () => {
  it("draws a deterministic frame with balanced save/restore and no NaN", () => {
    const { ctx, calls } = createFakeCtx();
    drawThinkingBot(ctx, thinkingBotFrameAt(120), 64, 64);
    expect(calls.filter((call) => Array.isArray(call) && call[0] === "save").length).toBe(
      calls.filter((call) => Array.isArray(call) && call[0] === "restore").length,
    );
    expect(calls.some((call) => Array.isArray(call) && call[0] === "fill")).toBe(true);
    expect(
      calls.some((call) => Array.isArray(call) && (call[0] === "ellipse" || call[0] === "arc")),
    ).toBe(true);
  });

  it("draws a spherical bot with no rectangular shell", () => {
    const { ctx, calls } = createFakeCtx();
    drawThinkingBot(ctx, thinkingBotFrameAt(300), 64, 64);
    expect(
      calls.some((call) => Array.isArray(call) && call[0] === "roundRect"),
    ).toBe(false);
    expect(
      calls.some((call) => Array.isArray(call) && call[0] === "stroke"),
    ).toBe(false);
    expect(
      calls.filter(
        (call) =>
          Array.isArray(call) &&
          (call[0] === "arc" || call[0] === "ellipse"),
      ).length,
    ).toBeGreaterThanOrEqual(2);
  });

  it("disables glow by default and supports opt-in glow with configurable radius", () => {
    expect(DEFAULT_THINKING_BOT_GLOW).toEqual({ enabled: false, radius: 0.5 });
    const off = createFakeCtx();
    drawThinkingBot(off.ctx, thinkingBotFrameAt(300), 64, 64);
    const blurOff = off.calls
      .filter(
        (call): call is [string, number] =>
          Array.isArray(call) && call[0] === "set:shadowBlur",
      )
      .map((call) => call[1]);
    expect(blurOff.every((value) => value === 0)).toBe(true);
    expect(
      off.calls.some(
        (call) =>
          Array.isArray(call) &&
          call[0] === "arc" &&
          Math.abs((call[3] as number) - 64 * 0.5) < 0.01,
      ),
    ).toBe(false);

    const disabledWithRadius = createFakeCtx();
    drawThinkingBot(disabledWithRadius.ctx, thinkingBotFrameAt(300), 64, 64, {
      glow: { enabled: false, radius: 0.8 },
    });
    expect(
      disabledWithRadius.calls.some(
        (call) =>
          Array.isArray(call) &&
          call[0] === "set:shadowBlur" &&
          typeof call[1] === "number" &&
          call[1] > 0,
      ),
    ).toBe(false);

    const enabled = createFakeCtx();
    drawThinkingBot(enabled.ctx, thinkingBotFrameAt(300), 64, 64, {
      glow: { enabled: true, radius: 0.8 },
    });
    expect(
      enabled.calls.some(
        (call) =>
          Array.isArray(call) &&
          call[0] === "set:shadowBlur" &&
          typeof call[1] === "number" &&
          call[1] > 0,
      ),
    ).toBe(true);
    expect(
      enabled.calls.some(
        (call) =>
          Array.isArray(call) &&
          call[0] === "arc" &&
          Math.abs((call[3] as number) - 64 * 0.8) < 0.01,
      ),
    ).toBe(true);
  });

  it("applies palette overrides and handles zero or tiny sizes safely", () => {
    const { ctx, calls } = createFakeCtx();
    const palette = { ...DEFAULT_THINKING_BOT_PALETTE, eye: "#123456" };
    drawThinkingBot(ctx, thinkingBotFrameAt(200), 48, 48, { palette });
    expect(calls.some((call) => call instanceof Array && call[1] === "#123456")).toBe(
      true,
    );
    expect(() => drawThinkingBot(ctx, thinkingBotFrameAt(0), 0, 0)).not.toThrow();
    expect(() => drawThinkingBot(ctx, thinkingBotFrameAt(0), 1, 1)).not.toThrow();
  });

  it("draws blinking eyes differently from open eyes", () => {
    const open = createFakeCtx();
    drawThinkingBot(
      open.ctx,
      { ...thinkingBotFrameAt(100), eyes: { ...thinkingBotFrameAt(100).eyes, openness: 1 } },
      64,
      64,
    );
    const closed = createFakeCtx();
    drawThinkingBot(
      closed.ctx,
      { ...thinkingBotFrameAt(100), eyes: { ...thinkingBotFrameAt(100).eyes, openness: 0 } },
      64,
      64,
    );
    expect(JSON.stringify(open.calls)).not.toBe(JSON.stringify(closed.calls));
  });
});

function createFakeCanvas() {
  const { ctx, calls } = createFakeCtx();
  const canvas = {
    width: 0,
    height: 0,
    clientWidth: 48,
    clientHeight: 48,
    getContext: () => ctx,
  };
  return { canvas: canvas as unknown as HTMLCanvasElement, calls };
}

describe("mountThinkingBot", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("draws one static frame in reduced motion, sizes for DPR and destroys cleanly", () => {
    const raf = vi.fn(() => 1);
    const cancel = vi.fn();
    vi.stubGlobal("requestAnimationFrame", raf);
    vi.stubGlobal("cancelAnimationFrame", cancel);
    vi.stubGlobal("devicePixelRatio", 2);
    vi.stubGlobal("matchMedia", undefined);
    const { canvas, calls } = createFakeCanvas();
    const handle = mountThinkingBot(canvas, { reducedMotion: true });
    expect(raf).not.toHaveBeenCalled();
    expect(canvas.width).toBe(96);
    expect(canvas.height).toBe(96);
    expect(calls.some((call) => Array.isArray(call) && call[0] === "fill")).toBe(
      true,
    );
    handle.setReducedMotion(true);
    handle.redraw();
    handle.destroy();
    handle.destroy();
    expect(cancel).not.toHaveBeenCalled();
  });

  it("drives animation through requestAnimationFrame and cancels on destroy", () => {
    let callback: (timestamp: number) => void = () => undefined;
    const raf = vi.fn((handler: (timestamp: number) => void) => {
      callback = handler;
      return 7;
    });
    const cancel = vi.fn();
    vi.stubGlobal("requestAnimationFrame", raf);
    vi.stubGlobal("cancelAnimationFrame", cancel);
    vi.stubGlobal("devicePixelRatio", 1);
    vi.stubGlobal("matchMedia", undefined);
    const { canvas, calls } = createFakeCanvas();
    const handle = mountThinkingBot(canvas);
    expect(raf).toHaveBeenCalledTimes(1);
    expect(calls.some((call) => Array.isArray(call) && call[0] === "fill")).toBe(
      false,
    );
    callback(100);
    expect(calls.some((call) => Array.isArray(call) && call[0] === "fill")).toBe(
      true,
    );
    expect(raf).toHaveBeenCalledTimes(2);
    handle.setPalette({ eye: "#abcdef" });
    callback(150);
    expect(calls.some((call) => call instanceof Array && call[1] === "#abcdef")).toBe(
      true,
    );
    handle.destroy();
    expect(cancel).toHaveBeenCalledWith(7);
    handle.destroy();
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
