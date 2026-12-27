/** 距底部超过该距离才显示消息区右下角的下滚按钮。 */
export const SCROLL_DOWN_PX = 200;

/** 距底部小于等于该距离视为贴底，新内容到达时自动跟随。 */
export const STICK_BOTTOM_PX = 80;

export interface ScrollMetrics {
  scrollHeight: number;
  scrollTop: number;
  clientHeight: number;
}

export function distanceFromBottom(el: ScrollMetrics): number {
  return Math.max(0, el.scrollHeight - el.scrollTop - el.clientHeight);
}

export function showScrollDownFor(
  el: ScrollMetrics,
  threshold: number = SCROLL_DOWN_PX,
): boolean {
  return distanceFromBottom(el) > threshold;
}

export function isNearBottom(
  el: ScrollMetrics,
  threshold: number = STICK_BOTTOM_PX,
): boolean {
  return distanceFromBottom(el) <= threshold;
}

export interface ScrollHold {
  active: () => boolean;
  hold: () => () => void;
  reset: () => void;
}

/**
 * 程序化滚动期间的抑制计数（可嵌套/重叠持有）：只有全部释放才解除抑制。
 * reset 递增 epoch 并清零计数，旧一轮的释放令牌不会扣减新一轮计数。
 */
export function createScrollHold(): ScrollHold {
  let depth = 0;
  let epoch = 0;
  return {
    active: () => depth > 0,
    hold() {
      const holdEpoch = epoch;
      depth += 1;
      let released = false;
      return () => {
        if (released || holdEpoch !== epoch) return;
        released = true;
        depth = Math.max(0, depth - 1);
      };
    },
    reset() {
      epoch += 1;
      depth = 0;
    },
  };
}

export interface PrependAnchor {
  scrollHeight: number;
  scrollTop: number;
}

export function capturePrependAnchor(el: ScrollMetrics): PrependAnchor {
  return { scrollHeight: el.scrollHeight, scrollTop: el.scrollTop };
}

export function computePrependScrollTop(
  anchor: PrependAnchor,
  newScrollHeight: number,
): number {
  return anchor.scrollTop + (newScrollHeight - anchor.scrollHeight);
}

export function restorePrependAnchor(
  el: { scrollTop: number; scrollHeight: number },
  anchor: PrependAnchor,
): void {
  el.scrollTop = computePrependScrollTop(anchor, el.scrollHeight);
}
