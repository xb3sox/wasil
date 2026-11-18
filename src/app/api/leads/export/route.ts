import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { rateLimit } from "@/lib/server/ratelimit";
import { API_ERROR_CODES } from "@/lib/types";

// Export ceiling — same cap as the full JSON export (data/export route).
const EXPORT_LIMIT = 5000;

/**
 * CSV formula-injection guard: stringifies the cell and, when its first
 * non-whitespace character is `=`, `+`, `-`, `@` or a TAB (spreadsheet
 * formula / keystroke payload triggers in Excel, Google Sheets, LibreOffice),
 * prefixes an apostrophe so the cell is parsed as literal text instead of a
 * formula. Arabic text and ISO timestamps never start with those characters,
 * so they pass through byte-for-byte — no transliteration, no normalization.
 * Runs BEFORE csvField: it does not touch RFC 4180 quoting.
 */
function csvSafe(v: unknown): string {
  const s = v == null ? "" : String(v);
  return /^\s*[=+\-@\t]/.test(s) ? `'${s}` : s;
}

/**
 * RFC 4180 field escaping: quote a cell when it contains a comma, double
 * quote or newline (CR included), doubling any embedded quotes. Arabic text
 * passes through unmodified — no transliteration, no normalization; the UTF-8
 * BOM prepended by the caller makes Excel render it correctly.
 */
function csvField(value: string | number | null | undefined): string {
  const s = value == null ? "" : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

// GET /api/leads/export → CSV of the active org's leads (attachment download).
// Org scope always comes from the server-side session (requireAuth), never
// from a client-supplied parameter — same guard as the leads list route.
export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    // Same abuse ceiling as /api/data/export — CSV dumps must not be hammerable.
    const rl = rateLimit(`csv-leads:${ctx.orgId}`, 5, 60 * 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من عمليات التصدير — حاول بعد ساعة", 429);
    // ISSUE-107: the client sends its current status filter — honor it (same
    // enum-bounded pattern as the leads list route) instead of implying a
    // filtered export and then dumping the whole org. The free-text q search
    // stays a full-dump hint (documented on the client).
    const statusRaw = req.nextUrl.searchParams.get("status");
    const status = statusRaw && ["NEW", "QUALIFIED", "CONTACTED", "CONVERTED", "LOST"].includes(statusRaw) ? statusRaw : undefined;
    const rows = await db.lead.findMany({
      where: {
        orgId: ctx.orgId,
        ...(status ? { status } : {}),
        // Same playground-isolation guard as the leads list route (manual
        // leads with no conversation stay in the export).
        AND: [{ OR: [{ conversationId: null }, { conversation: { channel: { not: "PLAYGROUND" } } }] }],
      },
      orderBy: { createdAt: "asc" },
      take: EXPORT_LIMIT,
      select: {
        name: true,
        phone: true,
        email: true,
        status: true,
        source: true,
        createdAt: true,
        conversationId: true,
      },
    });
    const header = "name,phone,email,status,source,createdAt,conversationId";
    // csvSafe on every user/visitor-controlled cell (name, phone, email,
    // status, source). createdAt (server ISO) and conversationId (server
    // cuid) are not user-controlled and stay raw so date/ID formatting is
    // never altered.
    const lines = rows.map((l) =>
      [
        csvSafe(l.name),
        csvSafe(l.phone),
        csvSafe(l.email),
        csvSafe(l.status),
        csvSafe(l.source),
        l.createdAt.toISOString(),
        l.conversationId,
      ]
        .map(csvField)
        .join(","),
    );
    // BOM first so Excel detects UTF-8 for Arabic names/phones.
    const csv = `\uFEFF${[header, ...lines].join("\r\n")}\r\n`;
    // ISO slice — never toLocaleDateString: the filename must carry Latin digits.
    const stamp = new Date().toISOString().slice(0, 10);
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="leads-${stamp}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
