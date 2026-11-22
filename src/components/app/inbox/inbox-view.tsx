"use client";
// Inbox — the flagship 3-pane conversations screen (Task 2-c).
// lg: list | chat | details · md: list | chat · mobile: single pane with back navigation.
// Orchestrator: owns ALL state/queries/mutations + deep-link logic; the three
// panes (./inbox-list-pane, ./inbox-chat-pane, ./inbox-details-pane) are
// presentational and render from props.

import * as React from "react";
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InfiniteData } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { useDebounced } from "@/lib/hooks";
import type { ConversationDTO, LabelColor, LeadStatus, Priority } from "@/lib/types";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { InboxChatPane } from "./inbox-chat-pane";
import { InboxDetailsPane } from "./inbox-details-pane";
import { InboxListPane, type ConversationsPage } from "./inbox-list-pane";
import type { AssigneeFilter, ChannelFilter, PriorityFilter, StatusFilter } from "./inbox-shared";

// ── main view ─────────────────────────────────────────────────────────────────

export function InboxView() {
  const { t } = useI18n();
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
  // ISSUE-122 triage filters (server-side, indexed — see the list route).
  const [priorityF, setPriorityF] = React.useState<PriorityFilter>("ALL");
  const [assigneeF, setAssigneeF] = React.useState<AssigneeFilter>("ALL");
  const [labelF, setLabelF] = React.useState<string>("ALL");

  // Current user — powers the "(you)" suffix + toast naming in the assignee
  // select, and the assign-to-me quick action stays one tap.
  const me = useApp((s) => s.user);
  const canManager = can(activeRole, "AGENT_MANAGER");

  // Org label taxonomy — read by the filter chips + the details editor.
  const labelsQ = useQuery({
    queryKey: ["labels"],
    queryFn: () => api.labels.list(),
    // VIEWER cannot read labels (SUPPORT_AGENT gate) — skip instead of 403ing.
    enabled: canAgent,
  });
  const labels = React.useMemo(() => labelsQ.data?.labels ?? [], [labelsQ.data]);

  // Acting-member candidates for the assign control (id + name only).
  const assigneesQ = useQuery({
    queryKey: ["assignees"],
    queryFn: () => api.conversations.assignees(),
    enabled: canAgent,
  });
  const assignees = React.useMemo(() => assigneesQ.data?.assignees ?? [], [assigneesQ.data]);

  // Polling bails out after repeated failures — a dead endpoint must not be
  // hammered every 4s forever (focus/invalidation refetches resume it).
  const pollInterval = (q: { state: { error: unknown; fetchFailureCount: number } }) =>
    q.state.error && q.state.fetchFailureCount > 2 ? false : 4000;

  const convs = useInfiniteQuery({
    // Channel filtering is client-side only (WHATSAPP has no server param and
    // WIDGET is filtered below) so all channel filters share one cache.
    // Priority/assignee/label ARE server params (ISSUE-122) — they join the
    // cache key so a filter change resets pagination to page 1.
    // Infinite pages power the "load more" button — a filter/search change
    // forms a new key, which resets pagination back to page 1 and refetches
    // fresh automatically.
    queryKey: ["conversations", { status: statusF, q: dq, priority: priorityF, assignee: assigneeF, label: labelF }],
    queryFn: ({ pageParam }) =>
      api.conversations.listPage({
        status: statusF === "ALL" ? undefined : statusF,
        q: dq || undefined,
        priority: priorityF === "ALL" ? undefined : priorityF,
        assignedUserId: assigneeF === "ALL" ? undefined : assigneeF,
        labelId: labelF === "ALL" ? undefined : labelF,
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
    // C4-a: EMAIL is a first-class channel filter value (server filter param
    // already accepts the channel string verbatim — conversations/route.ts).
    if (channelF === "EMAIL") return rows.filter((c) => c.channel === "EMAIL");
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

  /* ISSUE-127 C3 (2026-11-22) — read-on-select: when a conversation becomes
   * the SELECTED one, the inbox zeroes its unread badge (POST /read). The
   * DTO check skips the call while the cached count is already 0 — selection
   * churn and idle polls never spam the endpoint — and a success flips every
   * cached list page's row to 0 optimistically (the 4s poll brings server
   * truth right after; fresh inbound while the thread stays selected re-fires
   * this effect, which is correct: the staff member is looking at it live).
   * Best-effort by design — a failed call just leaves the badge up until the
   * next poll. */
  const selectedUnread = React.useMemo(() => {
    for (const page of convs.data?.pages ?? []) {
      const row = page.conversations.find((c) => c.id === selectedId);
      if (row) return row.unreadCount || 0;
    }
    return conv?.unreadCount || 0; // deep-linked id not in loaded pages yet
  }, [convs.data, selectedId, conv]);

  React.useEffect(() => {
    if (!selectedId || !canAgent || selectedUnread <= 0) return;
    let cancelled = false;
    api.conversations
      .read(selectedId)
      .then(() => {
        if (cancelled) return;
        qc.setQueriesData<InfiniteData<ConversationsPage>>({ queryKey: ["conversations"] }, (old) => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map((p) => ({
              ...p,
              conversations: p.conversations.map((c) => (c.id === selectedId ? { ...c, unreadCount: 0 } : c)),
            })),
          };
        });
      })
      .catch(() => {
        /* best-effort — the badge re-appears on the next poll */
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, canAgent, selectedUnread, qc]);

  // Stick-to-bottom / stream-follow are owned by MessageScroller (ISSUE-044);
  // the Provider is keyed by conversation so a switch remounts it and the
  // "end" default scroll applies fresh — replacing the old stickRef resets.

  const invalidateConv = (id: string | null) => {
    if (id) qc.invalidateQueries({ queryKey: ["conversation", id] });
    qc.invalidateQueries({ queryKey: ["conversations"] });
  };

  // ISSUE-122 — triage metadata mutation (priority / assignee / labels).
  // The toast text is chosen by the caller (it knows which field changed and
  // the new value, e.g. the assignee's display name).
  const metaMut = useMutation({
    mutationFn: (v: {
      id: string;
      data: { priority?: Priority; assignedUserId?: string | null; labelIds?: string[] };
      ok: string;
    }) => api.conversations.update(v.id, v.data),
    onSuccess: (_d, v) => {
      invalidateConv(v.id);
      toast.success(v.ok);
    },
    onError: (err) =>
      toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  // ISSUE-127 C2 — pin/unpin (keep-in-view). Optimistic: every cached
  // ["conversations"] page flips the row's flag at once — a fresh pin is also
  // lifted to the head of page 1, so the Pinned group reads newest-pin-first
  // before the refetch lands. onError reverts by dropping the optimistic
  // state (invalidate → server truth) and toasts; the row visibly jumping to
  // (or back from) the Pinned section is the success feedback, so no success
  // toast. Deep-links/filters/polling are untouched — pinned is orthogonal to
  // the query key, and the server keeps pinned-first WITHIN every filter.
  const pinMut = useMutation({
    mutationFn: (v: { id: string; pinned: boolean }) => api.conversations.update(v.id, { pinned: v.pinned }),
    onMutate: ({ id, pinned }) => {
      qc.setQueriesData<InfiniteData<ConversationsPage>>({ queryKey: ["conversations"] }, (old) => {
        if (!old) return old;
        let lifted: ConversationDTO | null = null;
        const pages = old.pages.map((p) => ({
          ...p,
          conversations: p.conversations.flatMap((c) => {
            if (c.id !== id) return [c];
            const next = { ...c, pinned };
            if (pinned) {
              lifted = next;
              return []; // lifted below — page-1 head = Pinned group head
            }
            return [next];
          }),
        }));
        if (lifted && pages.length > 0) {
          pages[0] = { ...pages[0], conversations: [lifted, ...pages[0].conversations] };
        }
        return { ...old, pages };
      });
    },
    onSuccess: (_d, v) => invalidateConv(v.id),
    onError: (err, v) => {
      invalidateConv(v.id);
      toast.error(t("common.error"), { description: errorMessage(err) });
    },
  });

  const labelCreateMut = useMutation({
    mutationFn: (v: { name: string; color: LabelColor }) => api.labels.create(v),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["labels"] });
      toast.success(t("inbox.toastLabelCreated"));
    },
    onError: (err) =>
      toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const labelDeleteMut = useMutation({
    mutationFn: (id: string) => api.labels.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["labels"] });
      // Threads still carrying the deleted label in cache need a refetch so
      // the dots/chips disappear on already-rendered rows.
      qc.invalidateQueries({ queryKey: ["conversations"] });
      qc.invalidateQueries({ queryKey: ["conversation"] });
      toast.success(t("inbox.toastLabelDeleted"));
    },
    onError: (err) =>
      toast.error(t("common.error"), { description: errorMessage(err) }),
  });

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
        "flex min-h-[520px] w-full overflow-hidden rounded-xl border bg-card",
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
      <InboxListPane
        pane={pane}
        q={q}
        setQ={setQ}
        statusF={statusF}
        setStatusF={setStatusF}
        channelF={channelF}
        setChannelF={setChannelF}
        priorityF={priorityF}
        setPriorityF={setPriorityF}
        assigneeF={assigneeF}
        setAssigneeF={setAssigneeF}
        labelF={labelF}
        setLabelF={setLabelF}
        labels={labels}
        convs={convs}
        list={list}
        selectedId={selectedId}
        onSelect={selectConversation}
        canAgent={canAgent}
        pinMut={pinMut}
      />

      {/* ── Pane 2: chat ──────────────────────────────────────────────────── */}
      <InboxChatPane
        pane={pane}
        setPane={setPane}
        selectedId={selectedId}
        conv={conv}
        convQ={convQ}
        msgsQ={msgsQ}
        messages={messages}
        canAgent={canAgent}
        status={status}
        actionMut={actionMut}
        confirmDialog={confirmDialog}
        setConfirmDialog={setConfirmDialog}
        text={text}
        setText={setText}
        noteMode={noteMode}
        setNoteMode={setNoteMode}
        composerRef={composerRef}
        doSend={doSend}
        sendMut={sendMut}
        suggestMut={suggestMut}
      />

      {/* ── Pane 3: details ───────────────────────────────────────────────── */}
      <InboxDetailsPane
        pane={pane}
        setPane={setPane}
        selectedId={selectedId}
        conv={conv}
        lead={lead}
        convAppts={convAppts}
        leadsQ={leadsQ}
        apptsQ={apptsQ}
        canAgent={canAgent}
        canManager={canManager}
        actionMut={actionMut}
        summaryMut={summaryMut}
        leadCreateMut={leadCreateMut}
        leadStatusMut={leadStatusMut}
        metaMut={metaMut}
        labels={labels}
        labelCreateMut={labelCreateMut}
        labelDeleteMut={labelDeleteMut}
        assignees={assignees}
        me={me}
      />
    </div>
  );
}
