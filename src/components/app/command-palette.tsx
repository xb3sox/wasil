"use client";
// CommandPalette (ISSUE-059-B2) — global ⌘K/Ctrl+K launcher over the shadcn
// Dialog+Command kit. Sources share ONE config with the sidebar
// (shell/nav-config) so role gating and group labels can never drift between
// the two surfaces.
//
// ISSUE-127 C2 — palette search: two server-backed groups join nav+actions
// (blocks.so command-menu-04 pattern, re-authored — kind icons, ~90-char
// match snippets, no recents):
//  - "Conversations" (SUPPORT_AGENT+): reuses the inbox list route's `q`
//    (it already matches title, contact name AND message content).
//  - "Knowledge" (AGENT_MANAGER+): the KB list route has no `q`, so titles
//    filter client-side over ONE cached fetch (KB counts are small).
// Fetches fire only on typing (≥2 chars, debounced ~250ms, TanStack aborts
// stale requests via the queryFn signal) — never on palette open.
import * as React from "react";
import { useTheme } from "next-themes";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { defaultFilter } from "cmdk";
import {
  BookOpen,
  Bot,
  Languages,
  MessageCircle,
  Moon,
  Radar,
  Search,
  Sun,
} from "lucide-react";
// Search stays imported: the topbar trigger below still uses it.
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { api } from "@/lib/api";
import { useDebounced } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import { fmtRelative } from "@/lib/format";
import { can, useApp } from "@/lib/store";
import type { ConversationDTO, KnowledgeType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { STATUS_DOT, Spinner } from "@/components/shared/ui-bits";
import { contactTitle } from "./inbox/inbox-shared";
import { GROUP_LABEL, NAV, type NavItem } from "./shell/nav-config";

const PALETTE_GROUPS: NavItem["group"][] = ["work", "intelligence", "business", "admin"];

/* ISSUE-127 C2 — server-searched rows carry this value prefix: the server
 * already matched them against the query (message-content matches are not
 * reproducible from the value string the client can build), so they always
 * score 1 — visible across the debounce window instead of flickering out to
 * cmdk's client-side fuzzy match. Everything else keeps cmdk's defaultFilter. */
const SERVER_VALUE_PREFIX = "srv ";
const paletteFilter = (value: string, search: string, keywords?: string[]) =>
  value.startsWith(SERVER_VALUE_PREFIX) ? 1 : defaultFilter(value, search, keywords);

/* Typing threshold + debounce for the search groups (palette stays silent
 * below it — nav/actions filtering alone). */
const MIN_QUERY = 2;
const SEARCH_DEBOUNCE_MS = 250;

/** Rows shown per search group — the list routes page at 100/200; a palette
 *  list that long is unusable, and the server order (freshest first) is the
 *  order worth showing. */
const GROUP_ROW_CAP = 6;

/** ISSUE-127 C2 — match snippet (~90 chars). The conversations route's `q`
 *  matches title OR contact name OR message content; the DTO exposes the
 *  first two plus the last-message preview, so the snippet is the first field
 *  that actually contains the (case-insensitive) query — real fields only,
 *  no fabricated excerpts. When the match was an older message, the preview
 *  (real thread content) stands in as context. */
function convSnippet(q: string, c: ConversationDTO): string {
  const needle = q.trim().toLowerCase();
  const fields = [c.title ?? "", c.contactName ?? "", c.lastMessagePreview ?? ""];
  const hit = needle ? fields.find((f) => f.toLowerCase().includes(needle)) : undefined;
  const text = (hit ?? c.lastMessagePreview ?? "").replace(/\s+/g, " ").trim();
  return text.length > 90 ? `${text.slice(0, 89)}…` : text;
}

/** Knowledge type badge label — the add-flow kinds have dict keys; file-kind
 *  types degrade to their short, language-neutral token. */
const KB_TYPE_KEY: Partial<Record<KnowledgeType, string>> = {
  URL: "agents.typeURL",
  TEXT: "agents.typeTEXT",
  FAQ: "agents.typeFAQ",
};

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t, lang, setLang } = useI18n();
  const activeRole = useApp((s) => s.activeRole);
  const user = useApp((s) => s.user);
  const navigate = useApp((s) => s.navigate);
  const setAgentWizardOpen = useApp((s) => s.setAgentWizardOpen);
  const setMissionOpen = useApp((s) => s.setMissionOpen);
  const { resolvedTheme, setTheme } = useTheme();

  // ISSUE-127 C2 — the input is controlled so the typed query can drive the
  // server search; closing the palette clears it (no stale rows on reopen).
  const [search, setSearch] = React.useState("");
  const dq = useDebounced(search, SEARCH_DEBOUNCE_MS);
  React.useEffect(() => {
    if (!open) setSearch("");
  }, [open]);
  const typing = open && dq.trim().length >= MIN_QUERY;

  // Global shortcut lives in app-shell; this palette only renders the dialog.
  const run = React.useCallback(
    (fn: () => void) => {
      onOpenChange(false);
      fn();
    },
    [onOpenChange],
  );

  const isPlatformAdmin = !!user?.isPlatformAdmin;
  const navItems = NAV.filter((n) => can(activeRole, n.minRole) && (!n.requiresPlatformAdmin || isPlatformAdmin));
  const canManageAgents = can(activeRole, "AGENT_MANAGER");
  // Search-group gating mirrors the routes: conversations list is
  // SUPPORT_AGENT-gated, knowledge list is AGENT_MANAGER-gated.
  const canSearchConvs = can(activeRole, "SUPPORT_AGENT");
  const canSearchKnowledge = can(activeRole, "AGENT_MANAGER");

  // ISSUE-127 C2 — server-backed search groups. Cached per query key by
  // TanStack (staleTime below); the signal keeps stale requests abortable.
  const convSearch = useQuery({
    queryKey: ["palette", "conversations", dq],
    queryFn: ({ signal }) => api.conversations.listPage({ q: dq.trim(), signal }),
    enabled: typing && canSearchConvs,
    staleTime: 30_000,
    // Debounced keystrokes mint a new key per query — keep the previous rows
    // visible instead of flashing the spinner while typing.
    placeholderData: keepPreviousData,
  });
  const convRows = React.useMemo(
    () => (convSearch.data?.conversations ?? []).slice(0, GROUP_ROW_CAP),
    [convSearch.data],
  );
  const convLoading = convSearch.isFetching && convRows.length === 0;

  // Knowledge: ONE org-wide fetch (bounded by the route), filtered
  // client-side per keystroke — the KB list route has no `q` param.
  const kbSearch = useQuery({
    queryKey: ["palette", "knowledge"],
    queryFn: ({ signal }) => api.knowledge.listPage({ signal }),
    enabled: typing && canSearchKnowledge,
    staleTime: 30_000,
  });
  const needle = dq.trim().toLowerCase();
  const kbRows = React.useMemo(() => {
    const sources = kbSearch.data?.sources ?? [];
    if (!needle) return [];
    return sources
      .filter((s) => `${s.title} ${s.location ?? ""}`.toLowerCase().includes(needle))
      .slice(0, GROUP_ROW_CAP);
  }, [kbSearch.data, needle]);
  const kbLoading = kbSearch.isFetching && !kbSearch.data;

  // Groups appear ONLY when their query yields rows (or is mid-first-fetch —
  // the spinner row). An empty/error outcome hides the group entirely and the
  // palette's existing no-results state covers it.
  const showConvGroup = typing && canSearchConvs && (convRows.length > 0 || convLoading);
  const showKbGroup = typing && canSearchKnowledge && (kbRows.length > 0 || kbLoading);

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("cmd.open")}
      description={t("cmd.placeholder")}
      className="sm:max-w-lg"
    >
      {/* D34 kit contract: the new CommandDialog no longer wraps children in
          the cmdk <Command> root (the preset dropped `<Command>{children}`
          from the wrapper — consumers self-host it, like source-manager's
          Combobox does). Without the root, useCommandState crashes on open
          with "reading 'subscribe'" — the whole ⌘K surface died silently
          after the preset re-apply. Root restored HERE (consumer side, per
          the kit-structure-wins policy, D34/D35). The custom filter routes
          server-searched rows around cmdk's fuzzy match (see
          SERVER_VALUE_PREFIX). */}
      <Command filter={paletteFilter}>
        {/* dir lives on <html> — cmdk renders fine in RTL; the input mirrors automatically. */}
        <CommandInput
          value={search}
          onValueChange={setSearch}
          placeholder={t("cmd.placeholder")}
        />
        <CommandList className="scroll-slim">
        <CommandEmpty>{t("cmd.empty")}</CommandEmpty>

        {/* Quick actions. Language + theme are SESSION-level controls, not
            agent-management: every role can switch language/theme (the topbar
            buttons already do) — only the agent wizard stays role-gated. */}
        <CommandGroup heading={t("cmd.actions")}>
          {canManageAgents && (
            <CommandItem
              value={`action ${t("cmd.createAgent")} agent wizard`}
              onSelect={() => run(() => { navigate("agents"); setAgentWizardOpen(true); })}
            >
              <Bot aria-hidden />
              <span className="flex-1">
                <span className="block text-sm font-medium">{t("cmd.createAgent")}</span>
                <span className="block text-xs text-muted-foreground">{t("cmd.createAgentDesc")}</span>
              </span>
            </CommandItem>
          )}
          {/* Mission Control — platform-admin only (ISSUE-110 phase 2): the
              session sheet polls /api/mission, which 403s workspace users. */}
          {isPlatformAdmin && (
            <CommandItem
              value={`action ${t("cmd.openMission")} mission control status roadmap blockers risks`}
              onSelect={() => run(() => setMissionOpen(true))}
            >
              <Radar aria-hidden />
              <span className="flex-1">{t("cmd.openMission")}</span>
            </CommandItem>
          )}
          <CommandItem
            value={`action ${t("a11y.switchLang")} language ${lang}`}
            onSelect={() => run(() => setLang(lang === "ar" ? "en" : "ar"))}
          >
            <Languages aria-hidden />
            <span className="flex-1">{t("a11y.switchLang")}</span>
          </CommandItem>
          <CommandItem
            value={`action ${t("a11y.toggleTheme")} theme dark light`}
            onSelect={() => run(() => setTheme(resolvedTheme === "dark" ? "light" : "dark"))}
          >
            {resolvedTheme === "dark" ? <Sun aria-hidden /> : <Moon aria-hidden />}
            <span className="flex-1">{t("a11y.toggleTheme")}</span>
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />

        {PALETTE_GROUPS.map((g) => {
          const gItems = navItems.filter((n) => n.group === g);
          if (!gItems.length) return null;
          return (
            <CommandGroup key={g} heading={t(GROUP_LABEL[g])}>
              {gItems.map((item) => (
                <CommandItem
                  key={item.view}
                  value={`nav ${t(item.labelKey)} ${item.view}`}
                  onSelect={() => run(() => navigate(item.view))}
                >
                  <item.icon aria-hidden />
                  <span className="flex-1">{t(item.labelKey)}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          );
        })}

        {/* ── ISSUE-127 C2 — server-searched groups (after nav/actions) ──── */}
        {showConvGroup && <CommandSeparator />}
        {showConvGroup && (
          <CommandGroup heading={t("cmd.conversations")}>
            {convLoading ? (
              <CommandItem disabled value="srv conv loading" className="text-xs text-muted-foreground">
                <Spinner className="size-3.5" />
                {t("cmd.searching")}
              </CommandItem>
            ) : (
              convRows.map((c) => {
                const title = contactTitle(c, t("inbox.guest"));
                const snippet = convSnippet(dq, c);
                return (
                  <CommandItem
                    key={c.id}
                    value={`srv conv ${c.id} ${title} ${c.contactName ?? ""} ${c.lastMessagePreview ?? ""}`}
                    onSelect={() => run(() => navigate("inbox", { conversationId: c.id }))}
                  >
                    <MessageCircle aria-hidden />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex w-full items-center gap-1.5">
                        <span className="truncate text-sm font-medium" dir="auto">{title}</span>
                        <span className="ms-auto shrink-0 text-xs font-normal tabular-nums text-muted-foreground">
                          {fmtRelative(c.lastMessageAt, lang)}
                        </span>
                      </span>
                      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        {/* Status dot mirrors the inbox row grammar: visual
                            dot + sr-only status text (WAVE-D). */}
                        <span
                          className={cn("size-2 shrink-0 rounded-full", STATUS_DOT[c.status] ?? "bg-muted-foreground/40")}
                          aria-hidden
                        />
                        <span className="sr-only">{t(`status.${c.status}`)}</span>
                        {snippet ? (
                          <span className="truncate" dir="auto">{snippet}</span>
                        ) : null}
                      </span>
                    </span>
                  </CommandItem>
                );
              })
            )}
          </CommandGroup>
        )}
        {showKbGroup && <CommandSeparator />}
        {showKbGroup && (
          <CommandGroup heading={t("cmd.knowledge")}>
            {kbLoading ? (
              <CommandItem disabled value="srv kb loading" className="text-xs text-muted-foreground">
                <Spinner className="size-3.5" />
                {t("cmd.searching")}
              </CommandItem>
            ) : (
              kbRows.map((s) => {
                const typeKey = KB_TYPE_KEY[s.type];
                return (
                  <CommandItem
                    key={s.id}
                    value={`srv kb ${s.id} ${s.title} ${s.location ?? ""}`}
                    onSelect={() => run(() => navigate("knowledge"))}
                  >
                    <BookOpen aria-hidden />
                    <span className="flex min-w-0 flex-1 items-center gap-1.5">
                      <span className="truncate text-sm font-medium" dir="auto">{s.title}</span>
                      {/* Tinted chip grammar (ISSUE-075): Badge variant="soft",
                          never a hand-rolled bg-primary/10 span. CommandItem
                          renders a div, so the Badge span nests legally. */}
                      <Badge variant="soft" className="text-2xs">{typeKey ? t(typeKey) : s.type}</Badge>
                    </span>
                  </CommandItem>
                );
              })
            )}
          </CommandGroup>
        )}
        </CommandList>
      </Command>

      {/* Footer hints — kit Kbd; pure decoration but mirrors OS convention. (The redundant Search-icon + placeholder echo was dropped — the input already carries it; hints stay for the OS convention.) Non-interactive decoration, intentionally OUTSIDE the cmdk root. */}
      <div className={cn("flex items-center justify-end gap-2 border-t px-3 py-2 text-2xs text-muted-foreground")}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1" aria-hidden>
          <span className="flex items-center gap-1">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>
            {t("cmd.hintNav")}
          </span>
          <span className="flex items-center gap-1">
            <Kbd>↵</Kbd>
            {t("cmd.hintSelect")}
          </span>
          <span className="flex items-center gap-1">
            <Kbd>esc</Kbd>
            {t("cmd.hintClose")}
          </span>
        </div>
      </div>
    </CommandDialog>
  );
}

/** Topbar trigger — kit outline Button with the ⌘K hint (icon-only on mobile).
 *  Was a hand-rolled <button> with a ring-2 focus ring; the kit Button owns
 *  the focus ring (ring-3), transitions and svg auto-sizing now (ISSUE-075). */
export function CommandPaletteTrigger({ onOpen }: { onOpen: () => void }) {
  const { t } = useI18n();
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onOpen}
      aria-keyshortcuts="Meta+K Control+K"
      className="min-h-10 gap-2 bg-muted/40 px-2.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground sm:min-h-9"
    >
      <Search aria-hidden />
      <span className="hidden md:inline">{t("cmd.placeholder")}</span>
      {/* dir=ltr pins ⌘K — bidi scrambles the ⌘/K order inside RTL layout.
          No aria-label on the trigger: the rendered content (placeholder +
          ⌘K) IS the accessible name — any custom label without the visible
          ⌘K trips label-content-name-mismatch (ISSUE-128); the shortcut is
          also carried by aria-keyshortcuts. */}
      <Kbd className="hidden md:inline-flex" dir="ltr">⌘K</Kbd>
    </Button>
  );
}

/** Global ⌘K / Ctrl+K binding — mounted once by app-shell. */
export function useCommandPaletteKey(onToggle: () => void) {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onToggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onToggle]);
}
