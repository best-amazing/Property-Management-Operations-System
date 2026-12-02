import path from "path";
import mammoth from "mammoth";

const TEXT_EXTENSIONS = new Set([".txt", ".md", ".csv", ".log", ".json"]);

async function extractPdfText(buffer: Buffer): Promise<string | null> {
  // Support both pdf-parse v1 (default function) and v2 (PDFParse class).
  const mod = require("pdf-parse");
  if (typeof mod === "function") {
    const parsed = await mod(buffer);
    const text = (parsed?.text || "").trim();
    return text.length > 0 ? text : null;
  }
  if (typeof mod?.PDFParse === "function") {
    const parser = new mod.PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      const text = (result?.text || "").trim();
      return text.length > 0 ? text : null;
    } finally {
      await parser.destroy?.().catch(() => {});
    }
  }
  return null;
}

export const noteExtractorService = {
  async extractTextFromFile(params: {
    buffer: Buffer;
    fileName: string;
    mimeType: string;
  }): Promise<string | null> {
    const ext = path.extname(params.fileName || "").toLowerCase();
    const mime = (params.mimeType || "").toLowerCase();

    try {
      if (TEXT_EXTENSIONS.has(ext) || mime.startsWith("text/")) {
        const text = params.buffer.toString("utf8").trim();
        return text.length > 0 ? text : null;
      }

      if (
        ext === ".docx" ||
        mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      ) {
        const result = await mammoth.extractRawText({ buffer: params.buffer });
        const text = (result.value || "").trim();
        return text.length > 0 ? text : null;
      }

      if (ext === ".pdf" || mime === "application/pdf") {
        return await extractPdfText(params.buffer);
      }
    } catch (err: any) {
      console.warn(`[noteExtractor] Failed to extract text from ${params.fileName}: ${err.message}`);
      return null;
    }

    return null;
  },
};

