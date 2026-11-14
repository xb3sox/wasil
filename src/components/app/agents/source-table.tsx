"use client";
// SourceTable — extracted from source-manager.tsx (ISSUE-087 mechanical split).
// Presentational: interactions thread back up via onPreview/onReprocess/onDelete.
import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { fmtNumber, fmtRelative } from "@/lib/format";
import type { AgentDTO, KnowledgeSourceDTO, KnowledgeType } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge, IconChip } from "@/components/shared/ui-bits";
import { Ellipsis, Eye, FileText, FileType2, Link as LinkIcon, LoaderCircle, MessageSquareQuote, RotateCcw, Trash2 } from "lucide-react";

function sourceTypeIcon(type: KnowledgeType): React.ComponentType<{ className?: string }> {
  if (type === "URL") return LinkIcon;
  if (type === "FAQ") return MessageSquareQuote;
  if (type === "TEXT") return FileType2;
  return FileText;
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
  const agentName = (id?: string | null) => (id ? (agents.find((a) => a.id === id)?.name ?? t("agents.smScopeOrg")) : t("agents.smScopeOrg"));

  return (
    <div className="scroll-slim max-h-[480px] overflow-y-auto rounded-xl border bg-card">
      <Table>
        <TableHeader className="sticky top-0 z-10 bg-card">
          <TableRow>
            <TableHead>{t("agents.smColSource")}</TableHead>
            <TableHead className="hidden md:table-cell">{t("agents.smColScope")}</TableHead>
            <TableHead>{t("agents.smColStatus")}</TableHead>
            <TableHead className="hidden sm:table-cell">{t("agents.smColSize")}</TableHead>
            <TableHead className="hidden sm:table-cell">{t("agents.smColUpdated")}</TableHead>
            <TableHead className="w-10" aria-label={t("common.actions")} />
          </TableRow>
        </TableHeader>
        <TableBody>
          {filtered.map((s) => {
            const inFlight = s.status === "PENDING" || s.status === "PROCESSING";
            return (
              <TableRow key={s.id}>
                <TableCell className="max-w-52">
                  <div className="flex items-start gap-2">
                    <IconChip icon={sourceTypeIcon(s.type)} size="sm" className="mt-0.5" />
                    <div className="min-w-0">
                      {/* Title is the preview activation target — a real button
                          (was a bare truncated div + a menu-only path). */}
                      <button
                        type="button"
                        onClick={() => onPreview(s.id)}
                        className="block max-w-full truncate rounded-sm text-start text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 hover:text-primary hover:underline underline-offset-2"
                        title={s.title}
                        aria-label={`${t("agents.smPreview")}: ${s.title}`}
                      >
                        {s.title}
                      </button>
                      {s.status === "FAILED" && s.error ? (
                        // Inline WRAPPED error — the tooltip-only copy hid the
                        // actual failure message from touch + keyboard users.
                        <div className="mt-0.5 whitespace-pre-wrap break-words text-2xs leading-snug text-destructive">
                          {s.error}
                        </div>
                      ) : null}
                    </div>
                  </div>
                </TableCell>
                <TableCell className="hidden text-xs text-muted-foreground md:table-cell">{agentName(s.agentId)}</TableCell>
                <TableCell>
                  <span className="inline-flex items-center gap-1.5">
                    {inFlight ? <LoaderCircle className="size-3 shrink-0 animate-spin text-warning" aria-hidden /> : null}
                    <StatusBadge status={s.status} />
                  </span>
                </TableCell>
                <TableCell className="hidden text-xs text-muted-foreground tabular-nums sm:table-cell">
                  {typeof s.charCount === "number" ? t("agents.smChars", { count: fmtNumber(s.charCount, lang) }) : "—"}
                  {typeof s.chunkCount === "number" && s.chunkCount > 0 ? (
                    <span className="block">{t("agents.smChunks", { count: fmtNumber(s.chunkCount, lang) })}</span>
                  ) : null}
                </TableCell>
                <TableCell className="hidden text-xs text-muted-foreground tabular-nums sm:table-cell">
                  {s.lastProcessedAt ? fmtRelative(s.lastProcessedAt, lang) : t("agents.smNever")}
                </TableCell>
                <TableCell>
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
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
