// Small helper used by every agent profile. It guarantees the safety rules that
// must hold for ALL agents, whatever an individual profile says:
//   * final-approval / certification / signing are always restricted;
//   * `instructionsFile` defaults to instructions.md next to the profile.
import { FORBIDDEN_FOR_AGENTS } from './capabilities.js';

export function defineAgent(profile) {
  return {
    instructionsFile: 'instructions.md',
    notes: '',
    ...profile,
    allowedTasks: [...new Set(profile.allowedTasks || [])].filter((c) => !FORBIDDEN_FOR_AGENTS.includes(c)),
    restrictedTasks: [...new Set([...(profile.restrictedTasks || []), ...FORBIDDEN_FOR_AGENTS])],
  };
}
