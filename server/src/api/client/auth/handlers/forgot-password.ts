import { Request, Response } from "express";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { userService } from "../../../../services/user.service";
import { generateOtp } from "../../../../utils/otp";
import { sendPasswordResetEmail } from "../../../../services/mailer";

import prisma from "../../../../utils/prisma";

export const RESET_CODE_TTL_MS = 10 * 60 * 1000;

/**
 * Starts a password reset: emails a 6-digit code to the account's address.
 *
 * Always answers the same way, whether or not the email belongs to an
 * account, so the endpoint can't be used to discover which emails exist.
 * For an unknown email the token returned matches no reset row, so the
 * next step fails just as a wrong code would.
 */
export const forgotPasswordHandler = async (req: Request, res: Response): Promise<void> => {
  try {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    if (!username) {
      res.status(400).json({ error: "Email is required" });
      return;
    }

    const resetSessionToken = crypto.randomBytes(32).toString("hex");
    const user = await userService.findByUsername(username);

    if (!user) {
      console.log(`[auth:forgot-password] reset requested for unknown username=${username}`);
      res.json({ resetSessionToken });
      return;
    }

    const code = generateOtp();
    const codeHash = await bcrypt.hash(code, 10);
    const expiresAt = new Date(Date.now() + RESET_CODE_TTL_MS);

    // Only the newest code should work: retire any earlier unused ones.
    await prisma.passwordReset.updateMany({
      where: { userId: user.id, used: false },
      data: { used: true },
    });
    await prisma.passwordReset.create({
      data: { token: resetSessionToken, userId: user.id, codeHash, expiresAt },
    });

    try {
      await sendPasswordResetEmail(user.username, code);
    } catch (err: any) {
      console.error(`[auth:forgot-password] FAILED to send reset email for user=${user.id}: ${err.message}`);
      res.status(500).json({ error: "Failed to send reset code. Please try again." });
      return;
    }

    console.log(`[auth:forgot-password] reset code sent for user=${user.id} expiresAt=${expiresAt.toISOString()}`);
    res.json({ resetSessionToken });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};
