import type { KeyboardEvent } from 'react';

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled)';
const FOCUS_OPTIONS: FocusOptions & { focusVisible?: boolean } = { focusVisible: true };

function gap(startA: number, endA: number, startB: number, endB: number): number {
  return Math.max(0, startB - endA, startA - endB);
}

function distance(key: string, from: DOMRect, to: DOMRect): number {
  const vertical = key === 'ArrowUp' || key === 'ArrowDown';
  const forward = { ArrowUp: from.top - to.bottom, ArrowDown: to.top - from.bottom, ArrowLeft: from.left - to.right, ArrowRight: to.left - from.right }[key] ?? -1;
  if (forward < -1) {
    return Number.POSITIVE_INFINITY;
  }

  return forward + 2 * (vertical ? gap(from.left, from.right, to.left, to.right) : gap(from.top, from.bottom, to.top, to.bottom));
}

/** Moves the focus with the arrows inside a dialog, where the page's own gamepad navigation is paused. */
export function moveFocusWithArrows(event: KeyboardEvent<HTMLElement>) {
  const { currentTarget: container, target, key } = event;
  if (event.defaultPrevented || !key.startsWith('Arrow') || !(target instanceof HTMLElement) || !container.contains(target)) {
    return;
  }

  if (target instanceof HTMLInputElement && (key === 'ArrowLeft' || key === 'ArrowRight')) {
    return;
  }

  const candidates = [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => element !== target && element.checkVisibility());
  let next: HTMLElement | undefined;
  if (target === container) {
    next = candidates[0];
  } else {
    const from = target.getBoundingClientRect();
    let best = Number.POSITIVE_INFINITY;
    for (const candidate of candidates) {
      const score = distance(key, from, candidate.getBoundingClientRect());
      if (score < best) {
        best = score;
        next = candidate;
      }
    }
  }

  if (next) {
    event.preventDefault();
    next.focus(FOCUS_OPTIONS);
  }
}
