// ─────────────────────────────────────────────────────────────
// OfficeScene — the 3D office. READ-ONLY view of engine state:
//   rooms/agents/layout come from config; agent status/location/bubbles come
//   from engine.getState(). Nothing here decides workflow behaviour.
// Low-poly style, perspective camera with orbit controls, DOM labels for
// crisp Arabic text, a canvas texture on the command-centre wall screen.
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { rooms, WALK_SPEED } from '../config/rooms.js';
import { agents } from '../config/agents.js';
import { brand } from '../config/brand.js';
import { desks, locationPoint } from '../engine/layout.js';
import { findPath, doorways } from '../engine/navigation.js';

const C = brand.colors;
const DOOR_W = 3.6;
const WALL_H = 1.15;

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.05, flatShading: true, ...o });
const box = (w, h, d, m) => { const g = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); g.castShadow = true; g.receiveShadow = true; return g; };

export class OfficeScene {
  constructor(container, engine, { onSelect } = {}) {
    this.container = container;
    this.engine = engine;
    this.onSelect = onSelect || (() => {});
    this.selected = null;
    this.avatars = {};
    this.roomLabels = [];
    this.screenDirty = true;
    this.lastScreen = 0;
    this.tween = null;
    this.disposed = false;

    this.initRenderer();
    this.buildWorld();
    this.buildAvatars();
    this.buildLabels();
    this.bindEvents();
    this.unsub = engine.subscribe(() => { this.screenDirty = true; });
    (document.fonts?.load ? document.fonts.load('600 20px Cairo') : Promise.resolve()).then(() => { this.screenDirty = true; });

    this.clock = new THREE.Clock();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  // ── setup ──────────────────────────────────────────────────
  initRenderer() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(C.ink);
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(C.ink, 90, 190);

    this.camera = new THREE.PerspectiveCamera(36, w / h, 0.5, 400);
    this.home = { pos: new THREE.Vector3(0, 52, 48), target: new THREE.Vector3(0, 0, 1) };
    this.camera.position.copy(this.home.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(this.home.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI / 2.45;
    this.controls.minDistance = 14;
    this.controls.maxDistance = 120;
    this.controls.addEventListener('start', () => { this.tween = null; });

    this.scene.add(new THREE.HemisphereLight('#dfe9ff', '#1a2638', 1.05));
    const sun = new THREE.DirectionalLight('#fff3dc', 1.6);
    sun.position.set(-26, 46, 30);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 30, bottom: -30, near: 5, far: 140 });
    sun.shadow.bias = -0.0004;
    this.scene.add(sun);

    this.labelLayer = document.createElement('div');
    this.labelLayer.className = 'scene-labels';
    this.container.appendChild(this.labelLayer);
  }

  buildWorld() {
    // Base plate under the whole building.
    const base = box(46, 0.5, 38, mat('#12233a'));
    base.position.set(0, -0.35, 0);
    this.scene.add(base);
    const apron = box(41.4, 0.1, 33.4, mat('#1d3350'));
    apron.position.set(0, -0.05, 0);
    this.scene.add(apron);

    for (const room of rooms) this.buildRoom(room);
    this.buildCommandScreen();
    this.buildBoardroom(rooms.find((r) => r.kind === 'boardroom'));
    for (const a of agents) this.buildDesk(a);
  }

  buildRoom(room) {
    const { x, z } = room.position, { w, d } = room.size;
    const floor = box(w, 0.2, d, mat(room.color, { roughness: 0.95 }));
    floor.position.set(x, 0.0, z);
    floor.castShadow = false;
    this.scene.add(floor);

    if (room.kind !== 'office') {
      const rug = box(w - 4, 0.03, room.kind === 'boardroom' ? 5 : 4.2, mat(room.kind === 'boardroom' ? '#3a2f26' : '#1b2c46'));
      rug.position.set(x, 0.11, room.kind === 'boardroom' ? z - 2.1 : z - 0.8);
      rug.castShadow = false;
      this.scene.add(rug);
    }

    // Walls with doorway gaps where a neighbour exists on that side.
    const wallMat = mat('#2a415f');
    const trimMat = mat(C.gold, { roughness: 0.5 });
    const T = 0.28;
    const hasDoor = (side) =>
      doorways.some((dw) => {
        if (dw.a !== room.id && dw.b !== room.id) return false;
        if (side === 'N') return Math.abs(dw.x - x) < 0.1 && dw.z < z;
        if (side === 'S') return Math.abs(dw.x - x) < 0.1 && dw.z > z;
        if (side === 'W') return Math.abs(dw.z - z) < 0.1 && dw.x < x;
        return Math.abs(dw.z - z) < 0.1 && dw.x > x;
      });

    const addWall = (cx, cz, len, horizontal) => {
      if (len <= 0.01) return;
      const m = box(horizontal ? len : T, WALL_H, horizontal ? T : len, wallMat);
      m.position.set(cx, WALL_H / 2, cz);
      this.scene.add(m);
      const cap = box(horizontal ? len : T + 0.02, 0.06, horizontal ? T + 0.02 : len, trimMat);
      cap.position.set(cx, WALL_H + 0.03, cz);
      cap.castShadow = false;
      this.scene.add(cap);
    };
    const side = (S, horizontal) => {
      const len = horizontal ? w : d;
      const cx = horizontal ? x : S === 'W' ? x - w / 2 : x + w / 2;
      const cz = horizontal ? (S === 'N' ? z - d / 2 : z + d / 2) : z;
      if (!hasDoor(S)) return addWall(cx, cz, len, horizontal);
      const seg = (len - DOOR_W) / 2;
      const off = DOOR_W / 2 + seg / 2;
      if (horizontal) { addWall(cx - off, cz, seg, true); addWall(cx + off, cz, seg, true); }
      else { addWall(cx, cz - off, seg, false); addWall(cx, cz + off, seg, false); }
    };
    side('N', true); side('S', true); side('W', false); side('E', false);

    // Plants in the south corners.
    this.plant(x - w / 2 + 0.9, z + d / 2 - 0.9);
    this.plant(x + w / 2 - 0.9, z + d / 2 - 0.9);
  }

  plant(px, pz) {
    const g = new THREE.Group();
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.28, 0.5, 8), mat('#b5754a'));
    pot.position.y = 0.35; pot.castShadow = true; g.add(pot);
    [[0, 1.0, 0, 0.5], [0.22, 1.35, 0.1, 0.38], [-0.2, 1.3, -0.1, 0.34]].forEach(([dx, dy, dz, r]) => {
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), mat('#4a9a5c'));
      leaf.position.set(dx, dy, dz); leaf.castShadow = true; g.add(leaf);
    });
    g.position.set(px, 0.1, pz);
    this.scene.add(g);
  }

  buildDesk(agent) {
    const d = desks[agent.id];
    const g = new THREE.Group();
    const wood = mat('#c9b48f'), dark = mat('#2c3b52');
    const top = box(2.7, 0.12, 1.15, wood); top.position.y = 0.78; g.add(top);
    [[-1.2, -0.45], [1.2, -0.45], [-1.2, 0.45], [1.2, 0.45]].forEach(([lx, lz]) => {
      const leg = box(0.1, 0.72, 0.1, dark); leg.position.set(lx, 0.4, lz); g.add(leg);
    });
    // Monitor on the far edge of the desk; screen faces the agent (+z in local space).
    const stand = box(0.12, 0.3, 0.12, dark); stand.position.set(0, 0.99, -0.3); g.add(stand);
    const panel = box(1.15, 0.68, 0.07, dark); panel.position.set(0, 1.42, -0.3); g.add(panel);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.03, 0.56),
      new THREE.MeshStandardMaterial({ color: '#0c1a2c', emissive: agent.color, emissiveIntensity: 0.55, roughness: 0.4 })
    );
    screen.position.set(0, 1.42, -0.258); g.add(screen);
    const kb = box(0.8, 0.04, 0.26, mat('#4a5a72')); kb.position.set(0, 0.86, 0.22); g.add(kb);
    g.position.set(d.desk.x, 0.1, d.desk.z);
    if (d.facing.z > 0) g.rotation.y = Math.PI;
    this.scene.add(g);

    // Chair just behind the avatar's standing spot (back rest away from the desk).
    const chair = new THREE.Group();
    const cm = mat(agent.color, { roughness: 0.7 });
    const seat = box(0.8, 0.12, 0.8, cm); seat.position.y = 0.55;
    const back = box(0.8, 0.8, 0.12, cm); back.position.set(0, 1.0, 0.42);
    const post = box(0.1, 0.5, 0.1, dark); post.position.y = 0.28;
    chair.add(seat, back, post);
    chair.position.set(d.chair.x, 0.1, d.chair.z - d.facing.z * 0.6);
    if (d.facing.z > 0) chair.rotation.y = Math.PI;
    this.scene.add(chair);
  }

  buildBoardroom(room) {
    const { x, z } = room.position;
    const top = box(6.6, 0.18, 2.5, mat('#6b4a32', { roughness: 0.6 }));
    top.position.set(x, 0.9, z - 2.1); this.scene.add(top);
    [-2.6, 2.6].forEach((lx) => { const leg = box(0.5, 0.8, 1.6, mat('#2c3b52')); leg.position.set(x + lx, 0.5, z - 2.1); this.scene.add(leg); });
    const chairMat = mat(C.gold, { roughness: 0.6 });
    [[-2.4, -3.75], [0, -3.75], [2.4, -3.75], [-2.4, -0.45], [2.4, -0.45]].forEach(([cx, cz]) => {
      const c = box(0.8, 0.16, 0.8, chairMat); c.position.set(x + cx, 0.55, z + cz); this.scene.add(c);
      const b = box(0.8, 0.7, 0.12, chairMat); b.position.set(x + cx, 0.95, z + cz + (cz < -2 ? -0.42 : 0.42)); this.scene.add(b);
    });
  }

  buildCommandScreen() {
    const room = rooms.find((r) => r.kind === 'command');
    const { x, z } = room.position;
    const frame = box(9.4, 3.9, 0.3, mat('#0a1220'));
    frame.position.set(x, 2.55, z - room.size.d / 2 + 0.3);
    this.scene.add(frame);

    this.screenCanvas = document.createElement('canvas');
    this.screenCanvas.width = 1280; this.screenCanvas.height = 520;
    this.screenTex = new THREE.CanvasTexture(this.screenCanvas);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;
    this.screenTex.anisotropy = 4;
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 3.65),
      new THREE.MeshBasicMaterial({ map: this.screenTex, toneMapped: false })
    );
    screen.position.set(x, 2.55, z - room.size.d / 2 + 0.47);
    this.scene.add(screen);
  }

  drawScreen() {
    const cv = this.screenCanvas, g = cv.getContext('2d');
    const st = this.engine.getState();
    g.clearRect(0, 0, cv.width, cv.height);
    const bg = g.createLinearGradient(0, 0, 0, cv.height);
    bg.addColorStop(0, '#0e1d33'); bg.addColorStop(1, '#091426');
    g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = C.gold; g.fillRect(0, 0, cv.width, 6);

    g.direction = 'rtl'; g.textAlign = 'right'; g.textBaseline = 'middle';
    g.font = '700 38px Cairo, Tahoma, sans-serif';
    g.fillStyle = C.sand;
    g.fillText('النشاط المباشر للمكتب الفني', cv.width - 40, 48);

    g.direction = 'ltr'; g.textAlign = 'left';
    g.font = '700 22px Cairo, Tahoma, sans-serif';
    g.fillStyle = st.simulated ? '#f0a93b' : C.ok;
    g.fillText(st.simulated ? 'DEMO · SIMULATED' : 'LIVE', 40, 48);

    const active = Object.values(st.agents).filter((a) => a.status !== 'idle').length;
    g.direction = 'rtl'; g.textAlign = 'right';
    g.font = '600 24px Cairo, Tahoma, sans-serif';
    g.fillStyle = C.muted;
    g.fillText(`وكلاء نشطون: ${active} / ${agents.length}  ·  مهام جارية: ${st.tasks.filter((t) => t.status === 'running' || t.status === 'awaiting_approval').length}`, cv.width - 40, 96);

    const colors = { stage: C.info, approval: C.warn, deliverable: C.ok, system: C.muted, move: C.violet, review: C.warn };
    st.activity.slice(0, 8).forEach((a, i) => {
      const y = 150 + i * 44;
      g.fillStyle = colors[a.type] || C.muted;
      g.beginPath(); g.arc(cv.width - 52, y, 7, 0, Math.PI * 2); g.fill();
      g.textAlign = 'right'; g.direction = 'rtl';
      g.font = '600 25px Cairo, Tahoma, sans-serif';
      g.fillStyle = i === 0 ? '#ffffff' : '#b9c7d8';
      let text = a.text; if (text.length > 62) text = text.slice(0, 61) + '…';
      g.fillText(text, cv.width - 76, y);
      g.direction = 'ltr'; g.textAlign = 'left'; g.font = '500 20px Cairo, Tahoma, sans-serif'; g.fillStyle = C.muted;
      g.fillText(new Date(a.ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }), 40, y);
    });
    this.screenTex.needsUpdate = true;
  }

  // ── avatars ────────────────────────────────────────────────
  buildAvatars() {
    this.avatarMeshes = [];
    for (const a of agents) {
      const d = desks[a.id];
      const g = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.78, 28), new THREE.MeshBasicMaterial({ color: brand.status.idle, side: THREE.DoubleSide, transparent: true, opacity: 0.95 }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.13; g.add(ring);

      const body = new THREE.Group();
      const bodyMat = mat(a.color, { roughness: 0.6 });
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 0.55, 3, 8), bodyMat);
      torso.position.y = 1.15; torso.castShadow = true; body.add(torso);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), mat('#f0c9a4'));
      head.position.y = 1.95; head.castShadow = true; body.add(head);
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.315, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat('#2a2a35'));
      hair.position.y = 1.97; body.add(hair);
      const legs = [];
      [-0.17, 0.17].forEach((lx) => {
        const leg = box(0.22, 0.6, 0.24, mat('#243247'));
        leg.geometry.translate(0, -0.3, 0); leg.position.set(lx, 0.72, 0); body.add(leg); legs.push(leg);
      });
      g.add(body);
      [torso, head].forEach((m) => { m.userData.agentId = a.id; this.avatarMeshes.push(m); });

      const p = d.chair;
      g.position.set(p.x, 0.1, p.z);
      g.rotation.y = Math.atan2(d.facing.x, d.facing.z);
      this.scene.add(g);
      this.avatars[a.id] = {
        group: g, body, ring, legs, path: [], targetKey: '', facing: d.facing, moving: false, phase: Math.random() * 6,
        pos: new THREE.Vector3(p.x, 0, p.z), el: null,
      };
    }
  }

  buildLabels() {
    for (const a of agents) {
      const el = document.createElement('div');
      el.className = 'agent-tag';
      el.innerHTML = `<div class="bubble"></div><div class="chip"><i></i><span></span></div>`;
      el.querySelector('span').textContent = a.short || a.name;
      el.addEventListener('click', (e) => { e.stopPropagation(); this.onSelect(a.id); });
      this.labelLayer.appendChild(el);
      this.avatars[a.id].el = el;
      this.avatars[a.id].bubbleEl = el.querySelector('.bubble');
      this.avatars[a.id].dot = el.querySelector('i');
    }
    for (const r of rooms) {
      const el = document.createElement('div');
      el.className = 'room-tag';
      el.textContent = r.name;
      this.labelLayer.appendChild(el);
      this.roomLabels.push({ el, pos: new THREE.Vector3(r.position.x, 0.2, r.position.z + r.size.d / 2 - 0.15) });
    }
  }

  // ── interaction ────────────────────────────────────────────
  bindEvents() {
    const dom = this.renderer.domElement;
    this.ray = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    let down = null;
    this.onDown = (e) => { down = { x: e.clientX, y: e.clientY }; };
    this.onUp = (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
      const id = this.pick(e);
      if (id) this.onSelect(id);
    };
    this.onMove = (e) => { dom.style.cursor = this.pick(e) ? 'pointer' : 'grab'; };
    dom.addEventListener('pointerdown', this.onDown);
    dom.addEventListener('pointerup', this.onUp);
    dom.addEventListener('pointermove', this.onMove);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.container);
  }

  pick(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.mouse, this.camera);
    const hit = this.ray.intersectObjects(this.avatarMeshes, false)[0];
    return hit ? hit.object.userData.agentId : null;
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.applyInsets();
  }

  /** Px covered by UI panels; the 3D view is shifted so the office sits in the free area. */
  setInsets(insets) { this.insets = insets; this.applyInsets(); }

  applyInsets() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    const { left = 0, right = 0, top = 0, bottom = 0 } = this.insets || {};
    this.camera.setViewOffset(w, h, -(left - right) / 2, -(top - bottom) / 2, w, h);
    this.camera.updateProjectionMatrix();
  }

  setSelected(id) {
    this.selected = id;
    for (const [aid, av] of Object.entries(this.avatars)) av.el.classList.toggle('selected', aid === id);
  }

  /** Smoothly pan the orbit target to an agent (keeps current viewing angle). */
  focusAgent(id) {
    const av = this.avatars[id];
    if (!av) return;
    this.tweenTo(new THREE.Vector3(av.pos.x, 0, av.pos.z).multiplyScalar(0.6).add(this.home.target.clone().multiplyScalar(0.4)), null);
  }

  resetView() { this.tweenTo(this.home.target.clone(), this.home.pos.clone()); }

  tweenTo(target, camPos) {
    const startT = this.controls.target.clone();
    const startP = this.camera.position.clone();
    const offset = startP.clone().sub(startT);
    this.tween = { t: 0, startT, endT: target, startP, endP: camPos || target.clone().add(offset) };
  }

  // ── frame loop ─────────────────────────────────────────────
  loop() {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.1);
    const now = performance.now();
    const st = this.engine.getState();

    if (this.tween) {
      this.tween.t = Math.min(1, this.tween.t + dt / 0.7);
      const k = 1 - Math.pow(1 - this.tween.t, 3);
      this.controls.target.lerpVectors(this.tween.startT, this.tween.endT, k);
      this.camera.position.lerpVectors(this.tween.startP, this.tween.endP, k);
      if (this.tween.t >= 1) this.tween = null;
    }
    this.controls.update();

    this.updateAvatars(st, dt, now);

    if (this.screenDirty && now - this.lastScreen > 350) {
      this.screenDirty = false; this.lastScreen = now;
      this.drawScreen();
    }

    this.updateLabels(st, now);
    this.renderer.render(this.scene, this.camera);
  }

  updateAvatars(st, dt, now) {
    const speed = WALK_SPEED * st.speed;
    for (const a of agents) {
      const av = this.avatars[a.id];
      const s = st.agents[a.id];
      const target = locationPoint(a.id, s.location);
      const key = `${target.x.toFixed(2)},${target.z.toFixed(2)}`;
      if (key !== av.targetKey) {
        av.targetKey = key;
        av.facing = target.facing;
        av.path = findPath({ x: av.pos.x, z: av.pos.z }, target);
      }

      let moving = false;
      if (av.path.length) {
        const wp = av.path[0];
        const dx = wp.x - av.pos.x, dz = wp.z - av.pos.z;
        const dist = Math.hypot(dx, dz);
        const step = speed * dt;
        if (dist <= step) { av.pos.x = wp.x; av.pos.z = wp.z; av.path.shift(); }
        else { av.pos.x += (dx / dist) * step; av.pos.z += (dz / dist) * step; }
        if (dist > 0.01) av.heading = Math.atan2(dx, dz);
        moving = true;
      } else if (av.facing) {
        av.heading = Math.atan2(av.facing.x, av.facing.z);
      }

      // Smooth turn.
      const cur = av.group.rotation.y;
      let diff = ((av.heading ?? cur) - cur + Math.PI * 3) % (Math.PI * 2) - Math.PI;
      av.group.rotation.y = cur + diff * Math.min(1, dt * 12);
      av.group.position.set(av.pos.x, 0.1, av.pos.z);

      // Walk cycle + idle breathing.
      av.phase += dt * (moving ? 11 * Math.min(st.speed, 2) : 2);
      av.legs[0].rotation.x = moving ? Math.sin(av.phase) * 0.7 : 0;
      av.legs[1].rotation.x = moving ? -Math.sin(av.phase) * 0.7 : 0;
      av.body.position.y = moving ? Math.abs(Math.sin(av.phase)) * 0.08 : Math.sin(av.phase) * 0.012;

      // Status ring.
      const color = brand.status[s.status] || brand.status.idle;
      av.ring.material.color.set(color);
      const sel = this.selected === a.id;
      const pulse = s.status === 'idle' ? 1 : 1 + Math.sin(now / 280 + av.phase) * 0.1;
      av.ring.scale.setScalar((sel ? 1.25 : 1) * pulse);
      av.dot.style.background = color;
      av.moving = moving;
    }
  }

  updateLabels(st, now) {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    const v = new THREE.Vector3();
    for (const a of agents) {
      const av = this.avatars[a.id];
      v.set(av.pos.x, 2.9, av.pos.z).project(this.camera);
      const visible = v.z < 1;
      av.el.style.display = visible ? '' : 'none';
      av.el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -100%)`;
      av.el.style.zIndex = this.selected === a.id ? 30 : Math.round(500 - v.z * 400);

      const b = st.agents[a.id].bubble;
      const live = b && now - b.at < b.dur / Math.min(Math.max(st.speed, 1), 2);
      if (live) { if (av.bubbleEl.textContent !== b.text) av.bubbleEl.textContent = b.text; av.bubbleEl.classList.add('on'); }
      else av.bubbleEl.classList.remove('on');
    }
    for (const r of this.roomLabels) {
      v.copy(r.pos).project(this.camera);
      r.el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, 0)`;
    }
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.unsub?.();
    this.ro?.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onDown);
    dom.removeEventListener('pointerup', this.onUp);
    dom.removeEventListener('pointermove', this.onMove);
    this.controls.dispose();
    this.renderer.dispose();
    this.container.innerHTML = '';
  }
}
