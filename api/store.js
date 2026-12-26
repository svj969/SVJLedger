import { getDb, getWorkspaceId, parseBody, setSecurityHeaders } from './_lib/backend.js';

export default async function handler(req, res) {
  setSecurityHeaders(res);

  let db = null;
  try {
    db = await getDb();
  } catch {
    db = null;
  }

  if (!db) {
    return res.status(503).json({ ok: false, error: 'MongoDB offline' });
  }

  const workspaceId = getWorkspaceId();

  if (req.method === 'GET') {
    try {
      const doc = await db.collection('workspaces').findOne({ _id: workspaceId });
      return res.status(200).json({
        ok: true,
        store: doc ? doc.store : null,
        updatedAt: doc?.updatedAt ?? null,
      });
    } catch {
      return res.status(500).json({ ok: false, error: 'Unable to load workspace store.' });
    }
  }

  if (req.method === 'PUT') {
    try {
      const body = parseBody(req);
      const { store } = body;
      if (!store || typeof store !== 'object') {
        return res.status(400).json({ ok: false, error: 'Invalid store payload' });
      }
      const updatedAt = new Date().toISOString();
      await db.collection('workspaces').updateOne(
        { _id: workspaceId },
        { $set: { store, updatedAt } },
        { upsert: true }
      );
      return res.status(200).json({ ok: true, updatedAt });
    } catch {
      return res.status(500).json({ ok: false, error: 'Unable to save workspace store.' });
    }
  }

  return res.status(405).json({ ok: false, error: 'Method not allowed' });
}
