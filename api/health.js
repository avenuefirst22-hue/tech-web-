import { health } from '../server/agentHandler.js';

export default function (req, res) { res.status(200).json(health(process.env)); }
