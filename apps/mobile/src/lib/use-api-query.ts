import { useCallback, useEffect, useState } from "react";
import { describeError, type UserFacingError } from "./errors";

/**
 * Loads data from the API when `fetcher` changes (wrap it in useCallback) and on `reload()`.
 * Errors become safe, user-facing messages. `refreshing` is true while a reload runs over data
 * already shown (for pull-to-refresh).
 */
export function useApiQuery<T>(fetcher: () => Promise<T>) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<UserFacingError | null>(null);
  const [version, setVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetcher().then(
      (result) => {
        if (cancelled) return;
        setData(result);
        setError(null);
        setRefreshing(false);
      },
      (e: unknown) => {
        if (cancelled) return;
        setError(describeError(e));
        setRefreshing(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [fetcher, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const refresh = useCallback(() => {
    setRefreshing(true);
    setVersion((v) => v + 1);
  }, []);
  return { data, error, reload, refresh, refreshing, setData };
}
