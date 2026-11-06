import { describe, expect, it } from "vitest";

/**
 * ISSUE-031 — upload type-allowlist pin (DEFERRED).
 *
 * The issue's Requirement 2 lists "upload .exe → 415" as a behavior to pin.
 * Verified current reality (docs/issues/FINAL_COVERAGE_REPORT.md, C-audit):
 *   - the client DOES post multipart to POST /api/knowledge/upload
 *     (src/lib/api.ts:319-333, source-manager.tsx:164) but the ROUTE DOES
 *     NOT EXIST → runtime 404;
 *   - extractFromFile (ingest.ts:128-155) is unreachable dead code with NO
 *     extension/mime allowlist — a .exe today would fall through to utf8
 *     text decoding if the route existed.
 *
 * Pinning today's 404 would cement brokenness, and pinning a 415 would be a
 * fictional test. Per ISSUE-031 constraints ("prefer pinning CURRENT correct
 * behavior"; bugs discovered by tests → follow-up issues), this pin lands
 * WITH ISSUE-015 (object storage for knowledge files), which creates the
 * route and its allowlist. Unskip and assert then:
 *   - POST /api/knowledge/upload with decoy.exe → 415
 *   - POST /api/knowledge/upload with notes.pdf → accepted, source created
 */
describe("POST /api/knowledge/upload — type allowlist (deferred to ISSUE-015)", () => {
  it.todo("rejects .exe uploads with 415 once the route exists (ISSUE-015)");
  it.todo("accepts .pdf and extracts text via extractFromFile (ingest.ts:128)");
});
