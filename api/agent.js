// Vercel serverless function (production). Same handler as the dev middleware.
import { handle, errorResponse } from '../server/agentHandler.js';
import { authorize, allowCall } from '../server/auth.js';

export default async function (req, res) {
  if (req.method !== 'POST') return res.status(405).json({});
  const auth = await authorize(req.headers, process.env);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
  if (!allowCall(process.env)) return res.status(429).json({ error: 'too many requests, try again later' });
  try {
    res.status(200).json(await handle(req.body || {}, process.env));
  } catch (e) {
    const r = errorResponse(e);
    res.status(r.status).json(r.body);
  }
}
