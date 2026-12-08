import { describe, expect, it } from "vitest";

import {
  ParserDecompressionBombError,
  ParserTableRowLimitError,
} from "../modules/core/contracts";
import { createUnpdfDocumentParser } from "../modules/knowledge/parser";

const parser = createUnpdfDocumentParser();

function parseCsv(text: string, sourceId: string) {
  return parser.parse({
    workspaceId: "org_csv_budget",
    sourceId,
    fileBuffer: Buffer.from(text, "utf8"),
    contentType: "text/csv",
    filename: "budget.csv",
  });
}

describe("CSV expanded-output budget", () => {
  it("refuses a large header repeated in many rows, and parent memory stays bounded", async () => {
    // 1 MiB header × 300 rows: ~1 MB on disk, ~600 MB+ once every row's
    // chunk repeats the header (#474).
    const header = "x".repeat(1024 * 1024);
    const rows = Array.from({ length: 300 }, (_, idx) => `${idx},y`);
    const csv = `${header},B\n${rows.join("\n")}`;
    expect(Buffer.byteLength(csv)).toBeLessThan(2 * 1024 * 1024);

    const rssBefore = process.memoryUsage().rss;
    const error = await parseCsv(csv, "src_csv_header_bomb").catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(ParserDecompressionBombError);
    expect(process.memoryUsage().rss - rssBefore).toBeLessThan(
      100 * 1024 * 1024,
    );
  });

  it("refuses a header that is only over budget once counted as UTF-16", async () => {
    // One Arabic letter makes the chunks UTF-16: 4,000 rows × 2 copies × 4 KB
    // header × 2 bytes ≈ 64 MB, against ~32 MB at 1 byte per character.
    const header = `${"a".repeat(4_000)}ب`;
    const rows = Array.from({ length: 4_000 }, (_, idx) => `${idx}`);
    const error = await parseCsv(
      `${header}\n${rows.join("\n")}`,
      "src_csv_utf16_bomb",
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ParserDecompressionBombError);
  });

  it("refuses one very wide row that pads every row's header", async () => {
    // One 100 KB row of empty cells gives 100k `Column_N` headers to all rows.
    const rows = Array.from({ length: 4_999 }, (_, idx) => `${idx}`);
    const wide = `${",".repeat(100_000)}x`;
    const error = await parseCsv(
      `A\n${wide}\n${rows.join("\n")}`,
      "src_csv_wide_row",
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ParserDecompressionBombError);
  });

  it("refuses millions of rows while reading, not after", async () => {
    // ~20 MB of one-cell rows: building every row first took GBs of heap.
    const error = await parseCsv(
      "a\n".repeat(10_000_000),
      "src_csv_many_rows",
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ParserTableRowLimitError);
  });

  it("refuses millions of cells while reading, not after", async () => {
    const error = await parseCsv(
      `x${",".repeat(20_000_000)}`,
      "src_csv_many_cells",
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ParserDecompressionBombError);
  });

  it("accepts a wide ASCII table (counted at 1 byte per character)", async () => {
    // 80 columns × 30-char headers × 5,000 rows: ~30 MB as one-byte strings.
    const headers = Array.from({ length: 80 }, (_, idx) =>
      `Header ${idx}`.padEnd(30, "_"),
    );
    const row = Array.from({ length: 80 }, () => "v").join(",");
    const rows = Array.from({ length: 5_000 }, () => row);
    const parsed = await parseCsv(
      `${headers.join(",")}\n${rows.join("\n")}`,
      "src_csv_wide_ascii",
    );
    expect(parsed.chunks).toHaveLength(5_000);
  });

  it("still parses a normal CSV with many rows", async () => {
    const header = "Product,Price,Description";
    const rows = Array.from(
      { length: 5_000 },
      (_, idx) => `Item ${idx},${idx}.99,A short description of item ${idx}`,
    );
    const parsed = await parseCsv(
      `${header}\n${rows.join("\n")}`,
      "src_csv_normal",
    );
    expect(parsed.chunks).toHaveLength(5_000);
    expect(parsed.chunks[0]?.content).toBe(
      "Row 1: Product: Item 0 | Price: 0.99 | Description: A short description of item 0",
    );
  });
});
