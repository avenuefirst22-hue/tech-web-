// ─────────────────────────────────────────────────────────────
// Derived layout: where each agent's desk/chair sits and where visitors
// stand inside each room. Pure functions of the config — no state.
// Shared by the engine (travel-time estimates) and the 3D scene.
// ─────────────────────────────────────────────────────────────
import { rooms } from '../config/rooms.js';
import { agents } from '../config/agents.js';

export const roomById = Object.fromEntries(rooms.map((r) => [r.id, r]));
export const agentById = Object.fromEntries(agents.map((a) => [a.id, a]));

/**
 * Desks sit along the north wall (south wall in the command room, where the
 * wall screen occupies the north). Each desk has a chair position (where the
 * avatar stands) and a `facing` vector (the direction the avatar looks).
 */
export function buildDesks() {
  const desks = {};
  for (const room of rooms) {
    const here = agents.filter((a) => a.room === room.id);
    const n = here.length;
    const spacing = Math.min(3.8, (room.size.w - 3) / Math.max(n, 1));
    const south = room.kind === 'command';
    here.forEach((agent, i) => {
      const x = room.position.x + (i - (n - 1) / 2) * spacing;
      const deskZ = south ? room.position.z + room.size.d / 2 - 1.2 : room.position.z - room.size.d / 2 + 1.2;
      const chairZ = south ? deskZ - 1.5 : deskZ + 1.5;
      desks[agent.id] = {
        desk: { x, z: deskZ },
        chair: { x, z: chairZ },
        facing: { x: 0, z: south ? 1 : -1 },
        roomId: room.id,
      };
    });
  }
  return desks;
}

export const desks = buildDesks();

/**
 * Resolve an agent "location" to a world point + facing.
 *   { type:'desk' }                  → the agent's own chair
 *   { type:'room', roomId, slot }    → a visitor spot in that room
 *   { type:'agent', agentId }        → standing beside another agent's desk
 */
export function locationPoint(agentId, loc) {
  if (loc.type === 'room') {
    const spots = roomSpots(loc.roomId);
    const s = spots[(loc.slot || 0) % spots.length];
    return { x: s.x, z: s.z, facing: s.facing };
  }
  if (loc.type === 'agent' && desks[loc.agentId]) {
    const d = desks[loc.agentId];
    return { x: d.chair.x + 1.5, z: d.chair.z + (d.facing.z < 0 ? 0.2 : -0.2), facing: { x: -1, z: 0 } };
  }
  const d = desks[agentId];
  return { x: d.chair.x, z: d.chair.z, facing: d.facing };
}

/** Standing spots for visitors in a room (offsets from room centre). */
export function roomSpots(roomId) {
  const r = roomById[roomId];
  const { x, z } = r.position;
  const offsets =
    r.kind === 'boardroom'
      ? [[-2.4, -3.7], [0, -3.7], [2.4, -3.7], [-2.4, -0.5], [2.4, -0.5], [-4.6, -2.2], [4.6, -2.2], [0, 2.4], [-2.4, 2.4], [2.4, 2.4], [-4.6, 2.4], [4.6, 2.4], [-4.6, 0.6]]
      : [[-2.4, 1.7], [2.4, 1.7], [-2.4, 3.1], [2.4, 3.1], [-4.4, 1.7], [4.4, 1.7], [-4.4, 3.1], [4.4, 3.1]];
  return offsets.map(([dx, dz]) => ({ x: x + dx, z: z + dz, facing: { x: 0, z: -1 } }));
}
