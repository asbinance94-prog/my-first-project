/**
 * Turns uploaded files into plain text (or table rows) for the parser.
 *
 * DOCX and XLSX are both ZIP containers, so one small unzip dependency covers
 * them and avoids pulling in a heavyweight office-format library. PDF needs
 * pdf.js, which is loaded lazily so it never lands in the initial bundle.
 */

import { unzipSync, strFromU8 } from "fflate";

export type ImportKind = "txt" | "docx" | "pdf" | "csv" | "xlsx" | "json";

export function detectKind(fileName: string): ImportKind | null {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  switch (ext) {
    case "txt":
    case "md":
    case "fountain":
    case "fdx":
      return "txt";
    case "docx":
      return "docx";
    case "pdf":
      return "pdf";
    case "csv":
    case "tsv":
      return "csv";
    case "xlsx":
      return "xlsx";
    case "json":
      return "json";
    default:
      return null;
  }
}

/* ------------------------------------------------------------------ */
/* Plain text                                                          */
/* ------------------------------------------------------------------ */

export async function readTextFile(file: File): Promise<string> {
  const raw = await file.text();
  // .fdx is Final Draft XML — pull the paragraph text out of it.
  if (file.name.toLowerCase().endsWith(".fdx")) return fdxToText(raw);
  return raw;
}

function fdxToText(xml: string): string {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const paragraphs = [...doc.getElementsByTagName("Paragraph")];
  if (!paragraphs.length) return xml;
  return paragraphs
    .map((p) => {
      const text = [...p.getElementsByTagName("Text")].map((t) => t.textContent ?? "").join("");
      const type = p.getAttribute("Type") ?? "";
      // A blank line before each slug line keeps the parser's block logic intact.
      return type === "Scene Heading" ? `\n${text}` : text;
    })
    .join("\n")
    .trim();
}

/* ------------------------------------------------------------------ */
/* DOCX                                                                */
/* ------------------------------------------------------------------ */

/**
 * Reads word/document.xml straight out of the container. Each `<w:p>` is a
 * paragraph and each `<w:t>` a text run; `<w:br>` and `<w:tab>` become
 * whitespace so screenplay indentation survives.
 */
export async function readDocx(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const zip = unzipSync(buf, { filter: (f) => f.name === "word/document.xml" });
  const entry = zip["word/document.xml"];
  if (!entry) throw new Error("الملف ليس مستند Word صالحًا — لم يُعثر على محتوى داخله.");

  const xml = strFromU8(entry);
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) {
    throw new Error("تعذّرت قراءة محتوى مستند Word.");
  }

  const paragraphs = [...doc.getElementsByTagNameNS("*", "p")];
  const lines = paragraphs.map((p) => {
    let out = "";
    for (const node of [...p.getElementsByTagNameNS("*", "*")]) {
      const local = node.localName;
      if (local === "t") out += node.textContent ?? "";
      else if (local === "tab") out += "\t";
      else if (local === "br") out += "\n";
    }
    return out.trim();
  });

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/* ------------------------------------------------------------------ */
/* PDF                                                                 */
/* ------------------------------------------------------------------ */

/**
 * Groups text items back into visual lines by their y position — pdf.js emits
 * positioned runs, not lines, and naive joining scrambles Arabic scripts.
 */
export async function readPdf(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });
  const doc = await loadingTask.promise;

  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();

    const rows = new Map<number, Array<{ x: number; text: string }>>();
    for (const item of content.items) {
      if (!("str" in item) || !item.str) continue;
      const [, , , , x, y] = item.transform as number[];
      // Round to the nearest 3pt so runs on the same baseline group together.
      const key = Math.round(y / 3);
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key)!.push({ x, text: item.str });
    }

    const lines = [...rows.entries()]
      .sort((a, b) => b[0] - a[0]) // top of page first
      .map(([, runs]) =>
        runs
          .sort((a, b) => a.x - b.x)
          .map((r) => r.text)
          .join("")
          .trim(),
      )
      .filter(Boolean);

    pages.push(lines.join("\n"));
    page.cleanup();
  }

  // Releasing the loading task tears down the worker; skipping it leaks one
  // worker per imported PDF.
  await loadingTask.destroy();
  return pages.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}

/* ------------------------------------------------------------------ */
/* Delimited text + XLSX → rows                                        */
/* ------------------------------------------------------------------ */

export type Rows = string[][];

/** RFC-4180-style parser: handles quoted fields, escaped quotes and newlines. */
export function parseDelimited(text: string, delimiter?: string): Rows {
  const body = text.replace(/^﻿/, "");
  const delim = delimiter ?? (body.split("\t").length > body.split(",").length ? "\t" : ",");

  const rows: Rows = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quoted) {
      if (c === '"') {
        if (body[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"') {
      quoted = true;
    } else if (c === delim) {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (c !== "\r") {
      field += c;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

/** Minimal XLSX reader: sharedStrings + the first worksheet's cell values. */
export async function readXlsx(file: File): Promise<Rows> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const zip = unzipSync(buf);

  const sharedPath = Object.keys(zip).find((n) => n.endsWith("sharedStrings.xml"));
  const shared: string[] = [];
  if (sharedPath) {
    const doc = new DOMParser().parseFromString(strFromU8(zip[sharedPath]), "application/xml");
    for (const si of [...doc.getElementsByTagNameNS("*", "si")]) {
      // A cell's string can be split across several <t> runs.
      shared.push([...si.getElementsByTagNameNS("*", "t")].map((t) => t.textContent ?? "").join(""));
    }
  }

  const sheetPath = Object.keys(zip)
    .filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
    .sort()[0];
  if (!sheetPath) throw new Error("الملف ليس جدول Excel صالحًا — لم يُعثر على ورقة عمل.");

  const doc = new DOMParser().parseFromString(strFromU8(zip[sheetPath]), "application/xml");
  const rows: Rows = [];

  for (const rowEl of [...doc.getElementsByTagNameNS("*", "row")]) {
    const cells: string[] = [];
    for (const c of [...rowEl.getElementsByTagNameNS("*", "c")]) {
      const ref = c.getAttribute("r") ?? "";
      const col = columnIndex(ref);
      const type = c.getAttribute("t");
      const vEl = c.getElementsByTagNameNS("*", "v")[0];
      const isEl = c.getElementsByTagNameNS("*", "is")[0];

      let value = "";
      if (type === "s" && vEl) value = shared[Number(vEl.textContent)] ?? "";
      else if (type === "inlineStr" && isEl) value = isEl.textContent ?? "";
      else if (vEl) value = vEl.textContent ?? "";

      while (cells.length < col) cells.push("");
      cells[col] = value;
    }
    rows.push(cells);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

/** "BC12" → 54 (zero-based column index). */
function columnIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, "");
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return Math.max(0, n - 1);
}

/* ------------------------------------------------------------------ */
/* Dispatch                                                            */
/* ------------------------------------------------------------------ */

export interface ImportedFile {
  kind: ImportKind;
  /** Present for txt/docx/pdf. */
  text?: string;
  /** Present for csv/xlsx. */
  rows?: Rows;
  /** Present for json. */
  json?: unknown;
}

export async function importFile(file: File): Promise<ImportedFile> {
  const kind = detectKind(file.name);
  if (!kind) {
    throw new Error(
      `صيغة غير مدعومة: ${file.name}. الصيغ المدعومة: TXT, DOCX, PDF, CSV, XLSX, JSON.`,
    );
  }

  switch (kind) {
    case "txt":
      return { kind, text: await readTextFile(file) };
    case "docx":
      return { kind, text: await readDocx(file) };
    case "pdf":
      return { kind, text: await readPdf(file) };
    case "csv":
      return { kind, rows: parseDelimited(await file.text()) };
    case "xlsx":
      return { kind, rows: await readXlsx(file) };
    case "json":
      return { kind, json: JSON.parse(await file.text()) };
  }
}
