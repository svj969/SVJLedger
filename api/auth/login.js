import {
  getDb,
  hashPassword,
  isValidEmail,
  normalizeEmail,
  parseBody,
  safeEqualHex,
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

    if (!isValidEmail(email)) {
      return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
    }
    if (!password) {
      return res.status(400).json({ ok: false, error: 'Please enter your password.' });
    }

    const user = await db.collection('users').findOne({ email });
    if (!user) {
      return res.status(401).json({
        ok: false,
        error: 'No account found for this email. Click "Create account" below to sign up.',
      });
    }

    const attempted = hashPassword(password, String(user.salt || ''));
    if (!safeEqualHex(attempted, String(user.passwordHash || ''))) {
      return res.status(401).json({
        ok: false,
        error: 'Incorrect password. Try again or click "Forgot password?".',
      });
    }

    return res.status(200).json({
      ok: true,
      user: { email: user.email, name: user.name || email.split('@')[0] },
    });
  } catch {
    return res.status(500).json({ ok: false, error: 'Unable to sign in right now. Please try again.' });
  }
}
