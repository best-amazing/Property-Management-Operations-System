import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { pmosApi } from "../services/pmosApi";

const MIN_PASSWORD_LENGTH = 8;

type Mode = "signin" | "otp" | "forgot" | "reset";

interface PasswordInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  autoFocus?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}

const PasswordInput: React.FC<PasswordInputProps> = ({ id, value, onChange, autoComplete, autoFocus, onKeyDown }) => {
  const [show, setShow] = useState(false);
  return (
    <div style={{ position: "relative" }}>
      <input
        id={id}
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        value={value}
        onChange={e => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        style={{ paddingRight: 40 }}
      />
      <button
        type="button"
        onClick={() => setShow(v => !v)}
        aria-label={show ? "Hide password" : "Show password"}
        title={show ? "Hide password" : "Show password"}
        style={{
          position: "absolute",
          right: 8,
          top: "50%",
          transform: "translateY(-50%)",
          background: "none",
          border: "none",
          padding: 4,
          cursor: "pointer",
          color: "var(--ink-soft, #666)",
          display: "flex",
          alignItems: "center",
        }}
      >
        {show ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
            <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
            <line x1="1" y1="1" x2="23" y2="23" />
            <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
          </svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        )}
      </button>
    </div>
  );
};

export const Login: React.FC = () => {
  const [mode, setMode] = useState<Mode>("signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [loginSessionToken, setLoginSessionToken] = useState("");
  const [resetSessionToken, setResetSessionToken] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const navigate = useNavigate();
  const qc = useQueryClient();

  useEffect(() => {
    if (localStorage.getItem("token")) navigate("/dashboard");
  }, [navigate]);

  const goTo = (next: Mode) => {
    setMode(next);
    setError("");
    setNotice("");
  };

  // ── Sign in ──────────────────────────────────────────────────────────────
  const sendOtp = async () => {
    setError("");
    setNotice("");
    setIsSending(true);
    try {
      const res = await pmosApi.login({ username, password });
      setLoginSessionToken(res.loginSessionToken);
      setCode("");
      setMode("otp");
    } catch (e: any) {
      setError(e.message || "Incorrect username or password.");
    } finally {
      setIsSending(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendOtp();
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsVerifying(true);
    try {
      const { token } = await pmosApi.verifyOtp({ loginSessionToken, code });
      localStorage.setItem("token", token);
      // Clear any queries cached from a previous user/session so the dashboard
      // reloads for the newly logged-in account without a manual refresh.
      qc.clear();
      // Everyone lands on the Property management dashboard after login
      navigate("/dashboard");
    } catch (e: any) {
      setError(e.message || "Invalid code.");
    } finally {
      setIsVerifying(false);
    }
  };

  const resetLogin = () => {
    setLoginSessionToken("");
    setCode("");
    goTo("signin");
  };

  // ── Forgot password ──────────────────────────────────────────────────────
  const sendResetCode = async () => {
    setError("");
    setNotice("");
    if (!username.trim()) {
      setError("Enter your email address.");
      return;
    }
    setIsSending(true);
    try {
      const res = await pmosApi.forgotPassword(username.trim());
      setResetSessionToken(res.resetSessionToken);
      setResetCode("");
      setMode("reset");
    } catch (e: any) {
      setError(e.message || "Could not send a reset code.");
    } finally {
      setIsSending(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendResetCode();
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords don't match.");
      return;
    }
    setIsVerifying(true);
    try {
      await pmosApi.resetPassword({ resetSessionToken, code: resetCode, newPassword });
      setResetSessionToken("");
      setResetCode("");
      setNewPassword("");
      setConfirmPassword("");
      setPassword("");
      setMode("signin");
      setNotice("Password updated. Sign in with your new password.");
    } catch (e: any) {
      setError(e.message || "Could not reset password.");
    } finally {
      setIsVerifying(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, next?: string) => {
    if (e.key === "Enter") {
      if (next) document.getElementById(next)?.focus();
    }
  };

  return (
    <div className="pmos-login-wrap">
      <div className="pmos-login-card">
        <div className="pmos-login-stamp">AB Investment Groups</div>
        <h2>{mode === "forgot" || mode === "reset" ? "Reset password" : "Pipeline Board"}</h2>

        {mode === "signin" && (
          <>
            <p>Sign in to your team's operations board.</p>
            {notice && <div className="pmos-login-notice" role="status">{notice}</div>}
            <form onSubmit={handleLogin}>
              <div className="pmos-field">
                <label htmlFor="pmos-username">Email</label>
                <input
                  id="pmos-username"
                  autoComplete="email"
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  onKeyDown={e => handleKeyDown(e, "pmos-password")}
                />
              </div>
              <div className="pmos-field">
                <div className="pmos-login-label-row">
                  <label htmlFor="pmos-password">Password</label>
                  <button type="button" className="pmos-login-link" onClick={() => goTo("forgot")}>
                    Forgot password?
                  </button>
                </div>
                <PasswordInput
                  id="pmos-password"
                  autoComplete="current-password"
                  value={password}
                  onChange={setPassword}
                  onKeyDown={e => handleKeyDown(e)}
                />
              </div>
              <div className="pmos-login-error">{error}</div>
              <button type="submit" className="pmos-btn primary" style={{ width: "100%" }} disabled={isSending}>
                {isSending ? "Sending code..." : "Sign in"}
              </button>
            </form>
          </>
        )}

        {mode === "otp" && (
          <>
            <p>Enter the 6-digit code sent to <strong>{username}</strong>.</p>
            <form onSubmit={handleVerify}>
              <div className="pmos-field">
                <label htmlFor="pmos-otp">Verification code</label>
                <input
                  id="pmos-otp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  autoFocus
                  value={code}
                  onChange={e => setCode(e.target.value.replace(/\D/g, ""))}
                  onKeyDown={e => handleKeyDown(e)}
                />
              </div>
              <div className="pmos-login-error">{error}</div>
              <button type="submit" className="pmos-btn primary" style={{ width: "100%" }} disabled={isVerifying || code.length !== 6}>
                {isVerifying ? "Verifying..." : "Verify & Sign in"}
              </button>
            </form>
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12 }}>
              <button type="button" className="pmos-btn" onClick={sendOtp} disabled={isSending}>
                {isSending ? "Sending..." : "Resend code"}
              </button>
              <button type="button" className="pmos-btn" onClick={resetLogin}>
                Different account
              </button>
            </div>
          </>
        )}

        {mode === "forgot" && (
          <>
            <p>Enter your email and we'll send you a code to reset your password.</p>
            <form onSubmit={handleForgot}>
              <div className="pmos-field">
                <label htmlFor="pmos-reset-email">Email</label>
                <input
                  id="pmos-reset-email"
                  type="email"
                  autoComplete="email"
                  autoFocus
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                />
              </div>
              <div className="pmos-login-error">{error}</div>
              <button type="submit" className="pmos-btn primary" style={{ width: "100%" }} disabled={isSending || !username.trim()}>
                {isSending ? "Sending code..." : "Send reset code"}
              </button>
            </form>
            <div style={{ marginTop: 14 }}>
              <button type="button" className="pmos-login-link" onClick={() => goTo("signin")}>
                Back to sign in
              </button>
            </div>
          </>
        )}

        {mode === "reset" && (
          <>
            <p>If an account exists for <strong>{username}</strong>, we've emailed it a 6-digit code. Enter it below with your new password.</p>
            <form onSubmit={handleReset}>
              <div className="pmos-field">
                <label htmlFor="pmos-reset-code">Reset code</label>
                <input
                  id="pmos-reset-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  autoFocus
                  value={resetCode}
                  onChange={e => setResetCode(e.target.value.replace(/\D/g, ""))}
                  onKeyDown={e => handleKeyDown(e, "pmos-new-password")}
                />
              </div>
              <div className="pmos-field">
                <label htmlFor="pmos-new-password">New password</label>
                <PasswordInput
                  id="pmos-new-password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={setNewPassword}
                  onKeyDown={e => handleKeyDown(e, "pmos-confirm-password")}
                />
              </div>
              <div className="pmos-field">
                <label htmlFor="pmos-confirm-password">Confirm new password</label>
                <PasswordInput
                  id="pmos-confirm-password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                />
              </div>
              <div className="pmos-login-error">{error}</div>
              <button
                type="submit"
                className="pmos-btn primary"
                style={{ width: "100%" }}
                disabled={isVerifying || resetCode.length !== 6 || !newPassword || !confirmPassword}
              >
                {isVerifying ? "Updating..." : "Update password"}
              </button>
            </form>
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12 }}>
              <button type="button" className="pmos-btn" onClick={sendResetCode} disabled={isSending}>
                {isSending ? "Sending..." : "Resend code"}
              </button>
              <button type="button" className="pmos-btn" onClick={() => goTo("signin")}>
                Back to sign in
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
