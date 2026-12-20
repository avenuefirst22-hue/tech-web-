// Mounts the agent backend inside `npm run dev` (same code as api/*.js on Vercel).
import { loadEnv } from 'vite';
import { handle, health, errorResponse } from './agentHandler.js';
import { authorize, allowCall } from './auth.js';

const readBody = (req) => new Promise((resolve, reject) => {
  let d = '';
  req.on('data', (c) => { d += c; if (d.length > 8e6) reject(new Error('too large')); });
  req.on('end', () => { try { resolve(JSON.parse(d || '{}')); } catch (e) { reject(e); } });
});

export function agentApi() {
  let env = {};
  return {
    name: 'agent-api',
    configResolved(cfg) { env = loadEnv(cfg.mode, cfg.root, ''); },
    configureServer(server) {
      server.middlewares.use('/api/health', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(health(env, await authorize(req.headers, env))));
      });
      server.middlewares.use('/api/agent', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        if (req.method !== 'POST') { res.statusCode = 405; return res.end('{}'); }
        const auth = await authorize(req.headers, env);
        if (!auth.ok) { res.statusCode = auth.status; return res.end(JSON.stringify({ error: auth.error })); }
        if (!allowCall(env)) { res.statusCode = 429; return res.end(JSON.stringify({ error: 'too many requests, try again later' })); }
        try {
          res.end(JSON.stringify(await handle(await readBody(req), env)));
        } catch (e) {
          const r = errorResponse(e);
          res.statusCode = r.status;
          res.end(JSON.stringify(r.body));
        }
      });
    },
  };
}
