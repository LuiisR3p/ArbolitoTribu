import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildOrnament, type OrnamentType } from './ornaments';

export interface OrnamentStub {
  id: string;
  ornament: OrnamentType;
  slot: number;
}

const GREEN = 0x1f4a3a;
const GREEN_DARK = 0x173a2d;
const TERRACOTA = 0xa14e1a;
const GOLD = 0xd4a23a;

// Tree tiers: bottom -> top
const TIERS = [0, 1, 2, 3, 4].map((i) => ({
  r: 1.42 - i * 0.24,
  h: 1.05 - i * 0.08,
  y: 0.42 + i * 0.5,
}));
const TREE_TOP = TIERS[4].y + TIERS[4].h;
const BODY_DROP = 0.14;

function outerRadius(y: number): number {
  let r = 0;
  for (const t of TIERS) {
    if (y >= t.y && y <= t.y + t.h) r = Math.max(r, t.r * (1 - (y - t.y) / t.h));
  }
  return r;
}

// Ornament slots: rows on each tier, spaced around the cone surface.
const SLOT_POS: THREE.Vector3[] = (() => {
  const all: THREE.Vector3[] = [];
  TIERS.forEach((t, ti) => {
    [0.16, 0.44, 0.7].forEach((f, ri) => {
      if (ti === TIERS.length - 1 && ri === 2) return;
      const y = t.y + t.h * f;
      const r = t.r * (1 - f) + 0.13;
      const n = Math.max(3, Math.round((2 * Math.PI * r) / 0.46));
      const offset = (ti * 0.9 + ri * 0.5) % (Math.PI * 2);
      for (let i = 0; i < n; i++) {
        const a = offset + (i / n) * Math.PI * 2;
        all.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
      }
    });
  });
  // Shuffle deterministically so the first notes spread over the whole tree.
  const rand = mulberry32(2026);
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all;
})();
const MAX_SLOTS = SLOT_POS.length;

const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

interface OrnamentEntry {
  id: string;
  pivot: THREE.Group;
  body: THREE.Group;
  hit: THREE.Mesh;
  phase: number;
  appear: number; // 0..1 appear animation progress (1 = done)
  opened: boolean;
}

export class World {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private timer = new THREE.Timer();
  private ornamentsGroup = new THREE.Group();
  private ornaments = new Map<string, OrnamentEntry>();
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private hovered: OrnamentEntry | null = null;
  private lightMats: THREE.MeshStandardMaterial[] = [];
  private flag!: THREE.Mesh;
  private fireflies!: THREE.Points;
  private glowing = false;
  private tweens: ((dt: number) => boolean)[] = [];
  onOrnamentClick: ((id: string) => void) | null = null;

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enablePan = false;
    this.controls.enableZoom = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.6;
    this.controls.minPolarAngle = Math.PI * 0.32;
    this.controls.maxPolarAngle = Math.PI * 0.5;
    this.controls.target.set(0, 2.05, 0);

    this.buildLights();
    this.buildGround();
    this.buildTree();
    this.buildFireflies();
    this.scene.add(this.ornamentsGroup);

    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.bindPointer();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  private resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // Short landscape screens (laptops) need the tree a bit further away so it fits between title and buttons.
    const dist =
      this.camera.aspect < 0.75 ? 13.6 : this.camera.aspect < 1.2 ? 12.4 : 11.2 * Math.min(1.35, Math.max(1, 860 / h));
    const dir = this.camera.position.clone().sub(this.controls.target);
    if (dir.lengthSq() < 0.01) dir.set(0, 0.32, 1);
    dir.normalize().multiplyScalar(dist);
    this.camera.position.copy(this.controls.target).add(dir);
    this.camera.updateProjectionMatrix();
  }

  private buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xfff4e0, 0x5b4a33, 1.25));
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
    sun.position.set(4, 8, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -4;
    sun.shadow.camera.right = 4;
    sun.shadow.camera.top = 5;
    sun.shadow.camera.bottom = -2;
    sun.shadow.radius = 6;
    sun.shadow.bias = -0.0008;
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0xffd3a0, 0.8);
    rim.position.set(-5, 3, -4);
    this.scene.add(rim);
  }

  private buildGround() {
    const rand = mulberry32(7);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(3.1, 3.25, 0.42, 72),
      new THREE.MeshStandardMaterial({ color: 0xe3d3b2, roughness: 0.95 }),
    );
    base.position.y = -0.21;
    base.receiveShadow = true;
    this.scene.add(base);
    const layer = new THREE.Mesh(
      new THREE.CylinderGeometry(3.28, 3.32, 0.1, 72),
      new THREE.MeshStandardMaterial({ color: 0xcdb891, roughness: 1 }),
    );
    layer.position.y = -0.4;
    this.scene.add(layer);

    // Moss on top
    const moss = new THREE.Mesh(
      new THREE.CircleGeometry(3.08, 72),
      new THREE.MeshStandardMaterial({ color: 0xd8c9a3, roughness: 1 }),
    );
    moss.rotation.x = -Math.PI / 2;
    moss.position.y = 0.002;
    moss.receiveShadow = true;
    this.scene.add(moss);

    // Trail (sendero) winding to the tree
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.2, 0, 2.85),
      new THREE.Vector3(0.3, 0, 2.2),
      new THREE.Vector3(0.9, 0, 1.6),
    ]);
    const pts = curve.getPoints(40);
    const shape: THREE.Vector3[] = [];
    const trailGeo = new THREE.BufferGeometry();
    const positions: number[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i];
      const q = pts[i + 1];
      const dir = q.clone().sub(p).normalize();
      const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(0.16 - (i / pts.length) * 0.07);
      shape.push(p.clone().add(side), p.clone().sub(side));
    }
    for (let i = 0; i < shape.length - 2; i += 2) {
      const [a, b, c, d] = [shape[i], shape[i + 1], shape[i + 2], shape[i + 3]];
      positions.push(a.x, 0.006, a.z, b.x, 0.006, b.z, c.x, 0.006, c.z);
      positions.push(b.x, 0.006, b.z, d.x, 0.006, d.z, c.x, 0.006, c.z);
    }
    trailGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    trailGeo.computeVertexNormals();
    const trail = new THREE.Mesh(
      trailGeo,
      new THREE.MeshStandardMaterial({ color: 0xbf9a68, roughness: 1, side: THREE.DoubleSide }),
    );
    trail.receiveShadow = true;
    this.scene.add(trail);

    // Rocks
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x9a8f7c, roughness: 0.9, flatShading: true });
    for (let i = 0; i < 14; i++) {
      const a = rand() * Math.PI * 2;
      const r = 1.7 + rand() * 1.2;
      const s = 0.06 + rand() * 0.12;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rockMat);
      rock.position.set(Math.cos(a) * r, s * 0.4, Math.sin(a) * r);
      rock.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      rock.castShadow = true;
      this.scene.add(rock);
    }

    // Grass tufts
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x2f5a46, roughness: 0.9 });
    for (let i = 0; i < 46; i++) {
      const a = rand() * Math.PI * 2;
      const r = 1.55 + rand() * 1.45;
      const tuft = new THREE.Group();
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.12 + rand() * 0.1, 4), grassMat);
        blade.position.set((rand() - 0.5) * 0.06, 0.06, (rand() - 0.5) * 0.06);
        blade.rotation.z = (rand() - 0.5) * 0.7;
        blade.rotation.x = (rand() - 0.5) * 0.7;
        tuft.add(blade);
      }
      tuft.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      this.scene.add(tuft);
    }

    // Small pines around the edge
    const smallPineMat = new THREE.MeshStandardMaterial({ color: GREEN_DARK, roughness: 0.6 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.9 });
    const pines = [
      [-2.3, -1.0, 0.75],
      [-2.55, 0.35, 0.55],
      [2.35, -1.3, 0.62],
      [-1.4, -2.3, 0.5],
      [1.6, -2.2, 0.68],
    ];
    for (const [x, z, s] of pines) {
      const p = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.2, 8), trunkMat);
      trunk.position.y = 0.1;
      p.add(trunk);
      for (let i = 0; i < 3; i++) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.38 - i * 0.09, 0.45, 16), smallPineMat);
        cone.position.y = 0.38 + i * 0.22;
        cone.castShadow = true;
        p.add(cone);
      }
      p.scale.setScalar(s);
      p.position.set(x, 0, z);
      this.scene.add(p);
    }

    // Tiny trail sign
    const sign = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 8), trunkMat);
    post.position.y = 0.25;
    sign.add(post);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.13, 0.03),
      new THREE.MeshStandardMaterial({ color: TERRACOTA, roughness: 0.7 }),
    );
    board.position.set(0.12, 0.42, 0);
    sign.add(board);
    sign.position.set(1.75, 0, 2.3);
    sign.rotation.y = -0.6;
    sign.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    this.scene.add(sign);
  }

  private buildTree() {
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.22, 0.6, 16),
      new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.9 }),
    );
    trunk.position.y = 0.3;
    trunk.castShadow = true;
    tree.add(trunk);

    const needles = new THREE.MeshStandardMaterial({ color: GREEN, roughness: 0.42, metalness: 0.05 });
    const rimMat = new THREE.MeshStandardMaterial({ color: GREEN_DARK, roughness: 0.5 });
    for (const t of TIERS) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 64, 1), needles);
      cone.position.y = t.y + t.h / 2;
      cone.castShadow = true;
      cone.receiveShadow = true;
      tree.add(cone);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(t.r - 0.02, 0.045, 10, 64), rimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = t.y + 0.02;
      rim.castShadow = true;
      tree.add(rim);
    }

    // String lights spiralling around the tree
    const lightGeo = new THREE.SphereGeometry(0.035, 10, 8);
    const palette = [0xffd27a, 0xfff0c2, 0xffb85c];
    this.lightMats = palette.map(
      (c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.2, roughness: 0.3 }),
    );
    const wirePts: THREE.Vector3[] = [];
    const turns = 5.2;
    const count = 110;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const y = 0.55 + t * (TREE_TOP - 0.85);
      const a = t * turns * Math.PI * 2;
      const r = outerRadius(y) + 0.015;
      const p = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      wirePts.push(p);
      if (i % 2 === 0) {
        const bulb = new THREE.Mesh(lightGeo, this.lightMats[(i / 2) % 3]);
        bulb.position.copy(p);
        tree.add(bulb);
      }
    }
    const wire = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wirePts), 400, 0.007, 4),
      new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.6 }),
    );
    tree.add(wire);

    // Summit flag on top (cumbre)
    const gold = new THREE.MeshStandardMaterial({ color: GOLD, metalness: 0.7, roughness: 0.28 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.62, 10), gold);
    pole.position.y = TREE_TOP + 0.22;
    pole.castShadow = true;
    tree.add(pole);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), gold);
    knob.position.y = TREE_TOP + 0.55;
    tree.add(knob);
    // Triangular pennant, subdivided so it can wave
    const flagPlane = new THREE.PlaneGeometry(0.42, 0.24, 12, 4);
    flagPlane.translate(0.21, -0.12, 0);
    const pos = flagPlane.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const f = pos.getX(i) / 0.42; // 0 at the pole, 1 at the tip
      pos.setY(i, -0.12 + (pos.getY(i) + 0.12) * (1 - f * 0.97));
    }
    flagPlane.userData.base = Float32Array.from(pos.array as Float32Array);
    this.flag = new THREE.Mesh(
      flagPlane,
      new THREE.MeshStandardMaterial({ color: TERRACOTA, roughness: 0.6, side: THREE.DoubleSide }),
    );
    this.flag.position.set(0.02, TREE_TOP + 0.52, 0);
    this.flag.castShadow = true;
    tree.add(this.flag);

    this.scene.add(tree);
  }

  private buildFireflies() {
    const count = 70;
    const rand = mulberry32(42);
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const r = 1.2 + rand() * 2.4;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = 0.3 + rand() * 3.6;
      positions[i * 3 + 2] = Math.sin(a) * r;
      seeds[i] = rand() * 100;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.userData.base = positions.slice();
    geo.userData.seeds = seeds;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,236,170,1)');
    grad.addColorStop(0.35, 'rgba(255,200,110,0.55)');
    grad.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    this.fireflies = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 0.16,
        map: tex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.85,
      }),
    );
    this.scene.add(this.fireflies);
  }

  // ---------- Ornaments ----------

  setOrnaments(list: OrnamentStub[]) {
    for (const entry of this.ornaments.values()) this.ornamentsGroup.remove(entry.pivot);
    this.ornaments.clear();
    for (const o of list) this.addOrnament(o, false);
  }

  addOrnament(o: OrnamentStub, animate = true) {
    if (this.ornaments.has(o.id)) return;
    const slot = SLOT_POS[o.slot % MAX_SLOTS];
    // Pivot sits just above the ornament so it can sway like it's hanging.
    const pivot = new THREE.Group();
    pivot.position.set(slot.x, slot.y + BODY_DROP, slot.z);
    pivot.rotation.y = -Math.atan2(slot.z, slot.x) + Math.PI / 2;

    const body = buildOrnament(o.ornament);
    body.position.y = -BODY_DROP;
    body.scale.setScalar(1.75);
    body.traverse((m) => {
      if ((m as THREE.Mesh).isMesh) {
        const mesh = m as THREE.Mesh;
        mesh.castShadow = true;
        mesh.material = (mesh.material as THREE.Material).clone();
      }
    });
    pivot.add(body);

    const hit = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 8, 6),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    hit.position.y = -BODY_DROP;
    hit.userData.noteId = o.id;
    pivot.add(hit);

    const entry: OrnamentEntry = {
      id: o.id,
      pivot,
      body,
      hit,
      phase: (o.slot * 1.7) % (Math.PI * 2),
      appear: animate ? 0 : 1,
      opened: false,
    };
    if (animate) pivot.scale.setScalar(0.001);
    this.ornaments.set(o.id, entry);
    this.ornamentsGroup.add(pivot);
  }

  removeOrnament(id: string) {
    const e = this.ornaments.get(id);
    if (!e) return;
    this.ornamentsGroup.remove(e.pivot);
    this.ornaments.delete(id);
  }

  setOpened(id: string, opened = true) {
    const e = this.ornaments.get(id);
    if (!e) return;
    e.opened = opened;
    e.body.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.transparent = opened;
      mat.opacity = opened ? 0.45 : 1;
    });
  }

  setGlow(on: boolean) {
    this.glowing = on;
  }

  /** Focus an ornament: spin the tree so it faces the camera. */
  focusOrnament(id: string) {
    const e = this.ornaments.get(id);
    if (!e) return;
    const p = e.pivot.position;
    const dist = this.camera.position.distanceTo(this.controls.target);
    const angle = Math.atan2(p.x, p.z);
    const from = this.camera.position.clone();
    const to = new THREE.Vector3(Math.sin(angle) * dist * 0.95, this.controls.target.y + dist * 0.3, Math.cos(angle) * dist * 0.95);
    let t = 0;
    this.controls.autoRotate = false;
    this.tweens.push((dt) => {
      t = Math.min(1, t + dt / 0.6);
      this.camera.position.lerpVectors(from, to, easeInOut(t));
      return t < 1;
    });
  }

  /** Unwrap animation: ornament flies towards the camera and vanishes. */
  popOrnament(id: string): Promise<void> {
    const e = this.ornaments.get(id);
    if (!e) return Promise.resolve();
    this.controls.autoRotate = false;
    const start = new THREE.Vector3();
    e.body.getWorldPosition(start);
    const startScale = e.body.scale.x;
    const body = e.body;
    const parent = body.parent!;
    this.scene.attach(body);
    return new Promise((resolve) => {
      let t = 0;
      this.tweens.push((dt) => {
        t = Math.min(1, t + dt / 0.75);
        const k = easeInOut(t);
        const target = this.camera.position.clone().lerp(this.controls.target, 0.45);
        body.position.lerpVectors(start, target, k);
        body.rotation.y += dt * 12 * (1 - k * 0.5);
        body.scale.setScalar(startScale * (1 + k * 2.2) * (t > 0.8 ? 1 - (t - 0.8) * 4.5 : 1));
        if (t >= 1) {
          parent.attach(body);
          body.position.set(0, -BODY_DROP, 0);
          body.rotation.set(0, 0, 0);
          body.scale.setScalar(startScale);
          this.controls.autoRotate = true;
          resolve();
          return false;
        }
        return true;
      });
    });
  }

  private bindPointer() {
    const el = this.renderer.domElement;
    let downX = 0;
    let downY = 0;
    let downT = 0;
    el.addEventListener('pointerdown', (ev) => {
      downX = ev.clientX;
      downY = ev.clientY;
      downT = performance.now();
    });
    el.addEventListener('pointerup', (ev) => {
      const moved = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (moved > 8 || performance.now() - downT > 600) return;
      const hit = this.pick(ev);
      if (hit && this.onOrnamentClick) this.onOrnamentClick(hit.id);
    });
    el.addEventListener('pointermove', (ev) => {
      if (ev.pointerType !== 'mouse') return;
      const hit = this.pick(ev);
      this.hovered = hit;
      el.style.cursor = hit ? 'pointer' : 'grab';
    });
  }

  private pick(ev: PointerEvent): OrnamentEntry | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(
      [...this.ornaments.values()].map((e) => e.hit),
      false,
    );
    if (!hits.length) return null;
    return this.ornaments.get(hits[0].object.userData.noteId) ?? null;
  }

  private tick() {
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 0.05);
    const t = this.timer.getElapsed();

    this.tweens = this.tweens.filter((fn) => fn(dt));

    for (const e of this.ornaments.values()) {
      if (e.appear < 1) {
        e.appear = Math.min(1, e.appear + dt / 0.9);
        e.pivot.scale.setScalar(Math.max(0.001, easeOutBack(e.appear)));
      }
      const sway = Math.sin(t * 1.6 + e.phase) * 0.07;
      e.pivot.rotation.z = sway;
      const target = this.hovered === e ? 1.18 : 1;
      const s = e.pivot.scale.x;
      if (e.appear >= 1) e.pivot.scale.setScalar(s + (target - s) * 0.18);
      if (this.glowing && !e.opened) {
        e.body.position.y = -BODY_DROP + Math.sin(t * 3 + e.phase) * 0.015;
      }
      const glow = e.body.userData.glow as THREE.MeshStandardMaterial | undefined;
      if (glow) glow.emissiveIntensity = 1.1 + Math.sin(t * 4 + e.phase) * 0.35;
    }

    // Twinkling string lights
    this.lightMats.forEach((m, i) => {
      const base = this.glowing ? 2.2 : 1.2;
      m.emissiveIntensity = base + Math.sin(t * 2.2 + i * 2.1) * 0.6;
    });

    // Waving flag
    const pos = this.flag.geometry.attributes.position as THREE.BufferAttribute;
    const base = this.flag.geometry.userData.base as Float32Array;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3];
      pos.setZ(i, Math.sin(x * 14 - t * 5) * 0.035 * (x / 0.42));
    }
    pos.needsUpdate = true;

    // Fireflies drifting
    const fp = this.fireflies.geometry.attributes.position as THREE.BufferAttribute;
    const fb = this.fireflies.geometry.userData.base as Float32Array;
    const seeds = this.fireflies.geometry.userData.seeds as Float32Array;
    for (let i = 0; i < fp.count; i++) {
      const s = seeds[i];
      fp.setXYZ(
        i,
        fb[i * 3] + Math.sin(t * 0.4 + s) * 0.25,
        fb[i * 3 + 1] + Math.sin(t * 0.7 + s * 2) * 0.18,
        fb[i * 3 + 2] + Math.cos(t * 0.5 + s) * 0.25,
      );
    }
    fp.needsUpdate = true;
    (this.fireflies.material as THREE.PointsMaterial).opacity = 0.65 + Math.sin(t * 1.3) * 0.2;

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
