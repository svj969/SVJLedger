import crypto from 'crypto';
import { MongoClient } from 'mongodb';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_COOLDOWN_MS = 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;

let cachedClient = null;
let cachedDb = null;

export async function getDb() {
  const uri = (process.env.MONGODB_URI || '').trim();
  if (!uri) return null;

  if (cachedDb && cachedClient) {
    try {
      await cachedDb.command({ ping: 1 });
      return cachedDb;
    } catch {
      try {
        await cachedClient.close();
      } catch {
        // ignore close error
      }
      cachedClient = null;
      cachedDb = null;
    }
  }

  const dbName = (process.env.MONGODB_DB || '').trim() || 'jayam_svj_db';
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000,
    maxPoolSize: 5,
  });
  await client.connect();
  const db = client.db(dbName);
  await db.collection('users').createIndex({ email: 1 }, { unique: true }).catch(() => {});
  await db.collection('password_resets').createIndex({ email: 1 }, { unique: true }).catch(() => {});
  await db
    .collection('password_resets')
    .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
    .catch(() => {});

  cachedClient = client;
  cachedDb = db;
  return db;
}

export function getWorkspaceId() {
  return (process.env.WORKSPACE_ID || '').trim() || 'default';
}

export function parseBody(req) {
  if (!req || req.body == null) return {};
  if (typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return {};
}

export function normalizeEmail(raw) {
  return String(raw ?? '').trim().toLowerCase();
}

export function isValidEmail(email) {
  return email.length > 0 && email.length <= 254 && EMAIL_RE.test(email);
}

export function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

export function hashOtp(otp, salt) {
  return crypto.createHash('sha256').update(`${salt}:${otp}`).digest('hex');
}

export function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getSigningKey() {
  const raw = (process.env.AUTH_SECRET || process.env.RESEND_API_KEY || '').trim();
  if (!raw) return null;
  return crypto.createHash('sha256').update(`hr-ledger-reset-v1:${raw}`).digest();
}

export function createSignedOtpToken(email, otp, now = Date.now()) {
  const key = getSigningKey();
  if (!key) return null;
  const salt = crypto.randomBytes(16).toString('hex');
  const payload = {
    email,
    salt,
    otpHash: hashOtp(otp, salt),
    expiresAt: now + OTP_TTL_MS,
    lastSentAt: now,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', key).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifySignedOtpToken(token, email, otp) {
  const key = getSigningKey();
  if (!key || typeof token !== 'string' || !token.includes('.')) {
    return { ok: false, error: 'Verification code expired or missing. Please request a new code.', status: 400 };
  }
  const [payloadB64, sigB64] = token.split('.');
  if (!payloadB64 || !sigB64) {
    return { ok: false, error: 'Invalid verification session. Please request a new code.', status: 400 };
  }
  const expectedSig = crypto.createHmac('sha256', key).update(payloadB64).digest('base64url');
  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: 'Invalid verification session. Please request a new code.', status: 401 };
  }
  let payload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, error: 'Invalid verification session. Please request a new code.', status: 400 };
  }
  if (payload.email !== email) {
    return { ok: false, error: 'Email does not match the verification code requested.', status: 400 };
  }
  if (Date.now() > Number(payload.expiresAt || 0)) {
    return { ok: false, error: 'Verification code expired. Please request a new code.', status: 400 };
  }
  const attemptedHash = hashOtp(otp, String(payload.salt || ''));
  if (!safeEqualHex(attemptedHash, String(payload.otpHash || ''))) {
    return { ok: false, error: 'Invalid verification code. Please check your email and try again.', status: 401 };
  }
  return { ok: true };
}

export function resolveResendFromEmail() {
  const raw = (process.env.RESEND_FROM_EMAIL || '').trim();
  const looksLikeApiKey = raw.startsWith('re_');
  const hasEmail = /[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+/.test(raw);
  if (!raw || looksLikeApiKey || !hasEmail) {
    return {
      fromEmail: 'HR Ledger <onboarding@resend.dev>',
      usingFallback: true,
      invalidConfiguredValue: Boolean(raw),
    };
  }
  return {
    fromEmail: raw,
    usingFallback: false,
    invalidConfiguredValue: false,
  };
}

export async function sendOtpEmailWithResend(toEmail, otp) {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const { fromEmail } = resolveResendFromEmail();

  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error: 'RESEND_API_KEY is not set in Vercel Environment Variables yet. Add it and redeploy.',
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
      const errBody = await response.json();
      if (typeof errBody?.message === 'string' && errBody.message.trim()) {
        detail = errBody.message.trim();
      }
    } catch {
      // ignore json parse errors
    }
    return { ok: false, status: 502, error: detail };
  }

  return { ok: true, status: 200 };
}

export function setSecurityHeaders(res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}
