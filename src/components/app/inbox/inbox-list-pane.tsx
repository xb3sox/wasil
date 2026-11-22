"use client";
// Inbox pane 1 — conversation list (presentational).
// All state/queries live in InboxView; this pane renders from props only.
// P23 (Task 1-c): queue segment (Mine/Unassigned/All + counts), label
// multi-select filter menu, assignee avatar chips + channel badges on rows.

import * as React from "react";
import type { InfiniteData, UseInfiniteQueryResult } from "@tanstack/react-query";
import { errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { fmtRelative, riyadhDayKey } from "@/lib/format";
import type { ConversationDTO, LabelDTO } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AlertTriangle, Check, ChevronDown, MessageSquare, Pin, Search, Tag, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@/components/ui/command";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import {
  InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput,
} from "@/components/ui/input-group";
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Avatar, EmptyState, ErrRetry, Spinner, STATUS_DOT } from "@/components/shared/ui-bits";
import type { QueueCounts } from "./inbox-api";
import {
  ChannelBadge, DATE_GROUP_KEYS, LabelDots, PriorityFlag, STATUS_FILTERS, channelLabelKey, contactTitle,
  labelStyle, recentDayGroups,
  type AssigneeFilter, type ChannelFilter, type DateGroup, type PriorityFilter, type StatusFilter,
} from "./inbox-shared";

// Envelope of api.conversations.listPage — shapes the convs prop type.
// TError is `unknown` because InboxView's polled queries pass the pollInterval
// helper (whose param declares `error: unknown`), which is what TS infers.
// ISSUE-127 C2: exported — InboxView's optimistic pin mutation performs cache
// surgery on InfiniteData<ConversationsPage> and reuses this shape.
export type ConversationsPage = { conversations: ConversationDTO[]; hasMore: boolean };

/* ISSUE-127 C1/C2 — list section heading grammar (date bands + the pinned
   section share it): AR floor (rtl:text-xs, no tracking), uppercase is a
   no-op for Arabic script, first:pt-1 keeps the topmost heading tight. */
const SECTION_HEADING_CLS =
  "border-b border-border/50 px-2 pb-1.5 pt-3 text-2xs font-semibold uppercase tracking-wide text-muted-foreground first:pt-1 rtl:text-xs rtl:tracking-normal";

/** Plain-text-ify a message preview: strip markdown emphasis/fence markers
 *  (the last AI message is stored as source markdown; the list preview must
 *  not read literal asterisks). Safe subset only — no HTML stripping needed. */
export function stripPreview(s: string): string {
  return s
    .replace(/```[a-zA-Z0-9_-]*\n?/g, " ")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/(^|\s)`([^`]+)`/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}

/* ISSUE-127 C3 (2026-11-22) — unread count formatter (chatcn 99+ pattern):
 * 1–99 render as-is; anything beyond collapses to "99+" so the pill never
 * widens past three glyphs. Defensive against junk (NaN/negative floor to
 * "0" — the badge is hidden at 0 anyway). Exported for the unit suite. */
export function formatUnreadCount(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return "0";
  return count > 99 ? "99+" : String(Math.floor(count));
}

export function InboxListPane({
  q,
  setQ,
  statusF,
  setStatusF,
  channelF,
  setChannelF,
  priorityF,
  setPriorityF,
  assigneeF,
  setAssigneeF,
  labelSel,
  setLabelSel,
  labels,
  queueCounts,
  queueLoading,
  convs,
  list,
  selectedId,
  onSelect,
  canAgent,
  pinMut,
}: {
  q: string;
  setQ: React.Dispatch<React.SetStateAction<string>>;
  statusF: StatusFilter;
  setStatusF: React.Dispatch<React.SetStateAction<StatusFilter>>;
  channelF: ChannelFilter;
  setChannelF: React.Dispatch<React.SetStateAction<ChannelFilter>>;
  priorityF: PriorityFilter;
  setPriorityF: React.Dispatch<React.SetStateAction<PriorityFilter>>;
  /** P23 queue segment state — drives the SAME server-side assignee filter
   *  ISSUE-122 built ("me" | "none" | "ALL"); the segment is its Chatwoot
   *  affordance. */
  assigneeF: AssigneeFilter;
  setAssigneeF: React.Dispatch<React.SetStateAction<AssigneeFilter>>;
  /** P23 label multi-select. One label = server-side labelId; 2+ = the
   *  client-side OR pass over loaded pages (see InboxView.list). */
  labelSel: Set<string>;
  setLabelSel: React.Dispatch<React.SetStateAction<Set<string>>>;
  labels: LabelDTO[];
  queueCounts?: QueueCounts;
  queueLoading: boolean;
  convs: UseInfiniteQueryResult<InfiniteData<ConversationsPage, unknown>, unknown>;
  list: ConversationDTO[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Acting-role gate for row actions (ISSUE-127 C2 pin toggle mirrors the
   *  chat/details action surfaces, which are all SUPPORT_AGENT+). */
  canAgent: boolean;
  /** InboxView's optimistic pin mutation (structural — presentational pane). */
  pinMut: { mutate: (v: { id: string; pinned: boolean }) => void };
}) {
  const { t, lang } = useI18n();
  const anyTriageFilter =
    priorityF !== "ALL" || assigneeF !== "ALL" || labelSel.size > 0;

  // P23 — queue segment rows. The three queues ARE the Chatwoot
  // conversation-filter; counts come from the queue-counts route under the
  // current status/channel/search/priority/label scope, so the numbers and
  // the list always agree.
  const queueSegments: { id: AssigneeFilter; label: string; count: number | undefined }[] = [
    { id: "me", label: t("inbox.queueMine"), count: queueCounts?.mine },
    { id: "none", label: t("inbox.queueUnassigned"), count: queueCounts?.unassigned },
    { id: "ALL", label: t("inbox.queueAll"), count: queueCounts?.all },
  ];

  /* ISSUE-127 C1 — date-group sections in the list (assistant-ui thread-list
     pattern). Day-keys are immutable per row, so only they are memoized; the
     band assignment runs per render (recentDayGroups reads the clock) so a
     list left open across local midnight never heads yesterday's rows with
     "Today" — same freshness contract as the per-row fmtRelative stamps.
     The server sorts pinned-first then lastMessageAt DESC (ISSUE-127 C2), so
     bands arrive monotonic and one heading per band boundary is enough. */
  /* ISSUE-127 C2 — pinned rows leave the date bands: they render in a
     leading "Pinned" section (server order — pinnedAt DESC, newest pin
     first), and the banding restarts at the first unpinned row so "Today"
     can never swallow a row a pin pulled out of it. Un-pinning simply
     returns the row to its band (the server restores lastMessageAt order
     on the next read). */
  const pinnedRows = React.useMemo(() => list.filter((c) => c.pinned), [list]);
  const datedList = React.useMemo(() => list.filter((c) => !c.pinned), [list]);
  const dayKeys = React.useMemo(() => datedList.map((c) => riyadhDayKey(c.lastMessageAt)), [datedList]);
  const bands = recentDayGroups();
  const rows = datedList.map((c, i) => {
    const band: DateGroup = bands.get(dayKeys[i]) ?? "earlier";
    const prev: DateGroup | null = i > 0 ? bands.get(dayKeys[i - 1]) ?? "earlier" : null;
    return { c, band, heading: band !== prev };
  });

  /* Task 5-c + ISSUE-127 C2 — one row renderer serves the pinned section and
     the date bands (identical anatomy; only the section heading differs).
     Right-click parity: the row's menu ships the row's own actions — open,
     plus the pin toggle. Assign/resolve/takeover are NOT row actions (they
     live in the chat/details panes for the selected conversation via
     InboxView's actionMut, some with confirm dialogs) — honestly skipped,
     not mirrored. Additive-only: the trigger reacts to the contextmenu event
     (right-click / Shift+F10 on the focused row / touch long-press); the
     primary click, aria-current and focus behavior of the row button are
     untouched. */
  const renderRow = (c: ConversationDTO) => (
    <ContextMenu>
      {/* Row anatomy rides the kit Item slots (ISSUE-101 B1):
          ItemMedia = avatar, ItemContent = title/meta/preview.
          asChild keeps the real <button> (row click + aria-current
          + focus ring) and the ContextMenuTrigger wiring above. */}
      {/* data-slot="item" forwarded through the trigger: the outer
          Radix Slot's data-slot wins the merge, so without this the
          row root would advertise "context-menu-trigger" and mask
          the kit Item anatomy (ISSUE-101 B1 slot contract). */}
      <ContextMenuTrigger asChild data-slot="item">
        <Item
          asChild
          size="sm"
          className={cn(
            "w-full cursor-pointer gap-2.5 rounded-lg p-2 text-start",
            selectedId === c.id ? "bg-accent" : "hover:bg-accent/50",
          )}
        >
          <button
            type="button"
            onClick={() => onSelect(c.id)}
            aria-current={selectedId === c.id ? "true" : undefined}
          >
            {/* Seed by conversation id: demo visitors all share the
                display name "زائر — مساعد المتجر", so name-hashing
                collapsed every row to one identical hue — id-seeding
                gives each row a distinct, stable palette color. */}
            <ItemMedia>
              <Avatar name={contactTitle(c, t("inbox.guest"))} size={36} seed={c.id} />
            </ItemMedia>
            <ItemContent className="min-w-0 flex-1 gap-0.5">
              <ItemTitle className="w-full">
                <span className="truncate text-sm font-semibold" dir="auto">
                  {contactTitle(c, t("inbox.guest"))}
                </span>
                {/* P23 — assignee avatar chip (Chatwoot row anatomy): the
                    teammate owning the thread, at a glance. Decorative —
                    sr-only text carries the name; the details pane owns the
                    assign controls. */}
                {c.assignedUserName ? (
                  <span
                    className="inline-flex shrink-0 items-center"
                    title={t("inbox.assignedTo", { name: c.assignedUserName })}
                  >
                    <span className="sr-only">{t("inbox.assignedTo", { name: c.assignedUserName })}</span>
                    <Avatar
                      name={c.assignedUserName}
                      size={16}
                      seed={c.assignedUserId ?? undefined}
                      className="ring-0"
                    />
                  </span>
                ) : null}
                {/* ISSUE-127 C2 — pinned affordance: small glyph, decorative
                    only (the row menu's Pin/Unpin item is the operable
                    control), so it is aria-hidden. */}
                {c.pinned ? <Pin className="size-3 shrink-0 text-muted-foreground" aria-hidden /> : null}
                {/* ISSUE-127 C3 — unread badge (chatcn 99+ pattern): inbound
                    messages since a staff member last opened the thread; hidden
                    at 0. A <span> (not kit Badge) because the row is a
                    <button> — count chips inside buttons stay phrasing
                    content. The aria-label carries the same capped string the
                    badge shows, so sighted and SR users read one truth. */}
                {c.unreadCount > 0 ? (
                  <span
                    className="inline-flex min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-2xs font-semibold tabular-nums text-primary-foreground"
                    aria-label={t("inbox.unreadAria", { count: formatUnreadCount(c.unreadCount) })}
                  >
                    {formatUnreadCount(c.unreadCount)}
                  </span>
                ) : null}
                <span className="ms-auto shrink-0 text-xs font-normal tabular-nums text-muted-foreground">
                  {fmtRelative(c.lastMessageAt, lang)}
                </span>
              </ItemTitle>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {/* WAVE-D a11y: the color dot stays visual-only; a hidden
                    status text span carries the state to SR users (and
                    color-blind users get the AlertTriangle icon). */}
                <span
                  className={cn("size-2 shrink-0 rounded-full", STATUS_DOT[c.status] ?? "bg-muted-foreground/40")}
                  aria-hidden
                />
                <span className="sr-only">{t(`status.${c.status}`)}</span>
                {/* P23 — omnichannel badge: token-tinted channel chip
                    (WIDGET/WHATSAPP/EMAIL each keep their distinct glyph),
                    the same badge the chat header + details pane render. */}
                <ChannelBadge channel={c.channel} />
                {c.agentName ? (
                  <span className="truncate">{c.agentName}</span>
                ) : (
                  <span className="truncate">{t(channelLabelKey(c.channel))}</span>
                )}
                {/* ISSUE-122: applied label dots + priority flag ride
                    the meta line — dense but decorative, names live
                    in sr-only text. */}
                <LabelDots
                  labels={c.labels}
                  a11y={t("inbox.labelDotsA11y", { names: (c.labels ?? []).map((l) => l.name).join("، ") })}
                />
                <PriorityFlag
                  priority={c.priority}
                  label={t("inbox.prioritySr", { name: t(`priority.${c.priority ?? "NORMAL"}`) })}
                />
                {c.status === "ESCALATED" && (
                  <AlertTriangle className="me-auto size-3.5 shrink-0 text-destructive" aria-hidden />
                )}
              </div>
              {/* Third line: latest-message preview (DTO field verified in
                  ConversationDTO.lastMessagePreview) — skipped when empty.
                  Markdown markers are stripped: the preview is plain text,
                  so **bold** fences would read as literal asterisks. */}
              {c.lastMessagePreview ? (
                <ItemDescription className="line-clamp-1 text-xs" dir="auto">
                  {stripPreview(c.lastMessagePreview)}
                </ItemDescription>
              ) : null}
            </ItemContent>
          </button>
        </Item>
      </ContextMenuTrigger>
      <ContextMenuContent>
        {/* Same handler as the row click; icon + key mirror the
            existing open-conversation affordances (appointments/
            lead sheet): MessageSquare flip-rtl + biz.leads.openConversation. */}
        <ContextMenuItem onSelect={() => onSelect(c.id)}>
          <MessageSquare className="flip-rtl" aria-hidden />
          {t("biz.leads.openConversation")}
        </ContextMenuItem>
        {/* ISSUE-127 C2 — pin/unpin (keep-in-view). canAgent-gated like every
            other inbox action surface; optimistic via InboxView's pinMut
            (error reverts + toasts there). Pin glyph is non-directional — no
            flip-rtl. */}
        {canAgent ? (
          <ContextMenuItem onSelect={() => pinMut.mutate({ id: c.id, pinned: !c.pinned })}>
            <Pin aria-hidden />
            {c.pinned ? t("pin.unpin") : t("pin.pin")}
          </ContextMenuItem>
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  );
  return (
    /* ── Pane 1: conversation list ─────────────────────────────────────── */
    <aside
      className="@container flex h-full min-h-0 w-full flex-col"
      aria-label={t("nav.inbox")}
    >
      <div className="flex flex-col gap-2 border-b p-3">
        {/* Search — kit InputGroup (ISSUE-101 B1): the leading addon owns the
            icon, the trailing addon the clear action, and the kit owns the
            geometry (logical ps/pe paddings inside) so the box mirrors
            perfectly in RTL and LTR. */}
        <InputGroup>
          <InputGroupAddon align="inline-start">
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("inbox.searchPh")}
            aria-label={t("inbox.searchPh")}
          />
          {q ? (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                onClick={() => setQ("")}
                aria-label={t("inboxfix.clearSearch")}
              >
                <X aria-hidden />
              </InputGroupButton>
            </InputGroupAddon>
          ) : null}
        </InputGroup>

        {/* P23 — queue segment (Chatwoot's conversation-filter, re-authored
            from the chatcn run-inbox filters row through kit tokens: the
            muted track + raised active segment). Assignment-based queues
            compose with the status tabs below — both feed the same server
            query. Touch targets: 44px <sm, 28px sm+. */}
        <div
          role="group"
          aria-label={t("inbox.queueAria")}
          className="flex w-full gap-0.5 rounded-lg bg-muted p-0.5"
        >
          {queueSegments.map((seg) => {
            const active = assigneeF === seg.id;
            return (
              <button
                key={seg.id}
                type="button"
                aria-pressed={active}
                onClick={() => setAssigneeF(seg.id)}
                className={cn(
                  "inline-flex min-h-11 flex-1 shrink-0 items-center justify-center gap-1.5 rounded-md px-2 text-xs whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:min-h-7",
                  active
                    ? "bg-card font-medium text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {seg.label}
                {typeof seg.count === "number" ? (
                  <span
                    className={cn(
                      "grid h-4 min-w-4 place-items-center rounded-full px-1 text-2xs font-semibold tabular-nums",
                      active ? "bg-primary/10 text-primary" : "text-muted-foreground",
                    )}
                  >
                    {formatUnreadCount(seg.count)}
                  </span>
                ) : queueLoading ? (
                  <Skeleton className="h-3 w-5 rounded-full" aria-hidden />
                ) : null}
              </button>
            );
          })}
        </div>

        {/* ISSUE-127 C1 — status filter tabs (chatcn SupportTickets pattern):
            one-tap segmented pills that fully REPLACE the status Select — same
            STATUS_FILTERS enum, same setStatusF state in InboxView, and the kit
            Tabs carry roving tabindex + arrow-key navigation, so keyboard a11y
            matches the Select they replace. Wrapping, not scrolling: the pane
            is 288–320px and all six bands must stay visible. h-auto! is needed
            because the kit's group-data-horizontal h-8 wins on specificity —
            it assumes a single 32px row; flex-none beats the kit's flex-1 so
            triggers keep natural chip width instead of compressing into one
            clipped row. Touch targets follow the repo band: 44px <sm, 32px sm+. */}
        <Tabs value={statusF} onValueChange={(v) => setStatusF(v as StatusFilter)}>
          <TabsList
            aria-label={t("inbox.filterStatus")}
            className="h-auto! w-full flex-wrap justify-start gap-1"
          >
            <TabsTrigger value="ALL" className="min-h-11 flex-none px-2.5 text-xs sm:min-h-8">
              {t("inbox.statusTabAll")}
            </TabsTrigger>
            {STATUS_FILTERS.map((s) => (
              <TabsTrigger key={s} value={s} className="min-h-11 flex-none px-2.5 text-xs sm:min-h-8">
                {t(`status.${s}`)}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        {/* P23 — channel/priority pair. Container-query aware: below the
            @xs container band (~320px — the pane's default 20% at 1440 is
            ~225px) the two triggers stack to a full-width column so their
            labels stop truncating to "All chan…"/"All priori…". */}
        <div className="grid grid-cols-2 gap-2 @max-xs:grid-cols-1">
          <Select value={channelF} onValueChange={(v) => setChannelF(v as ChannelFilter)}>
            <SelectTrigger size="sm" className="w-full" aria-label={t("inbox.filterChannel")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">{t("inbox.channelAll")}</SelectItem>
              <SelectItem value="WIDGET">{t("inbox.channelWidget")}</SelectItem>
              <SelectItem value="WHATSAPP">{t("inbox.channelWhatsapp")}</SelectItem>
              <SelectItem value="EMAIL">{t("inbox.channelEmail")}</SelectItem>
            </SelectContent>
          </Select>
          {/* ISSUE-122 triage filter (server-side, so it paginates
              correctly). The assignee half of the old pair is now the queue
              segment above. */}
          <Select value={priorityF} onValueChange={(v) => setPriorityF(v as PriorityFilter)}>
            <SelectTrigger size="sm" className="w-full" aria-label={t("inbox.filterPriority")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">{t("inbox.priorityAll")}</SelectItem>
              {(["URGENT", "HIGH", "NORMAL", "LOW"] as const).map((p) => (
                <SelectItem key={p} value={p}>
                  {t(`priority.${p}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* P23 — label multi-select filter menu (Command picker). Selected
            labels render as one-tap-remove chips below (the ISSUE-122 chip
            affordance, now scoped to the active selection). */}
        {labels.length > 0 ? (
          <LabelFilterMenu
            labels={labels}
            selected={labelSel}
            onToggle={(id) =>
              setLabelSel((prev) => {
                const next = new Set(prev);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return next;
              })
            }
            onClear={() => setLabelSel(new Set())}
          />
        ) : null}
        {labelSel.size > 0 ? (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("inbox.labelsSection")}>
            {labels
              .filter((l) => labelSel.has(l.id))
              .map((l) => (
                <button
                  key={l.id}
                  type="button"
                  aria-pressed="true"
                  onClick={() =>
                    setLabelSel((prev) => {
                      const next = new Set(prev);
                      next.delete(l.id);
                      return next;
                    })
                  }
                  className="inline-flex min-h-11 items-center gap-0.5 rounded-full px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:min-h-7"
                  style={labelStyle(l.color)}
                >
                  {l.name}
                  <X className="size-3" aria-hidden />
                </button>
              ))}
          </div>
        ) : null}
        {(channelF !== "ALL" || labelSel.size >= 2) && convs.hasNextPage ? (
          // Honesty note: the server has no channel param — channel filtering
          // is client-side over the pages loaded so far, and the ≥2-label
          // multi-select rides the same pass (one label stays server-side).
          // Unloaded pages may still hold matches — say so instead of
          // implying completeness.
          <p className="text-2xs leading-snug text-muted-foreground">
            {t("inboxfix.filteredHint")}
          </p>
        ) : null}
      </div>

      <ScrollArea className="scroll-slim min-h-0 flex-1 [&>[data-slot=scroll-area-viewport]]:overscroll-contain">
        {convs.isLoading ? (
          <div className="flex flex-col gap-2 p-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-2.5 rounded-lg p-2">
                <Skeleton className="size-9 rounded-full" />
                <div className="flex flex-1 flex-col gap-1.5">
                  <Skeleton className="h-3.5 w-2/3" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : convs.isError ? (
          // DS-03 rule: query-level failure renders the shared ErrRetry
          // (compact — narrow list pane).
          <div className="p-3">
            <ErrRetry
              onRetry={() => convs.refetch()}
              errorMessage={errorMessage(convs.error)}
              className="px-3 py-6"
            />
          </div>
        ) : list.length === 0 ? (
          statusF !== "ALL" || channelF !== "ALL" || anyTriageFilter || q.trim() ? (
            // Filtered empty (ISSUE-107): name the cause and offer the escape —
            // leads/contacts/appointments already differentiate; inbox didn't.
            <div className="p-3">
              <EmptyState
                title={t("inbox.emptyFiltered")}
                description={t("inbox.emptyFilteredHint")}
                action={(
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setStatusF("ALL");
                      setChannelF("ALL");
                      setPriorityF("ALL");
                      setAssigneeF("ALL");
                      setLabelSel(new Set());
                      setQ("");
                    }}
                  >
                    {t("inbox.clearFilters")}
                  </Button>
                )}
              />
            </div>
          ) : (
            // Truly empty — fresh inbox, nothing exists yet.
            <div className="p-3">
              <EmptyState title={t("inbox.emptyFresh")} description={t("inbox.emptyFreshHint")} />
            </div>
          )
        ) : (
          <ul className="flex flex-col gap-0.5 p-2">
            {/* ISSUE-127 C2 — pinned section leads the list (above "Today"),
                same heading grammar as the date bands. Rows render in server
                order (pinnedAt DESC — newest pin first). */}
            {pinnedRows.length > 0 ? (
              <React.Fragment>
                <li className={SECTION_HEADING_CLS}>{t("pin.pinned")}</li>
                {pinnedRows.map((c) => (
                  <li key={c.id}>{renderRow(c)}</li>
                ))}
              </React.Fragment>
            ) : null}
            {rows.map(({ c, band, heading }) => (
              <React.Fragment key={c.id}>
                {/* ISSUE-127 C1 — in-flow date-group heading (NOT sticky: the
                    list pane owns a containment ScrollArea, and sticky headers
                    inside it fight the overscroll containment). AR floor + no
                    tracking in RTL; uppercase is a no-op for Arabic script.
                    The first unpinned row always re-heads its band (ISSUE-127
                    C2): a pin may have pulled the previous band's only row. */}
                {heading ? (
                  <li className={SECTION_HEADING_CLS}>
                    {t(DATE_GROUP_KEYS[band])}
                  </li>
                ) : null}
                <li>{renderRow(c)}</li>
              </React.Fragment>
            ))}
          </ul>
        )}
        {convs.hasNextPage && list.length > 0 ? (
          // WAVE-D: a plain ghost Button replaces the Pagination-wrapped "load
          // more" — the Pagination primitives announced a false navigation
          // landmark for a single non-paginated action.
          <div className="p-2 pt-0">
            <Button
              variant="ghost"
              size="sm"
              className="min-h-11 w-full text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:min-h-9"
              disabled={convs.isFetchingNextPage}
              onClick={() => convs.fetchNextPage()}
            >
              {convs.isFetchingNextPage ? <Spinner className="size-4" /> : null}
              {t("inbox.loadMore")}
            </Button>
          </div>
        ) : null}
      </ScrollArea>
    </aside>
  );
}

// ── P23 label multi-select filter menu ─────────────────────────────────────

function LabelFilterMenu({
  labels,
  selected,
  onToggle,
  onClear,
}: {
  labels: LabelDTO[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onClear: () => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="w-full justify-between">
          <span className="flex min-w-0 items-center gap-1.5">
            <Tag aria-hidden />
            <span className="truncate">{t("inbox.labelsSection")}</span>
            {selected.size > 0 ? (
              <span className="inline-flex items-center rounded-full bg-primary/10 px-1.5 text-2xs font-semibold tabular-nums text-primary">
                {selected.size}
              </span>
            ) : null}
          </span>
          <ChevronDown aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-0">
        <Command>
          <CommandInput placeholder={t("inbox.labelSearchPh")} />
          <CommandList className="max-h-56">
            <CommandEmpty>{t("inbox.labelFilterEmpty")}</CommandEmpty>
            <CommandGroup>
              {labels.map((l) => {
                const on = selected.has(l.id);
                return (
                  <CommandItem key={l.id} value={l.name} onSelect={() => onToggle(l.id)}>
                    {/* Checkbox square in the label's token color (same
                        grammar as the details-pane LabelPicker). */}
                    <span
                      className={cn(
                        "flex size-4 shrink-0 items-center justify-center rounded-[4px] border",
                        on ? "border-transparent" : "border-muted-foreground/40",
                      )}
                      style={on ? { backgroundColor: `var(--${l.color}, var(--primary))` } : undefined}
                      aria-hidden
                    >
                      {on ? <Check className="size-3 text-white" aria-hidden /> : null}
                    </span>
                    <span className="min-w-0 flex-1 truncate" style={on ? labelStyle(l.color) : undefined}>
                      {l.name}
                    </span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
          {selected.size > 0 ? (
            <div className="border-t p-1">
              <Button
                variant="ghost"
                size="sm"
                className="w-full"
                onClick={() => {
                  onClear();
                  setOpen(false);
                }}
              >
                <X aria-hidden />
                {t("inbox.clearFilters")}
              </Button>
            </div>
          ) : null}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
