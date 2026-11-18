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

// GET /api/conversations/export → CSV of the active org's LIVE conversations
// (attachment download). PLAYGROUND threads are internal tests and never
// exported (ISSUE-110 phase 1). Org scope always comes from the server-side
// session (requireAuth), never from a client-supplied parameter — same guard
// as the conversations list route.
export async function GET() {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    // Same abuse ceiling as /api/data/export — CSV dumps must not be hammerable.
    const rl = rateLimit(`csv-convs:${ctx.orgId}`, 5, 60 * 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من عمليات التصدير — حاول بعد ساعة", 429);
    const rows = await db.conversation.findMany({
      where: { orgId: ctx.orgId, channel: { not: "PLAYGROUND" } },
      orderBy: { createdAt: "asc" },
      take: EXPORT_LIMIT,
      select: {
        id: true,
        status: true,
        channel: true,
        createdAt: true,
        lastMessageAt: true,
        contact: { select: { name: true } },
        _count: { select: { messages: true } },
        // CSAT: the Conversation model has no rating column — visitor ratings
        // live on Message (UP | DOWN). Export the thread's latest rating;
        // empty cell when the conversation was never rated.
        messages: {
          where: { rating: { not: null } },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { rating: true },
        },
      },
    });
    const header = "id,status,channel,contactName,createdAt,lastMessageAt,messageCount,csat";
    // csvSafe on every cell that originates from user/visitor data (status,
    // channel, contact name, csat rating). id (server cuid), createdAt /
    // lastMessageAt (server ISO) and messageCount (server counter) are not
    // user-controlled and stay raw so date/ID formatting is never altered.
    const lines = rows.map((c) =>
      [
        c.id,
        csvSafe(c.status),
        csvSafe(c.channel),
        csvSafe(c.contact?.name),
        c.createdAt.toISOString(),
        c.lastMessageAt.toISOString(),
        c._count.messages,
        csvSafe(c.messages[0]?.rating),
      ]
        .map(csvField)
        .join(","),
    );
    // BOM first so Excel detects UTF-8 for Arabic contact names.
    const csv = `\uFEFF${[header, ...lines].join("\r\n")}\r\n`;
    // ISO slice — never toLocaleDateString: the filename must carry Latin digits.
    const stamp = new Date().toISOString().slice(0, 10);
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="conversations-${stamp}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
