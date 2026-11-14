import "server-only";

export const DIRECTIVE_TOKEN_RE = /^\[\[(LEAD|APPT|ESCALATE(?::[A-Z_]+)?)\]\]$/;

/**
 * Single source of truth for what the visitor sees. Applied IDENTICALLY to the
 * live stream and the persisted row, so a reload after the stream shows exactly
 * what was streamed (previously the two paths diverged: the stream scrubbed
 * "[[...]]" pairs anywhere while persistence only stripped line-anchored
 * directives, leaking raw "[[LEAD]] …" text on reload).
 *
 * Rules:
 * - A complete [[LEAD]] / [[APPT]] / [[ESCALATE(:REASON)]] token swallows the
 *   rest of its line (the directive payload must never reach the visitor).
 * - Any other complete "[[...]]" pair drops only the token.
 * - An unterminated trailing "[[…" is dropped.
 */
export function createDirectiveScrubber() {
  let buf = "";
  let droppingLine = false; // inside a directive line — swallowing to EOL
  const feed = (chunk: string): string => {
    buf += chunk;
    let out = "";
    for (;;) {
      if (droppingLine) {
        const nl = buf.indexOf("\n");
        if (nl < 0) {
          buf = "";
          return out;
        }
        buf = buf.slice(nl + 1);
        droppingLine = false;
        continue;
      }
      const idx = buf.indexOf("[[");
      if (idx < 0) {
        // No directive — emit all but the last 2 chars (possible partial "[[").
        const safeUpTo = Math.max(0, buf.length - 2);
        out += buf.slice(0, safeUpTo);
        buf = buf.slice(safeUpTo);
        return out;
      }
      out += buf.slice(0, idx);
      buf = buf.slice(idx);
      const end = buf.indexOf("]]", 2);
      if (end < 0) return out; // directive incomplete — hold until more text arrives
      const token = buf.slice(0, end + 2);
      buf = buf.slice(end + 2);
      if (DIRECTIVE_TOKEN_RE.test(token)) droppingLine = true;
      // Unknown "[[token]]" → token dropped, rest of the line stays visible.
    }
  };
  const flush = (): string => {
    // End of turn: resolve whatever is still held.
    let out = "";
    while (buf) {
      if (droppingLine) break;
      const idx = buf.indexOf("[[");
      if (idx < 0) {
        out += buf;
        break;
      }
      out += buf.slice(0, idx);
      buf = buf.slice(idx);
      const end = buf.indexOf("]]", 2);
      if (end < 0) break; // unterminated "[[…" — dropped
      const token = buf.slice(0, end + 2);
      buf = buf.slice(end + 2);
      if (DIRECTIVE_TOKEN_RE.test(token)) break; // rest of the directive line — dropped
    }
    buf = "";
    return out;
  };
  return { feed, flush };
}
