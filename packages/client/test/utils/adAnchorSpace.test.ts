import { watchAdAnchor } from '../../src/utils/adAnchorSpace';

// The test DOM has no layout, so the observer and the anchors' sizes are stand-ins.
let notify: ResizeObserverCallback = () => {};
const observing = new Set<Element>();
(global as any).ResizeObserver = class {
  constructor(callback: ResizeObserverCallback) {
    notify = callback;
  }

  observe(target: Element) {
    observing.add(target);
  }

  unobserve(target: Element) {
    observing.delete(target);
  }
};

const anchor = (id: string, { pinned, height }: { pinned: boolean; height: number }): HTMLElement => {
  const element = document.createElement('div');
  element.id = id;
  if (pinned) element.style.position = 'fixed';
  element.getBoundingClientRect = () => ({ height }) as DOMRect;
  document.body.appendChild(element);
  return element;
};

const resize = (...targets: Element[]) =>
  notify(targets.map((target) => ({ target })) as ResizeObserverEntry[], {} as ResizeObserver);

// Lets the page-change observer see what the test just did to the DOM.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const published = () => document.documentElement.style.getPropertyValue('--ad-anchor-height');

describe('watchAdAnchor', () => {
  it('publishes the pinned anchor height, and 0 once it is gone', async () => {
    const desktop = anchor('desktop-anchor', { pinned: true, height: 92.5 });
    const mobile = anchor('mobile-banner', { pinned: false, height: 40 });
    watchAdAnchor('desktop-anchor');
    watchAdAnchor('mobile-banner');

    resize(desktop, mobile);
    expect(published()).toBe('93px');

    // The skipped anchor's removal doesn't clear the other one's height.
    mobile.remove();
    resize(mobile);
    await settle();
    expect(published()).toBe('93px');

    desktop.remove();
    resize(desktop);
    await settle();
    expect(published()).toBe('0px');
  });

  it("follows the anchor to the element NitroPay swaps in for React's slot", async () => {
    const slot = anchor('swapped-anchor', { pinned: false, height: 0 });
    watchAdAnchor('swapped-anchor');
    resize(slot);
    expect(published()).toBe('0px');

    // NitroPay drops the slot and pins its own element, with the same id, to the end of <body>.
    slot.remove();
    const pinned = anchor('swapped-anchor', { pinned: true, height: 63 });
    await settle();

    expect(observing).toContain(pinned);
    expect(observing).not.toContain(slot);
    resize(pinned);
    expect(published()).toBe('63px');

    pinned.remove();
    await settle();
    expect(published()).toBe('0px');
  });
});
