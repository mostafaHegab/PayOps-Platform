import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Unmount what each test rendered, so tests don't see each other's page.
afterEach(cleanup);

// jsdom has no modal dialogs yet. Enough of them for the tests: open, close, and the event.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
  this.dispatchEvent(new Event('close'));
};

// jsdom has no IntersectionObserver (it does no layout). A stand-in that records what each
// observer watches; tests call `intersect` to say "this scrolled into view".
class TestIntersectionObserver {
  static instances = new Set<TestIntersectionObserver>();
  readonly targets = new Set<Element>();
  private readonly callback: IntersectionObserverCallback;

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
    TestIntersectionObserver.instances.add(this);
  }
  observe(target: Element) {
    this.targets.add(target);
  }
  unobserve(target: Element) {
    this.targets.delete(target);
  }
  disconnect() {
    this.targets.clear();
    TestIntersectionObserver.instances.delete(this);
  }
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
  fire(target: Element) {
    const entry = { isIntersecting: true, target } as IntersectionObserverEntry;
    this.callback([entry], this as unknown as IntersectionObserver);
  }
}
globalThis.IntersectionObserver =
  TestIntersectionObserver as unknown as typeof IntersectionObserver;

/** Fires the observers watching an element inside `container`: it scrolled into view. */
export function intersect(container: Element) {
  for (const observer of [...TestIntersectionObserver.instances]) {
    for (const target of observer.targets) {
      if (container.contains(target)) observer.fire(target);
    }
  }
}
