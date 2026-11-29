"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";

/**
 * A record id kept in a URL search param (`?lead=…`), so a sheet is
 * deep-linkable and the back button closes it. Only the query changes, so the
 * locale prefix and the rest of the path stay as they are.
 */
export function useSelectedParam(name: string) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const selected = searchParams.get(name) ?? undefined;

  const hrefFor = useCallback(
    (id: string | undefined) => {
      const next = new URLSearchParams(searchParams.toString());
      if (id) next.set(name, id);
      else next.delete(name);
      const query = next.toString();
      return query ? `?${query}` : window.location.pathname;
    },
    [name, searchParams],
  );

  return {
    selected,
    hrefFor,
    close: useCallback(
      () => router.replace(hrefFor(undefined), { scroll: false }),
      [router, hrefFor],
    ),
  };
}
