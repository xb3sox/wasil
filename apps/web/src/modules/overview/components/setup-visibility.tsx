"use client";

import { createContext, use, useEffect, useRef, useState } from "react";

import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { setupHiddenCookieString } from "../lib/setup-visibility";

const HIDE_BUTTON_ID = "home-setup-hide";

/** Hides the checklist; null outside SetupVisibility. */
const SetupHideContext = createContext<(() => void) | null>(null);

/**
 * Shows the setup checklist (children) or, once hidden, one row that brings it
 * back. The first render uses the server's reading of the cookie.
 */
export function SetupVisibility({
  defaultHidden,
  cookieName,
  title,
  progress,
  showLabel,
  children,
}: {
  defaultHidden: boolean;
  cookieName: string;
  title: string;
  progress: string;
  showLabel: string;
  children: React.ReactNode;
}) {
  const [hidden, setHidden] = useState(defaultHidden);
  // Focus follows the toggle (not on first render): the control that brings
  // the other state back.
  const toggled = useRef(false);
  const showRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!toggled.current) return;
    if (hidden) showRef.current?.focus();
    else document.getElementById(HIDE_BUTTON_ID)?.focus();
  }, [hidden]);

  const update = (next: boolean) => {
    toggled.current = true;
    document.cookie = setupHiddenCookieString(cookieName, next);
    setHidden(next);
  };

  if (hidden) {
    return (
      <div
        data-testid="home-setup-hidden"
        className="flex flex-col gap-2 rounded-xl border px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <p className="text-sm">
          <span className="font-medium">{title}</span>
          <span className="text-muted-foreground tabular-nums">
            {" · "}
            {progress}
          </span>
        </p>
        <Button
          ref={showRef}
          size="sm"
          variant="outline"
          className="self-start sm:self-auto"
          onClick={() => update(false)}
        >
          {showLabel}
        </Button>
      </div>
    );
  }

  return (
    <SetupHideContext value={() => update(true)}>{children}</SetupHideContext>
  );
}

/** The checklist's own "hide" control (inside the card header). */
export function SetupHideButton({
  label,
  description,
}: {
  label: string;
  description: string;
}) {
  const hide = use(SetupHideContext);
  if (!hide) return null;
  return (
    <Button
      id={HIDE_BUTTON_ID}
      size="sm"
      variant="ghost"
      aria-label={description}
      onClick={hide}
    >
      <Icons.EyeOff aria-hidden />
      {label}
    </Button>
  );
}
