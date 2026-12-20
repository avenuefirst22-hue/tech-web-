// ─────────────────────────────────────────────────────────────
// The roster. One folder per agent under src/agents/:
//     <folder>/agent.js         the profile (all fields below)
//     <folder>/instructions.md  the agent's own system instructions (Arabic)
// plus _shared/rules.md, prepended to every agent's instructions by the server.
//
// To add or remove an agent (needs the supervisor's approval): create/delete the
// folder, add/remove the import below, then update services.js / workflow.js if
// the agent takes part in a service. NO engine, UI or scene code changes.
//
// Profile fields:
//   id, folder, name, title, short, role ('orchestrator'|'specialist'),
//   discipline, color, room, provider ('openai'|'anthropic'), tier ('strong'|'fast'), model?,
//   responsibilities, instructionsFile (→ systemInstructions, loaded server-side),
//   allowedTasks, restrictedTasks, requiredInputs, expectedOutputs,
//   knowledgeSources (ids from config/knowledge.js), availableTools (ids from tools.js),
//   reviewChecklist, escalationRules [{ when, to, action }], notes, futureSplit?
// ─────────────────────────────────────────────────────────────
import chief from './chief/agent.js';
import doccontrol from './document-control/agent.js';
import governance from './governance/agent.js';
import arch from './architectural/agent.js';
import struct from './structural/agent.js';
import mep from './mep/agent.js';
import bim from './bim/agent.js';
import qs from './quantity-surveyor/agent.js';
import cost from './cost-control/agent.js';
import planning from './planning/agent.js';
import contracts from './contracts/agent.js';
import procurement from './procurement/agent.js';
import qaqc from './qaqc/agent.js';

// Order = order shown in the UI and used for desk layout.
export const agentProfiles = [chief, doccontrol, governance, arch, struct, mep, bim, qs, cost, planning, contracts, procurement, qaqc];
