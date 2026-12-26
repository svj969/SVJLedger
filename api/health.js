import { getDb, resolveResendFromEmail, setSecurityHeaders } from './_lib/backend.js';

export default async function handler(req, res) {
  setSecurityHeaders(res);
  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const mongoConfigured = Boolean((process.env.MONGODB_URI || '').trim());
  let mongo = false;
  if (mongoConfigured) {
    try {
      const db = await getDb();
      mongo = Boolean(db);
    } catch {
      mongo = false;
    }
  }

  const fromMeta = resolveResendFromEmail();

  return res.status(200).json({
    ok: true,
    mongo,
    mongoConfigured,
    emailConfigured: Boolean((process.env.RESEND_API_KEY || '').trim()),
    fromEmailValid: !fromMeta.invalidConfiguredValue,
  });
}
