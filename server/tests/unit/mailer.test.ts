import sgMail from "@sendgrid/mail";
import nodemailer from "nodemailer";
import dns from "dns/promises";
import { google } from "googleapis";
import { sendEmail } from "../../src/services/mailer";

jest.mock("@sendgrid/mail", () => ({
  __esModule: true,
  default: { setApiKey: jest.fn(), send: jest.fn() },
}));
jest.mock("nodemailer", () => ({
  __esModule: true,
  default: { createTransport: jest.fn() },
}));
jest.mock("dns/promises", () => ({ resolve4: jest.fn() }));
jest.mock("googleapis", () => ({
  google: {
    auth: { OAuth2: jest.fn() },
    gmail: jest.fn(),
  },
}));

const mockSendGridSend = sgMail.send as jest.Mock;
const mockGmailSend = jest.fn();
const mockSendMail = jest.fn();
const savedEnv = { ...process.env };

describe("Mailer provider fallback", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...savedEnv };
    delete process.env.SENDGRID_API_KEY;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GMAIL_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GMAIL_CLIENT_SECRET;
    delete process.env.GOOGLE_REFRESH_TOKEN;
    delete process.env.GMAIL_REFRESH_TOKEN;
    (google.auth.OAuth2 as unknown as jest.Mock).mockImplementation(() => ({ setCredentials: jest.fn() }));
    (google.gmail as jest.Mock).mockReturnValue({ users: { messages: { send: mockGmailSend } } });
    (nodemailer.createTransport as jest.Mock).mockReturnValue({ sendMail: mockSendMail });
    (dns.resolve4 as jest.Mock).mockResolvedValue(["142.250.1.1"]);
    mockGmailSend.mockResolvedValue(undefined);
    mockSendMail.mockResolvedValue(undefined);
  });

  afterAll(() => {
    process.env = savedEnv;
  });

  it("uses SendGrid when the API key is configured and sending succeeds", async () => {
    process.env.SENDGRID_API_KEY = "sendgrid-key";
    mockSendGridSend.mockResolvedValue(undefined);

    await sendEmail("user@example.com", "Your PMOS verification code", "<p>123456</p>");

    expect(mockSendGridSend).toHaveBeenCalledTimes(1);
    expect(mockGmailSend).not.toHaveBeenCalled();
    expect(mockSendMail).not.toHaveBeenCalled();
  });

  it("falls back to the Gmail API when SendGrid has no credits", async () => {
    process.env.SENDGRID_API_KEY = "sendgrid-key";
    process.env.GMAIL_CLIENT_ID = "client-id";
    process.env.GMAIL_CLIENT_SECRET = "client-secret";
    process.env.GMAIL_REFRESH_TOKEN = "refresh-token";
    mockSendGridSend.mockRejectedValue({
      message: "Unauthorized",
      response: { body: { errors: [{ message: "Maximum credits exceeded" }] } },
    });

    await sendEmail("user@example.com", "Your PMOS verification code", "<p>123456</p>");

    expect(mockGmailSend).toHaveBeenCalledTimes(1);
    expect(mockGmailSend.mock.calls[0][0].requestBody.raw).toBeTruthy();
    expect(mockSendMail).not.toHaveBeenCalled();
  });

  it("falls back to Gmail SMTP when the Gmail API is unavailable", async () => {
    process.env.GMAIL_CLIENT_ID = "client-id";
    process.env.GMAIL_CLIENT_SECRET = "client-secret";
    process.env.GMAIL_REFRESH_TOKEN = "refresh-token";
    process.env.GMAIL_USER = "sender@gmail.com";
    process.env.GMAIL_APP_PASSWORD = "app-password";
    mockGmailSend.mockRejectedValue(new Error("Gmail API unavailable"));

    await sendEmail("user@example.com", "Your PMOS verification code", "<p>123456</p>");

    expect(mockSendMail).toHaveBeenCalledTimes(1);
    expect(mockSendMail.mock.calls[0][0]).toEqual(
      expect.objectContaining({ to: "user@example.com", subject: "Your PMOS verification code" })
    );
  });

  it("throws an aggregated error when every provider fails", async () => {
    process.env.GMAIL_USER = "sender@gmail.com";
    process.env.GMAIL_APP_PASSWORD = "app-password";
    mockGmailSend.mockRejectedValue(new Error("Gmail API unavailable"));
    mockSendMail.mockRejectedValue(new Error("SMTP unavailable"));

    await expect(sendEmail("user@example.com", "code", "<p>123456</p>")).rejects.toThrow(
      /Gmail API: Gmail API unavailable.*Gmail SMTP: SMTP unavailable/
    );
  });
});
