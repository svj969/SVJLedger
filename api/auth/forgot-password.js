import crypto from 'crypto';
import {
  createSignedOtpToken,
  getDb,
  hashOtp,
  isValidEmail,
  normalizeEmail,
  OTP_COOLDOWN_MS,
  OTP_TTL_MS,
  parseBody,
  sendOtpEmailWithResend,
  setSecurityHeaders,
} from '../_lib/backend.js';

export default async function handler(req, res) {
  setSecurityHeaders(res);
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const body = parseBody(req);
    const email = normalizeEmail(body.email);
    if (!isValidEmail(email)) {
      return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
    }

    let db = null;
    try {
      db = await getDb();
    } catch {
      db = null;
    }

    if (db) {
      const user = await db.collection('users').findOne({ email }, { projection: { _id: 1 } });
      if (!user) {
        return res.status(200).json({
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

      return res.status(200).json({
        ok: true,
        message: 'A 6-digit verification code has been sent to your email.',
      });
    }

    // Stateless Resend-only mode (when MONGODB_URI is not configured on Vercel)
    const now = Date.now();
    const otp = String(crypto.randomInt(100000, 1000000));
    const sendResult = await sendOtpEmailWithResend(email, otp);
    if (!sendResult.ok) {
      return res.status(sendResult.status).json({ ok: false, error: sendResult.error });
    }

    const resetToken = createSignedOtpToken(email, otp, now);
    return res.status(200).json({
      ok: true,
      resetToken,
      message: 'A 6-digit verification code has been sent to your email.',
    });
  } catch {
    return res.status(500).json({ ok: false, error: 'Unable to send reset code right now.' });
  }
}
