"use client";
import * as React from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";

/**
 * Inline feedback block for the auth form — one visual language for every
 * outcome: destructive alert (errors), positive confirmation (success), and a
 * brand-tinted notice (contextual info like invites / the 2FA challenge).
 * Icon + role make each state scannable and announced by screen readers.
 */
export function Feedback({
  tone,
  icon: Icon,
  id,
  className = "",
  children,
}: {
  tone: "error" | "success" | "info";
  icon: React.ComponentType<{ className?: string }>;
  id?: string;
  className?: string;
  children: React.ReactNode;
}) {
  // Delegates to the kit Alert (ISSUE-057): one callout system, the variants
  // carry the canonical tint recipe. The kit hardcodes role="alert", but a
  // spread `role: undefined` would clobber it — always pass one explicitly
  // (alert for errors, polite status for success/info).
  return (
    <Alert
      id={id}
      variant={tone === "error" ? "destructive" : tone}
      role={tone === "error" ? "alert" : "status"}
      className={className}
    >
      <Icon aria-hidden />
      <AlertDescription className="text-start leading-relaxed">{children}</AlertDescription>
    </Alert>
  );
}
