import * as THREE from 'three';

export type OrnamentType = 'mochila' | 'bota' | 'brujula' | 'pina' | 'linterna' | 'montana';

export const ORNAMENTS: { type: OrnamentType; label: string }[] = [
  { type: 'mochila', label: 'Mochila' },
  { type: 'bota', label: 'Bota' },
  { type: 'brujula', label: 'Brújula' },
  { type: 'pina', label: 'Piña' },
  { type: 'linterna', label: 'Linterna' },
  { type: 'montana', label: 'Montaña' },
];

const std = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, ...extra });

function mochila(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.07, 6, 16), std(0xb4561f));
  body.scale.set(1, 1, 0.72);
  g.add(body);
  const flap = new THREE.Mesh(new THREE.SphereGeometry(0.078, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(0x8e3f14));
  flap.scale.set(1, 0.55, 0.78);
  flap.position.y = 0.075;
  g.add(flap);
  const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.03), std(0x8e3f14));
  pocket.position.set(0, -0.035, 0.05);
  g.add(pocket);
  const strapMat = std(0x0f2b23);
  for (const x of [-0.035, 0.035]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.17, 0.012), strapMat);
    strap.position.set(x, 0.0, -0.055);
    g.add(strap);
  }
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.15, 14), std(0x2f6b54));
  roll.rotation.z = Math.PI / 2;
  roll.position.y = -0.115;
  g.add(roll);
  return g;
}

function bota(): THREE.Group {
  const g = new THREE.Group();
  const leather = std(0x6b3a1c);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.13, 16), leather);
  shaft.position.y = 0.03;
  g.add(shaft);
  const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.08, 6, 12), leather);
  foot.rotation.z = Math.PI / 2;
  foot.position.set(0.04, -0.045, 0);
  g.add(foot);
  const sole = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.022, 0.085), std(0x1d1a17));
  sole.position.set(0.04, -0.09, 0);
  g.add(sole);
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 8, 20), std(0xd9a441));
  cuff.rotation.x = Math.PI / 2;
  cuff.position.y = 0.095;
  g.add(cuff);
  const laceMat = std(0xf2e3c4);
  for (let i = 0; i < 3; i++) {
    const lace = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.07), laceMat);
    lace.position.set(0.052, 0.06 - i * 0.035, 0);
    g.add(lace);
  }
  g.rotation.y = -Math.PI / 2;
  const wrap = new THREE.Group();
  wrap.add(g);
  return wrap;
}

function brujula(): THREE.Group {
  const g = new THREE.Group();
  const gold = std(0xd4a23a, { metalness: 0.65, roughness: 0.3 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.04, 32), gold);
  body.rotation.x = Math.PI / 2;
  g.add(body);
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.078, 32), std(0xf6ecd6));
  face.position.z = 0.021;
  g.add(face);
  const red = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.07, 4), std(0xc0392b));
  red.position.set(0, 0.035, 0.026);
  g.add(red);
  const dark = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.07, 4), std(0x0f2b23));
  dark.rotation.z = Math.PI;
  dark.position.set(0, -0.035, 0.026);
  g.add(dark);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.007, 8, 16), gold);
  ring.position.y = 0.11;
  g.add(ring);
  return g;
}

function pina(): THREE.Group {
  const g = new THREE.Group();
  const mats = [std(0x8a5a2b), std(0x6e4420)];
  const rows = 6;
  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1);
    const radius = 0.035 + Math.sin(Math.PI * (0.15 + t * 0.75)) * 0.045;
    const y = 0.09 - t * 0.19;
    const count = 7;
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + i * 0.45;
      const scale = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), mats[(i + k) % 2]);
      scale.scale.set(1, 0.6, 0.8);
      scale.position.set(Math.cos(a) * radius, y, Math.sin(a) * radius);
      scale.rotation.y = -a;
      scale.rotation.z = 0.5;
      g.add(scale);
    }
  }
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), mats[1]);
  core.scale.set(1, 1.8, 1);
  g.add(core);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.04, 8), std(0x3c2a18));
  stem.position.y = 0.12;
  g.add(stem);
  return g;
}

function linterna(): THREE.Group {
  const g = new THREE.Group();
  const metal = std(0x0f2b23, { metalness: 0.5, roughness: 0.35 });
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.12, 20),
    new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffb347, emissiveIntensity: 1.4, roughness: 0.2 }),
  );
  g.add(glass);
  const top = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.06, 20), metal);
  top.position.y = 0.09;
  g.add(top);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.025, 20), metal);
  base.position.y = -0.07;
  g.add(base);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 6), metal);
    bar.position.set(Math.cos(a) * 0.058, 0, Math.sin(a) * 0.058);
    g.add(bar);
  }
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.006, 6, 16, Math.PI), metal);
  handle.position.y = 0.12;
  g.add(handle);
  g.userData.glow = glass.material;
  return g;
}

function montana(): THREE.Group {
  const g = new THREE.Group();
  const rock = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.19, 5), std(0x3f6d58, { flatShading: true }));
  rock.position.y = -0.01;
  g.add(rock);
  const snow = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.075, 5), std(0xfbf6ea, { flatShading: true }));
  snow.position.y = 0.053;
  g.add(snow);
  const side = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.12, 5), std(0x2b5243, { flatShading: true }));
  side.position.set(0.07, -0.045, 0.01);
  g.add(side);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.015, 20), std(0xd9a441, { metalness: 0.6, roughness: 0.3 }));
  base.position.y = -0.105;
  g.add(base);
  return g;
}

const BUILDERS: Record<OrnamentType, () => THREE.Group> = { mochila, bota, brujula, pina, linterna, montana };

export function buildOrnament(type: OrnamentType): THREE.Group {
  const builder = BUILDERS[type] ?? BUILDERS.mochila;
  return builder();
}

/** Renders a small transparent PNG preview of each ornament (for the picker). */
export function renderOrnamentIcons(size = 160): Record<OrnamentType, string> {
  const out = {} as Record<OrnamentType, string>;
  let renderer: THREE.WebGLRenderer | null = null;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch {
    return out;
  }
  renderer.setSize(size, size);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff6e5, 0x6b5a40, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(1, 2, 3);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
  camera.position.set(0, 0.08, 0.75);
  camera.lookAt(0, 0, 0);
  for (const { type } of ORNAMENTS) {
    const o = buildOrnament(type);
    o.rotation.y = type === 'bota' ? 0.5 : -0.35;
    scene.add(o);
    renderer.render(scene, camera);
    out[type] = renderer.domElement.toDataURL('image/png');
    scene.remove(o);
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}
