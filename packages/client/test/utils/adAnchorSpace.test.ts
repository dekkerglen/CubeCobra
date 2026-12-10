import { watchAdAnchor } from '../../src/utils/adAnchorSpace';

// The test DOM has no layout, so the observer and the anchors' sizes are stand-ins.
let notify: ResizeObserverCallback = () => {};
(global as any).ResizeObserver = class {
  constructor(callback: ResizeObserverCallback) {
    notify = callback;
  }

  observe() {}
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

const published = () => document.documentElement.style.getPropertyValue('--ad-anchor-height');

describe('watchAdAnchor', () => {
  it('publishes the pinned anchor height, and 0 once it is gone', () => {
    const desktop = anchor('desktop-anchor', { pinned: true, height: 92.5 });
    const mobile = anchor('mobile-banner', { pinned: false, height: 40 });
    watchAdAnchor('desktop-anchor');
    watchAdAnchor('mobile-banner');

    resize(desktop, mobile);
    expect(published()).toBe('93px');

    // The skipped anchor's removal doesn't clear the other one's height.
    mobile.remove();
    resize(mobile);
    expect(published()).toBe('93px');

    desktop.remove();
    resize(desktop);
    expect(published()).toBe('0px');
  });
});
