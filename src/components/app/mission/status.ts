"use client";
// Shared Mission Control status vocabulary (ISSUE-099) — one source for the
// widget + panel so the two surfaces can never drift apart again. Semantic
// tokens only, no hex (dark/light law).
import type { MissionSnapshot } from "@/lib/mission/schema";

type StatusLineKey = MissionSnapshot["statusLineKey"];

/** statusLineKey → STATUS_DOT convention. */
export const STATUS_DOT_CLS: Record<StatusLineKey, string> = {
  ready: "bg-success",
  blocked_critical: "bg-destructive",
  blocked: "bg-warning",
  in_progress: "bg-primary",
  early: "bg-secondary ring-1 ring-border",
};

/** Milestone status → Badge variant (7-category vocabulary, never conflated). */
export const MS_VARIANT: Record<
  string,
  "success" | "default" | "warning" | "destructive" | "secondary" | "outline"
> = {
  verified: "success",
  implemented: "default",
  "in-progress": "warning",
  blocked: "destructive",
  "not-started": "secondary",
  unknown: "outline",
  "n-a": "secondary",
};

/** Raw enum → i18n key (evidence results + environments, ISSUE-099). */
export const EV_RESULT_KEY: Record<string, string> = {
  pass: "mission.evidence.pass",
  fail: "mission.evidence.fail",
  partial: "mission.evidence.partial",
};

export const EV_ENV_KEY: Record<string, string> = {
  sandbox: "mission.evidence.envSandbox",
  ci: "mission.evidence.envCi",
  production: "mission.evidence.envProduction",
  local: "mission.evidence.envLocal",
};
