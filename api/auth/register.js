import crypto from 'crypto';
import {
  getDb,
  hashPassword,
  isValidEmail,
  normalizeEmail,
  parseBody,
  setSecurityHeaders,
} from '../_lib/backend.js';

export default async function handler(req, res) {
  setSecurityHeaders(res);
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const db = await getDb();
    if (!db) {
      return res.status(503).json({ ok: false, error: 'Database not configured', localFallback: true });
    }

    const body = parseBody(req);
    const email = normalizeEmail(body.email);
    const password = String(body.password || '');
    const name = String(body.name || email.split('@')[0] || 'User').trim().slice(0, 80);

    if (!isValidEmail(email) || password.length < 4 || password.length > 128) {
      return res.status(400).json({
        ok: false,
        error: 'Enter a valid email and password (4 to 128 characters).',
      });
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

    return res.status(200).json({ ok: true, user: { email, name } });
  } catch (err) {
    if (err && err.code === 11000) {
      return res.status(409).json({
        ok: false,
        error: 'An account with this email already exists. Please sign in.',
      });
    }
    return res.status(500).json({ ok: false, error: 'Unable to create account right now.' });
  }
}
