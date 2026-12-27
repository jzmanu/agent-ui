import { describe, expect, it } from "vitest";
import {
  SCROLL_DOWN_PX,
  STICK_BOTTOM_PX,
  capturePrependAnchor,
  computePrependScrollTop,
  createScrollHold,
  distanceFromBottom,
  isNearBottom,
  restorePrependAnchor,
  showScrollDownFor,
} from "../src/scroll.js";

describe("scroll metrics", () => {
  it("computes distance from bottom and clamps overscroll", () => {
    expect(
      distanceFromBottom({ scrollHeight: 1000, scrollTop: 700, clientHeight: 200 }),
    ).toBe(100);
    expect(
      distanceFromBottom({ scrollHeight: 1000, scrollTop: 900, clientHeight: 200 }),
    ).toBe(0);
  });

  it("shows scroll-down button only beyond 200px by default", () => {
    expect(SCROLL_DOWN_PX).toBe(200);
    expect(
      showScrollDownFor({ scrollHeight: 1000, scrollTop: 600, clientHeight: 200 }),
    ).toBe(false);
    expect(
      showScrollDownFor({ scrollHeight: 1000, scrollTop: 599, clientHeight: 200 }),
    ).toBe(true);
    expect(
      showScrollDownFor(
        { scrollHeight: 1000, scrollTop: 650, clientHeight: 200 },
        100,
      ),
    ).toBe(true);
  });

  it("treats near-bottom with the 80px stick threshold", () => {
    expect(STICK_BOTTOM_PX).toBe(80);
    expect(
      isNearBottom({ scrollHeight: 1000, scrollTop: 720, clientHeight: 200 }),
    ).toBe(true);
    expect(
      isNearBottom({ scrollHeight: 1000, scrollTop: 719, clientHeight: 200 }),
    ).toBe(false);
    expect(
      isNearBottom(
        { scrollHeight: 1000, scrollTop: 700, clientHeight: 200 },
        100,
      ),
    ).toBe(true);
  });
});

describe("createScrollHold", () => {
  it("supports nested holds and idempotent release", () => {
    const hold = createScrollHold();
    expect(hold.active()).toBe(false);
    const releaseA = hold.hold();
    const releaseB = hold.hold();
    expect(hold.active()).toBe(true);
    releaseA();
    releaseA();
    expect(hold.active()).toBe(true);
    releaseB();
    expect(hold.active()).toBe(false);
  });

  it("reset invalidates tokens from the previous epoch", () => {
    const hold = createScrollHold();
    const stale = hold.hold();
    expect(hold.active()).toBe(true);
    hold.reset();
    expect(hold.active()).toBe(false);
    const current = hold.hold();
    expect(hold.active()).toBe(true);
    stale();
    expect(hold.active()).toBe(true);
    current();
    expect(hold.active()).toBe(false);
  });
});

describe("prepend anchor", () => {
  it("computes and restores scrollTop across prepends", () => {
    const before = capturePrependAnchor({
      scrollHeight: 1000,
      scrollTop: 300,
      clientHeight: 200,
    });
    expect(before).toEqual({ scrollHeight: 1000, scrollTop: 300 });
    expect(computePrependScrollTop(before, 1300)).toBe(600);
    const target = { scrollTop: 0, scrollHeight: 1300 };
    restorePrependAnchor(target, before);
    expect(target.scrollTop).toBe(600);
  });

  it("preserves viewport across multiple older-page loads", () => {
    const anchor = capturePrependAnchor({
      scrollHeight: 500,
      scrollTop: 100,
      clientHeight: 200,
    });
    const afterFirst = computePrependScrollTop(anchor, 900);
    expect(afterFirst).toBe(500);
    const secondAnchor = { scrollHeight: 900, scrollTop: afterFirst };
    expect(computePrependScrollTop(secondAnchor, 1400)).toBe(1000);
  });

  it("restorePrependAnchor writes computed scrollTop onto the element", () => {
    const el = { scrollTop: 120, scrollHeight: 1000 };
    restorePrependAnchor(el, { scrollHeight: 800, scrollTop: 100 });
    expect(el.scrollTop).toBe(300);
  });
});
