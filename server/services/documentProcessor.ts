import AdmZip from "adm-zip";
import zlib from "zlib";
import { DEFAULT_CHUNK_OVERLAP, DEFAULT_CHUNK_SIZE } from "../config.ts";
import { detectPromptInjection } from "../security.ts";
import type { Department, DocumentChunk, SensitivityLevel } from "../types.ts";

export interface ExtractedPage {
  pageNumber: number;
  sectionTitle: string;
  text: string;
}

export interface ProcessedDocumentOutput {
  pages: ExtractedPage[];
  combinedText: string;
  pageCount: number;
  wordCount: number;
  injectionFlags: number;
}

function cleanWhitespace(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\t/g, " ")
    .replace(/[ ]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function decodeXmlEntities(xml: string): string {
  return xml
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function extractDocxPages(buffer: Buffer): ExtractedPage[] {
  const zip = new AdmZip(buffer);
  const entry = zip.getEntry("word/document.xml");
  if (!entry) {
    throw new Error("Invalid DOCX archive: missing word/document.xml.");
  }
  const xml = entry.getData().toString("utf8");
  const paragraphs = xml.split(/<\/w:p>/i);
  const cleanedParagraphs: string[] = [];

  for (const para of paragraphs) {
    const texts: string[] = [];
    const textMatches = para.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/gi) ?? [];
    for (const m of textMatches) {
      const inner = m.replace(/<[^>]+>/g, "");
      texts.push(decodeXmlEntities(inner));
    }
    const line = cleanWhitespace(texts.join(""));
    if (line) cleanedParagraphs.push(line);
  }

  const fullText = cleanedParagraphs.join("\n\n");
  if (!fullText) {
    throw new Error("No readable text found inside the uploaded DOCX file.");
  }
  return splitTextIntoPages(fullText, 1800);
}

function decodePdfLiteralString(raw: string): string {
  return raw
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, " ")
    .replace(/\\t/g, " ")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\")
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));
}

function extractPdfTextFromStreamContent(content: string): string[] {
  const out: string[] = [];
  // Extract text inside BT ... ET blocks using Tj and TJ operators
  const btBlocks = content.match(/BT[\s\S]*?ET/g) ?? [content];
  for (const block of btBlocks) {
    const tjMatches = block.match(/\((?:\\.|[^\\()])*\)\s*Tj/g) ?? [];
    for (const m of tjMatches) {
      const inner = m.replace(/\)\s*Tj$/, "").slice(1);
      const decoded = decodePdfLiteralString(inner).trim();
      if (decoded) out.push(decoded);
    }
    const tjArrayMatches = block.match(/\[([\s\S]*?)\]\s*TJ/g) ?? [];
    for (const arr of tjArrayMatches) {
      const parts = arr.match(/\((?:\\.|[^\\()])*\)/g) ?? [];
      const joined = parts.map((p) => decodePdfLiteralString(p.slice(1, -1))).join("");
      if (joined.trim()) out.push(joined.trim());
    }
  }
  return out;
}

function extractPdfPages(buffer: Buffer): ExtractedPage[] {
  const rawLatin = buffer.toString("latin1");
  const fragments: string[] = [];

  // Attempt to inflate FlateDecode streams inside the PDF
  let searchPos = 0;
  while (searchPos < rawLatin.length) {
    const streamStart = rawLatin.indexOf("stream", searchPos);
    if (streamStart === -1) break;
    const dictStart = Math.max(0, streamStart - 300);
    const dictSlice = rawLatin.slice(dictStart, streamStart);
    const afterKeyword = streamStart + 6;
    const dataStart =
      rawLatin[afterKeyword] === "\r" && rawLatin[afterKeyword + 1] === "\n"
        ? afterKeyword + 2
        : rawLatin[afterKeyword] === "\n"
          ? afterKeyword + 1
          : afterKeyword;
    const streamEnd = rawLatin.indexOf("endstream", dataStart);
    if (streamEnd === -1) break;

    const streamBytes = buffer.subarray(dataStart, streamEnd);
    let decodedStream = "";
    if (/FlateDecode/i.test(dictSlice)) {
      try {
        decodedStream = zlib.inflateSync(streamBytes).toString("latin1");
      } catch {
        try {
          decodedStream = zlib.inflateRawSync(streamBytes).toString("latin1");
        } catch {
          decodedStream = "";
        }
      }
    } else {
      decodedStream = streamBytes.toString("latin1");
    }

    if (decodedStream) {
      const extracted = extractPdfTextFromStreamContent(decodedStream);
      if (extracted.length > 0) {
        fragments.push(extracted.join(" "));
      }
    }
    searchPos = streamEnd + 9;
  }

  // Fallback direct literal scan for uncompressed simple PDFs
  if (fragments.length === 0) {
    const direct = extractPdfTextFromStreamContent(rawLatin);
    if (direct.length > 0) fragments.push(direct.join(" "));
  }

  const combined = cleanWhitespace(fragments.join("\n\n"));
  if (!combined || combined.length < 15) {
    throw new Error(
      "Could not extract embedded text from this PDF. It may be scanned/image-only without an OCR text layer. Please upload a text-searchable PDF, DOCX, TXT, MD, CSV, or JSON document."
    );
  }
  return splitTextIntoPages(combined, 1800);
}

function extractCsvPages(text: string): ExtractedPage[] {
  const lines = cleanWhitespace(text).split("\n").filter((l) => l.trim().length > 0);
  if (lines.length === 0) {
    throw new Error("CSV file contains no readable rows.");
  }
  const header = lines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
  const rows = lines.slice(1);
  const formattedRows = rows.map((row, idx) => {
    const cells = row.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    const pairs = header.map((col, colIdx) => `${col}: ${cells[colIdx] ?? ""}`).join(" | ");
    return `Row ${idx + 1} — ${pairs}`;
  });

  const pages: ExtractedPage[] = [];
  const rowsPerPage = 18;
  for (let i = 0; i < formattedRows.length; i += rowsPerPage) {
    const slice = formattedRows.slice(i, i + rowsPerPage);
    pages.push({
      pageNumber: Math.floor(i / rowsPerPage) + 1,
      sectionTitle: `Dataset Rows ${i + 1}–${i + slice.length}`,
      text: `Columns: ${header.join(", ")}\n${slice.join("\n")}`,
    });
  }
  return pages.length > 0
    ? pages
    : [{ pageNumber: 1, sectionTitle: "Dataset Schema", text: `Columns: ${header.join(", ")}` }];
}

function splitTextIntoPages(text: string, approxCharsPerPage = 1800): ExtractedPage[] {
  // Respect explicit form-feed / page break markers first
  if (text.includes("\f")) {
    return text
      .split("\f")
      .map((p) => cleanWhitespace(p))
      .filter(Boolean)
      .map((pageText, idx) => ({
        pageNumber: idx + 1,
        sectionTitle: detectSectionHeading(pageText, idx + 1),
        text: pageText,
      }));
  }

  // Respect explicit "--- Page N ---" markers
  if (/^---\s*Page\s+\d+/im.test(text)) {
    const rawPages = text.split(/^---\s*Page\s+\d+[^-\n]*---\s*$/im).map((p) => cleanWhitespace(p)).filter(Boolean);
    if (rawPages.length > 0) {
      return rawPages.map((pageText, idx) => ({
        pageNumber: idx + 1,
        sectionTitle: detectSectionHeading(pageText, idx + 1),
        text: pageText,
      }));
    }
  }

  const paragraphs = text.split(/\n\n+/);
  const pages: ExtractedPage[] = [];
  let current = "";
  let pageNum = 1;

  for (const para of paragraphs) {
    if (current.length > 0 && current.length + para.length > approxCharsPerPage) {
      pages.push({
        pageNumber: pageNum,
        sectionTitle: detectSectionHeading(current, pageNum),
        text: cleanWhitespace(current),
      });
      pageNum += 1;
      current = para;
    } else {
      current = current ? `${current}\n\n${para}` : para;
    }
  }
  if (cleanWhitespace(current)) {
    pages.push({
      pageNumber: pageNum,
      sectionTitle: detectSectionHeading(current, pageNum),
      text: cleanWhitespace(current),
    });
  }
  return pages;
}

function detectSectionHeading(pageText: string, pageNumber: number): string {
  const firstLine = pageText.split("\n")[0]?.trim() ?? "";
  const cleaned = firstLine.replace(/^#+\s*/, "").trim();
  if (cleaned.length >= 4 && cleaned.length <= 72) {
    return cleaned;
  }
  return `Section ${pageNumber}`;
}

export function extractDocumentContent(
  buffer: Buffer,
  fileType: "pdf" | "docx" | "txt" | "csv" | "md" | "json"
): ProcessedDocumentOutput {
  let pages: ExtractedPage[] = [];
  if (fileType === "docx") {
    pages = extractDocxPages(buffer);
  } else if (fileType === "pdf") {
    pages = extractPdfPages(buffer);
  } else if (fileType === "csv") {
    pages = extractCsvPages(buffer.toString("utf8"));
  } else if (fileType === "json") {
    const parsed = JSON.parse(buffer.toString("utf8"));
    const pretty = JSON.stringify(parsed, null, 2);
    pages = splitTextIntoPages(pretty, 1800);
  } else {
    const raw = cleanWhitespace(buffer.toString("utf8"));
    if (!raw) throw new Error("Uploaded text file is empty.");
    pages = splitTextIntoPages(raw, 1800);
  }

  const combinedText = pages.map((p) => p.text).join("\n\n");
  const wordCount = combinedText.split(/\s+/).filter(Boolean).length;
  const injection = detectPromptInjection(combinedText);

  return {
    pages,
    combinedText,
    pageCount: pages.length,
    wordCount,
    injectionFlags: injection.matchCount,
  };
}

export function chunkDocumentPages(params: {
  documentId: string;
  documentTitle: string;
  fileName: string;
  department: Department;
  sensitivity: SensitivityLevel;
  pages: ExtractedPage[];
  chunkSize?: number;
  overlap?: number;
}): Array<Omit<DocumentChunk, "embedding" | "embeddingSource">> {
  const chunkSize = Math.max(250, Math.min(2000, params.chunkSize ?? DEFAULT_CHUNK_SIZE));
  const overlap = Math.max(40, Math.min(Math.floor(chunkSize * 0.4), params.overlap ?? DEFAULT_CHUNK_OVERLAP));

  const chunks: Array<Omit<DocumentChunk, "embedding" | "embeddingSource">> = [];
  let globalIndex = 0;

  for (const page of params.pages) {
    const text = page.text;
    if (!text.trim()) continue;

    let cursor = 0;
    while (cursor < text.length) {
      let end = Math.min(text.length, cursor + chunkSize);
      // Try to snap cleanly to a sentence or paragraph boundary
      if (end < text.length) {
        const searchWindow = text.slice(Math.max(cursor + Math.floor(chunkSize * 0.6), cursor), end);
        const lastBreak = Math.max(
          searchWindow.lastIndexOf("\n\n"),
          searchWindow.lastIndexOf(". "),
          searchWindow.lastIndexOf("? "),
          searchWindow.lastIndexOf("! "),
          searchWindow.lastIndexOf("\n")
        );
        if (lastBreak > 0) {
          end = Math.max(cursor + Math.floor(chunkSize * 0.6), cursor) + lastBreak + 1;
        }
      }

      const slice = cleanWhitespace(text.slice(cursor, end));
      if (slice.length >= 25) {
        const injection = detectPromptInjection(slice);
        chunks.push({
          id: `${params.documentId}-ch-${globalIndex}`,
          documentId: params.documentId,
          documentTitle: params.documentTitle,
          fileName: params.fileName,
          department: params.department,
          sensitivity: params.sensitivity,
          pageNumber: page.pageNumber,
          sectionTitle: page.sectionTitle,
          chunkIndex: globalIndex,
          text: slice,
          tokenCount: Math.ceil(slice.split(/\s+/).length * 1.3),
          hasInjectionPattern: injection.flagged,
        });
        globalIndex += 1;
      }

      if (end >= text.length) break;
      cursor = Math.max(end - overlap, cursor + 1);
    }
  }

  return chunks;
}
