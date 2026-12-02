import { Request, Response } from "express";

import prisma from "../../../../utils/prisma";

export const updateNoteHandler = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const { text } = req.body;
    const note = await prisma.note.update({
      where: { id },
      data: { text },
    });
    await prisma.ticket.update({
      where: { id: note.ticket_id },
      data: { last_updated_at: new Date() },
    });
    res.json(note);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};
