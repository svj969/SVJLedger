import crypto from 'crypto';
import {
  getDb,
  hashOtp,
  hashPassword,
  isValidEmail,
  normalizeEmail,
  OTP_MAX_ATTEMPTS,
  parseBody,
  safeEqualHex,
  setSecurityHeaders,
  verifySignedOtpToken,
} from '../_lib/backend.js';

export default async function handler(req, res) {
  setSecurityHeaders(res);
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const body = parseBody(req);
    const email = normalizeEmail(body.email);
    const otp = String(body.otp ?? '').trim();
    const newPassword = String(body.newPassword ?? '');
    const resetToken = typeof body.resetToken === 'string' ? body.resetToken : '';

    if (!isValidEmail(email)) {
      return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
    }
    if (!/^\d{6}$/.test(otp)) {
      return res.status(400).json({ ok: false, error: 'Enter the 6-digit verification code sent to your email.' });
    }
    if (newPassword.length < 4 || newPassword.length > 128) {
      return res.status(400).json({ ok: false, error: 'New password must be between 4 and 128 characters.' });
    }

    let db = null;
    try {
      db = await getDb();
    } catch {
      db = null;
    }

    if (db) {
      const resets = db.collection('password_resets');
      const record = await resets.findOne({ email });
      if (!record || new Date(record.expiresAt).getTime() <= Date.now()) {
        await resets.deleteOne({ email });
        return res.status(400).json({
          ok: false,
          error: 'Verification code expired or not found. Please request a new code.',
        });
      }

      if (Number(record.attempts || 0) >= OTP_MAX_ATTEMPTS) {
        await resets.deleteOne({ email });
        return res.status(429).json({
          ok: false,
          error: 'Too many invalid attempts. Please request a new code.',
        });
      }

      const attemptedHash = hashOtp(otp, String(record.salt || ''));
      if (!safeEqualHex(attemptedHash, String(record.otpHash || ''))) {
        const nextAttempts = Number(record.attempts || 0) + 1;
        if (nextAttempts >= OTP_MAX_ATTEMPTS) {
          await resets.deleteOne({ email });
          return res.status(429).json({
            ok: false,
            error: 'Too many invalid attempts. Please request a new code.',
          });
        }
        await resets.updateOne({ email }, { $set: { attempts: nextAttempts } });
        return res.status(401).json({
          ok: false,
          error: 'Invalid verification code. Please check your email and try again.',
        });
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

      return res.status(200).json({ ok: true });
    }

    // Stateless Resend-only mode verification
    const check = verifySignedOtpToken(resetToken, email, otp);
    if (!check.ok) {
      return res.status(check.status || 401).json({ ok: false, error: check.error });
    }

    return res.status(200).json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, error: 'Unable to verify reset code right now.' });
  }
}
