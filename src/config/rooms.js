// ─────────────────────────────────────────────────────────────
// Rooms. Positions are world units on the XZ plane (x → east, z → south).
// Rooms that sit side by side (gap ≤ 2.5 units) are automatically joined by
// a doorway at the shared boundary — avatars path through those doors.
//   position: centre of the room   size: { w: width(x), d: depth(z) }
//   kind: 'office' | 'boardroom' | 'command'  (drives furniture in the scene)
// ─────────────────────────────────────────────────────────────

export const rooms = [
  // Row 0 (north)
  { id: 'architecture', name: 'الاستوديو المعماري', kind: 'office', position: { x: -14, z: -11 }, size: { w: 12, d: 9 }, color: '#d9c9a8' },
  { id: 'structural',   name: 'قسم الإنشاءات',       kind: 'office', position: { x: 0,   z: -11 }, size: { w: 12, d: 9 }, color: '#c7d3de' },
  { id: 'mep',          name: 'الميكانيكا والكهرباء', kind: 'office', position: { x: 14,  z: -11 }, size: { w: 12, d: 9 }, color: '#bfd8d2' },
  // Row 1
  { id: 'documents',    name: 'مركز الوثائق',        kind: 'office', position: { x: -14, z: 0 },   size: { w: 12, d: 9 }, color: '#e2d6bd' },
  { id: 'command',      name: 'غرفة العمليات',       kind: 'command', position: { x: 0,   z: 0 },   size: { w: 12, d: 9 }, color: '#aebdd0' },
  { id: 'commercial',   name: 'الكميات والتكاليف',   kind: 'office', position: { x: 14,  z: 0 },   size: { w: 12, d: 9 }, color: '#d8cfb6' },
  // Row 2 (south)
  { id: 'governance',   name: 'الحوكمة والجودة',     kind: 'office', position: { x: -14, z: 11 },  size: { w: 12, d: 9 }, color: '#cfd6c4' },
  { id: 'boardroom',    name: 'قاعة الاجتماعات',     kind: 'boardroom', position: { x: 0,   z: 11 },  size: { w: 12, d: 9 }, color: '#d6c2a0' },
  { id: 'contracts',    name: 'العقود والمشتريات',   kind: 'office', position: { x: 14,  z: 11 },  size: { w: 12, d: 9 }, color: '#d3cbbd' },
];

// Avatar walking speed in world units per (simulated) second.
// Shared by the scene (movement) and the engine (travel-time estimates).
export const WALK_SPEED = 11;
