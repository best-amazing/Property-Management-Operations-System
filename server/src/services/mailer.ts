// services/mailer.ts
import sgMail from "@sendgrid/mail";
import nodemailer from "nodemailer";
import SMTPTransport from "nodemailer/lib/smtp-transport";
import dns from "dns/promises";
import { google } from "googleapis";

function errorMessage(err: any): string {
  return err?.response?.body?.errors?.[0]?.message || err?.message || String(err);
}

function gmailSenderEmail(): string {
  return process.env.GMAIL_USER || process.env.GOOGLE_EMAIL || "bestusawatches@gmail.com";
}

async function sendViaSendGrid(toEmail: string, subject: string, htmlBody: string) {
  const from = process.env.GOOGLE_EMAIL || gmailSenderEmail();
  console.log(`[mailer] Sending email via SendGrid to=${toEmail} subject="${subject}" from=${from}`);
  sgMail.setApiKey(process.env.SENDGRID_API_KEY || "");
  await sgMail.send({
    to: toEmail,
    from: { email: from, name: "PMOS" },
    subject,
    html: htmlBody,
  });
}

async function sendViaGmailApi(toEmail: string, subject: string, htmlBody: string) {
  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.GMAIL_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || process.env.GMAIL_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN || process.env.GMAIL_REFRESH_TOKEN;
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Missing Gmail OAuth credentials");
  }

  const auth = new google.auth.OAuth2(clientId, clientSecret);
  auth.setCredentials({ refresh_token: refreshToken });
  const gmail = google.gmail({ version: "v1", auth });

  const encodedSubject = `=?UTF-8?B?${Buffer.from(subject).toString("base64")}?=`;
  const message = [
    `From: "PMOS" <${gmailSenderEmail()}>`,
    `To: ${toEmail}`,
    `Subject: ${encodedSubject}`,
    "MIME-Version: 1.0",
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(htmlBody).toString("base64"),
  ].join("\r\n");

  await gmail.users.messages.send({
    userId: "me",
    requestBody: {
      raw: Buffer.from(message).toString("base64url"),
    },
  });
}

async function resolveIPv4(hostname: string): Promise<string> {
  try {
    const addresses = await dns.resolve4(hostname);
    if (!addresses.length) throw new Error(`No A records for ${hostname}`);
    return addresses[0];
  } catch (err: any) {
    console.warn(`[mailer] dns.resolve4(${hostname}) failed, falling back to hostname: ${err.message}`);
    return hostname;
  }
}

async function sendViaGmailSmtp(toEmail: string, subject: string, htmlBody: string) {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass) {
    throw new Error("Missing GMAIL_USER or GMAIL_APP_PASSWORD");
  }

  const smtpHost = "smtp.gmail.com";
  const smtpIp = await resolveIPv4(smtpHost);
  const transporter = nodemailer.createTransport({
    host: smtpIp,
    port: 465,
    secure: true,
    name: smtpHost,
    tls: { servername: smtpHost },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 30000,
    auth: { user, pass },
  } as SMTPTransport.Options);

  await transporter.sendMail({
    from: `"PMOS" <${gmailSenderEmail()}>`,
    to: toEmail,
    subject,
    html: htmlBody,
  });
}

export async function sendEmail(toEmail: string, subject: string, htmlBody: string) {
  const failures: string[] = [];

  if (process.env.SENDGRID_API_KEY) {
    try {
      await sendViaSendGrid(toEmail, subject, htmlBody);
      console.log(`[mailer] Email sent OK to=${toEmail} subject="${subject}" (via SendGrid)`);
      return;
    } catch (err: any) {
      console.error(`[mailer] SendGrid FAILED to=${toEmail} subject="${subject}": ${err.message}`);
      if (err.response) console.error(err.response.body);
      failures.push(`SendGrid: ${errorMessage(err)}`);
    }
  }

  try {
    await sendViaGmailApi(toEmail, subject, htmlBody);
    console.log(`[mailer] Email sent OK to=${toEmail} subject="${subject}" (via Gmail API)`);
    return;
  } catch (err: any) {
    console.error(`[mailer] Gmail API FAILED to=${toEmail} subject="${subject}": ${err.message}`);
    failures.push(`Gmail API: ${errorMessage(err)}`);
  }

  try {
    await sendViaGmailSmtp(toEmail, subject, htmlBody);
    console.log(`[mailer] Email sent OK to=${toEmail} subject="${subject}" (via Gmail SMTP)`);
    return;
  } catch (err: any) {
    console.error(`[mailer] Gmail SMTP FAILED to=${toEmail} subject="${subject}": ${err.message}`);
    failures.push(`Gmail SMTP: ${errorMessage(err)}`);
  }

  throw new Error(`All email providers failed: ${failures.join(" | ")}`);
}

export async function sendOtpEmail(toEmail: string, code: string) {
  const subject = "Your PMOS verification code";
  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto;">
      <h2>Verification Code</h2>
      <p>Your one-time verification code is:</p>
      <p style="font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #2563eb;">${code}</p>
      <p>This code expires in 5 minutes. If you did not request this, please ignore this email.</p>
    </div>
  `;
  await sendEmail(toEmail, subject, htmlBody);
}

export async function sendPasswordResetEmail(toEmail: string, code: string) {
  const subject = "Reset your PMOS password";
  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto;">
      <h2>Password Reset</h2>
      <p>Use this code to reset your password:</p>
      <p style="font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #2563eb;">${code}</p>
      <p>This code expires in 10 minutes. If you did not ask to reset your password, you can ignore this email; your password will not change.</p>
    </div>
  `;
  await sendEmail(toEmail, subject, htmlBody);
}
