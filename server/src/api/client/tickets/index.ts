import { Router } from "express";
import { getTicketsHandler } from "./handlers/get-tickets";
import { getTicketHandler } from "./handlers/get-ticket";
import { createTicketHandler } from "./handlers/create-ticket";
import { updateTicketHandler } from "./handlers/update-ticket";
import { updateChecklistHandler } from "./handlers/update-checklist";
import { deleteTicketHandler } from "./handlers/delete-ticket";
import {
  uploadNoteMiddleware,
  uploadNoteOrAttachmentHandler,
  uploadEvidenceHandler,
  getTicketAttachmentsHandler,
  getAttachmentFileHandler,
  deleteAttachmentHandler,
} from "./handlers/attachments";

const router = Router();

router.get("/attachments/:attachmentId", getAttachmentFileHandler);
router.delete("/attachments/:attachmentId", deleteAttachmentHandler);
router.get("/pipeline/:pipelineId", getTicketsHandler);
router.post("/", createTicketHandler);
router.get("/:id", getTicketHandler);
router.get("/:id/attachments", getTicketAttachmentsHandler);
router.post("/:id/notes/upload", uploadNoteMiddleware, uploadNoteOrAttachmentHandler);
router.post("/:id/evidence/upload", uploadNoteMiddleware, uploadEvidenceHandler);
router.patch("/:id/checklist", updateChecklistHandler);
router.patch("/:id", updateTicketHandler);
router.delete("/:id", deleteTicketHandler);

export default router;
