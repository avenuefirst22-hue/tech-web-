// ─────────────────────────────────────────────────────────────
// Navigation across rooms. Rooms that touch (see rooms.js) are linked by a
// doorway at the shared boundary; paths are door-to-door so avatars never
// cut through walls. Pure geometry, no business logic.
// ─────────────────────────────────────────────────────────────
import { rooms, WALK_SPEED } from '../config/rooms.js';

const links = {}; // roomId -> [{ to, door:{x,z} }]
for (const a of rooms) links[a.id] = [];
for (const a of rooms) {
  for (const b of rooms) {
    if (a.id >= b.id) continue;
    const dx = Math.abs(a.position.x - b.position.x);
    const dz = Math.abs(a.position.z - b.position.z);
    const horizontal = dz < 0.1 && dx - (a.size.w + b.size.w) / 2 <= 2.6 && dx > 0;
    const vertical = dx < 0.1 && dz - (a.size.d + b.size.d) / 2 <= 2.6 && dz > 0;
    if (!horizontal && !vertical) continue;
    const door = { x: (a.position.x + b.position.x) / 2, z: (a.position.z + b.position.z) / 2 };
    links[a.id].push({ to: b.id, door });
    links[b.id].push({ to: a.id, door });
  }
}

/** Doorways as a list (used by the scene to cut gaps in the walls). */
export const doorways = [];
for (const a of rooms) for (const l of links[a.id]) if (a.id < l.to) doorways.push({ a: a.id, b: l.to, ...l.door });

export function roomAt(p) {
  let best = rooms[0], bd = Infinity;
  for (const r of rooms) {
    const d = Math.max(Math.abs(p.x - r.position.x) - r.size.w / 2, Math.abs(p.z - r.position.z) - r.size.d / 2);
    if (d < bd) { bd = d; best = r; }
  }
  return best.id;
}

/** BFS over the room graph → list of rooms, then door points. */
export function findPath(from, to) {
  const a = roomAt(from), b = roomAt(to);
  if (a === b) return [{ x: to.x, z: to.z }];
  const prev = { [a]: null };
  const queue = [a];
  while (queue.length) {
    const cur = queue.shift();
    if (cur === b) break;
    for (const l of links[cur]) if (!(l.to in prev)) { prev[l.to] = { from: cur, door: l.door }; queue.push(l.to); }
  }
  const pts = [];
  for (let c = b; prev[c]; c = prev[c].from) pts.unshift({ x: prev[c].door.x, z: prev[c].door.z });
  pts.push({ x: to.x, z: to.z });
  return pts;
}

export function pathLength(from, to) {
  const pts = [from, ...findPath(from, to)];
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  return len;
}

/** Simulated ms to walk between two points (at 1× speed). */
export function travelMs(from, to) {
  return Math.round((pathLength(from, to) / WALK_SPEED) * 1000);
}
