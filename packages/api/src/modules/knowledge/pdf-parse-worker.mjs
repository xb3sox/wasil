// Runs in a worker thread so a hung or huge PDF can be killed (terminate()),
// which a timer racing pdf.js on the main thread cannot do. Plain .mjs: it
// must load as-is under tsx, vitest and the Next.js server bundle.
import { parentPort, workerData } from "node:worker_threads";
import { getDocumentProxy } from "unpdf";

const { data, maxPages, maxTextBytes } = workerData;
const pdf = await getDocumentProxy(data);
const totalPages = pdf.numPages;
const lastPage = maxPages ? Math.min(totalPages, maxPages) : totalPages;
const pages = [];
let textBytes = 0;
let tooLarge = false;
for (let pageNumber = 1; pageNumber <= lastPage; pageNumber++) {
  const page = await pdf.getPage(pageNumber);
  const content = await page.getTextContent();
  // Same text shape as unpdf's extractText.
  const text = content.items
    .map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : "") : ""))
    .join("");
  page.cleanup();
  // Stop before a text bomb is copied back to the main thread.
  textBytes += Buffer.byteLength(text, "utf8");
  if (textBytes > maxTextBytes) {
    tooLarge = true;
    break;
  }
  pages.push(text);
}

// No transfer list: the result is a plain structured-clone copy.
parentPort?.postMessage(tooLarge ? { tooLarge } : { totalPages, pages }, []);
