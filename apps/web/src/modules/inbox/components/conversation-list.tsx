"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import { Input } from "@workspace/ui-web/input";
import { Skeleton } from "@workspace/ui-web/skeleton";

import { pathsConfig } from "~/config/paths";

import { inbox } from "../lib/api";
import { INBOX_VIEWS, isVisibleInView } from "../lib/state";
import { ConversationRow } from "./conversation-row";
import { Notice } from "./notice";

import type { InboxView } from "../lib/state";

const SEARCH_DEBOUNCE_MS = 300;

function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function onListKeyDown(event: React.KeyboardEvent<HTMLUListElement>) {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const links = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>("a[href]"),
  );
  const index = links.indexOf(document.activeElement as HTMLElement);
  if (index === -1) return;
  const next = links[index + (event.key === "ArrowDown" ? 1 : -1)];
  if (!next) return;
  event.preventDefault();
  next.focus();
}

export function ConversationList({
  organizationId,
  organizationSlug,
  selectedId,
}: {
  organizationId: string;
  organizationSlug: string;
  selectedId: string | undefined;
}) {
  const { t } = useTranslation("dashboard");
  const [view, setView] = useState<InboxView>("open");
  const [searchInput, setSearchInput] = useState("");
  const typed = searchInput.trim();
  const search = useDebouncedValue(typed, SEARCH_DEBOUNCE_MS);
  const listRef = useRef<HTMLUListElement>(null);

  const query = useInfiniteQuery(
    inbox.queries.conversations({ organizationId, view, search }),
  );

  const rows = useMemo(
    () =>
      (query.data?.pages ?? [])
        .flatMap((page) => page.conversations)
        .filter((c) => isVisibleInView(view, c.status)),
    [query.data, view],
  );

  // The API has no "not closed" filter, so open views drop closed rows here.
  // A page that was all closed rows must not strand the user on an empty list.
  const {
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  } = query;
  useEffect(() => {
    if (
      rows.length === 0 &&
      hasNextPage &&
      !isFetchingNextPage &&
      !isFetchNextPageError
    ) {
      void fetchNextPage();
    }
  }, [
    rows.length,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  ]);

  // Going back from a thread (narrow screens) must not drop keyboard focus.
  const previousSelected = useRef<string | undefined>(undefined);
  useEffect(() => {
    const previous = previousSelected.current;
    previousSelected.current = selectedId;
    if (selectedId || !previous) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-conversation-id="${previous}"]`)
      ?.focus();
  }, [selectedId]);

  const isSearching = search.length > 0;
  const isLoading = query.isPending || typed !== search;
  const isEmpty = rows.length === 0 && !hasNextPage;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-3 border-b p-3">
        <div className="relative">
          <Icons.Search
            aria-hidden
            className="text-muted-foreground pointer-events-none absolute inset-y-0 start-3 my-auto size-4"
          />
          <Input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t("inbox.searchPlaceholder")}
            aria-label={t("inbox.searchLabel")}
            className="ps-9"
            maxLength={120}
          />
        </div>
        <div
          role="group"
          aria-label={t("inbox.viewsLabel")}
          className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1"
        >
          {INBOX_VIEWS.map((id) => (
            <Button
              key={id}
              size="sm"
              variant={view === id ? "default" : "outline"}
              aria-pressed={view === id}
              onClick={() => setView(id)}
            >
              {t(`inbox.views.${id}`)}
            </Button>
          ))}
        </div>
      </div>

      <div className="relative min-h-0 flex-1 overflow-y-auto">
        {query.isError ? (
          <Notice
            title={t("inbox.listError")}
            action={
              <Button variant="outline" onClick={() => void query.refetch()}>
                {t("inbox.retry")}
              </Button>
            }
          />
        ) : isLoading ? (
          <ListSkeleton label={t("inbox.listLabel")} />
        ) : isEmpty ? (
          isSearching ? (
            <Notice
              title={t("inbox.emptySearchTitle")}
              description={t("inbox.emptySearchDescription", {
                query: search,
              })}
            />
          ) : (
            <Notice
              title={t("inbox.emptyTitle")}
              description={t(`inbox.empty.${view}`)}
            />
          )
        ) : (
          <>
            <ul
              ref={listRef}
              aria-label={t("inbox.listLabel")}
              onKeyDown={onListKeyDown}
            >
              {rows.map((conversation) => (
                <ConversationRow
                  key={conversation.id}
                  conversation={conversation}
                  href={pathsConfig.dashboard
                    .organization(organizationSlug)
                    .inbox.conversation(conversation.id)}
                  selected={conversation.id === selectedId}
                />
              ))}
            </ul>
            {hasNextPage ? (
              <div className="p-3">
                <Button
                  variant="outline"
                  className="w-full"
                  disabled={isFetchingNextPage}
                  onClick={() => void fetchNextPage()}
                >
                  {isFetchingNextPage
                    ? t("inbox.loadingMore")
                    : t("inbox.loadMore")}
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

function ListSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col">
      {Array.from({ length: 7 }, (_, i) => (
        <div key={i} className="flex gap-3 border-b px-3 py-3">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-5 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}
