"use client";
// Contacts — customer directory aggregated from conversations (Chatbase parity, Task 2-b).
// Read-only directory: search + offset pagination, stats from the loaded page,
// and a details sheet linking a contact to its conversations and leads.

import * as React from "react";
import { useInfiniteQuery, useQuery, keepPreviousData } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { fmtDateTime, fmtNumber, fmtRelative } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import type { ContactDTO } from "@/lib/types";
import {
  Avatar,
  EmptyState,
  ErrRetry,
  LoadingBlock,
  PageHeader,
  SectionCard,
  Spinner,
  StatusBadge,
} from "@/components/shared/ui-bits";
import { StatCard } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  CalendarClock, Inbox, Mail, MessagesSquare, Phone, Search, UserPlus, Users, X,
} from "lucide-react";

/** Channel type → i18n key — reuses the inbox channel labels (Task 2-b owns no channel copy).
 *  WHATSAPP_SIM is presented as plain WhatsApp, like the inbox list does. */
const CHANNEL_KEY: Record<string, string> = {
  WIDGET: "inbox.channelWidget",
  WHATSAPP: "inbox.channelWhatsapp",
  WHATSAPP_SIM: "inbox.channelWhatsapp",
  PLAYGROUND: "inbox.channelPlayground",
};

function ChannelBadge({ channel }: { channel: string | null | undefined }) {
  const { t } = useI18n();
  const key = channel ? CHANNEL_KEY[channel] : null;
  return (
    <Badge variant={channel ? "outline" : "secondary"} className="whitespace-nowrap">
      {key ? t(key) : (channel || t("contacts.visitor"))}
    </Badge>
  );
}

export function ContactsView() {
  const { t, lang, dir } = useI18n();
  const { navigate } = useApp();

  const [q, setQ] = React.useState("");
  const dq = useDebounced(q, 300);
  // Snapshot of the clicked row — the details sheet fetches the enriched
  // contact by id, so filter changes can't close the sheet mid-read.
  const [sheetContact, setSheetContact] = React.useState<ContactDTO | null>(null);

  const contactsQ = useInfiniteQuery({
    queryKey: ["contacts", { q: dq }],
    queryFn: ({ pageParam }) =>
      api.contacts.list({
        q: dq || undefined,
        offset: pageParam,
      }),
    initialPageParam: 0,
    // Row-count cursor — the next offset is how many rows we already hold,
    // so a server-side page-size change cannot desync the pagination.
    getNextPageParam: (lastPage, allPages) => {
      if (!lastPage.hasMore) return undefined;
      return allPages.reduce((n, p) => n + p.contacts.length, 0);
    },
    // Debounced search — show the previous rows while the new key loads
    // instead of flashing skeletons on every keystroke. A search change
    // forms a new key, resetting pagination to page 1 automatically.
    placeholderData: keepPreviousData,
  });
  // Flatten loaded pages, deduping by id — refetches or overlapping pages must
  // never render the same contact twice.
  const contacts = React.useMemo(() => {
    const seen = new Set<string>();
    const rows: ContactDTO[] = [];
    for (const page of contactsQ.data?.pages ?? []) {
      for (const c of page.contacts) {
        if (!seen.has(c.id)) {
          seen.add(c.id);
          rows.push(c);
        }
      }
    }
    return rows;
  }, [contactsQ.data]);

  // Stats are computed from the loaded page only — the directory endpoint
  // returns no totals (same honesty rule as the leads count badge).
  const stats = React.useMemo(() => {
    let withLeads = 0;
    let totalChats = 0;
    for (const c of contacts) {
      if (c.leadCount > 0) withLeads += 1;
      totalChats += c.conversationCount;
    }
    return { withLeads, totalChats };
  }, [contacts]);

  /** Deep-link into the inbox conversation (?view=inbox&conv=… via the store). */
  const openConversation = (conversationId: string) => {
    navigate("inbox", { conversationId });
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("contacts.title")} subtitle={t("contacts.subtitle")} />

      {/* Stats — computed from the loaded page */}
      <div className="flex flex-col gap-2">
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard
            label={t("contacts.statTotal")}
            value={fmtNumber(contacts.length, lang)}
            icon={Users}
            loading={contactsQ.isLoading}
            tone="primary"
          />
          <StatCard
            label={t("contacts.statWithLeads")}
            value={fmtNumber(stats.withLeads, lang)}
            icon={UserPlus}
            loading={contactsQ.isLoading}
          />
          <StatCard
            label={t("contacts.statChats")}
            value={fmtNumber(stats.totalChats, lang)}
            icon={MessagesSquare}
            loading={contactsQ.isLoading}
          />
        </div>
        {/* Honesty hint — same loaded-only copy the leads/appointments badges use. */}
        {contactsQ.hasNextPage ? (
          <p className="text-xs text-muted-foreground">{t("datafix.loadedOnly")}</p>
        ) : null}
      </div>

      {/* Search — kit InputGroup (ISSUE-101 B1); the 44px mobile group height
          is preserved via min-h-11 + a h-full input (clear chip refocuses the
          query only — focus stays on the field). */}
      <InputGroup className="max-w-sm min-h-11 sm:h-9">
        <InputGroupAddon align="inline-start">
          <Search aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          className="h-full"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("contacts.searchPh")}
          aria-label={t("contacts.searchPh")}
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

      {/* Table */}
      {contactsQ.isLoading ? (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[26%]">{t("contacts.thName")}</TableHead>
                <TableHead className="w-[110px]">{t("contacts.thChannel")}</TableHead>
                <TableHead className="w-16">{t("contacts.thConversations")}</TableHead>
                <TableHead className="w-16">{t("contacts.thLeads")}</TableHead>
                <TableHead className="hidden w-[120px] md:table-cell">{t("contacts.thLastActivity")}</TableHead>
                <TableHead className="hidden w-[120px] md:table-cell">{t("contacts.thCreated")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <Skeleton className="size-9 rounded-full" />
                      <div className="space-y-1.5">
                        <Skeleton className="h-3.5 w-28" />
                        <Skeleton className="h-3 w-20" />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-5 w-16 rounded-full" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-3.5 w-8" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-3.5 w-8" />
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <Skeleton className="h-3.5 w-16" />
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <Skeleton className="h-3.5 w-16" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : contactsQ.isError ? (
        <ErrRetry
          onRetry={() => contactsQ.refetch()}
          errorMessage={errorMessage(contactsQ.error)}
        />
      ) : contacts.length === 0 ? (
        dq ? (
          // Searched empty — the "get started" copy would lie about why the list is empty.
          <EmptyState title={t("contacts.noResults")} icon={Search} />
        ) : (
          <EmptyState title={t("contacts.empty")} description={t("contacts.emptyDesc")} icon={Users} />
        )
      ) : (
        <>
          <SectionCard contentClassName="p-0">
            <div className="scroll-slim overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[26%]">{t("contacts.thName")}</TableHead>
                    <TableHead className="w-[110px]">{t("contacts.thChannel")}</TableHead>
                    <TableHead className="w-16">{t("contacts.thConversations")}</TableHead>
                    <TableHead className="w-16">{t("contacts.thLeads")}</TableHead>
                    <TableHead className="hidden w-[120px] md:table-cell">{t("contacts.thLastActivity")}</TableHead>
                    <TableHead className="hidden w-[120px] md:table-cell">{t("contacts.thCreated")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {contacts.map((contact) => {
                    const displayName = contact.name || t("contacts.noName");
                    return (
                      <TableRow
                        key={contact.id}
                        className="cursor-pointer hover:bg-accent/50"
                        onClick={() => setSheetContact(contact)}
                      >
                        <TableCell className="min-w-[180px]">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSheetContact(contact);
                            }}
                            className="flex items-center gap-2.5 rounded-md text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                            aria-label={`${t("contacts.detailsTitle")}: ${displayName}`}
                          >
                            <Avatar name={contact.name || "?"} />
                            <span className="min-w-0">
                              <span
                                className={
                                  contact.name
                                    ? "block truncate text-sm font-semibold"
                                    : "block truncate text-sm text-muted-foreground"
                                }
                                dir="auto"
                              >
                                {displayName}
                              </span>
                              {contact.phone || contact.email ? (
                                <span className="block truncate text-xs text-muted-foreground" dir="ltr">
                                  {contact.phone || contact.email}
                                </span>
                              ) : (
                                <span className="block text-xs text-muted-foreground">—</span>
                              )}
                            </span>
                          </button>
                        </TableCell>
                        <TableCell>
                          <ChannelBadge channel={contact.channel} />
                        </TableCell>
                        <TableCell className="tabular-nums">{fmtNumber(contact.conversationCount, lang)}</TableCell>
                        <TableCell className="tabular-nums">{fmtNumber(contact.leadCount, lang)}</TableCell>
                        <TableCell className="hidden whitespace-nowrap text-sm text-muted-foreground tabular-nums md:table-cell">
                          {contact.lastConversationAt ? fmtRelative(contact.lastConversationAt, lang) : "—"}
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap text-sm text-muted-foreground tabular-nums md:table-cell">
                          {fmtRelative(contact.createdAt, lang)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </SectionCard>
          {contactsQ.hasNextPage ? (
            <Button
              variant="ghost"
              className="min-h-11 w-full text-muted-foreground sm:min-h-9"
              disabled={contactsQ.isFetchingNextPage}
              onClick={() => contactsQ.fetchNextPage()}
            >
              {contactsQ.isFetchingNextPage ? <Spinner className="size-4" /> : null}
              {t("contacts.loadMore")}
            </Button>
          ) : null}
        </>
      )}

      {/* Details sheet */}
      <Sheet open={!!sheetContact} onOpenChange={(o) => !o && setSheetContact(null)}>
        <SheetContent
          side={dir === "rtl" ? "left" : "right"}
          className="scroll-slim w-full overflow-y-auto sm:max-w-sm"
        >
          {sheetContact && (
            <ContactSheetBody key={sheetContact.id} contact={sheetContact} onOpenConversation={openConversation} />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

// ── sheet body (remounts per contact via key) ────────────────────────────────

function ContactSheetBody({
  contact,
  onOpenConversation,
}: {
  contact: ContactDTO;
  onOpenConversation: (conversationId: string) => void;
}) {
  const { t, lang } = useI18n();

  const detailsQ = useQuery({
    queryKey: ["contacts", "detail", contact.id],
    queryFn: () => api.contacts.get(contact.id),
  });
  const detail = detailsQ.data?.contact ?? null;

  const displayName = contact.name || t("contacts.noName");

  return (
    <div className="flex h-full flex-col">
      <SheetHeader>
        <div className="flex items-center gap-3">
          {/* Numeric size drives the fallback font — a bare size-11 className
              left the initials text-xs inside a 44px mark. */}
          <Avatar name={contact.name || "?"} size={44} />
          <div className="min-w-0">
            <SheetTitle className="truncate" dir="auto">{displayName}</SheetTitle>
            <SheetDescription>
              <ChannelBadge channel={contact.channel} />
            </SheetDescription>
          </div>
        </div>
      </SheetHeader>

      <div className="scroll-slim flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
        {/* Contact info */}
        <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">{t("common.name")}</p>
            <p className="mt-0.5 truncate text-sm" dir="auto">{displayName}</p>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">{t("common.phone")}</p>
            {contact.phone ? (
              <p className="mt-0.5 flex items-center gap-1.5 text-sm">
                <Phone className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span dir="ltr">{contact.phone}</span>
              </p>
            ) : (
              <p className="mt-0.5 text-sm text-muted-foreground">—</p>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">{t("common.email")}</p>
            {contact.email ? (
              <p className="mt-0.5 flex items-center gap-1.5 text-sm">
                <Mail className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span dir="ltr" className="break-all">{contact.email}</span>
              </p>
            ) : (
              <p className="mt-0.5 text-sm text-muted-foreground">—</p>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">{t("contacts.visitor")}</p>
            {contact.visitorId ? (
              <p className="mt-0.5 truncate font-mono text-xs" dir="ltr">{contact.visitorId}</p>
            ) : (
              <p className="mt-0.5 text-sm text-muted-foreground">—</p>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">{t("contacts.thCreated")}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm tabular-nums">
              <CalendarClock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              {fmtDateTime(contact.createdAt, lang)}
            </p>
          </div>
        </div>

        {/* Linked conversations + leads */}
        {detailsQ.isLoading ? (
          <LoadingBlock />
        ) : detailsQ.isError ? (
          <ErrRetry
            className="px-3 py-6"
            onRetry={() => detailsQ.refetch()}
            errorMessage={errorMessage(detailsQ.error)}
          />
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <p className="text-sm font-semibold">{t("contacts.conversationsSection")}</p>
              {(detail?.conversations ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("contacts.noConversations")}</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {(detail?.conversations ?? []).map((conv) => (
                    <li key={conv.id} className="rounded-lg border p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium" dir="auto">{conv.title || "—"}</p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                            <StatusBadge status={conv.status} />
                            <ChannelBadge channel={conv.channel} />
                            <span className="truncate">{conv.agentName}</span>
                            <span className="whitespace-nowrap tabular-nums">
                              {fmtRelative(conv.lastMessageAt, lang)}
                            </span>
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="min-h-11 shrink-0 sm:min-h-8"
                          onClick={() => onOpenConversation(conv.id)}
                          aria-label={`${t("contacts.openInInbox")}: ${conv.title || ""}`}
                        >
                          <Inbox className="size-4" aria-hidden />
                          <span className="hidden sm:inline">{t("contacts.openInInbox")}</span>
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <p className="text-sm font-semibold">{t("contacts.leadsSection")}</p>
              {(detail?.leads ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("contacts.noLeads")}</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {(detail?.leads ?? []).map((lead) => (
                    <li key={lead.id} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <p className="truncate text-sm font-medium" dir="auto">{lead.name}</p>
                        <StatusBadge status={lead.status} />
                      </div>
                      {lead.interest ? (
                        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{lead.interest}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
