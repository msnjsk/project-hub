"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError } from "@/services/api";

type State<T> = { data: T | undefined; error: ApiError | Error | null; loading: boolean };

/**
 * Loads data from the API and reloads when `key` changes. Responses that
 * arrive after a newer request started are ignored, so fast typing in a
 * search box never shows stale results.
 */
export function useApi<T>(key: string | null, load: () => Promise<T>) {
  const [state, setState] = useState<State<T>>({ data: undefined, error: null, loading: key !== null });
  const loadRef = useRef(load);
  loadRef.current = load;
  const requestId = useRef(0);

  const run = useCallback(async () => {
    const id = ++requestId.current;
    setState((current) => ({ ...current, loading: true, error: null }));
    try {
      const data = await loadRef.current();
      if (id === requestId.current) setState({ data, error: null, loading: false });
    } catch (error) {
      if (id === requestId.current) {
        setState((current) => ({ ...current, error: error as Error, loading: false }));
      }
    }
  }, []);

  useEffect(() => {
    if (key === null) return;
    void run();
  }, [key, run]);

  const setData = useCallback((data: T) => setState({ data, error: null, loading: false }), []);

  return { ...state, reload: run, setData };
}
