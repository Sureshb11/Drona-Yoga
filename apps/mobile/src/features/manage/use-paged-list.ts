import { useCallback, useState } from "react";
import { describeError } from "@/lib/errors";
import { useApiQuery } from "@/lib/use-api-query";

interface Page<T> {
  data: T[];
  page: { nextCursor: string | null };
}

/**
 * A cursor-paged admin list: the first page loads when `fetchPage` changes (wrap it in
 * useCallback with the filters it uses), `loadMore` appends the next one.
 */
export function usePagedList<T>(fetchPage: (cursor?: string) => Promise<Page<T>>) {
  const first = useCallback(() => fetchPage(), [fetchPage]);
  const query = useApiQuery(first);
  const { data, setData } = query;
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);

  const loadMore = useCallback(async () => {
    const cursor = data?.page.nextCursor;
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const next = await fetchPage(cursor);
      setData((prev) => (prev ? { ...next, data: [...prev.data, ...next.data] } : next));
    } catch (e) {
      setMoreError(describeError(e).description);
    } finally {
      setLoadingMore(false);
    }
  }, [data, fetchPage, loadingMore, setData]);

  return { ...query, items: data?.data, loadMore, loadingMore, moreError };
}
