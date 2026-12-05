import { inflateRawSync } from "node:zlib";

import {
  ParserDecompressionBombError,
  ParserUnsupportedFormatError,
} from "../core/contracts";

/**
 * A minimal XLSX reader (no dependency): unzips the workbook with node:zlib
 * and reads each sheet's cells as text. Only what a knowledge source needs:
 * cell values in row order, shared and inline strings, sheet names. Formulas
 * give their cached value; dates stay as Excel serial numbers.
 */

export interface XlsxSheet {
  name: string;
  rows: string[][];
}

const INVALID_WORKBOOK = "Invalid XLSX workbook";
const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const MAX_ENTRIES = 10_000;
const MAX_COLUMNS = 16_384;
/** Cells read per workbook, counted as written, not by column reference. */
const MAX_CELLS = 1_000_000;
/** Columns kept per sheet once empty columns are dropped. */
const MAX_SHEET_COLUMNS = 512;
/** Row × column slots built per workbook (what the chunker pads to). */
const MAX_TABLE_SLOTS = 2_000_000;

interface CellBudget {
  cells: number;
  slots: number;
}

interface ZipEntry {
  method: number;
  compressedSize: number;
  localOffset: number;
}

function invalid(): never {
  throw new ParserUnsupportedFormatError(INVALID_WORKBOOK);
}

function readZipDirectory(buffer: Buffer): Map<string, ZipEntry> {
  const searchFrom = Math.max(0, buffer.length - 65_557);
  let eocd = -1;
  for (let i = buffer.length - 22; i >= searchFrom; i--) {
    if (buffer.readUInt32LE(i) === EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) invalid();

  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  if (count > MAX_ENTRIES) invalid();

  const entries = new Map<string, ZipEntry>();
  for (let i = 0; i < count; i++) {
    if (offset + 46 > buffer.length) invalid();
    if (buffer.readUInt32LE(offset) !== CENTRAL_SIGNATURE) invalid();
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString("utf8", offset + 46, offset + 46 + nameLength);
    entries.set(name, { method, compressedSize, localOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** Inflates entries while keeping the total under `budget` bytes. */
function createEntryReader(buffer: Buffer, budget: number) {
  const entries = readZipDirectory(buffer);
  let remaining = budget;

  return (name: string): string | null => {
    const entry = entries.get(name);
    if (!entry) return null;
    const local = entry.localOffset;
    if (local + 30 > buffer.length) invalid();
    if (buffer.readUInt32LE(local) !== LOCAL_SIGNATURE) invalid();
    const start =
      local +
      30 +
      buffer.readUInt16LE(local + 26) +
      buffer.readUInt16LE(local + 28);
    const end = start + entry.compressedSize;
    if (end > buffer.length) invalid();
    const data = buffer.subarray(start, end);

    let output: Buffer;
    if (entry.method === 0) {
      output = data;
    } else if (entry.method === 8) {
      try {
        output = inflateRawSync(data, { maxOutputLength: remaining + 1 });
      } catch (error) {
        if (error instanceof RangeError) {
          throw new ParserDecompressionBombError();
        }
        invalid();
      }
    } else {
      invalid();
    }
    if (output.length > remaining) throw new ParserDecompressionBombError();
    remaining -= output.length;
    return output.toString("utf8");
  };
}

const XML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function decodeXml(value: string): string {
  return value.replace(
    /&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g,
    (match, entity: string) => {
      if (entity.startsWith("#x")) {
        return safeCodePoint(Number.parseInt(entity.slice(2), 16), match);
      }
      if (entity.startsWith("#")) {
        return safeCodePoint(Number.parseInt(entity.slice(1), 10), match);
      }
      return XML_ENTITIES[entity] ?? match;
    },
  );
}

function safeCodePoint(code: number, fallback: string): string {
  return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
    ? String.fromCodePoint(code)
    : fallback;
}

function attribute(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return match?.[1] === undefined ? undefined : decodeXml(match[1]);
}

/** The text of every <t> run inside an element (rich text has several). */
function textRuns(xml: string): string {
  let text = "";
  for (const match of xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) {
    text += decodeXml(match[1] ?? "");
  }
  return text;
}

function readSharedStrings(xml: string | null): string[] {
  if (!xml) return [];
  return Array.from(
    xml.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g),
    (match) => textRuns(match[1] ?? ""),
  );
}

/** "AB12" → 27 (zero-based column). */
function columnIndex(ref: string | undefined): number | null {
  const letters = ref ? /^([A-Z]+)/.exec(ref)?.[1] : undefined;
  if (!letters) return null;
  let index = 0;
  for (const letter of letters)
    index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

function cellValue(
  tag: string,
  body: string,
  sharedStrings: readonly string[],
): string {
  const type = attribute(tag, "t");
  if (type === "inlineStr") return textRuns(body);
  const raw = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(body)?.[1];
  if (raw === undefined) return "";
  const value = decodeXml(raw);
  if (type === "s") return sharedStrings[Number(value)] ?? "";
  if (type === "b") return value === "1" ? "TRUE" : "FALSE";
  return value;
}

/**
 * Reads cells sparsely (column → value) so a far-right column reference costs
 * one entry, not a padded row. Columns empty across the whole sheet are
 * dropped, so the dense rows are only as wide as the columns in use.
 */
function readSheetRows(
  xml: string,
  sharedStrings: readonly string[],
  budget: CellBudget,
): string[][] {
  const sparseRows: Map<number, string>[] = [];
  const usedColumns = new Set<number>();
  for (const rowMatch of xml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
    const row = new Map<number, string>();
    let next = 0;
    const cells = (rowMatch[1] ?? "").matchAll(
      /<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g,
    );
    for (const cellMatch of cells) {
      budget.cells += 1;
      if (budget.cells > MAX_CELLS) throw new ParserDecompressionBombError();
      const tag = cellMatch[1] ?? "";
      const column = columnIndex(attribute(tag, "r")) ?? next;
      next = column + 1;
      if (column >= MAX_COLUMNS) continue;
      const value = cellValue(tag, cellMatch[2] ?? "", sharedStrings).trim();
      if (!value) continue;
      row.set(column, value);
      usedColumns.add(column);
    }
    if (row.size > 0) sparseRows.push(row);
  }

  const columns = Array.from(usedColumns)
    .sort((a, b) => a - b)
    .slice(0, MAX_SHEET_COLUMNS);
  budget.slots += sparseRows.length * columns.length;
  if (budget.slots > MAX_TABLE_SLOTS) throw new ParserDecompressionBombError();

  return sparseRows
    .map((row) => columns.map((column) => row.get(column) ?? ""))
    .filter((row) => row.some((cell) => cell.length > 0));
}

function resolveTarget(target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  return `xl/${target}`.replace(/[^/]+\/\.\.\//g, "");
}

/** Every sheet in workbook order, with its non-empty rows. */
export function readXlsxSheets(buffer: Buffer, maxBytes: number): XlsxSheet[] {
  const read = createEntryReader(buffer, maxBytes);
  const workbook = read("xl/workbook.xml");
  if (!workbook) invalid();

  const rels = read("xl/_rels/workbook.xml.rels") ?? "";
  const targets = new Map<string, string>();
  for (const match of rels.matchAll(/<Relationship\s[^>]*>/g)) {
    const id = attribute(match[0], "Id");
    const target = attribute(match[0], "Target");
    if (id && target) targets.set(id, resolveTarget(target));
  }

  const sharedStrings = readSharedStrings(read("xl/sharedStrings.xml"));
  const budget: CellBudget = { cells: 0, slots: 0 };
  const sheets: XlsxSheet[] = [];
  const sheetTags = workbook.matchAll(/<sheet\s[^>]*>/g);
  for (const [index, match] of Array.from(sheetTags).entries()) {
    const name = attribute(match[0], "name") ?? `Sheet${index + 1}`;
    const relId = attribute(match[0], "r:id");
    const path =
      (relId && targets.get(relId)) ?? `xl/worksheets/sheet${index + 1}.xml`;
    const xml = read(path);
    if (!xml) continue;
    sheets.push({ name, rows: readSheetRows(xml, sharedStrings, budget) });
  }
  return sheets;
}
