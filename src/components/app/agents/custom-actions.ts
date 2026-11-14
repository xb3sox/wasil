// Custom AI Actions (Task 4-b) — pure draft/wire/validate helpers shared by the
// agent actions tab. No React here: draft shape, storage↔draft conversion,
// client-side validation (mirror of the server zod) and wire serialization.
import type { CustomAction } from "@/lib/types";

export const MAX_CUSTOM_ACTIONS = 3;
export const MAX_HEADER_ROWS = 5;

/** Editor draft — headers stay as rows for add/remove; keywords stay as the raw comma text. */
export type CustomActionDraft = {
  id: string;
  name: string;
  description: string;
  method: "GET" | "POST";
  url: string;
  headerRows: { _id: string; key: string; value: string }[];
  body: string;
  keywordsRaw: string;
};

/** Per-draft field errors — values are wactions.* dict keys, rendered inline. */
export type CaFieldErrors = {
  name?: string;
  desc?: string;
  url?: string;
  keywords?: string;
  body?: string;
  headers?: Record<number, "key" | "value">;
};

function newActionId(): string {
  // randomUUID needs a secure context — fall back for plain-http admin hosts.
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "ca-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

export function newRowId(): string {
  // randomUUID needs a secure context — fall back for plain-http admin hosts.
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "row-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

/** Wrap plain string rows (prompt starters, allowed origins) as {id, value} — rows can be removed mid-list, so index keys would recycle row DOM across entries. */
export function withIds(list: string[]): { id: string; value: string }[] {
  return list.map((v) => ({ id: newRowId(), value: v }));
}

export function newCustomActionDraft(): CustomActionDraft {
  return { id: newActionId(), name: "", description: "", method: "GET", url: "", headerRows: [], body: "", keywordsRaw: "" };
}

export function draftFromStored(ca: CustomAction): CustomActionDraft {
  return {
    id: ca.id || newActionId(),
    name: typeof ca.name === "string" ? ca.name : "",
    description: typeof ca.description === "string" ? ca.description : "",
    method: ca.method === "POST" ? "POST" : "GET",
    url: typeof ca.url === "string" ? ca.url : "",
    headerRows: Object.entries(ca.headers ?? {}).map(([key, value]) => ({ _id: newRowId(), key, value: String(value) })),
    body: typeof ca.body === "string" ? ca.body : "",
    keywordsRaw: (Array.isArray(ca.triggerKeywords) ? ca.triggerKeywords : []).join(", "),
  };
}

/** Both Latin and Arabic commas — Arabic-first users naturally type «،». */
export function splitKeywords(raw: string): string[] {
  return raw
    .split(/[,،]/)
    .map((k) => k.trim())
    .filter(Boolean);
}

/** Client mirror of the server zod (agent-utils customActionSchema) — inline errors per field. */
export function validateDrafts(drafts: CustomActionDraft[]): Record<string, CaFieldErrors> {
  const errors: Record<string, CaFieldErrors> = {};
  for (const d of drafts) {
    const fe: CaFieldErrors = {};
    const name = d.name.trim();
    if (!name || name.length > 60) fe.name = "wactions.errName";
    const desc = d.description.trim();
    if (!desc || desc.length > 200) fe.desc = "wactions.errDesc";
    const url = d.url.trim();
    if (!url || url.length > 500 || !/^https?:\/\//i.test(url)) fe.url = "wactions.errUrl";
    if (d.method === "POST" && d.body.length > 1000) fe.body = "wactions.errBody";
    const kws = splitKeywords(d.keywordsRaw);
    if (!kws.length || kws.length > 10 || kws.some((k) => k.length < 2 || k.length > 40)) fe.keywords = "wactions.errKeywords";
    const headerErrs: Record<number, "key" | "value"> = {};
    d.headerRows.forEach((h, i) => {
      const k = h.key.trim();
      const v = h.value.trim();
      if (!k && !v) return; // fully blank row — dropped on save
      if (!k || k.length > 50) headerErrs[i] = "key";
      else if (!v || v.length > 200) headerErrs[i] = "value";
    });
    if (Object.keys(headerErrs).length) fe.headers = headerErrs;
    if (Object.keys(fe).length) errors[d.id] = fe;
  }
  return errors;
}

export function draftsToWire(drafts: CustomActionDraft[]): CustomAction[] {
  return drafts.map((d) => {
    const headers: Record<string, string> = {};
    for (const h of d.headerRows) {
      const k = h.key.trim();
      const v = h.value.trim();
      if (k && v) headers[k] = v;
    }
    const out: CustomAction = {
      id: d.id,
      name: d.name.trim(),
      description: d.description.trim(),
      method: d.method,
      url: d.url.trim(),
      triggerKeywords: splitKeywords(d.keywordsRaw),
    };
    if (Object.keys(headers).length) out.headers = headers;
    if (d.method === "POST" && d.body.trim()) out.body = d.body.trim();
    return out;
  });
}
