import cors from 'cors';
import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import { MongoClient } from 'mongodb';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017';
const DB_NAME = process.env.MONGODB_DB || 'jayam_svj_db';
const WORKSPACE_ID = process.env.WORKSPACE_ID || 'default';

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const app = express();
app.disable('x-powered-by');
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
  })
);
app.use(express.json({ limit: '25mb' }));

let mongoClient = null;
let db = null;
let mongoConnected = false;

function normalizeEmail(raw) {
  return String(raw ?? '').trim().toLowerCase();
}

function isValidEmail(email) {
  return email.length > 0 && email.length <= 254 && EMAIL_RE.test(email);
}

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function hashOtp(otp, salt) {
  return crypto.createHash('sha256').update(`${salt}:${otp}`).digest('hex');
}

function safeEqualHex(a, b) {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function sendOtpEmailWithResend(toEmail, otp) {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromEmail =
    (process.env.RESEND_FROM_EMAIL || '').trim() || 'HR Ledger <onboarding@resend.dev>';

  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error: 'Email service is not configured yet. Add RESEND_API_KEY in server/.env.',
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
      // ignore json parse error
    }
    return { ok: false, status: 502, error: detail };
  }

  return { ok: true, status: 200 };
}

async function connectMongo() {
  try {
    mongoClient = new MongoClient(MONGODB_URI, {
      serverSelectionTimeoutMS: 4000,
    });
    await mongoClient.connect();
    db = mongoClient.db(DB_NAME);
    await db.collection('users').createIndex({ email: 1 }, { unique: true });
    await db.collection('password_resets').createIndex({ email: 1 }, { unique: true });
    await db.collection('password_resets').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    mongoConnected = true;
    console.log(`[MongoDB] Connected to ${MONGODB_URI}/${DB_NAME}`);
  } catch (err) {
    mongoConnected = false;
    console.warn(`[MongoDB] Not reachable yet (${err.message}). Retrying in 10s...`);
    setTimeout(connectMongo, 10000);
  }
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    mongo: mongoConnected,
    db: DB_NAME,
    emailConfigured: Boolean((process.env.RESEND_API_KEY || '').trim()),
  });
});

app.get('/api/store', async (_req, res) => {
  if (!mongoConnected || !db) {
    return res.status(503).json({ ok: false, error: 'MongoDB offline' });
  }
  try {
    const doc = await db.collection('workspaces').findOne({ _id: WORKSPACE_ID });
    return res.json({ ok: true, store: doc ? doc.store : null, updatedAt: doc?.updatedAt ?? null });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.put('/api/store', async (req, res) => {
  if (!mongoConnected || !db) {
    return res.status(503).json({ ok: false, error: 'MongoDB offline' });
  }
  try {
    const { store } = req.body ?? {};
    if (!store || typeof store !== 'object') {
      return res.status(400).json({ ok: false, error: 'Invalid store payload' });
    }
    const updatedAt = new Date().toISOString();
    await db.collection('workspaces').updateOne(
      { _id: WORKSPACE_ID },
      { $set: { store, updatedAt } },
      { upsert: true }
    );
    return res.json({ ok: true, updatedAt });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/auth/register', async (req, res) => {
  if (!mongoConnected || !db) {
    return res.status(503).json({ ok: false, error: 'MongoDB offline' });
  }
  try {
    const email = normalizeEmail(req.body?.email);
    const password = String(req.body?.password || '');
    const name = String(req.body?.name || email.split('@')[0]).trim();
    if (!isValidEmail(email) || password.length < 4 || password.length > 128) {
      return res.status(400).json({ ok: false, error: 'Valid email and password (4-128 chars) required.' });
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(password, salt);
    await db.collection('users').insertOne({
      email,
      name,
      salt,
      passwordHash,
      createdAt: new Date().toISOString(),
    });
    return res.json({ ok: true, user: { email, name } });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ ok: false, error: 'Account with this email already exists.' });
    }
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  if (!mongoConnected || !db) {
    return res.status(503).json({ ok: false, error: 'MongoDB offline' });
  }
  try {
    const email = normalizeEmail(req.body?.email);
    const password = String(req.body?.password || '');
    if (!isValidEmail(email)) {
      return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
    }
    const user = await db.collection('users').findOne({ email });
    if (!user) {
      return res.status(401).json({ ok: false, error: 'Account not found for this email.' });
    }
    const attempted = hashPassword(password, user.salt);
    const valid = safeEqualHex(attempted, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ ok: false, error: 'Incorrect password.' });
    }
    return res.json({ ok: true, user: { email: user.email, name: user.name } });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/auth/forgot-password', async (req, res) => {
  if (!mongoConnected || !db) {
    return res.status(503).json({ ok: false, error: 'MongoDB offline' });
  }
  try {
    const email = normalizeEmail(req.body?.email);
    if (!isValidEmail(email)) {
      return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
    }

    const user = await db.collection('users').findOne({ email }, { projection: { _id: 1 } });
    if (!user) {
      return res.json({
        ok: true,
        message: 'If an account exists for this email, a 6-digit verification code has been sent.',
      });
    }

    const resets = db.collection('password_resets');
    const existing = await resets.findOne({ email });
    const now = Date.now();
    if (existing && now - Number(existing.lastSentAt || 0) < OTP_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_COOLDOWN_MS - (now - Number(existing.lastSentAt))) / 1000);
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
    await resets.updateOne(
      { email },
      {
        $set: {
          email,
          salt,
          otpHash: hashOtp(otp, salt),
          expiresAt: new Date(now + OTP_TTL_MS),
          lastSentAt: now,
          attempts: 0,
        },
      },
      { upsert: true }
    );

    return res.json({
      ok: true,
      message: 'A 6-digit verification code has been sent to your email.',
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/auth/reset-password', async (req, res) => {
  if (!mongoConnected || !db) {
    return res.status(503).json({ ok: false, error: 'MongoDB offline' });
  }
  try {
    const email = normalizeEmail(req.body?.email);
    const otp = String(req.body?.otp ?? '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (!isValidEmail(email)) {
      return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
    }
    if (!/^\d{6}$/.test(otp)) {
      return res.status(400).json({ ok: false, error: 'Enter the 6-digit verification code sent to your email.' });
    }
    if (newPassword.length < 4 || newPassword.length > 128) {
      return res.status(400).json({ ok: false, error: 'New password must be between 4 and 128 characters.' });
    }

    const resets = db.collection('password_resets');
    const record = await resets.findOne({ email });
    if (!record || new Date(record.expiresAt).getTime() <= Date.now()) {
      await resets.deleteOne({ email });
      return res.status(400).json({ ok: false, error: 'Verification code expired or not found. Please request a new code.' });
    }

    if (Number(record.attempts || 0) >= OTP_MAX_ATTEMPTS) {
      await resets.deleteOne({ email });
      return res.status(429).json({ ok: false, error: 'Too many invalid attempts. Please request a new code.' });
    }

    const attemptedHash = hashOtp(otp, record.salt);
    if (!safeEqualHex(attemptedHash, record.otpHash)) {
      const nextAttempts = Number(record.attempts || 0) + 1;
      if (nextAttempts >= OTP_MAX_ATTEMPTS) {
        await resets.deleteOne({ email });
        return res.status(429).json({ ok: false, error: 'Too many invalid attempts. Please request a new code.' });
      }
      await resets.updateOne({ email }, { $set: { attempts: nextAttempts } });
      return res.status(401).json({ ok: false, error: 'Invalid verification code. Please check your email and try again.' });
    }

    await resets.deleteOne({ email });

    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(newPassword, salt);
    const updateRes = await db.collection('users').updateOne(
      { email },
      { $set: { salt, passwordHash, updatedAt: new Date().toISOString() } }
    );
    if (updateRes.matchedCount === 0) {
      return res.status(404).json({ ok: false, error: 'Account not found for this email.' });
    }

    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// Serve built frontend static files from ../dist
const distDir = path.resolve(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[HR Ledger Desktop Server] Running at http://127.0.0.1:${PORT}`);
  connectMongo();
});
