"use client";
// Inbox — the flagship 3-pane conversations screen (Task 2-c).
// lg: list | chat | details · md: list | chat · mobile: single pane with back navigation.

import * as React from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { fmtDate, fmtDateTime, fmtPreferredTime, fmtRelative } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import type {
  AppointmentDTO, Channel, ConversationDTO, ConversationStatus, LeadStatus, MessageDTO,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Pagination, PaginationContent, PaginationItem } from "@/components/ui/pagination";
import {
  MessageScroller, MessageScrollerButton, MessageScrollerContent, MessageScrollerItem,
  MessageScrollerProvider, MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { toast } from "sonner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ChatBubble, TypingDots } from "@/components/shared/chat-bubble";
import { Avatar, destructiveDialogAction, EmptyState, SectionCard, Spinner, StatusBadge, STATUS_DOT, ErrRetry, SearchField } from "@/components/shared/ui-bits";
import {
  AlertTriangle, ArrowLeft, Bot, CheckCircle2, FlaskConical, Info, MessageCircle, MessagesSquare,
  Monitor, RotateCcw, Send, Sparkles, UserCheck, UserPlus, WandSparkles,
} from "lucide-react";

// ── local helpers ─────────────────────────────────────────────────────────────

type StatusFilter = "ALL" | ConversationStatus;
type ChannelFilter = "ALL" | "WIDGET" | "WHATSAPP";

const STATUS_FILTERS: ConversationStatus[] = [
  "AI_HANDLING", "ESCALATED", "HUMAN_HANDLING", "WAITING", "RESOLVED",
];

const LEAD_STATUSES: LeadStatus[] = ["NEW", "QUALIFIED", "CONTACTED", "CONVERTED", "LOST"];

// Loose international phone check for the inline lead form — rejects obviously
// broken input (too short / contains letters) without blocking exotic formats.
const PHONE_RE = /^\+?[0-9\s-]{8,20}$/;

function ChannelIcon({ channel, className }: { channel: Channel; className?: string }) {
  const cls = cn("size-3.5 shrink-0 text-muted-foreground", className);
  if (channel === "WIDGET") return <Monitor className={cls} aria-hidden />;
  if (channel === "PLAYGROUND") return <FlaskConical className={cls} aria-hidden />;
  return <MessageCircle className={cls} aria-hidden />;
}

function channelLabelKey(channel: Channel): string {
  if (channel === "WIDGET") return "inbox.channelWidget";
  if (channel === "PLAYGROUND") return "inbox.channelPlayground";
  return "inbox.channelWhatsapp";
}

function contactTitle(c: ConversationDTO, guest: string): string {
  return c.contactName || c.title || guest;
}

// ── main view ─────────────────────────────────────────────────────────────────

export function InboxView() {
  const { t, lang } = useI18n();
  const activeRole = useApp((s) => s.activeRole);
  const navigate = useApp((s) => s.navigate);
  const canAgent = can(activeRole, "SUPPORT_AGENT");
  const qc = useQueryClient();

  // Deep-link: consume useApp((s) => s.conversationId) once, then clear it via navigate("inbox").
  const deepId = useApp((s) => s.conversationId);
  const [selectedId, setSelectedId] = React.useState<string | null>(deepId);
  const [pane, setPane] = React.useState<"list" | "chat" | "details">(deepId ? "chat" : "list");
  const consumedRef = React.useRef(false);
  React.useEffect(() => {
    if (consumedRef.current || !deepId) return;
    consumedRef.current = true;
    navigate("inbox"); // clears conversationId without leaving the view
  }, [deepId, navigate]);

  // Latest selection for async callbacks — the store's conversationId is only
  // set by deep links (and cleared on consume), so mutation callbacks must
  // compare against the live selection, not the store.
  const selectedIdRef = React.useRef<string | null>(deepId);
  React.useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  // List filters
  const [q, setQ] = React.useState("");
  const dq = useDebounced(q, 300);
  const [statusF, setStatusF] = React.useState<StatusFilter>("ALL");
  const [channelF, setChannelF] = React.useState<ChannelFilter>("ALL");

  // Polling bails out after repeated failures — a dead endpoint must not be
  // hammered every 4s forever (focus/invalidation refetches resume it).
  const pollInterval = (q: { state: { error: unknown; fetchFailureCount: number } }) =>
    q.state.error && q.state.fetchFailureCount > 2 ? false : 4000;

  const convs = useInfiniteQuery({
    // Channel filtering is client-side only (WHATSAPP has no server param and
    // WIDGET is filtered below) so all channel filters share one cache.
    // Infinite pages power the "load more" button — a filter/search change
    // forms a new key, which resets pagination back to page 1 and refetches
    // fresh automatically.
    queryKey: ["conversations", { status: statusF, q: dq }],
    queryFn: ({ pageParam }) =>
      api.conversations.listPage({
        status: statusF === "ALL" ? undefined : statusF,
        q: dq || undefined,
        offset: pageParam,
      }),
    initialPageParam: 0,
    // hasMore + row-count cursor: the next offset is how many rows we already
    // hold — immune to server-side page-size changes.
    getNextPageParam: (lastPage, allPages) => {
      if (!lastPage.hasMore) return undefined;
      return allPages.reduce((n, p) => n + p.conversations.length, 0);
    },
    // Debounced search creates a new key per keystroke — keep the previous
    // list visible instead of flashing a full skeleton while typing.
    placeholderData: keepPreviousData,
    refetchInterval: pollInterval,
    refetchIntervalInBackground: false,
  });

  // Flatten loaded pages (deduping by id — refetches or overlapping pages must
  // never show the same conversation twice), then apply the client-side
  // channel filter shared across all pages.
  const list = React.useMemo(() => {
    const seen = new Set<string>();
    const rows: ConversationDTO[] = [];
    for (const page of convs.data?.pages ?? []) {
      for (const c of page.conversations) {
        if (!seen.has(c.id)) {
          seen.add(c.id);
          rows.push(c);
        }
      }
    }
    if (channelF === "WIDGET") return rows.filter((c) => c.channel === "WIDGET");
    if (channelF === "WHATSAPP") return rows.filter((c) => c.channel === "WHATSAPP" || c.channel === "WHATSAPP_SIM");
    return rows;
  }, [convs.data, channelF]);

  const convQ = useQuery({
    queryKey: ["conversation", selectedId],
    queryFn: () => api.conversations.get(selectedId as string),
    enabled: !!selectedId,
    refetchInterval: pollInterval,
    refetchIntervalInBackground: false,
  });
  const conv = convQ.data ?? null;

  const msgsQ = useQuery({
    queryKey: ["messages", selectedId],
    queryFn: () => api.conversations.messages(selectedId as string),
    enabled: !!selectedId,
    refetchInterval: pollInterval,
    refetchIntervalInBackground: false,
  });
  const messages = React.useMemo(() => msgsQ.data ?? [], [msgsQ.data]);

  // Stick-to-bottom / stream-follow are owned by MessageScroller (ISSUE-044);
  // the Provider is keyed by conversation so a switch remounts it and the
  // "end" default scroll applies fresh — replacing the old stickRef resets.

  const invalidateConv = (id: string | null) => {
    if (id) qc.invalidateQueries({ queryKey: ["conversation", id] });
    qc.invalidateQueries({ queryKey: ["conversations"] });
  };

  const actionMut = useMutation({
    mutationFn: (v: { id: string; action: "takeover" | "resumeAi" | "resolve" | "assign"; ok: string }) => {
      switch (v.action) {
        case "takeover":
          return api.conversations.takeover(v.id);
        case "resumeAi":
          return api.conversations.resumeAi(v.id);
        case "resolve":
          return api.conversations.resolve(v.id);
        case "assign":
          return api.conversations.assign(v.id);
      }
    },
    onSuccess: (_d, v) => {
      if (v.action === "resumeAi") qc.invalidateQueries({ queryKey: ["messages", v.id] });
      invalidateConv(v.id);
      toast.success(v.ok);
    },
    onError: (err, v) => {
      // R3 (FN-2): a lost 409 race (thread taken over / resolved elsewhere)
      // must converge immediately — refetch the thread + list instead of
      // leaving a stale "Take over" button for up to one poll interval.
      qc.invalidateQueries({ queryKey: ["conversation", v.id] });
      qc.invalidateQueries({ queryKey: ["messages", v.id] });
      qc.invalidateQueries({ queryKey: ["conversations"] });
      toast.error(t("common.error"), { description: errorMessage(err) });
    },
    // Audit r5 (R5C-1): the resume-AI / resolve confirm dialogs close only
    // when the mutation settles — closing on click was optimistic, so a lost
    // 409 race (resolved elsewhere) looked like a success until the refetch
    // landed. Same contract as the appointments terminal-transition confirms.
    // Harmless for the 4 non-dialog call sites (closing an already-closed
    // dialog is a no-op).
    onSettled: () => setConfirmDialog(null),
  });

  // Which terminal-action confirm is open — controlled so onSettled can close it.
  const [confirmDialog, setConfirmDialog] = React.useState<"resumeAi" | "resolve" | null>(null);

  const [text, setText] = React.useState("");
  const [noteMode, setNoteMode] = React.useState(false);
  const composerRef = React.useRef<HTMLTextAreaElement | null>(null);
  const sendMut = useMutation({
    // Target conversation travels with the mutation — onSuccess must compare
    // THAT id against the current selection (the previous store.conversationId
    // check was always false after the deep-link consume, so the composer
    // never cleared and invited duplicate sends).
    mutationFn: (v: { id: string; content: string; asNote: boolean }) =>
      api.conversations.send(v.id, { content: v.content, asNote: v.asNote || undefined }),
    onSuccess: (_d, v) => {
      // Only flush the composer if the user is STILL on the conversation the
      // reply was sent to — on a slow link the success callback fires after
      // the user may have switched conversations and started a new draft.
      if (selectedIdRef.current === v.id) {
        setText("");
      }
      qc.invalidateQueries({ queryKey: ["messages", v.id] });
      invalidateConv(v.id);
      toast.success(t(v.asNote ? "inbox.toastNoteAdded" : "inbox.toastReplySent"));
    },
    onError: (err) =>
      toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const doSend = () => {
    const content = text.trim();
    if (!content || !selectedId || sendMut.isPending) return;
    sendMut.mutate({ id: selectedId, content, asNote: noteMode });
  };

  // AI summary — regenerates the persisted summary shown in the details pane.
  const summaryMut = useMutation({
    mutationFn: (id: string) => api.conversations.summary(id),
    onSuccess: (_d, id) => {
      invalidateConv(id);
      toast.success(t("inbox.aiSummaryRefreshed"));
    },
    onError: (err) =>
      toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  // Suggested reply — fills the composer draft only; never auto-sends.
  const suggestMut = useMutation({
    mutationFn: (id: string) => api.conversations.suggestReply(id),
    onSuccess: (d, id) => {
      // Only fill the composer if the user is STILL on the conversation the
      // draft was generated for (same guard as sendMut).
      if (selectedIdRef.current === id) {
        setText(d.draft);
        // A suggested CUSTOMER reply must not go out through an active
        // internal-note toggle — it would silently become invisible to the
        // customer when sent.
        setNoteMode(false);
        composerRef.current?.focus();
      }
    },
    onError: (err) =>
      toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  // Details-pane data: linked lead + appointment requests of the conversation.
  // ISSUE-046.5 — server-scoped lookup: each query requests ONLY the selected
  // conversation's rows (?conversationId=) instead of fetching the full org
  // list and filtering client-side (two full-list fetches per selection).
  const leadsQ = useQuery({
    queryKey: ["leads", { conversationId: selectedId }],
    queryFn: () => api.leads.listPage({ conversationId: selectedId ?? undefined }).then((p) => p.leads),
    enabled: !!selectedId,
  });
  const lead = React.useMemo(
    () => (leadsQ.data ?? []).find((l) => l.conversationId === selectedId) ?? null,
    [leadsQ.data, selectedId],
  );

  // Key stays namespaced ("inbox") away from the appointments view's
  // ["appointments", "ALL"] envelope cache ({appointments, hasMore}) —
  // sharing that key once handed the envelope to this query and .filter on a
  // non-array crashed the view. The id-suffixed key also gives each
  // conversation its own cache entry (server returns a scoped page now).
  const apptsQ = useQuery({
    queryKey: ["appointments", "inbox", selectedId],
    queryFn: () => api.appointments.listPage({ conversationId: selectedId ?? undefined }).then((p) => p.appointments),
    enabled: !!selectedId,
  });
  const convAppts = React.useMemo(
    () => (Array.isArray(apptsQ.data) ? apptsQ.data : []).filter((a) => a.conversationId === selectedId),
    [apptsQ.data, selectedId],
  );

  const leadCreateMut = useMutation({
    mutationFn: (v: { name: string; phone: string; interest: string }) =>
      api.leads.create({
        conversationId: selectedId as string,
        name: v.name,
        phone: v.phone || undefined,
        interest: v.interest || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      toast.success(t("inbox.toastLeadCreated"));
    },
    onError: (err) =>
      toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const leadStatusMut = useMutation({
    mutationFn: (v: { id: string; status: LeadStatus }) => api.leads.update(v.id, { status: v.status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      toast.success(t("biz.leads.statusUpdated"));
    },
    onError: (err) =>
      toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const status = conv?.status;
  const showComposer = canAgent && status !== "RESOLVED" && status !== undefined;
  const showTakeover = canAgent && (status === "ESCALATED" || status === "AI_HANDLING");
  const showHumanActions = canAgent && status === "HUMAN_HANDLING";

  const selectConversation = React.useCallback((id: string) => {
    setSelectedId(id);
    setPane("chat");
    // Never carry a draft across conversations — an un-flushed reply typed for
    // conversation A would otherwise be delivered to B on the next Enter
    // (sendMut posts to the currently selected id). The note toggle too.
    setText("");
    setNoteMode(false);
    // Audit r5: the terminal-action confirm is bound to the conversation it
    // was opened for — confirming after a switch would act on the new id.
    setConfirmDialog(null);
    // eslint deps: compiler infers setConfirmDialog here (React Compiler lint)
  }, [setConfirmDialog]);

  // Cross-view deep-open: another view (appointments) may hand off a
  // conversation via sessionStorage["wasil_open_conversation"] as
  // {conversationId, ts}. Consumed exactly once, after the first list page is
  // available; stale (>60s) or malformed payloads are ignored and an id not
  // present in the loaded pages is a no-op.
  const openConvTriedRef = React.useRef(false);
  const consumeOpenConversation = React.useCallback(() => {
    if (openConvTriedRef.current) return;
    const pages = convs.data?.pages;
    if (!pages?.length) return; // first page not loaded yet — retried on data change
    openConvTriedRef.current = true;
    try {
      const raw = window.sessionStorage.getItem("wasil_open_conversation");
      if (!raw) return;
      // Remove before validating: the hand-off is consumed either way, so a
      // stale key can never replay on a later mount.
      window.sessionStorage.removeItem("wasil_open_conversation");
      const parsed = JSON.parse(raw) as { conversationId?: unknown; ts?: unknown };
      if (typeof parsed.conversationId !== "string" || typeof parsed.ts !== "number") return;
      if (Date.now() - parsed.ts > 60_000) return; // stale hand-off
      if (!pages.some((p) => p.conversations.some((c) => c.id === parsed.conversationId))) return;
      selectConversation(parsed.conversationId);
    } catch {
      /* malformed payload or unavailable storage — ignore */
    }
  }, [convs.data, selectConversation]);
  React.useEffect(() => {
    consumeOpenConversation();
  }, [consumeOpenConversation]);

  return (
    <div
      className={cn(
        "flex min-h-[520px] w-full overflow-hidden rounded-xl border bg-card shadow-sm",
        // Height nit (QA): the calc is exactly topbar (h-14 = 3.5rem) + main
        // padding (p-4 = 1rem top + 1rem bottom, p-6 = 1.5rem×2 on sm+), so
        // the card fills the scroll container without a second scrollbar —
        // verified arithmetically; left unchanged pending E2E.
        "h-[calc(100dvh-5.5rem)] sm:h-[calc(100dvh-6.5rem)]",
      )}
    >
      {/* Heading-hierarchy fix: this view rendered no h1 at all (the visible
          page header lives outside the card) — a visually-hidden one anchors
          the document outline without changing the visible UI. */}
      <h1 className="sr-only">{t("inboxfix.title")}</h1>

      {/* ── Pane 1: conversation list ─────────────────────────────────────── */}
      <aside
        className={cn(
          // md:w-72 — previously w-full all the way to lg, which (with shrink-0)
          // collapsed the chat pane to zero width on tablets: picking a
          // conversation appeared to do nothing in the 768–1023px range.
          "min-h-0 w-full shrink-0 flex-col border-e md:w-72 lg:w-80",
          pane === "list" ? "flex" : "hidden md:flex",
        )}
        aria-label={t("nav.inbox")}
      >
        <div className="flex flex-col gap-2 border-b p-3">
          {/* Shared SearchField (ISSUE-059) — one geometry, clear refocuses. */}
          <SearchField value={q} onChange={setQ} placeholder={t("inbox.searchPh")} />
          <div className="grid grid-cols-2 gap-2">
            <Select value={statusF} onValueChange={(v) => setStatusF(v as StatusFilter)}>
              <SelectTrigger size="sm" className="w-full" aria-label={t("inbox.filterStatus")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">{t("inbox.statusAll")}</SelectItem>
                {STATUS_FILTERS.map((s) => (
                  <SelectItem key={s} value={s}>
                    {t(`status.${s}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={channelF} onValueChange={(v) => setChannelF(v as ChannelFilter)}>
              <SelectTrigger size="sm" className="w-full" aria-label={t("inbox.filterChannel")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">{t("inbox.channelAll")}</SelectItem>
                <SelectItem value="WIDGET">{t("inbox.channelWidget")}</SelectItem>
                <SelectItem value="WHATSAPP">{t("inbox.channelWhatsapp")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {channelF !== "ALL" && convs.hasNextPage ? (
            // Honesty note: the server has no channel param — channel filtering
            // is client-side over the pages loaded so far, so unloaded pages
            // may still hold matches. Say so instead of implying completeness.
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
            <div className="p-3">
              <EmptyState title={t("inbox.empty")} description={t("inbox.emptyHint")} />
            </div>
          ) : (
            <ul className="flex flex-col gap-0.5 p-2">
              {list.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => selectConversation(c.id)}
                    aria-current={selectedId === c.id ? "true" : undefined}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-lg p-2 text-start transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                      selectedId === c.id ? "bg-accent" : "hover:bg-accent/50",
                    )}
                  >
                    <Avatar name={contactTitle(c, t("inbox.guest"))} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="truncate text-sm font-semibold" dir="auto">
                          {contactTitle(c, t("inbox.guest"))}
                        </span>
                        <span className="ms-auto shrink-0 text-xs tabular-nums text-muted-foreground">
                          {fmtRelative(c.lastMessageAt, lang)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span
                          className={cn("size-2 shrink-0 rounded-full", STATUS_DOT[c.status])}
                          role="img"
                          aria-label={t(`status.${c.status}`)}
                        />
                        <ChannelIcon channel={c.channel} />
                        {c.agentName ? (
                          <span className="truncate">{c.agentName}</span>
                        ) : (
                          <span className="truncate">{t(channelLabelKey(c.channel))}</span>
                        )}
                        {c.status === "ESCALATED" && (
                          <AlertTriangle className="me-auto size-3.5 shrink-0 text-destructive" aria-hidden />
                        )}
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {convs.hasNextPage && list.length > 0 ? (
            <div className="p-2 pt-0">
              <Pagination className="justify-start">
                <PaginationContent>
                  <PaginationItem>
                    <Button
                      variant="ghost"
                      className="w-full text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
                      disabled={convs.isFetchingNextPage}
                      onClick={() => convs.fetchNextPage()}
                    >
                      {convs.isFetchingNextPage ? <Spinner className="size-4" /> : null}
                      {t("inbox.loadMore")}
                    </Button>
                  </PaginationItem>
                </PaginationContent>
              </Pagination>
            </div>
          ) : null}
        </ScrollArea>
      </aside>

      {/* ── Pane 2: chat ──────────────────────────────────────────────────── */}
      <section
        // md: hide the chat pane while the details sub-view is open (it takes
        // the chat's slot); lg+ keeps all three columns visible.
        className={cn(
          "min-h-0 min-w-0 flex-1 flex-col",
          pane === "chat" ? "flex" : pane === "details" ? "hidden lg:flex" : "hidden md:flex",
        )}
        aria-label={t("inbox.selectChat")}
      >
        {!selectedId ? (
          <EmptyState
            compact
            icon={MessagesSquare}
            title={t("inbox.selectChat")}
            description={t("inbox.selectChatHint")}
            className="h-full"
          />
        ) : (
          <>
            {/* Chat header */}
            <header className="flex min-h-14 items-center gap-2 border-b px-3 py-2 sm:px-4">
              <Button
                variant="ghost"
                size="icon"
                className="size-11 md:hidden sm:size-9"
                onClick={() => setPane("list")}
                aria-label={t("inbox.backToList")}
              >
                <ArrowLeft className="flip-rtl" aria-hidden />
              </Button>
              {conv ? (
                <>
                  <Avatar name={contactTitle(conv, t("inbox.guest"))} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{contactTitle(conv, t("inbox.guest"))}</div>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <ChannelIcon channel={conv.channel} />
                      {conv.agentName ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-1.5 py-0.5">
                          <Bot className="size-3" aria-hidden />
                          {conv.agentName}
                        </span>
                      ) : (
                        <span>{t(channelLabelKey(conv.channel))}</span>
                      )}
                    </div>
                  </div>
                  <StatusBadge status={conv.status} />
                  <div className="flex items-center gap-1.5">
                    {showTakeover && (
                      <Button
                        size="sm"
                        onClick={() =>
                          actionMut.mutate({ id: conv.id, action: "takeover", ok: t("inbox.toastTakenOver") })
                        }
                        disabled={actionMut.isPending}
                      >
                        <UserCheck aria-hidden />
                        {t("inbox.takeover")}
                      </Button>
                    )}
                    {showHumanActions && (
                      <>
                        <AlertDialog
                          open={confirmDialog === "resumeAi"}
                          onOpenChange={(o) => setConfirmDialog(o ? "resumeAi" : null)}
                        >
                          <AlertDialogTrigger asChild>
                            <Button size="sm" variant="outline" disabled={actionMut.isPending}>
                              <Bot aria-hidden />
                              {t("inbox.resumeAi")}
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>{t("inbox.resumeAiTitle")}</AlertDialogTitle>
                              <AlertDialogDescription>{t("inbox.resumeAiDesc")}</AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                              <AlertDialogAction
                                onClick={(e) => {
                                  // Keep the dialog open while the mutation is in flight
                                  // (onSettled closes it) — no optimistic close, no double-fire.
                                  e.preventDefault();
                                  actionMut.mutate({ id: conv.id, action: "resumeAi", ok: t("inbox.toastResumed") });
                                }}
                                disabled={actionMut.isPending}
                              >
                                {t("inbox.resumeAi")}
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                        {/* Resolve stops AI replies permanently — confirm like resume-AI. */}
                        <AlertDialog
                          open={confirmDialog === "resolve"}
                          onOpenChange={(o) => setConfirmDialog(o ? "resolve" : null)}
                        >
                          <AlertDialogTrigger asChild>
                            <Button size="sm" variant="outline" className="text-success" disabled={actionMut.isPending}>
                              <CheckCircle2 aria-hidden />
                              {t("inbox.resolve")}
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>{t("inboxfix.resolveTitle")}</AlertDialogTitle>
                              <AlertDialogDescription>{t("inboxfix.resolveDesc")}</AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                              <AlertDialogAction
                                className={destructiveDialogAction}
                                onClick={(e) => {
                                  e.preventDefault();
                                  actionMut.mutate({ id: conv.id, action: "resolve", ok: t("inbox.toastResolved") });
                                }}
                                disabled={actionMut.isPending}
                              >
                                {t("inbox.resolve")}
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-11 lg:hidden sm:size-9"
                      onClick={() => setPane("details")}
                      aria-label={t("inbox.detailsBtn")}
                    >
                      <Info aria-hidden />
                    </Button>
                  </div>
                </>
              ) : convQ.isError ? (
                <div className="flex flex-1 items-center gap-2 text-sm text-destructive" role="alert">
                  <AlertTriangle className="size-4 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1">{errorMessage(convQ.error)}</span>
                  <Button size="sm" variant="outline" onClick={() => void convQ.refetch()}>
                    {t("common.retry")}
                  </Button>
                </div>
              ) : (
                <div className="flex flex-1 items-center gap-2">
                  <Skeleton className="size-9 rounded-full" />
                  <div className="flex flex-1 flex-col gap-1.5">
                    <Skeleton className="h-3.5 w-40" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                  <Skeleton className="h-5 w-16 rounded-full" />
                </div>
              )}
            </header>

            {/* Messages — MessageScroller owns follow + jump-to-latest */}
            <MessageScrollerProvider key={selectedId ?? "none"} autoScroll defaultScrollPosition="end">
              <MessageScroller className="min-h-0 flex-1">
                <MessageScrollerViewport
                  className="scroll-slim overscroll-contain"
                  role="log"
                  aria-live="polite"
                  aria-label={t("inbox.logLabel")}
                >
                  <MessageScrollerContent className="gap-2.5 p-4">
                    {msgsQ.isLoading ? (
                      <div className="flex flex-col gap-3">
                        {Array.from({ length: 4 }).map((_, i) => (
                          <div key={i} className={cn("flex", i % 2 === 0 ? "justify-start" : "justify-end")}>
                            <Skeleton className={cn("h-10 rounded-2xl", i % 2 === 0 ? "w-2/3" : "w-1/2")} />
                          </div>
                        ))}
                      </div>
                    ) : msgsQ.isError ? (
                      // DS-03 rule: query-level failure renders the shared ErrRetry.
                      <ErrRetry onRetry={() => msgsQ.refetch()} errorMessage={errorMessage(msgsQ.error)} />
                    ) : messages.length === 0 ? (
                      <div className="flex flex-1 items-center justify-center p-4">
                        <EmptyState icon={MessagesSquare} title={t("inbox.noMessages")} description={t("inbox.noMessagesHint")} />
                      </div>
                    ) : (
                      messages.map((m: MessageDTO) => (
                        <MessageScrollerItem key={m.id} messageId={m.id}>
                          <ChatBubble
                            senderType={m.senderType}
                            content={m.content}
                            citations={m.meta?.citations}
                            simulate={m.meta?.simulation}
                            rating={m.rating}
                            ratingNote={m.ratingNote}
                          />
                        </MessageScrollerItem>
                      ))
                    )}
                    {conv?.status === "AI_HANDLING" && messages.at(-1)?.senderType === "VISITOR" && (
                      <TypingDots label={t("inbox.agentTyping")} />
                    )}
                  </MessageScrollerContent>
                </MessageScrollerViewport>
                <MessageScrollerButton direction="end" className="size-11 sm:size-9" endLabel={t("common.jumpToEnd")} />
              </MessageScroller>
            </MessageScrollerProvider>

            {/* Banners */}
            {status === "RESOLVED" && (
              <div className="flex flex-wrap items-center gap-2 border-t bg-muted/40 px-4 py-2.5">
                <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
                <span className="flex-1 text-sm">{t("inbox.resolvedBanner")}</span>
                {canAgent && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={actionMut.isPending}
                    onClick={() =>
                      selectedId &&
                      actionMut.mutate({ id: selectedId, action: "resumeAi", ok: t("inbox.toastReopened") })
                    }
                  >
                    <RotateCcw aria-hidden />
                    {t("inbox.reopen")}
                  </Button>
                )}
              </div>
            )}
            {status === "ESCALATED" && !canAgent && (
              <div className="flex items-center gap-2 border-t bg-warning/10 px-4 py-2.5 text-xs text-warning">
                <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
                {t("inbox.escalationHint")}
              </div>
            )}

            {/* Composer */}
            {showComposer && (
              <div className="flex flex-col gap-2 border-t bg-card/50 p-3">
                <div className="flex items-center gap-2">
                  <Switch
                    id="inbox-note-toggle"
                    checked={noteMode}
                    onCheckedChange={setNoteMode}
                    aria-label={t("inbox.noteToggle")}
                  />
                  <Label
                    htmlFor="inbox-note-toggle"
                    className={cn("cursor-pointer text-xs", noteMode ? "font-medium text-foreground" : "text-muted-foreground")}
                  >
                    {t("inbox.noteToggle")}
                  </Label>
                </div>
                <Textarea
                  ref={composerRef}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  dir="auto"
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      doSend();
                    }
                  }}
                  placeholder={t(noteMode ? "inbox.notePh" : "inbox.composerPh")}
                  rows={2}
                  className={cn(
                    "resize-none text-sm",
                    noteMode && "border-warning/60 bg-warning/10 focus-visible:ring-warning/30",
                  )}
                  aria-label={t(noteMode ? "inbox.notePh" : "inbox.composerPh")}
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="hidden text-3xs text-muted-foreground sm:block">
                    {t("inbox.composerHint")}
                  </span>
                  <div className="flex items-center gap-1">
                    {/* AI-drafted reply — human-handling statuses only (409
                        otherwise); fills the composer, never auto-sends. */}
                    {(status === "HUMAN_HANDLING" || status === "ESCALATED") && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-11 text-muted-foreground hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:size-9"
                            disabled={!selectedId || (suggestMut.isPending && suggestMut.variables === selectedId)}
                            onClick={() => selectedId && suggestMut.mutate(selectedId)}
                            aria-label={t("inbox.suggestReply")}
                          >
                            {suggestMut.isPending && suggestMut.variables === selectedId ? (
                              <Spinner className="size-4" />
                            ) : (
                              <WandSparkles className="size-4" aria-hidden />
                            )}
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>{t("inbox.suggestReplyHint")}</TooltipContent>
                      </Tooltip>
                    )}
                    <Button
                      size="sm"
                      variant={noteMode ? "secondary" : "default"}
                      className="min-h-11 sm:min-h-8"
                      onClick={doSend}
                      disabled={!text.trim() || sendMut.isPending}
                      aria-label={t("inbox.sendAria")}
                    >
                      <Send className="flip-rtl" aria-hidden />
                      {t(noteMode ? "inbox.sendNote" : "inbox.send")}
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* ── Pane 3: details ───────────────────────────────────────────────── */}
      <aside
        className={cn(
          // md: details REPLACES the chat pane as a wide sub-view (nothing on
          // md could previously set pane="details" — the info button was
          // md:hidden — so tablet users had no access to contact/lead info).
          "scroll-slim min-h-0 w-full shrink-0 flex-col overflow-y-auto border-s md:w-auto md:min-w-0 md:flex-1 lg:w-80 lg:flex-none",
          pane === "details" ? "flex" : "hidden lg:flex",
        )}
        aria-label={t("inbox.details")}
      >
        <header className="sticky top-0 z-10 flex min-h-14 items-center gap-2 border-b bg-card px-3 py-2">
          <Button
            variant="ghost"
            size="icon"
            className="size-11 lg:hidden sm:size-9"
            onClick={() => setPane("chat")}
            aria-label={t("inbox.backToChat")}
          >
            <ArrowLeft className="flip-rtl" aria-hidden />
          </Button>
          <h2 className="text-sm font-semibold">{t("inbox.details")}</h2>
        </header>

        {!selectedId || !conv ? (
          <p className="p-4 text-sm text-muted-foreground">{t("inbox.detailsIdle")}</p>
        ) : (
          <div className="flex flex-col gap-4 p-4">
            {/* AI summary — staff-only pane; rendered only once the backend has
                generated a summary (auto-generated on takeover). */}
            {conv.aiSummary ? (
              <SectionCard
                title={t("inbox.aiSummary")}
                actions={
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-11 text-muted-foreground hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:size-9"
                        disabled={summaryMut.isPending && summaryMut.variables === conv.id}
                        onClick={() => summaryMut.mutate(conv.id)}
                        aria-label={t("inbox.aiSummaryRefresh")}
                      >
                        {summaryMut.isPending && summaryMut.variables === conv.id ? (
                          <Spinner className="size-3.5" />
                        ) : (
                          <RotateCcw className="size-3.5" aria-hidden />
                        )}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{t("inbox.aiSummaryRefresh")}</TooltipContent>
                  </Tooltip>
                }
              >
                <div className="flex flex-col gap-1.5">
                  <p className="max-h-40 scroll-slim overflow-y-auto whitespace-pre-wrap text-start text-sm leading-relaxed">
                    {conv.aiSummary}
                  </p>
                  {conv.aiSummaryAt ? (
                    <p className="flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
                      <Sparkles className="size-3.5 shrink-0 text-primary" aria-hidden />
                      {fmtRelative(conv.aiSummaryAt, lang)}
                    </p>
                  ) : null}
                </div>
              </SectionCard>
            ) : null}

            {/* Contact */}
            <SectionCard title={t("inbox.contact")} contentClassName="flex flex-col gap-2 p-4">
              <p className="text-sm font-semibold">{contactTitle(conv, t("inbox.guest"))}</p>
              {conv.contactPhone && (
                <p className="text-sm text-muted-foreground text-start" dir="ltr">
                  {conv.contactPhone}
                </p>
              )}
              <div className="text-xs text-muted-foreground tabular-nums">
                <span className="font-medium">{t("inbox.contactCreated")}: </span>
                {fmtDateTime(conv.createdAt, lang)}
              </div>
            </SectionCard>

            {/* Escalation reason */}
            {conv.escalationReason && (
              <Alert variant="destructive">
                <AlertTriangle />
                <AlertTitle>{t("inbox.escalationReason")}</AlertTitle>
                <AlertDescription>{conv.escalationReason}</AlertDescription>
              </Alert>
            )}

            {/* Assignment */}
            <SectionCard title={t("inbox.assignment")} contentClassName="p-4">
              {conv.assignedUserName ? (
                <p className="flex items-center gap-2 text-sm">
                  <UserCheck className="size-4 text-primary" aria-hidden />
                  {t("inbox.assignedTo", { name: conv.assignedUserName })}
                </p>
              ) : canAgent ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={actionMut.isPending}
                  onClick={() =>
                    actionMut.mutate({ id: conv.id, action: "assign", ok: t("inbox.toastAssigned") })
                  }
                >
                  <UserPlus aria-hidden />
                  {t("common.assignToMe")}
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">{t("inbox.notAssigned")}</p>
              )}
            </SectionCard>

            {/* Lead */}
            <SectionCard title={t("inbox.leadSection")} contentClassName="p-4">
              {leadsQ.isLoading ? (
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : leadsQ.isError ? (
                // DS-03 rule: query-level failure renders the shared ErrRetry
                // (compact — details pane card).
                <ErrRetry
                  onRetry={() => void leadsQ.refetch()}
                  errorMessage={errorMessage(leadsQ.error)}
                  className="px-4 py-6"
                />
              ) : lead ? (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <Avatar name={lead.name} size={32} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{lead.name}</p>
                      {lead.phone && (
                        <p className="text-xs text-muted-foreground text-start" dir="ltr">
                          {lead.phone}
                        </p>
                      )}
                    </div>
                  </div>
                  {lead.interest && (
                    <div className="text-xs">
                      <span className="font-medium text-muted-foreground">{t("inbox.leadInterest")}: </span>
                      <span>{lead.interest}</span>
                    </div>
                  )}
                  {canAgent ? (
                    <Select
                      value={lead.status}
                      onValueChange={(v) => leadStatusMut.mutate({ id: lead.id, status: v as LeadStatus })}
                      disabled={leadStatusMut.isPending}
                    >
                      <SelectTrigger size="sm" className="w-full" aria-label={t("biz.leads.colStatus")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {LEAD_STATUSES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {t(`status.${s}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <StatusBadge status={lead.status} />
                  )}
                </div>
              ) : canAgent ? (
                <LeadCreateInline
                  onCreate={(v) => leadCreateMut.mutateAsync(v)}
                  pending={leadCreateMut.isPending}
                />
              ) : (
                <p className="text-sm text-muted-foreground">{t("inbox.leadNone")}</p>
              )}
            </SectionCard>

            {/* Appointment requests */}
            <SectionCard title={t("inbox.apptSection")} contentClassName="p-4">
              {apptsQ.isLoading ? (
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              ) : apptsQ.isError ? (
                // DS-03 rule: query-level failure renders the shared ErrRetry
                // (compact — details pane card).
                <ErrRetry
                  onRetry={() => void apptsQ.refetch()}
                  errorMessage={errorMessage(apptsQ.error)}
                  className="px-4 py-6"
                />
              ) : convAppts.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("inbox.apptNone")}</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {convAppts.map((a: AppointmentDTO) => (
                    <li key={a.id} className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{a.service}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {fmtDate(a.preferredDate, lang)} · {fmtPreferredTime(a.preferredTime, lang)}
                          <span className="ms-1">({t("biz.appointments.riyadhTz")})</span>
                        </p>
                      </div>
                      <StatusBadge status={a.status} />
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
          </div>
        )}
      </aside>
    </div>
  );
}

// ── inline lead creation mini-form (details pane) ─────────────────────────────

function LeadCreateInline({
  onCreate,
  pending,
}: {
  onCreate: (v: { name: string; phone: string; interest: string }) => Promise<unknown>;
  pending: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [phoneTouched, setPhoneTouched] = React.useState(false);
  const [interest, setInterest] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  // Optional field — an empty value passes; a non-empty value must look like a
  // phone number (loose intl check). Error surfaces on blur or submit attempt
  // and clears live once the value becomes valid.
  const phoneValid = !phone.trim() || PHONE_RE.test(phone.trim());
  const phoneError = phoneTouched && !phoneValid;

  const submit = async () => {
    if (!name.trim() || pending || submitting) return;
    setPhoneTouched(true);
    if (!phoneValid) return; // inline error — fix locally before the API round-trip
    setSubmitting(true);
    try {
      await onCreate({ name: name.trim(), phone: phone.trim(), interest: interest.trim() });
      // Reset + close ONLY on success — on failure the typed values survive so
      // the user can fix and retry instead of retyping everything from scratch.
      setName("");
      setPhone("");
      setPhoneTouched(false);
      setInterest("");
      setOpen(false);
    } catch {
      /* parent already toasted the error */
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <p className="mb-2 text-sm text-muted-foreground">{t("inbox.leadNone")}</p>
      <CollapsibleTrigger asChild>
        <Button size="sm" variant="outline">
          <UserPlus aria-hidden />
          {t("inbox.leadCreate")}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        {/* Form so Enter in any field submits — the plain button ignored it. */}
        <form className="mt-3 flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <div className="flex flex-col gap-1">
            <Label htmlFor="lead-name" className="text-xs">
              {t("common.name")}
            </Label>
            <Input
              id="lead-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-8 text-sm"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="lead-phone" className="text-xs">
              {t("common.phone")}
            </Label>
            <Input
              id="lead-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              onBlur={() => setPhoneTouched(true)}
              dir="ltr"
              inputMode="tel"
              className="h-8 text-sm"
              aria-invalid={phoneError || undefined}
              aria-describedby={phoneError ? "lead-phone-error" : undefined}
            />
            {phoneError ? (
              <p id="lead-phone-error" className="text-xs text-destructive" role="alert">
                {t("inboxfix.phoneInvalid")}
              </p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="lead-interest" className="text-xs">
              {t("inbox.leadInterest")}
            </Label>
            <Input
              id="lead-interest"
              value={interest}
              onChange={(e) => setInterest(e.target.value)}
              className="h-8 text-sm"
            />
          </div>
          <Button type="submit" size="sm" className="w-full" disabled={!name.trim() || pending || submitting}>
            {t("common.create")}
          </Button>
        </form>
      </CollapsibleContent>
    </Collapsible>
  );
}
