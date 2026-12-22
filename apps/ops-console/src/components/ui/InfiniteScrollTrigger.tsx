import { useEffect, useRef, type RefObject } from 'react';

interface InfiniteScrollTriggerProps {
  /** Called when the trigger scrolls into view (and again each time it does). */
  onVisible: () => void;
  /** No calls while true: a page is loading, or there are no more pages. */
  disabled: boolean;
  /** The scrolling element. Defaults to the viewport. */
  root?: RefObject<HTMLElement | null>;
  /** Start loading this far before the trigger is visible, e.g. "200px". */
  margin?: string;
}

/**
 * An invisible marker at the end (or start) of a scrolling list. When it comes into view, the
 * list loads its next page. Uses IntersectionObserver, so nothing runs on every scroll event.
 */
export function InfiniteScrollTrigger({
  onVisible,
  disabled,
  root,
  margin = '200px',
}: InfiniteScrollTriggerProps) {
  const ref = useRef<HTMLDivElement>(null);
  // The latest callback, without re-creating the observer each render.
  const callback = useRef(onVisible);
  useEffect(() => {
    callback.current = onVisible;
  });

  useEffect(() => {
    const target = ref.current;
    if (!target || disabled) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          callback.current();
        }
      },
      { root: root?.current ?? null, rootMargin: margin },
    );
    observer.observe(target);
    // A new observer after each load (disabled goes true, then false) reports the trigger
    // again if it is still in view, so a page that doesn't fill the screen loads the next one.
    return () => observer.disconnect();
  }, [disabled, root, margin]);

  return <div ref={ref} aria-hidden="true" style={{ height: 1 }} />;
}
