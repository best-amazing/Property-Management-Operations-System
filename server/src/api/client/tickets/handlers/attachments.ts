import { Request, Response } from "express";
import multer from "multer";
import path from "path";
import prisma from "../../../../utils/prisma";
import { noteService } from "../../../../services/note.service";
import { noteExtractorService } from "../../../../services/noteExtractor.service";
import { storageService } from "../../../../services/storage.service";

export const uploadNoteMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
}).single("file");

const attachmentSelect = {
  id: true,
  ticket_id: true,
  stage_index: true,
  file_name: true,
  mime_type: true,
  size: true,
  storage_key: true,
  extracted_note_id: true,
  kind: true,
  uploaded_by: true,
  created_at: true,
};

async function loadTicketContext(req: Request, res: Response) {
  const ticketId = req.params.id as string;
  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    include: { pipeline: { select: { stages: true } } },
  });
  if (!ticket) {
    res.status(404).json({ error: "Ticket not found" });
    return null;
  }

  const parsedStage =
    req.body?.stage_index !== undefined && req.body.stage_index !== ""
      ? Number(req.body.stage_index)
      : ticket.stage_index;
  const stageIndex = Number.isFinite(parsedStage) ? parsedStage : ticket.stage_index;
  const stages = (ticket.pipeline?.stages as string[] | undefined) ?? [];
  const stageName = stages[stageIndex] ?? `Stage ${stageIndex + 1}`;
  const author = (req as any).user?.display_name || "Unknown";

  return { ticketId, stageIndex, stageName, author };
}

async function storeAttachment(params: {
  ticketId: string;
  stageIndex: number;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  size: number;
  author: string;
  kind: string;
}) {
  const stored = await storageService.saveFile({
    buffer: params.buffer,
    fileName: params.fileName,
  });

  const attachment = await prisma.ticketAttachment.create({
    data: {
      ticket_id: params.ticketId,
      stage_index: params.stageIndex,
      file_name: params.fileName,
      mime_type: params.mimeType || "application/octet-stream",
      size: params.size,
      storage_key: stored.storageKey,
      data: new Uint8Array(stored.data),
      uploaded_by: params.author,
      kind: params.kind,
    },
    select: attachmentSelect,
  });

  await prisma.ticket.update({
    where: { id: params.ticketId },
    data: { last_updated_at: new Date() },
  });

  return attachment;
}

export const uploadNoteOrAttachmentHandler = async (req: Request, res: Response): Promise<void> => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: "No file uploaded" });
      return;
    }
    const context = await loadTicketContext(req, res);
    if (!context) return;
    const { ticketId, stageIndex, stageName, author } = context;

    const extractedText = await noteExtractorService.extractTextFromFile({
      buffer: file.buffer,
      fileName: file.originalname,
      mimeType: file.mimetype,
    });

    if (extractedText) {
      const noteText = `[Uploaded: ${file.originalname} — ${stageName}]\n\n${extractedText}`;
      const note = await noteService.create({
        ticket_id: ticketId,
        text: noteText,
        author,
      });
      res.status(201).json({ extracted: true, note });
      return;
    }

    const attachment = await storeAttachment({
      ticketId,
      stageIndex,
      fileName: file.originalname,
      mimeType: file.mimetype,
      buffer: file.buffer,
      size: file.size,
      author,
      kind: "note",
    });
    res.status(201).json({ extracted: false, attachment });
  } catch (error: any) {
    res.status(500).json({ error: error.message || "Upload failed" });
  }
};

export const uploadEvidenceHandler = async (req: Request, res: Response): Promise<void> => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: "No file uploaded" });
      return;
    }
    const ext = path.extname(file.originalname || "").toLowerCase();
    const mime = (file.mimetype || "").toLowerCase();
    const isImage = mime.startsWith("image/") || [".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(ext);
    const isPdf = mime === "application/pdf" || ext === ".pdf";
    if (!isImage && !isPdf) {
      res.status(400).json({ error: "Completion evidence must be an image or a PDF" });
      return;
    }

    const context = await loadTicketContext(req, res);
    if (!context) return;
    const { ticketId, stageIndex, author } = context;

    const attachment = await storeAttachment({
      ticketId,
      stageIndex,
      fileName: file.originalname,
      mimeType: file.mimetype,
      buffer: file.buffer,
      size: file.size,
      author,
      kind: "evidence",
    });
    res.status(201).json({ extracted: false, attachment });
  } catch (error: any) {
    res.status(500).json({ error: error.message || "Upload failed" });
  }
};

export const getTicketAttachmentsHandler = async (req: Request, res: Response): Promise<void> => {
  try {
    const ticketId = req.params.id as string;
    const attachments = await prisma.ticketAttachment.findMany({
      where: { ticket_id: ticketId },
      select: attachmentSelect,
      orderBy: { created_at: "desc" },
    });
    res.json(attachments);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getAttachmentFileHandler = async (req: Request, res: Response): Promise<void> => {
  try {
    const attachmentId = req.params.attachmentId as string;
    const attachment = await prisma.ticketAttachment.findUnique({ where: { id: attachmentId } });
    if (!attachment) {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }

    const buffer = await storageService.getFileBuffer(attachment);
    const disposition = req.query.download === "1" ? "attachment" : "inline";
    const safeName = attachment.file_name.replace(/"/g, "");
    res.setHeader("Content-Type", attachment.mime_type || "application/octet-stream");
    res.setHeader("Content-Disposition", `${disposition}; filename="${safeName}"`);
    res.send(buffer);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const deleteAttachmentHandler = async (req: Request, res: Response): Promise<void> => {
  try {
    const attachmentId = req.params.attachmentId as string;
    const attachment = await prisma.ticketAttachment.findUnique({ where: { id: attachmentId } });
    if (!attachment) {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }

    await storageService.deleteFile(attachment);
    await prisma.ticketAttachment.delete({ where: { id: attachmentId } });
    await prisma.ticket.update({
      where: { id: attachment.ticket_id },
      data: { last_updated_at: new Date() },
    });
    res.json({ deleted: true, id: attachmentId });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};
