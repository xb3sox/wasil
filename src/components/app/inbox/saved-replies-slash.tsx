"use client";
// P23 Task 1-c — saved-replies slash menu for the inbox composer.
//
// Structural re-author of the vendored chatcn slash-menu
// (src/components/ui/chatcn/slash-menu.tsx + mention-menu.tsx) through this
// repo's tokens — the chatcn-* classes carry no CSS variables here, so the
// mapping is explicit: bg-chatcn-surface→bg-popover, text-chatcn-fg-muted →
// text-muted-foreground, border-chatcn-border → border-border,
// bg-chatcn-inset → bg-muted.
//
// Kept from the reference (the parts that matter):
//   • focus NEVER leaves the composer — the textarea forwards keys through
//     the imperative handle (arrows/Ctrl+N/P move, Enter/Tab pick, Esc closes);
//   • role="listbox" + aria-activedescendant so SR users hear the active row;
//   • the active row resets on every query change and follows the keyboard;
//   • fuzzy filter with matched-character emphasis + snippet preview;
//   • zero motion (chatcn ruling: the menu is used all day — it appears
//     instantly and never transitions).
// Re-authored: anchored to the composer element (a plain textarea has no
// caret-rect mirror; Chatwoot anchors its canned menu to the composer too),
// which also makes RTL alignment trivial (inline-start edge of the field).

import * as React from "react";
import { createPortal } from "react-dom";
import { fuzzyMatch, highlightSegments } from "@/lib/chatcn-rich-input";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Bookmark } from "lucide-react";
import { Kbd } from "@/components/ui/kbd";
import { Skeleton } from "@/components/ui/skeleton";
import type { CannedResponseDTO } from "@/lib/api";

/** Keyboard surface the composer forwards into while the menu is open —
 *  returns true when the key was consumed (caller preventDefaults). */
export interface SavedRepliesSlashHandle {
  onKeyDown: (event: React.KeyboardEvent) => boolean;
}

/** Slash-trigger contract: the menu is armed only while the composer text is
 *  EXACTLY a "/" token — starts at position 0, no whitespace after it. A
 *  space/newline (or any non-leading slash) dismisses it. */
export function parseSlashToken(text: string): string | null {
  if (!text.startsWith("/")) return null;
  if (text.length === 1) return "";
  return /^\/\S*$/.test(text) ? text.slice(1) : null;
}

interface Ranked {
  item: CannedResponseDTO;
  score: number;
  /** Matched indices in the title (empty when only the body matched). */
  indices: number[];
}

/** Fuzzy rank over title-first, body-fallback — same shape the reference's
 *  rankCommands uses, minus the category grouping (one flat list of replies). */
function rankReplies(items: CannedResponseDTO[], query: string): Ranked[] {
  const out: Ranked[] = [];
  items.forEach((item, i) => {
    const byTitle = fuzzyMatch(query, item.title);
    if (byTitle) {
      out.push({ item, score: byTitle.score + i * 0.001, indices: byTitle.indices });
      return;
    }
    const byBody = fuzzyMatch(query, item.body);
    if (byBody) out.push({ item, score: byBody.score - 40 + i * 0.001, indices: [] });
  });
  if (query) out.sort((a, b) => b.score - a.score);
  return out;
}

/** One line of the body, for the row's snippet preview (the full body can be
 *  multiline; the row stays single-line via line-clamp). */
function snippet(body: string): string {
  const line = body.split("\n").find((l) => l.trim()) ?? "";
  return line.trim();
}

export function SavedRepliesSlash({
  open,
  query,
  items,
  loading,
  anchorRef,
  listId,
  menuRef,
  onSelect,
  onClose,
  onActiveChange,
}: {
  open: boolean;
  /** Text typed after the "/" ("" = bare slash). */
  query: string;
  items: CannedResponseDTO[];
  loading: boolean;
  /** The composer textarea — the popup is pinned above it. */
  anchorRef: React.RefObject<HTMLTextAreaElement | null>;
  /** Stable id for the listbox (textarea wires aria-controls to it). */
  listId: string;
  menuRef?: React.Ref<SavedRepliesSlashHandle>;
  onSelect: (item: CannedResponseDTO) => void;
  onClose: () => void;
  /** Reports the active option's DOM id (aria-activedescendant on the field). */
  onActiveChange?: (id: string | undefined) => void;
}) {
  const { t } = useI18n();
  const ranked = React.useMemo(() => rankReplies(items, query), [items, query]);
  const listRef = React.useRef<HTMLDivElement>(null);
  const [active, setActive] = React.useState<string | undefined>(undefined);
  const activeRef = React.useRef(active);
  React.useEffect(() => {
    activeRef.current = active;
  }, [active]);

  const optionId = React.useCallback((id: string) => `${listId}-${id.replace(/[^\w-]/g, "_")}`, [listId]);

  // Reset the active row on open and on every new query (reference pattern);
  // also repair it when the active row disappears from the results.
  const lastReset = React.useRef<string | undefined>(undefined);
  React.useLayoutEffect(() => {
    if (!open) {
      lastReset.current = undefined;
      return;
    }
    const rows = Array.from(
      listRef.current?.querySelectorAll<HTMLElement>('[role="option"]:not([aria-disabled="true"])') ?? [],
    );
    const values = rows.map((r) => r.dataset.value as string);
    const reset = lastReset.current !== query;
    lastReset.current = query;
    if (reset || !active || !values.includes(active)) {
      const next = values[0];
      if (next !== active) setActive(next);
      if (reset && listRef.current) listRef.current.scrollTop = 0;
    }
  });

  const activeId = open && active ? optionId(active) : undefined;
  const onActiveChangeRef = React.useRef(onActiveChange);
  React.useEffect(() => {
    onActiveChangeRef.current = onActiveChange;
  }, [onActiveChange]);
  React.useEffect(() => {
    onActiveChangeRef.current?.(activeId);
  }, [activeId]);
  React.useEffect(() => () => onActiveChangeRef.current?.(undefined), []);

  // Keyboard contract — the composer forwards its keydown through menuRef.
  const onKey = React.useCallback(
    (event: React.KeyboardEvent) => {
      if (!open) return false;
      const key = event.key;
      const ctrl = event.ctrlKey && !event.metaKey && !event.altKey;
      const down = key === "ArrowDown" || (ctrl && key === "n");
      const up = key === "ArrowUp" || (ctrl && key === "p");
      if (down || up) {
        const rows = Array.from(
          listRef.current?.querySelectorAll<HTMLElement>('[role="option"]:not([aria-disabled="true"])') ?? [],
        );
        if (rows.length === 0) return true;
        const values = rows.map((r) => r.dataset.value as string);
        const at = activeRef.current ? values.indexOf(activeRef.current) : -1;
        const next = down ? (at + 1) % values.length : (at - 1 + values.length) % values.length;
        setActive(values[next]);
        rows[next]?.scrollIntoView({ block: "nearest" });
        return true;
      }
      if ((key === "Enter" || key === "Tab") && !event.shiftKey) {
        const hit = ranked.find((r) => r.item.id === activeRef.current);
        if (!hit) return false;
        onSelect(hit.item);
        return true;
      }
      if (key === "Escape") {
        // Reference ruling: Esc dismisses the menu and lets the user keep
        // typing a plain "/" — the text is the caller's state, untouched here.
        onClose();
        return true;
      }
      return false;
    },
    [open, ranked, onSelect, onClose],
  );
  React.useImperativeHandle(menuRef, () => ({ onKeyDown: onKey }), [onKey]);

  // Placement: fixed above the composer (flips below when there is more room
  // underneath), clamped into the viewport, aligned to the field's inline
  // start so it mirrors correctly in RTL. Re-measured on resize/scroll while
  // open — the same listeners the caret-anchored reference keeps.
  const [placement, setPlacement] = React.useState<React.CSSProperties | null>(null);
  const measure = React.useCallback(() => {
    const el = anchorRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(400, Math.max(280, rect.width));
    const rtl = document.documentElement.dir === "rtl";
    const style: React.CSSProperties = {
      position: "fixed",
      width,
      maxHeight: 320,
      // Prefer above the composer (where the eye already is); flip only when
      // the space above is too tight for even a few rows.
      ...(rect.top > 240 ? { bottom: Math.max(8, vh - rect.top + 8) } : { top: rect.bottom + 8 }),
      ...(rtl
        ? { right: Math.min(Math.max(8, vw - rect.right), vw - width - 8) }
        : { left: Math.min(Math.max(8, rect.left), vw - width - 8) }),
    };
    setPlacement((prev) => (prev && JSON.stringify(prev) === JSON.stringify(style) ? prev : style));
  }, [anchorRef]);
  React.useLayoutEffect(() => {
    if (!open) {
      setPlacement(null);
      return;
    }
    measure();
  }, [open, measure]);
  React.useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open, measure]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      data-slot="saved-replies-slash"
      className="z-50 flex flex-col overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10"
      // Before the first measurement lands (one frame at most) the popup is
      // parked invisible so it never flashes at the document origin.
      style={placement ?? { position: "fixed", visibility: "hidden" as const }}
    >
      <div
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label={t("inbox.cannedTitle")}
        tabIndex={-1}
        // A press on the list never takes focus from the composer.
        onMouseDown={(e) => e.preventDefault()}
        className="scroll-slim flex max-h-72 min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain p-1"
      >
        {loading ? (
          <div className="flex flex-col gap-1 p-1" aria-hidden>
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex flex-col gap-1.5 px-2 py-2">
                <Skeleton className="h-3.5 w-1/2" />
                <Skeleton className="h-3 w-full" />
              </div>
            ))}
          </div>
        ) : ranked.length === 0 ? (
          <p className="px-2 py-4 text-center text-xs text-muted-foreground">{t("inbox.cannedEmpty")}</p>
        ) : (
          ranked.map(({ item, indices }) => {
            const isActive = active === item.id;
            return (
              <div
                key={item.id}
                id={optionId(item.id)}
                role="option"
                aria-selected={isActive}
                data-value={item.id}
                data-active={isActive ? "" : undefined}
                data-slot="saved-replies-slash-item"
                onMouseDown={(e) => e.preventDefault()}
                onPointerMove={() => {
                  if (!isActive) setActive(item.id);
                }}
                onClick={() => onSelect(item)}
                className={cn(
                  "flex min-h-11 cursor-default items-start gap-2 rounded-md px-2 py-1.5 text-start select-none",
                  "data-[active]:bg-muted",
                )}
              >
                <span className="mt-0.5 grid size-4 shrink-0 place-items-center text-muted-foreground" aria-hidden>
                  <Bookmark className="size-3.5" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-sm font-medium" dir="auto">
                    {indices.length === 0
                      ? item.title
                      : highlightSegments(item.title, indices).map((seg, i) =>
                          seg.match ? (
                            <mark key={i} className="bg-transparent font-semibold text-foreground">
                              {seg.text}
                            </mark>
                          ) : (
                            <React.Fragment key={i}>{seg.text}</React.Fragment>
                          ),
                        )}
                  </span>
                  <span className="line-clamp-1 text-xs text-muted-foreground" dir="auto">
                    {snippet(item.body)}
                  </span>
                </span>
                <span className="ms-auto flex shrink-0 items-center gap-0.5 pt-0.5" aria-hidden>
                  <Kbd>↵</Kbd>
                </span>
              </div>
            );
          })
        )}
      </div>
      <div className="flex items-center gap-2 border-t px-3 py-2 text-3xs text-muted-foreground">
        <Kbd>↑</Kbd>
        <Kbd>↓</Kbd>
        <span>{t("inboxfix.slashNavHint")}</span>
      </div>
    </div>,
    document.body,
  );
}
