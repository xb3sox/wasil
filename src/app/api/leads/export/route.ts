import { db } from "@/lib/db";
import { handleApiError, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { rateLimit } from "@/lib/server/ratelimit";
import { API_ERROR_CODES } from "@/lib/types";

// Export ceiling — same cap as the full JSON export (data/export route).
const EXPORT_LIMIT = 5000;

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
export async function GET() {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    // Same abuse ceiling as /api/data/export — CSV dumps must not be hammerable.
    const rl = rateLimit(`csv-leads:${ctx.orgId}`, 5, 60 * 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من عمليات التصدير — حاول بعد ساعة", 429);
    const rows = await db.lead.findMany({
      where: { orgId: ctx.orgId },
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
    const lines = rows.map((l) =>
      [
        l.name,
        l.phone,
        l.email,
        l.status,
        l.source,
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
