"use client";
// Shared client hooks — deduped from identical copies that lived in
// inbox-view.tsx and leads-view.tsx.

import * as React from "react";

/** Returns `value` only after it has stayed unchanged for `delay` ms (search-as-you-type). */
export function useDebounced<T>(value: T, delay = 300): T {
  const [v, setV] = React.useState(value);
  React.useEffect(() => {
    const id = setTimeout(() => setV(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return v;
}
