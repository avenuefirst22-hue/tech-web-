import { health } from '../server/agentHandler.js';
import { authorize } from '../server/auth.js';

export default async function (req, res) {
  res.status(200).json(health(process.env, await authorize(req.headers, process.env)));
}
