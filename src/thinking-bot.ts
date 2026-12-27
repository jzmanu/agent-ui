const TAU = Math.PI * 2;

export const THINKING_BOT_MOTION_VARIANTS = [
  "figure8",
  "inspect",
  "sway",
] as const;

export type ThinkingBotMotionVariant =
  (typeof THINKING_BOT_MOTION_VARIANTS)[number];

export const DEFAULT_THINKING_BOT_VARIANT: ThinkingBotMotionVariant = "figure8";
export const DEFAULT_THINKING_BOT_SPEED = 1;

function normalizeSpeed(speed: number | undefined): number {
  if (typeof speed !== "number" || !Number.isFinite(speed)) {
    return DEFAULT_THINKING_BOT_SPEED;
  }
  return clamp(speed, 0.1, 4);
}

export interface ThinkingBotHeadPose {
  rotateX: number;
  rotateY: number;
  rotateZ: number;
  translateX: number;
  translateY: number;
  scaleX: number;
  scaleY: number;
}

export interface ThinkingBotEyeState {
  x: number;
  y: number;
  openness: number;
  glow: number;
}

export interface ThinkingBotAntennaState {
  sway: number;
  glow: number;
}

export interface ThinkingBotThoughtState {
  angle: number;
  pulse: number;
}

export interface ThinkingBotFrame {
  timeMs: number;
  head: ThinkingBotHeadPose;
  eyes: ThinkingBotEyeState;
  antenna: ThinkingBotAntennaState;
  thought: ThinkingBotThoughtState;
}

export interface ThinkingBotFrameOptions {
  reducedMotion?: boolean;
  variant?: ThinkingBotMotionVariant;
  /** 动画速度倍率；默认 1，限制在 0.1–4。 */
  speed?: number;
}

function blinkCurve(t: number, period: number, width: number): number {
  const cycle = ((t % period) + period) % period;
  return cycle < width
    ? Math.abs(Math.cos((Math.PI * cycle) / width))
    : 1;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function thinkingBotFrameAt(
  timeMs: number,
  options: ThinkingBotFrameOptions = {},
): ThinkingBotFrame {
  if (options.reducedMotion === true) {
    return {
      timeMs: 0,
      head: {
        rotateX: 0,
        rotateY: 0,
        rotateZ: 0,
        translateX: 0,
        translateY: 0,
        scaleX: 1,
        scaleY: 1,
      },
      eyes: { x: 0, y: 0, openness: 1, glow: 0.85 },
      antenna: { sway: 0, glow: 0.7 },
      thought: { angle: 0, pulse: 0.5 },
    };
  }
  const t = (Math.max(0, timeMs) / 1000) * normalizeSpeed(options.speed);
  const variant = options.variant ?? DEFAULT_THINKING_BOT_VARIANT;
  if (variant === "figure8") {
    const a = t * 1.7;
    const breath = Math.sin(t * 2.0);
    return {
      timeMs: Math.max(0, timeMs),
      head: {
        rotateX: Math.sin(a * 2) * 0.14,
        rotateY: Math.sin(a) * 0.22,
        rotateZ: Math.sin(a) * 0.08,
        translateX: Math.sin(a) * 0.62,
        translateY: Math.sin(a * 2) * 0.58,
        scaleX: 1 + breath * 0.04,
        scaleY: 1 + breath * 0.04,
      },
      eyes: {
        x: Math.sin(a) * 0.62,
        y: Math.sin(a * 2) * 0.32,
        openness: blinkCurve(t, 3.0, 0.13),
        glow: 0.5 + 0.5 * Math.sin(t * 3.4),
      },
      antenna: {
        sway: Math.sin(a) * 0.5,
        glow: 0.5 + 0.5 * Math.sin(t * 3.0) ** 2,
      },
      thought: {
        angle: ((a % TAU) + TAU) % TAU,
        pulse: 0.5 + 0.5 * breath,
      },
    };
  }
  if (variant === "inspect") {
    const targets = [
      { x: -0.55, y: -0.12 },
      { x: 0, y: -0.36 },
      { x: 0.55, y: -0.12 },
      { x: 0, y: 0.26 },
      { x: 0, y: 0 },
    ] as const;
    const stepDuration = 0.85;
    const index = Math.floor(t / stepDuration) % targets.length;
    const phase = (t % stepDuration) / stepDuration;
    const from = targets[index]!;
    const to = targets[(index + 1) % targets.length]!;
    const movePhase = Math.min(1, phase / 0.45);
    const eased =
      movePhase < 0.5
        ? 2 * movePhase * movePhase
        : 1 - (-2 * movePhase + 2) ** 2 / 2;
    const eyeX = from.x + (to.x - from.x) * eased;
    const eyeY = from.y + (to.y - from.y) * eased;
    const holdBob = Math.sin(phase * Math.PI);
    return {
      timeMs: Math.max(0, timeMs),
      head: {
        rotateX: eyeY * 0.3,
        rotateY: eyeX * 0.34,
        rotateZ: eyeX * 0.08,
        translateX: eyeX * 0.5,
        translateY: eyeY * 0.45 - holdBob * 0.35,
        scaleX: 1 + holdBob * 0.03,
        scaleY: 1 + holdBob * 0.03,
      },
      eyes: {
        x: eyeX,
        y: eyeY,
        openness: blinkCurve(t, 1.7, 0.12),
        glow: 0.5 + 0.5 * holdBob,
      },
      antenna: {
        sway: eyeX * 0.7,
        glow: 0.5 + 0.5 * holdBob,
      },
      thought: {
        angle: ((t * 1.5) % TAU + TAU) % TAU,
        pulse: holdBob,
      },
    };
  }
  if (variant === "sway") {
    const hop = Math.abs(Math.sin(t * 3));
    const landing = (1 - hop) ** 3;
    const sway = Math.sin(t * 1.8);
    const stretch = Math.sin(t * 6) * 0.045;
    const blink = blinkCurve(t, 3.2, 0.13);
    return {
      timeMs: Math.max(0, timeMs),
      head: {
        rotateX: hop * 0.08 - 0.03,
        rotateY: sway * 0.25,
        rotateZ: sway * 0.12 + Math.sin(t * 3) * 0.04,
        translateX: sway * 0.8,
        translateY: -hop * 1.05,
        scaleX: 1 + landing * 0.13 - stretch,
        scaleY: 1 - landing * 0.15 + stretch,
      },
      eyes: {
        x: sway * 0.38,
        y: -0.14 + Math.sin(t * 3 + 0.5) * 0.24,
        openness: Math.max(0.12, Math.min(blink, 1 - landing * 0.65)),
        glow: 0.5 + 0.5 * hop,
      },
      antenna: {
        sway: sway * 0.6,
        glow: 0.4 + 0.6 * hop,
      },
      thought: {
        angle: ((t * 2.2) % TAU + TAU) % TAU,
        pulse: hop,
      },
    };
  }
  return thinkingBotFrameAt(timeMs, { variant: "figure8" });
}

export interface ThinkingBotPalette {
  head: string;
  headShade: string;
  face: string;
  faceShade: string;
  eye: string;
  eyeGlow: string;
  antenna: string;
  accent: string;
  outline: string;
}

export const DEFAULT_THINKING_BOT_PALETTE: Readonly<ThinkingBotPalette> = {
  head: "#4d7fbd",
  headShade: "#16263f",
  face: "#0b1320",
  faceShade: "#15233a",
  eye: "#7ee7ff",
  eyeGlow: "#38bdf8",
  antenna: "#fbbf24",
  accent: "#a78bfa",
  outline: "#86b4ea",
};

export interface ThinkingBotGlowOptions {
  /** 是否启用发光；默认 false。 */
  enabled?: boolean;
  /** 发光半径相对画布短边的比例；默认 0.5，范围限制在 0.05–2。 */
  radius?: number;
}

export const DEFAULT_THINKING_BOT_GLOW = {
  enabled: false,
  radius: 0.5,
} as const;

export interface ThinkingBotDrawOptions {
  palette?: Partial<ThinkingBotPalette>;
  glow?: ThinkingBotGlowOptions;
}

function resolvePalette(
  palette?: Partial<ThinkingBotPalette>,
): ThinkingBotPalette {
  return {
    head: palette?.head ?? DEFAULT_THINKING_BOT_PALETTE.head,
    headShade: palette?.headShade ?? DEFAULT_THINKING_BOT_PALETTE.headShade,
    face: palette?.face ?? DEFAULT_THINKING_BOT_PALETTE.face,
    faceShade: palette?.faceShade ?? DEFAULT_THINKING_BOT_PALETTE.faceShade,
    eye: palette?.eye ?? DEFAULT_THINKING_BOT_PALETTE.eye,
    eyeGlow: palette?.eyeGlow ?? DEFAULT_THINKING_BOT_PALETTE.eyeGlow,
    antenna: palette?.antenna ?? DEFAULT_THINKING_BOT_PALETTE.antenna,
    accent: palette?.accent ?? DEFAULT_THINKING_BOT_PALETTE.accent,
    outline: palette?.outline ?? DEFAULT_THINKING_BOT_PALETTE.outline,
  };
}

export function drawThinkingBot(
  ctx: CanvasRenderingContext2D,
  frame: ThinkingBotFrame,
  width: number,
  height: number,
  options: ThinkingBotDrawOptions = {},
): void {
  if (!(width > 0) || !(height > 0)) return;
  const palette = resolvePalette(options.palette);
  const unit = Math.min(width, height);
  const centerX = width / 2;
  const centerY = height / 2;
  const swayX = frame.head.translateX * unit * 0.12;
  const bob = frame.head.translateY * unit * 0.06;
  const glowEnabled =
    options.glow?.enabled ?? DEFAULT_THINKING_BOT_GLOW.enabled;
  const requestedGlowRadius = options.glow?.radius;
  const glowRatio =
    typeof requestedGlowRadius === "number" &&
    Number.isFinite(requestedGlowRadius)
      ? clamp(requestedGlowRadius, 0.05, 2)
      : DEFAULT_THINKING_BOT_GLOW.radius;
  const glowRadius = unit * glowRatio;

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // 可选的外发光（默认关闭）
  if (glowEnabled) {
    ctx.save();
    ctx.translate(centerX + swayX, centerY + bob);
    ctx.globalAlpha = 0.22 + frame.thought.pulse * 0.18;
    const halo = ctx.createRadialGradient(
      0,
      0,
      unit * 0.08,
      0,
      0,
      glowRadius,
    );
    halo.addColorStop(0, palette.eyeGlow);
    halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, glowRadius, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(centerX + swayX, centerY + bob);
  ctx.rotate(frame.head.rotateZ);
  ctx.scale(
    (1 - Math.abs(frame.head.rotateY) * 0.1) * frame.head.scaleX,
    (1 - Math.abs(frame.head.rotateX) * 0.07) * frame.head.scaleY,
  );

  const radius = unit * 0.34;
  const lightX = frame.head.rotateY * radius * 0.55;
  const lightY = -radius * 0.36 + frame.head.rotateX * radius * 0.45;

  // 球形本体：径向渐变 + 随 3D 转动移动的高光
  ctx.save();
  if (glowEnabled) {
    ctx.shadowColor = "rgba(0,0,0,0.42)";
    ctx.shadowBlur = glowRadius * 0.25;
    ctx.shadowOffsetY = unit * 0.025;
  }
  const body = ctx.createRadialGradient(
    lightX,
    lightY,
    radius * 0.06,
    0,
    0,
    radius * 1.06,
  );
  body.addColorStop(0, palette.head);
  body.addColorStop(0.45, palette.headShade);
  body.addColorStop(1, "#060b13");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.fill();
  ctx.restore();

  // 高光斑
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.ellipse(
    lightX * 0.65,
    lightY * 0.75,
    radius * 0.24,
    radius * 0.13,
    frame.head.rotateZ - 0.5,
    0,
    TAU,
  );
  ctx.fill();
  ctx.restore();

  // 眼睛：视线随 eyes.x / eyes.y 偏移，眨眼缩放高度
  const eyeGap = radius * 0.36;
  const gazeX = frame.eyes.x * radius * 0.18;
  const gazeY = -radius * 0.02 + frame.eyes.y * radius * 0.12;
  const openness = Math.max(0.08, frame.eyes.openness);
  const eyeRx = radius * 0.17;
  const eyeRy = Math.max(unit * 0.007, radius * 0.23 * openness);
  for (const side of [-1, 1] as const) {
    const ex = side * eyeGap + gazeX;
    const ey = gazeY;
    ctx.save();
    ctx.fillStyle = palette.eye;
    if (glowEnabled) {
      ctx.shadowColor = palette.eyeGlow;
      ctx.shadowBlur = glowRadius * (0.1 + frame.eyes.glow * 0.22);
    }
    ctx.beginPath();
    ctx.ellipse(ex, ey, eyeRx, eyeRy, 0, 0, TAU);
    ctx.fill();
    if (frame.eyes.openness > 0.35) {
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = "#ffffff";
      if (glowEnabled) ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.ellipse(
        ex - eyeRx * 0.32,
        ey - eyeRy * 0.32,
        eyeRx * 0.24,
        Math.max(unit * 0.004, eyeRy * 0.24),
        0,
        0,
        TAU,
      );
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore();
  ctx.restore();
}

export interface ThinkingBotMountOptions extends ThinkingBotDrawOptions {
  width?: number;
  height?: number;
  reducedMotion?: boolean;
  variant?: ThinkingBotMotionVariant;
  /** 动画速度倍率；默认 1，限制在 0.1–4。 */
  speed?: number;
  /** 是否遵循系统 prefers-reduced-motion，默认 true。 */
  respectReducedMotion?: boolean;
}

export interface ThinkingBotHandle {
  destroy(): void;
  setPalette(palette: Partial<ThinkingBotPalette>): void;
  setGlow(glow: ThinkingBotGlowOptions | undefined): void;
  setVariant(variant: ThinkingBotMotionVariant): void;
  setSpeed(speed: number): void;
  setReducedMotion(reduced: boolean): void;
  redraw(): void;
}

export function mountThinkingBot(
  canvas: HTMLCanvasElement,
  options: ThinkingBotMountOptions = {},
): ThinkingBotHandle {
  const ctx = canvas.getContext("2d");
  let palette: Partial<ThinkingBotPalette> = { ...options.palette };
  let glow: ThinkingBotGlowOptions | undefined =
    options.glow === undefined ? undefined : { ...options.glow };
  let variant: ThinkingBotMotionVariant =
    options.variant ?? DEFAULT_THINKING_BOT_VARIANT;
  let speed = normalizeSpeed(options.speed);
  let manualReduced = options.reducedMotion === true;
  let destroyed = false;
  let rafId: number | null = null;
  let resizeObserver: ResizeObserver | null = null;

  const mediaQuery =
    typeof globalThis.matchMedia === "function"
      ? globalThis.matchMedia("(prefers-reduced-motion: reduce)")
      : null;

  function isReduced(): boolean {
    if (manualReduced) return true;
    return options.respectReducedMotion !== false && mediaQuery?.matches === true;
  }

  function sizeOf(): { width: number; height: number } {
    const width =
      options.width ??
      (canvas.clientWidth > 0 ? canvas.clientWidth : 64);
    const height =
      options.height ??
      (canvas.clientHeight > 0 ? canvas.clientHeight : width);
    return { width, height };
  }

  function drawAt(timeMs: number): void {
    if (destroyed || ctx === null) return;
    const { width, height } = sizeOf();
    const dpr =
      typeof globalThis.devicePixelRatio === "number" &&
      globalThis.devicePixelRatio > 0
        ? globalThis.devicePixelRatio
        : 1;
    const pixelWidth = Math.max(1, Math.round(width * dpr));
    const pixelHeight = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const frame = thinkingBotFrameAt(timeMs, {
      reducedMotion: isReduced(),
      variant,
      speed,
    });
    drawThinkingBot(ctx, frame, width, height, { palette, glow });
  }

  function cancelLoop(): void {
    if (rafId !== null && typeof globalThis.cancelAnimationFrame === "function") {
      globalThis.cancelAnimationFrame(rafId);
    }
    rafId = null;
  }

  function schedule(): void {
    cancelLoop();
    if (destroyed) return;
    if (isReduced() || typeof globalThis.requestAnimationFrame !== "function") {
      drawAt(0);
      return;
    }
    const tick = (timestamp: number): void => {
      if (destroyed) return;
      drawAt(timestamp);
      rafId = globalThis.requestAnimationFrame(tick);
    };
    rafId = globalThis.requestAnimationFrame(tick);
  }

  function onVisibilityChange(): void {
    if (destroyed) return;
    if (isReduced()) {
      cancelLoop();
      drawAt(0);
      return;
    }
    if (rafId === null) schedule();
  }

  if (typeof globalThis.ResizeObserver === "function") {
    resizeObserver = new globalThis.ResizeObserver(() => {
      if (destroyed) return;
      if (isReduced()) drawAt(0);
    });
    resizeObserver.observe(canvas);
  }
  mediaQuery?.addEventListener("change", onVisibilityChange);
  schedule();

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelLoop();
      resizeObserver?.disconnect();
      resizeObserver = null;
      mediaQuery?.removeEventListener("change", onVisibilityChange);
      if (ctx !== null) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    },
    setPalette(next) {
      palette = { ...palette, ...next };
      if (destroyed) return;
      if (isReduced()) drawAt(0);
    },
    setGlow(next) {
      glow = next === undefined ? undefined : { ...next };
      if (destroyed) return;
      if (isReduced()) drawAt(0);
    },
    setVariant(next) {
      variant = next;
      if (destroyed) return;
      if (isReduced()) drawAt(0);
    },
    setSpeed(next) {
      speed = normalizeSpeed(next);
      if (destroyed) return;
      if (isReduced()) drawAt(0);
    },
    setReducedMotion(reduced) {
      manualReduced = reduced;
      onVisibilityChange();
    },
    redraw() {
      if (destroyed) return;
      if (isReduced()) drawAt(0);
    },
  };
}
