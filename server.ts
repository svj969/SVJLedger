import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_COOLDOWN_MS = 60 * 1000; // 60 seconds
const OTP_MAX_ATTEMPTS = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface OtpRecord {
  salt: string;
  otpHash: string;
  expiresAt: number;
  lastSentAt: number;
  attempts: number;
}

const otpStore = new Map<string, OtpRecord>();

function normalizeEmail(raw: unknown): string {
  return String(raw ?? '').trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
  return email.length > 0 && email.length <= 254 && EMAIL_RE.test(email);
}

function hashOtp(otp: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${otp}`).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function pruneExpiredOtps() {
  const now = Date.now();
  for (const [email, rec] of otpStore.entries()) {
    if (rec.expiresAt <= now) {
      otpStore.delete(email);
    }
  }
}

function resolveResendFromEmail(): string {
  const raw = (process.env.RESEND_FROM_EMAIL || '').trim();
  if (!raw || raw.startsWith('re_') || !/[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+/.test(raw)) {
    return 'HR Ledger <onboarding@resend.dev>';
  }
  return raw;
}

async function sendOtpEmailWithResend(toEmail: string, otp: string): Promise<{ ok: boolean; status: number; error?: string }> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromEmail = resolveResendFromEmail();

  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error: 'Email service is not configured yet. Add RESEND_API_KEY in Settings -> Secrets or server .env.',
    };
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [toEmail],
      subject: 'HR Ledger — Password Reset Code',
      text: `Your HR Ledger password reset code is ${otp}. This code expires in 10 minutes. If you did not request this, you can safely ignore this email.`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 28px; color: #0f1e36; background: #f8fbfe; border: 1px solid #e2e8f0; border-radius: 16px;">
          <h2 style="margin: 0 0 8px; font-size: 20px; font-weight: 700;">HR Ledger Password Reset</h2>
          <p style="margin: 0 0 20px; font-size: 14px; color: #475569; line-height: 1.5;">
            Use the 6-digit verification code below to reset your password. It expires in <strong>10 minutes</strong>.
          </p>
          <div style="background: #ffffff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 18px; text-align: center; font-size: 28px; font-weight: 700; letter-spacing: 6px; color: #0f1e36;">
            ${otp}
          </div>
          <p style="margin: 20px 0 0; font-size: 12px; color: #64748b;">
            If you did not request a password reset, you can safely ignore this email.
          </p>
        </div>
      `,
    }),
  });

  if (!response.ok) {
    let detail = 'Unable to send verification email via Resend.';
    try {
      const errBody = (await response.json()) as { message?: string };
      if (typeof errBody?.message === 'string' && errBody.message.trim()) {
        detail = errBody.message.trim();
      }
    } catch {
      // ignore json parse error
    }
    return { ok: false, status: 502, error: detail };
  }

  return { ok: true, status: 200 };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      mongo: false,
      emailConfigured: Boolean((process.env.RESEND_API_KEY || '').trim()),
    });
  });

  app.post('/api/auth/forgot-password', async (req: Request, res: Response) => {
    pruneExpiredOtps();
    const email = normalizeEmail(req.body?.email);
    if (!isValidEmail(email)) {
      return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
    }

    const existing = otpStore.get(email);
    const now = Date.now();
    if (existing && now - existing.lastSentAt < OTP_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000);
      return res.status(429).json({
        ok: false,
        error: `Please wait ${waitSec} seconds before requesting another code.`,
      });
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const sendResult = await sendOtpEmailWithResend(email, otp);
    if (!sendResult.ok) {
      return res.status(sendResult.status).json({ ok: false, error: sendResult.error });
    }

    const salt = crypto.randomBytes(16).toString('hex');
    otpStore.set(email, {
      salt,
      otpHash: hashOtp(otp, salt),
      expiresAt: now + OTP_TTL_MS,
      lastSentAt: now,
      attempts: 0,
    });

    return res.json({
      ok: true,
      message: 'A 6-digit verification code has been sent to your email.',
    });
  });

  app.post('/api/auth/reset-password', (req: Request, res: Response) => {
    pruneExpiredOtps();
    const email = normalizeEmail(req.body?.email);
    const otp = String(req.body?.otp ?? '').trim();
    const newPassword = String(req.body?.newPassword ?? '');

    if (!isValidEmail(email)) {
      return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
    }
    if (!/^\d{6}$/.test(otp)) {
      return res.status(400).json({ ok: false, error: 'Enter the 6-digit verification code sent to your email.' });
    }
    if (newPassword.length < 4 || newPassword.length > 128) {
      return res.status(400).json({ ok: false, error: 'New password must be between 4 and 128 characters.' });
    }

    const record = otpStore.get(email);
    if (!record || record.expiresAt <= Date.now()) {
      otpStore.delete(email);
      return res.status(400).json({ ok: false, error: 'Verification code expired or not found. Please request a new code.' });
    }

    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      otpStore.delete(email);
      return res.status(429).json({ ok: false, error: 'Too many invalid attempts. Please request a new code.' });
    }

    const attemptedHash = hashOtp(otp, record.salt);
    if (!safeEqualHex(attemptedHash, record.otpHash)) {
      record.attempts += 1;
      if (record.attempts >= OTP_MAX_ATTEMPTS) {
        otpStore.delete(email);
        return res.status(429).json({ ok: false, error: 'Too many invalid attempts. Please request a new code.' });
      }
      return res.status(401).json({ ok: false, error: 'Invalid verification code. Please check your email and try again.' });
    }

    otpStore.delete(email);
    return res.json({ ok: true });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (isProd && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[HR Ledger] Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[HR Ledger] Failed to start server:', err);
  process.exit(1);
});
