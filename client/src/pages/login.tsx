import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { pmosApi } from "../services/pmosApi";

export const Login: React.FC = () => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");
  const [loginSessionToken, setLoginSessionToken] = useState("");
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const navigate = useNavigate();
  const qc = useQueryClient();

  useEffect(() => {
    if (localStorage.getItem("token")) navigate("/dashboard");
  }, [navigate]);

  const sendOtp = async () => {
    setError("");
    setIsSending(true);
    try {
      const res = await pmosApi.login({ username, password });
      setLoginSessionToken(res.loginSessionToken);
      setCode("");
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
    setError("");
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
        <h2>Pipeline Board</h2>

        {!loginSessionToken ? (
          <>
            <p>Sign in to your team's operations board.</p>
            <form onSubmit={handleLogin}>
              <div className="pmos-field">
                <label>Email</label>
                <input
                  id="pmos-username"
                  autoComplete="email"
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  onKeyDown={e => handleKeyDown(e, "pmos-password")}
                />
              </div>
              <div className="pmos-field">
                <label>Password</label>
                <div style={{ position: "relative" }}>
                  <input
                    id="pmos-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    onKeyDown={e => handleKeyDown(e)}
                    style={{ paddingRight: 40 }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(v => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    title={showPassword ? "Hide password" : "Show password"}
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
                    {showPassword ? (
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
              </div>
              <div className="pmos-login-error">{error}</div>
              <button type="submit" className="pmos-btn primary" style={{ width: "100%" }} disabled={isSending}>
                {isSending ? "Sending code..." : "Sign in"}
              </button>
            </form>
          </>
        ) : (
          <>
            <p>Enter the 6-digit code sent to <strong>{username}</strong>.</p>
            <form onSubmit={handleVerify}>
              <div className="pmos-field">
                <label>Verification code</label>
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
      </div>
    </div>
  );
};
