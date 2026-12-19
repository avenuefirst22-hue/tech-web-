// Vercel serverless function (production). Same handler as the dev middleware.
import { handle } from '../server/agentHandler.js';
import { authorize } from '../server/auth.js';

export default async function (req, res) {
  if (req.method !== 'POST') return res.status(405).json({});
  const auth = await authorize(req.headers, process.env);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
  try {
    res.status(200).json(await handle(req.body || {}, process.env));
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
}
