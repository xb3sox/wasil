"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import { useTranslation } from "@workspace/i18n";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui-web/dialog";

import { resolveShortcut, SHORTCUTS } from "../lib/shortcuts";

import type { GlobalShortcutId } from "../lib/shortcuts";

type Announce = (message: string) => void;

const AnnounceContext = createContext<Announce>(() => undefined);

/** A polite live region the shortcuts report their result through. */
export function AnnouncerProvider({ children }: { children: React.ReactNode }) {
  const [message, setMessage] = useState("");
  const flip = useRef(false);
  const announce = useCallback<Announce>((next) => {
    // A trailing zero-width space makes a repeated message announce again.
    flip.current = !flip.current;
    setMessage(flip.current ? next : `${next}​`);
  }, []);
  return (
    <AnnounceContext.Provider value={announce}>
      {children}
      <div role="status" aria-live="polite" className="sr-only">
        {message}
      </div>
    </AnnounceContext.Provider>
  );
}

export const useAnnounce = () => useContext(AnnounceContext);

/** Anything that owns the keyboard while it is open: dialogs, menus, pickers. */
const OVERLAY =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

type Handlers = Partial<Record<GlobalShortcutId, () => void>>;

/**
 * One document-level key listener per call. Only the shortcuts a caller has a
 * handler for are consumed; the rest pass through untouched.
 */
export function useInboxShortcuts(handlers: Handlers) {
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const id = resolveShortcut(
        event,
        document.querySelector(OVERLAY) !== null,
      );
      const handler = id ? latest.current[id] : undefined;
      if (!handler) return;
      event.preventDefault();
      handler();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
}

/** The `?` dialog: every shortcut and what it does. */
export function ShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation("dashboard");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)]">
        <DialogHeader>
          <DialogTitle>{t("inbox.shortcuts.title")}</DialogTitle>
          <DialogDescription>
            {t("inbox.shortcuts.description")}
          </DialogDescription>
        </DialogHeader>
        <dl className="flex flex-col divide-y text-sm">
          {SHORTCUTS.map((shortcut) => (
            <div
              key={shortcut.id}
              className="flex items-center justify-between gap-4 py-2"
            >
              <dt>{t(`inbox.shortcuts.${shortcut.id}`)}</dt>
              <dd className="flex gap-1">
                {shortcut.keys.map((key) => (
                  <kbd
                    key={key}
                    dir="ltr"
                    className="bg-muted min-w-7 rounded border px-1.5 py-0.5 text-center font-mono text-xs"
                  >
                    {key}
                  </kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
