/* eslint-disable react-hooks/set-state-in-effect -- reusable async synchronization with cancellation + race protection; setState occurs on request lifecycle, not derived render data. */
import { useCallback, useEffect, useRef, useState } from "react";
import { isAbortError } from "@/lib/api-client";

export interface UseApiState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

/**
 * Reusable async loader with cancellation, race protection and retry.
 * `deps` changes trigger a fresh request; in-flight requests are aborted.
 */
export function useApi<T>(
  loader: (signal: AbortSignal) => Promise<T>,
  deps: readonly unknown[],
  options: { enabled?: boolean; initialData?: T } = {},
): UseApiState<T> {
  const { enabled = true, initialData = null } = options;
  const [data, setData] = useState<T | null>(initialData);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [reloadKey, setReloadKey] = useState(0);
  const loaderRef = useRef(loader);

  useEffect(() => { loaderRef.current = loader; });

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    let active = true;

    setLoading(true);
    setError(null);

    loaderRef
      .current(controller.signal)
      .then((result) => {
        if (!active) return;
        setData(result);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active || isAbortError(err)) return;
        setError(err instanceof Error && err.message ? err.message : "Something went wrong. Please try again.");
        setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, reloadKey, enabled]);

  return { data, error, loading, reload };
}
