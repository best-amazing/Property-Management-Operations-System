import { Router } from "express";
import { loginHandler } from "./handlers/login";
import { verifyOtpHandler } from "./handlers/verify-otp";
import { forgotPasswordHandler } from "./handlers/forgot-password";
import { resetPasswordHandler } from "./handlers/reset-password";
import {
  otpSendLimiter,
  otpVerifyLimiter,
  passwordResetSendLimiter,
  passwordResetVerifyLimiter,
} from "../../../middlewares/rateLimiter";

const router = Router();

router.post("/login", otpSendLimiter, loginHandler);
router.post("/login/verify-otp", otpVerifyLimiter, verifyOtpHandler);
router.post("/forgot-password", passwordResetSendLimiter, forgotPasswordHandler);
router.post("/reset-password", passwordResetVerifyLimiter, resetPasswordHandler);

export default router;
