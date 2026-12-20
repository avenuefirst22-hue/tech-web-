// ─────────────────────────────────────────────────────────────
// Agents roster (13). The data now lives with each agent:
//     src/agents/<folder>/agent.js         profile
//     src/agents/<folder>/instructions.md  system instructions
// This file only re-exports the roster so every existing import keeps working.
// See src/agents/index.js for the profile fields and how to add/remove an agent.
// `role: 'orchestrator'` marks the Chief (receives requests, assigns work).
// ─────────────────────────────────────────────────────────────
import { agentProfiles } from '../agents/index.js';

export const agents = agentProfiles;
