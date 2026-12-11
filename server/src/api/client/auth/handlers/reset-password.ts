import { Request, Response } from "express";
import bcrypt from "bcryptjs";

import prisma from "../../../../utils/prisma";

export const MIN_PASSWORD_LENGTH = 8;
const MAX_ATTEMPTS = 3;
const INVALID_SESSION = "This reset code has expired. Please request a new one.";

/** Checks the emailed reset code and, if it matches, sets the new password. */
export const resetPasswordHandler = async (req: Request, res: Response): Promise<void> => {
  try {
    const { resetSessionToken, code, newPassword } = req.body ?? {};

    if (typeof newPassword !== "string" || newPassword.length < MIN_PASSWORD_LENGTH) {
      res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` });
      return;
    }
    if (typeof resetSessionToken !== "string" || typeof code !== "string") {
      res.status(400).json({ error: "Reset code is required" });
      return;
    }

    const reset = await prisma.passwordReset.findUnique({ where: { token: resetSessionToken } });

    if (!reset) {
      // Unknown email at the previous step: answer like a wrong code.
      res.status(401).json({ error: "Invalid code" });
      return;
    }
    if (reset.used || reset.expiresAt < new Date()) {
      res.status(401).json({ error: INVALID_SESSION });
      return;
    }
    if (reset.attempts >= MAX_ATTEMPTS) {
      res.status(429).json({ error: "Too many attempts. Please request a new code." });
      return;
    }

    if (!(await bcrypt.compare(code, reset.codeHash))) {
      await prisma.passwordReset.update({
        where: { id: reset.id },
        data: { attempts: { increment: 1 } },
      });
      console.log(`[auth:reset-password] INVALID code for user=${reset.userId} attempt=${reset.attempts + 1}/${MAX_ATTEMPTS}`);
      res.status(401).json({ error: "Invalid code" });
      return;
    }

    const password_hash = await bcrypt.hash(newPassword, 10);

    await prisma.$transaction([
      prisma.user.update({ where: { id: reset.userId }, data: { password_hash } }),
      // Retire this code and any other outstanding reset or sign-in codes.
      prisma.passwordReset.updateMany({ where: { userId: reset.userId, used: false }, data: { used: true } }),
      prisma.pendingLogin.updateMany({ where: { userId: reset.userId, used: false }, data: { used: true } }),
    ]);

    console.log(`[auth:reset-password] SUCCESS password reset for user=${reset.userId}`);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};
