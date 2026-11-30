import { Worker } from "node:worker_threads";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { eq } from "@workspace/db";
import {
  agent,
  dataSource,
  documentChunk,
  ingestionJob,
  organization,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { generateId } from "@workspace/shared/utils";

import {
  ParserDecompressionBombError,
  ParserTimeoutError,
} from "../modules/core/contracts";
import { claimAndProcessNextJob } from "../modules/knowledge/indexer";
import {
  createUnpdfDocumentParser,
  parsePdfInWorker,
} from "../modules/knowledge/parser";

import type { IndexerDependencies } from "../modules/knowledge/indexer";

/** A valid PDF with one line of text per page (no dependencies). */
function buildPdf(pageCount: number): Buffer {
  const objects: string[] = [];
  const pageIds: number[] = [];
  // 1: catalog, 2: pages, 3: font, then a page + content stream pair each.
  for (let i = 0; i < pageCount; i++) {
    const pageId = 4 + i * 2;
    pageIds.push(pageId);
    const stream = `BT /F1 12 Tf 72 720 Td (Page ${i + 1} opening hours are nine to five) Tj ET`;
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
    objects[pageId + 1] =
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  }
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageCount} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";

  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = body.length;
    body += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefAt = body.length;
  body += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) {
    body += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

const BIG_PDF = buildPdf(500);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("PDF parsing in a killable worker thread", () => {
  it("parses a PDF and stops at maxPages", async () => {
    const all = await parsePdfInWorker(buildPdf(3));
    expect(all.totalPages).toBe(3);
    expect(all.pages.map((p) => p.pageNumber)).toEqual([1, 2, 3]);
    expect(all.pages[1]?.text).toContain("Page 2 opening hours");

    // The text budget fits two pages but not 500: it only passes when pdf.js
    // stops reading at maxPages instead of extracting everything first.
    const limited = await parsePdfInWorker(BIG_PDF, {
      maxPages: 2,
      maxTextBytes: 1_000,
    });
    expect(limited.totalPages).toBe(500);
    expect(limited.pages).toHaveLength(2);
  }, 30_000);

  it("terminates the thread when a 500-page parse exceeds its timeout", async () => {
    const terminate = vi.spyOn(Worker.prototype, "terminate");
    const startedAt = Date.now();
    await expect(parsePdfInWorker(BIG_PDF, { timeoutMs: 1 })).rejects.toThrow(
      new ParserTimeoutError().message,
    );
    expect(Date.now() - startedAt).toBeLessThan(5_000);
    expect(terminate).toHaveBeenCalledTimes(1);
    // The thread actually stopped.
    await expect(terminate.mock.results[0]?.value).resolves.toBeTypeOf(
      "number",
    );
  });

  it("terminates the thread when the attempt's abort signal fires", async () => {
    const terminate = vi.spyOn(Worker.prototype, "terminate");
    const controller = new AbortController();
    const run = parsePdfInWorker(BIG_PDF, { signal: controller.signal });
    controller.abort();
    await expect(run).rejects.toBeInstanceOf(ParserTimeoutError);
    expect(terminate).toHaveBeenCalledTimes(1);
    await expect(terminate.mock.results[0]?.value).resolves.toBeTypeOf(
      "number",
    );

    // An already-abandoned attempt never starts a thread.
    await expect(
      parsePdfInWorker(BIG_PDF, { signal: controller.signal }),
    ).rejects.toBeInstanceOf(ParserTimeoutError);
    expect(terminate).toHaveBeenCalledTimes(1);
  });

  it("stops a text bomb inside the thread", async () => {
    await expect(
      parsePdfInWorker(BIG_PDF, { maxTextBytes: 1_000 }),
    ).rejects.toBeInstanceOf(ParserDecompressionBombError);
  }, 30_000);

  it("rejects a corrupt PDF instead of hanging", async () => {
    await expect(
      parsePdfInWorker(Buffer.from("%PDF-1.4\nnot really a pdf")),
    ).rejects.toThrow(/PDF/i);
  }, 30_000);
});

const RUN_ID = crypto.randomUUID().slice(0, 8);
const ORG_ID = `kb_pdf_${RUN_ID}`;
const AGENT_ID = `kb_pdf_agt_${RUN_ID}`;

describe("ingestion deadline kills the PDF parse", () => {
  beforeAll(async () => {
    await db.insert(organization).values({
      id: ORG_ID,
      name: `PDF Org ${RUN_ID}`,
      slug: `pdf-org-${RUN_ID}`,
      createdAt: new Date(),
    });
    await db.insert(agent).values({
      id: AGENT_ID,
      workspaceId: ORG_ID,
      name: "PDF Test Agent",
      slug: `pdf-agent-${RUN_ID}`,
      status: "draft",
    });
  }, 30_000);

  afterAll(async () => {
    await db.delete(organization).where(eq(organization.id, ORG_ID));
  }, 30_000);

  it("fails the attempt with retry backoff and writes no chunks", async () => {
    const sourceId = generateId();
    await db.insert(dataSource).values({
      id: sourceId,
      workspaceId: ORG_ID,
      agentId: AGENT_ID,
      type: "file",
      name: `${sourceId}.pdf`,
      status: "pending",
      storagePath: `${ORG_ID}/knowledge/${sourceId}.pdf`,
      contentHash: `pdf_${sourceId}`,
      metadata: { contentType: "application/pdf", sizeBytes: 1 },
    });
    const [job] = await db
      .insert(ingestionJob)
      .values({
        workspaceId: ORG_ID,
        sourceId,
        idempotencyKey: `pdf_deadline_${sourceId}`,
      })
      .returning({ id: ingestionJob.id });

    // The deadline leaves time for a cold thread to start pdf.js (about a
    // second); the PDF takes far longer than that to extract.
    const hugePdf = buildPdf(12_000);
    const emit = vi.spyOn(Worker.prototype, "emit");
    const terminate = vi.spyOn(Worker.prototype, "terminate");
    const real = createUnpdfDocumentParser();
    let parseResult: "pending" | "parsed" | "rejected" = "pending";
    let embedded = false;
    const deps: IndexerDependencies = {
      parser: {
        supportsContentType: () => true,
        // The real parser on the real file, as the worker would fetch it.
        parse: (input) =>
          real
            .parse({ ...input, storageUrl: undefined, fileBuffer: hugePdf })
            .then(
              (out) => {
                parseResult = "parsed";
                return out;
              },
              (error: unknown) => {
                parseResult = "rejected";
                throw error;
              },
            ),
      },
      embedder: {
        getDimensions: () => 1536,
        generateEmbeddings() {
          embedded = true;
          return Promise.reject(new Error("must not embed"));
        },
      },
    };

    const outcome = await claimAndProcessNextJob(deps, {
      workspaceId: ORG_ID,
      maxAttemptMs: 2_500,
    });
    expect(outcome?.status).toBe("failed");
    expect(outcome?.errorMessage).toBe(
      "Ingestion attempt exceeded its time limit",
    );

    // The parse was killed, not left running: the thread was terminated and
    // the parse rejected instead of finishing.
    await vi.waitFor(() => expect(parseResult).not.toBe("pending"), {
      timeout: 5_000,
    });
    expect(parseResult).toBe("rejected");
    // The thread was up and running, then terminated, and it did stop.
    const online = emit.mock.calls.findIndex(([event]) => event === "online");
    expect(online).toBeGreaterThanOrEqual(0);
    expect(terminate).toHaveBeenCalledTimes(1);
    expect(emit.mock.invocationCallOrder[online]).toBeLessThan(
      terminate.mock.invocationCallOrder[0] ?? 0,
    );
    await expect(terminate.mock.results[0]?.value).resolves.toBeTypeOf(
      "number",
    );
    expect(embedded).toBe(false);

    const [row] = await db
      .select()
      .from(ingestionJob)
      .where(eq(ingestionJob.id, job!.id));
    expect(row?.status).toBe("queued");
    expect(row?.attempts).toBe(1);
    expect(row?.nextAttemptAt?.getTime()).toBeGreaterThan(Date.now());
    const chunks = await db
      .select({ id: documentChunk.id })
      .from(documentChunk)
      .where(eq(documentChunk.sourceId, sourceId));
    expect(chunks).toHaveLength(0);
    const [source] = await db
      .select({ status: dataSource.status })
      .from(dataSource)
      .where(eq(dataSource.id, sourceId));
    expect(source?.status).toBe("pending");

    await db
      .update(ingestionJob)
      .set({ status: "failed" })
      .where(eq(ingestionJob.id, job!.id));
  }, 30_000);
});
