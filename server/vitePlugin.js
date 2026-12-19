// Mounts the agent backend inside `npm run dev` (same code as api/*.js on Vercel).
import { loadEnv } from 'vite';
import { handle, health } from './agentHandler.js';

const readBody = (req) => new Promise((resolve, reject) => {
  let d = '';
  req.on('data', (c) => { d += c; if (d.length > 2e6) reject(new Error('too large')); });
  req.on('end', () => { try { resolve(JSON.parse(d || '{}')); } catch (e) { reject(e); } });
});

export function agentApi() {
  let env = {};
  return {
    name: 'agent-api',
    configResolved(cfg) { env = loadEnv(cfg.mode, cfg.root, ''); },
    configureServer(server) {
      server.middlewares.use('/api/health', (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(health(env)));
      });
      server.middlewares.use('/api/agent', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        if (req.method !== 'POST') { res.statusCode = 405; return res.end('{}'); }
        try {
          res.end(JSON.stringify(await handle(await readBody(req), env)));
        } catch (e) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: String(e.message || e) }));
        }
      });
    },
  };
}
