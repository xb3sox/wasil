"use client";
// SourceTable — extracted from source-manager.tsx (ISSUE-087 mechanical split).
// Presentational: interactions thread back up via onPreview/onReprocess/onDelete.
// Renders through the shared DataTable (ISSUE-101 B3b) — sortable headers,
// kit skeleton rows and the same responsive column hiding via ColumnMeta.
import * as React from "react";
import { pluralAr, useI18n } from "@/lib/i18n";
import { fmtNumber, fmtRelative } from "@/lib/format";
import type { ColumnDef } from "@tanstack/react-table";
import type { AgentDTO, KnowledgeSourceDTO, KnowledgeType } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { DataTable } from "@/components/shared/data-table";
import { IconChip, StatusBadge } from "@/components/shared/ui-bits";
import { Ellipsis, Eye, FileText, FileType2, Link as LinkIcon, LoaderCircle, MessageSquareQuote, RotateCcw, Trash2 } from "lucide-react";

function sourceTypeIcon(type: KnowledgeType): React.ComponentType<{ className?: string }> {
  if (type === "URL") return LinkIcon;
  if (type === "FAQ") return MessageSquareQuote;
  if (type === "TEXT") return FileType2;
  return FileText;
}

// ISSUE-101 B4 — the truncated title hid all metadata; a kit HoverCard on the
// SAME button discloses type/status/size/updated without moving the row (the
// card is portalled → no layout shift). Self-contained per-row open state.
// Hover AND focus open it, blur closes it, while click semantics stay exactly
// "open the preview sheet" (no click-toggle — when the sheet takes focus the
// card closes via onBlur). Mouse-leave closes after a short grace so the
// pointer can travel the portalled card's sideOffset gap.
function SourceTitleCell({ source, onPreview }: { source: KnowledgeSourceDTO; onPreview: (id: string) => void }) {
  const { t, lang } = useI18n();
  const [open, setOpen] = React.useState(false);
  const closeTimer = React.useRef<number | null>(null);
  const cancelClose = React.useCallback(() => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);
  React.useEffect(() => cancelClose, [cancelClose]);
  const openCard = () => {
    cancelClose();
    setOpen(true);
  };
  const queueClose = () => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      setOpen(false);
    }, 150);
  };

  return (
    <HoverCard
      open={open}
      onOpenChange={(next) => {
        cancelClose();
        setOpen(next);
      }}
    >
      <HoverCardTrigger asChild>
        <button
          type="button"
          onClick={() => onPreview(source.id)}
          onMouseEnter={openCard}
          onMouseLeave={queueClose}
          onFocus={openCard}
          onBlur={() => {
            cancelClose();
            setOpen(false);
          }}
          className="block max-w-full truncate rounded-sm text-start text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 hover:text-primary hover:underline underline-offset-2"
          aria-label={`${t("agents.smPreview")}: ${source.title}`}
        >
          {source.title}
        </button>
      </HoverCardTrigger>
      <HoverCardContent
        className="w-72 max-w-[calc(100vw-2rem)] p-3"
        onMouseEnter={cancelClose}
      >
        <div className="flex items-start gap-2">
          <IconChip icon={sourceTypeIcon(source.type)} size="sm" className="mt-0.5 shrink-0" />
          <p dir="auto" className="min-w-0 break-words text-sm font-medium">
            {source.title}
          </p>
        </div>
        <div className="mt-2">
          <StatusBadge status={source.status} />
        </div>
        <div className="mt-2 space-y-0.5 text-xs text-muted-foreground">
          {/* Size + updated lines reuse the table's size/updated column logic. */}
          <p className="tabular-nums">
            {typeof source.charCount === "number"
              ? pluralAr(source.charCount, {
                  one: t("agents.smChars", { count: fmtNumber(source.charCount, lang) }),
                  few: t("agents.smCharsFew", { count: fmtNumber(source.charCount, lang) }),
                  many: t("agents.smChars", { count: fmtNumber(source.charCount, lang) }),
                })
              : "—"}
          </p>
          {typeof source.chunkCount === "number" && source.chunkCount > 0 ? (
            <p className="tabular-nums">{t("agents.smChunks", { count: fmtNumber(source.chunkCount, lang) })}</p>
          ) : null}
          <p className="tabular-nums">
            {t("agents.smColUpdated")}: {source.lastProcessedAt ? fmtRelative(source.lastProcessedAt, lang) : t("agents.smNever")}
          </p>
        </div>
        <p className="mt-1 text-2xs text-muted-foreground">{t("uifix.kb.hoverHint")}</p>
      </HoverCardContent>
    </HoverCard>
  );
}

export function SourceTable({
  filtered,
  agents,
  canManage,
  onPreview,
  onReprocess,
  onDelete,
}: {
  filtered: KnowledgeSourceDTO[];
  agents: AgentDTO[];
  canManage: boolean;
  onPreview: (id: string) => void;
  onReprocess: (id: string) => void;
  onDelete: (source: KnowledgeSourceDTO) => void;
}) {
  const { t, lang } = useI18n();

  // Column defs rebuild when action availability flips (canManage) — the menu
  // cell captures it, everything else is stable.
  const columns = React.useMemo<ColumnDef<KnowledgeSourceDTO, unknown>[]>(
    () => [
      {
        accessorKey: "title",
        id: "source",
        meta: { label: t("agents.smColSource") },
        header: () => t("agents.smColSource"),
        cell: ({ row }) => {
          const s = row.original;
          return (
            <div className="flex items-start gap-2">
              <IconChip icon={sourceTypeIcon(s.type)} size="sm" className="mt-0.5" />
              <div className="min-w-0">
                {/* Title is the preview activation target — a real button
                    (was a bare truncated div + a menu-only path). ISSUE-101 B4:
                    metadata disclosure moved to a HoverCard on this button. */}
                <SourceTitleCell source={s} onPreview={onPreview} />
                {s.status === "FAILED" && s.error ? (
                  // Inline WRAPPED error — the tooltip-only copy hid the
                  // actual failure message from touch + keyboard users.
                  <div className="mt-0.5 whitespace-pre-wrap break-words text-2xs leading-snug text-destructive">
                    {s.error}
                  </div>
                ) : null}
              </div>
            </div>
          );
        },
      },
      {
        id: "scope",
        accessorFn: (s) =>
          s.agentId ? (agents.find((a) => a.id === s.agentId)?.name ?? t("agents.smScopeOrg")) : t("agents.smScopeOrg"),
        meta: { label: t("agents.smColScope"), th: "hidden md:table-cell", td: "hidden text-xs text-muted-foreground md:table-cell" },
        header: () => t("agents.smColScope"),
        cell: ({ getValue }) => <span dir="auto">{String(getValue())}</span>,
      },
      {
        accessorKey: "status",
        id: "status",
        meta: { label: t("agents.smColStatus") },
        header: () => t("agents.smColStatus"),
        cell: ({ row }) => {
          const s = row.original;
          const inFlight = s.status === "PENDING" || s.status === "PROCESSING";
          return (
            <span className="inline-flex items-center gap-1.5">
              {inFlight ? <LoaderCircle className="size-3 shrink-0 animate-spin text-warning" aria-hidden /> : null}
              <StatusBadge status={s.status} />
            </span>
          );
        },
      },
      {
        id: "size",
        accessorFn: (s) => s.charCount ?? 0,
        meta: {
          label: t("agents.smColSize"),
          th: "hidden sm:table-cell",
          td: "hidden text-xs text-muted-foreground tabular-nums sm:table-cell",
        },
        header: () => t("agents.smColSize"),
        cell: ({ row }) => {
          const s = row.original;
          return (
            <>
              {typeof s.charCount === "number" ? t("agents.smChars", { count: fmtNumber(s.charCount, lang) }) : "—"}
              {typeof s.chunkCount === "number" && s.chunkCount > 0 ? (
                <span className="block">{t("agents.smChunks", { count: fmtNumber(s.chunkCount, lang) })}</span>
              ) : null}
            </>
          );
        },
      },
      {
        accessorKey: "lastProcessedAt",
        id: "updated",
        meta: { label: t("agents.smColUpdated"), th: "hidden sm:table-cell", td: "hidden whitespace-nowrap text-xs text-muted-foreground tabular-nums sm:table-cell" },
        header: () => t("agents.smColUpdated"),
        cell: ({ row }) =>
          row.original.lastProcessedAt ? fmtRelative(row.original.lastProcessedAt, lang) : t("agents.smNever"),
      },
      {
        id: "__actions",
        meta: { th: "text-end" },
        header: () => null,
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => {
          const s = row.original;
          return (
            <div className="flex items-center justify-end gap-0.5">
              {s.status === "FAILED" && canManage ? (
                // Inline retry chip for failed rows — the menu is no longer
                // the only recovery path.
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 text-muted-foreground hover:text-primary sm:size-9"
                  onClick={() => onReprocess(s.id)}
                  aria-label={t("agents.smReprocess")}
                  title={t("agents.smReprocess")}
                >
                  <RotateCcw className="size-4" aria-hidden />
                </Button>
              ) : null}
              {canManage ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="size-11 sm:size-9" aria-label={t("common.actions")}>
                      <Ellipsis className="size-4" aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-40">
                    <DropdownMenuItem onSelect={() => onPreview(s.id)}>
                      <Eye className="size-4" aria-hidden />
                      {t("agents.smPreview")}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onReprocess(s.id)}>
                      <RotateCcw className="size-4" aria-hidden />
                      {t("agents.smReprocess")}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={() => onDelete(s)}>
                      <Trash2 className="size-4" aria-hidden />
                      {t("agents.smDelete")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span tabIndex={-1} className="inline-block rounded-md">
                      <Button variant="ghost" size="icon" className="size-11 sm:size-9" disabled aria-label={t("common.actions")}>
                        <Ellipsis className="size-4" aria-hidden />
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{t("agents.noPermission")}</TooltipContent>
                </Tooltip>
              )}
            </div>
          );
        },
      },
    ],
    [t, lang, canManage, agents, onPreview, onReprocess, onDelete],
  );

  return (
    <DataTable
      columns={columns}
      data={filtered}
      emptyTitle={t("agents.smNoMatch")}
      pageSize={0}
      stickyHeader
      bodyClassName="max-h-[480px] overflow-y-auto rounded-xl bg-card"
      caption={t("agents.smColSource")}
    />
  );
}
