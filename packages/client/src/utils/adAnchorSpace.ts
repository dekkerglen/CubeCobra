// Keeps --ad-anchor-height on <html> at the height of the ad network's bottom anchor (the sticky
// footer ad), so modals and bottom bars can stop above it instead of putting their buttons
// underneath (see components/base/Modal and AD_ANCHOR_CLEARANCE below). The anchor is a few pixels
// while empty, about 100 once an ad fills it, and gone when it's closed or skipped, so its height is
// measured rather than assumed.

// The bottom padding that keeps a panel fixed to the bottom of the screen (the cube tab bar, the
// mobile menu) clear of the anchor. The handheld anchor is taller than its 320x50 ad (63px, with its
// frame and padding), so this is its measured height, but never under 50px: the panels keep that
// strip while the anchor is unpinned or closed, and the tab bar shows its Patreon link there.
export const AD_ANCHOR_CLEARANCE = 'max(50px, var(--ad-anchor-height, 0px))';

const heights = new Map<Element, number>();

const publish = (): void => {
  const height = Math.max(0, ...heights.values());
  document.documentElement.style.setProperty('--ad-anchor-height', `${Math.ceil(height)}px`);
};

// The slot only counts once NitroPay has pinned it to the screen; until then it sits, empty, at
// the end of the page.
const pinnedHeight = (element: Element): number =>
  getComputedStyle(element).position === 'fixed' ? element.getBoundingClientRect().height : 0;

// NitroPay doesn't pin the slot React rendered: it removes it and appends its own element, with the
// same id, to <body>. So each placement's element is looked up again whenever the page changes, and
// the observer moves to whichever element carries the id now.
const placements = new Set<string>();
const observed = new Map<string, Element>();

let resizeObserver: ResizeObserver | null = null;
let mutationObserver: MutationObserver | null = null;

// Returns whether the placement's element changed.
const track = (placementId: string): boolean => {
  const element = document.getElementById(placementId);
  const previous = observed.get(placementId) ?? null;
  if (element === previous) return false;

  if (previous) {
    resizeObserver?.unobserve(previous);
    heights.delete(previous);
  }
  if (element) {
    observed.set(placementId, element);
    // Observing reports the element's size straight away, so its height is published then.
    resizeObserver?.observe(element);
  } else {
    observed.delete(placementId);
  }
  return true;
};

export const watchAdAnchor = (placementId: string): void => {
  if (typeof ResizeObserver === 'undefined') return;

  // A resize also fires when the slot is pinned, filled, closed or removed (it reports 0 then).
  resizeObserver ??= new ResizeObserver((entries) => {
    for (const { target } of entries) {
      if (target.isConnected) heights.set(target, pinnedHeight(target));
      else heights.delete(target);
    }
    publish();
  });

  if (typeof MutationObserver !== 'undefined' && !mutationObserver) {
    mutationObserver = new MutationObserver(() => {
      let changed = false;
      for (const id of placements) changed = track(id) || changed;
      if (changed) publish();
    });
    mutationObserver.observe(document.body, { childList: true, subtree: true });
  }

  placements.add(placementId);
  if (track(placementId)) publish();
};
