// Keeps --ad-anchor-height on <html> at the height of the ad network's bottom anchor (the sticky
// footer ad), so modals can stop above it instead of putting their buttons underneath (see
// components/base/Modal). The anchor is a few pixels while empty, about 100 once an ad fills it,
// and gone when it's closed or skipped, so its height is measured rather than assumed.

const heights = new Map<Element, number>();

const publish = (): void => {
  const height = Math.max(0, ...heights.values());
  document.documentElement.style.setProperty('--ad-anchor-height', `${Math.ceil(height)}px`);
};

// The slot only counts once NitroPay has pinned it to the screen; until then it sits, empty, at
// the end of the page.
const pinnedHeight = (element: Element): number =>
  getComputedStyle(element).position === 'fixed' ? element.getBoundingClientRect().height : 0;

let observer: ResizeObserver | null = null;

export const watchAdAnchor = (placementId: string): void => {
  if (typeof ResizeObserver === 'undefined') return;
  const element = document.getElementById(placementId);
  if (!element) return;

  // A resize also fires when the slot is pinned, filled, closed or removed (it reports 0 then).
  observer ??= new ResizeObserver((entries) => {
    for (const { target } of entries) {
      heights.set(target, target.isConnected ? pinnedHeight(target) : 0);
    }
    publish();
  });
  observer.observe(element);
};
