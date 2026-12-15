import { useLocation, useSearchParams, type Location } from 'react-router';

/**
 * Keeps a page's filters in its URL (?status=failed&range=7d), not in state, so reload, back
 * and shared links keep them.
 */
export function useUrlFilters() {
  const [params, setParams] = useSearchParams();
  // Changes on every navigation, even to the same URL. Used as a React `key`, it makes the
  // results start over: empty, loading, and ignoring a late answer to the previous filters.
  const { key, state } = useLocation() as Location<unknown>;

  /** Sets the given filters and keeps the others; '' removes one. update({}) reloads. */
  function update(changes: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [name, value] of Object.entries(changes)) {
      if (value) {
        next.set(name, value);
      } else {
        next.delete(name);
      }
    }
    // The same filters again must not add a step to the browser's history.
    // `state` says where the page's back link goes, so keep it.
    setParams(next, { replace: next.toString() === params.toString(), state });
  }

  return { params, key, update };
}
