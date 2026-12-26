/* ============================================================
   3D BACKGROUND — interactive floating rubber duckies (Three.js)
   - soft wandering float
   - duck-vs-duck collisions
   - the cursor pushes ducks around
   - ducks bounce off the edges of the visible window
   - scrolling drags the flock with inertia
   - clicking a duck makes it squash, spin and send out a ripple
   Purely decorative: sits behind the page, never blocks clicks.
   ============================================================ */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const DUCK_MODEL = "public/models/bobby.glb";

const CONFIG = {
  duckCount: 20,
  duckSize: [0.7, 1.55], // smallest … biggest
  depth: [-8, 1], // z range (camera sits at z = 14)
  swim: 0.5, // wandering force strength
  buoyancy: 0.35, // gentle bobbing force
  damping: 0.55, // velocity lost per second (water drag)
  restitution: 0.8, // bounciness of collisions
  mouseRadius: 3.9, // world-space reach of the cursor push
  mouseForce: 30, // at full cursor speed; a resting cursor doesn't push, so ducks can be clicked
  pokeSquash: 0.4, // how flat a clicked duck gets (0–1)
  pokeSpin: 11, // extra spin from a click
  pokeHalo: 12, // px of forgiveness around a duck when clicking
  textForce: 3, // strength of the push away from text/content areas (soft — ducks still drift across sometimes)
  coverMargin: 26, // px — front ducks finish sinking behind the page this far before they'd touch content
  coverFade: 0.18, // seconds that takes
  focus: [-2, -8], // z where ducks start to blur … and are blurred the most
  blur: 3, // px, for the most distant ducks (0 = off)
  textMargin: 46, // px halo around each content rect where the push applies
  scrollForce: 0.012, // how hard scrolling drags the flock
  maxSpeed: 7,
  spin: 0.5, // ambient tumbling torque
  spinDamping: 0.35,
  maxSpin: 3,
  righting: 2.4, // how strongly ducks roll back upright, like a weighted bath duck
  rightingDamping: 1.1, // higher = fewer wobbles before they settle
  sway: 0.22, // radians a settled duck still rocks
  parallax: 0.4, // camera sway following the mouse
  headsets: 2, // how many ducks wear a VR headset
  grid: true, // the wireframe surface behind the ducks
};

function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch {
    return false;
  }
}
if (!webglAvailable()) throw new Error("WebGL unavailable — skipping 3D background");

// With "reduce motion" enabled we don't freeze the scene — we run a much
// calmer version of it: slow drift, gentle forces, no camera parallax.
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
if (reducedMotion) {
  CONFIG.swim *= 0.4;
  CONFIG.buoyancy *= 0.5;
  CONFIG.mouseForce *= 0.5;
  CONFIG.scrollForce *= 0.5;
  CONFIG.maxSpeed = 2;
  CONFIG.spin *= 0.4;
  CONFIG.maxSpin = 1;
  CONFIG.pokeSquash = 0.15;
  CONFIG.pokeSpin = 0;
  CONFIG.parallax = 0;
}

// Mobile / small-screen tier: fewer ducks & motes, no distance blur and no
// parallax (there's no cursor to follow on touch). Edges and resolution match
// the desktop; watchPace() lowers them on phones that can't keep up.
const isMobile =
  window.matchMedia("(pointer: coarse)").matches || Math.min(innerWidth, innerHeight) < 560;
if (isMobile) {
  CONFIG.duckCount = 10;
  CONFIG.headsets = 1;
  CONFIG.duckSize = [0.56, 1.3];
  CONFIG.parallax = 0;
  CONFIG.textMargin = 28; // content spans nearly the full width on phones
}

/* ---------- stage ---------- */

/* Three.js mixes fog in after tone mapping when drawing straight to a canvas, but
   before it when drawing to a texture (the lens below) — far ducks came out grey
   on one and yellow on the other. Mix it in before, everywhere, with the colour
   written into the shader because three converts the uniform differently too. */
const FOG_COLOR = new THREE.Color(0x0f1a3a); // distant ducks sink into a deep, cool blue
const fogValue = `vec3(${FOG_COLOR.toArray().map((v) => v.toFixed(5)).join(", ")})`;
THREE.ShaderChunk.tonemapping_fragment =
  THREE.ShaderChunk.fog_fragment.replace("fogColor", fogValue) + "\n" + THREE.ShaderChunk.tonemapping_fragment;
THREE.ShaderChunk.fog_fragment = "";

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(FOG_COLOR, 14, 29);

const CAM_Z = 14;
// guard against a zero-sized viewport at load (hidden tab/pane) — an
// Infinity aspect here poisons every physics position with NaN
const safeAspect = () => (innerHeight > 0 && innerWidth > 0 ? innerWidth / innerHeight : 16 / 9);
const camera = new THREE.PerspectiveCamera(50, safeAspect(), 0.1, 60);
camera.position.set(0, 0, CAM_Z);

// Two stacked canvases sharing one scene + camera: the back one sits behind
// the page (z-index -1), the front one above the frosted panels (z-index 40).
// Three.js layers decide which ducks each canvas draws. Near ducks float on the
// front canvas, but sink to the back one before they'd cover any content
// (see updateDepth).
function makeLayer(id, zIndex) {
  const c = document.createElement("div");
  c.id = id;
  c.setAttribute("aria-hidden", "true");
  c.style.zIndex = zIndex;
  document.body.prepend(c);
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  r.setClearColor(0x000000, 0); // transparent — page glows show through
  r.setPixelRatio(Math.min(devicePixelRatio, 2));
  r.setSize(innerWidth, innerHeight);
  r.toneMapping = THREE.NeutralToneMapping; // keeps the yellow rich; ACES washed it out
  r.toneMappingExposure = 1.1;
  c.appendChild(r.domElement);
  return r;
}
const BACK_LAYER = 0;
const FRONT_LAYER = 1;
const DUST_LAYER = 2;
const SHARP_LAYER = 3; // back canvas too, but near enough to need no distance blur
const backRenderer = makeLayer("bg3d-back", "-1");
const frontRenderer = makeLayer("bg3d-front", "40");

/* What the glossy ducks reflect: a dark studio with a big warm softbox above,
   a cool strip on one side and a red glow behind, matching the site. */
function makeStudio() {
  const studio = new THREE.Scene();
  const panel = (color, strength, w, h, x, y, z) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide })
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    studio.add(m);
  };
  studio.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(20, 32, 16),
      new THREE.MeshBasicMaterial({ color: 0x6b5a48, side: THREE.BackSide })
    )
  );
  panel(0xfff0d6, 24, 6, 3.6, 3, 8, 7); // softbox
  panel(0xcfe0ff, 6, 1.6, 9, -9, 3, 5); // side strip
  panel(0xff3010, 1.6, 12, 5, -4, -3, -10); // red glow behind
  return studio;
}
// One map per canvas: a map made by one renderer is black in the other.
const reflectionMaps = (room, blur) =>
  [backRenderer, frontRenderer].map((r) => {
    const pmrem = new THREE.PMREMGenerator(r);
    const map = pmrem.fromScene(room, blur).texture;
    pmrem.dispose();
    return map;
  });
const environments = reflectionMaps(makeStudio(), 0.01);
const outlineEnvironments = reflectionMaps(new RoomEnvironment(), 0.04);

/* enableAll() so the lights reach ducks on both the back and front layers */
const key = new THREE.DirectionalLight(0xfff1dc, 1.1);
key.position.set(5, 9, 9);
scene.add(key);
const rim = new THREE.DirectionalLight(0xff4a22, 0.8);
rim.position.set(-8, -2, -6);
scene.add(rim);
[key, rim].forEach((l) => l.layers.enableAll());

/* ---------- the duck ---------- */

/* The model comes with an outline shell, shaded like brushed metal: white below,
   fading to grey and black towards the top and in the creases. It reflects a
   plain bright room instead of the ducks' studio, which would tint it. */
const outlineMaterials = new Set();
function useEnvironment(layer) {
  scene.environment = environments[layer];
  outlineMaterials.forEach((m) => (m.envMap = outlineEnvironments[layer]));
}

/* Glossy vinyl. The eyes are only painted on the texture, so dark texels are
   made shinier than the body; and a warm glow along the silhouette separates
   ducks from the dark page and from each other. */
function vinyl(map) {
  const mat = new THREE.MeshPhysicalMaterial({
    map,
    color: new THREE.Color().setRGB(1, 1.72, 1), // nudge the orange texture to duck yellow
    roughness: 0.5,
    metalness: 0,
    clearcoat: 1, // the sharp, wet-looking highlight
    clearcoatRoughness: 0.09,
  });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.08, roughnessFactor, smoothstep(0.02, 0.2, diffuseColor.r));`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float edge = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
        totalEmissiveRadiance += vec3(1.0, 0.55, 0.16) * pow(edge, 3.5) * 0.4;`
      );
  };
  return mat;
}

// Load the real duck model, normalized so its bounding sphere has radius 1
// (that keeps the physics radii below correct). Falls back to a primitive
// duck if the GLB can't load.
let duckTemplate = null;
try {
  const loader = new GLTFLoader();

  const gltf = await loader.loadAsync(DUCK_MODEL);
  const model = gltf.scene;

  // Ensure all texture maps use the proper color space
  model.traverse((obj) => {
    if (!obj.isMesh) return;
    if (obj.material.name === "Outline") outlineMaterials.add(obj.material);
    else obj.material = vinyl(obj.material.map);
  });

  const sphere = new THREE.Box3()
    .setFromObject(model)
    .getBoundingSphere(new THREE.Sphere());

  const s = 1 / sphere.radius;

  model.scale.setScalar(s);
  model.position.copy(sphere.center).multiplyScalar(-s);

  duckTemplate = model;
} catch (err) {
  console.warn("Duck model failed to load — using primitive ducks instead", err);
}

function makeDuck() {
  if (duckTemplate) {
    const duck = new THREE.Group();
    duck.add(duckTemplate.clone(true));
    return duck;
  }
  return makePrimitiveDuck();
}

const YELLOW = new THREE.MeshStandardMaterial({ color: 0xf7d566, roughness: 0.35 });
const RED = new THREE.MeshStandardMaterial({ color: 0xd84433, roughness: 0.4 });
const DARK = new THREE.MeshStandardMaterial({ color: 0x14151b, roughness: 0.3 });

function makePrimitiveDuck() {
  const duck = new THREE.Group();

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.7, 24, 18), YELLOW);
  body.scale.set(1.1, 0.8, 1.25);
  duck.add(body);

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 12), YELLOW);
  tail.position.set(0, 0.22, -0.85);
  tail.rotation.x = -2.2; // flick up and back
  duck.add(tail);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 18), YELLOW);
  head.position.set(0, 0.78, 0.42);
  duck.add(head);

  const beak = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), RED);
  beak.position.set(0, 0.72, 0.82);
  beak.scale.set(1.2, 0.5, 1.4);
  duck.add(beak);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), DARK);
    eye.position.set(0.18 * side, 0.9, 0.73);
    duck.add(eye);

    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), YELLOW);
    wing.position.set(0.62 * side, 0.05, -0.1);
    wing.scale.set(0.45, 0.6, 1);
    wing.rotation.z = 0.35 * side;
    duck.add(wing);
  }

  return duck;
}

/* A VR headset from a few simple shapes, sized for the head of the duck model
   (which looks along -x and has its eyes at about y = 0.33). It is a child of the
   duck, so it tumbles, squashes, blurs and fades along with it. */
const makeHeadset = (() => {
  const HEAD = { x: -0.105, y: 0.3 }; // middle of the head, about 0.24 in radius
  const shell = new THREE.MeshPhysicalMaterial({ color: 0xf4f1ea, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x070b1c, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
  const fabric = new THREE.MeshStandardMaterial({ color: 0x1b1c22, roughness: 0.85, side: THREE.DoubleSide });

  // a rounded slab facing -x, its back at x = 0
  function slab(width, height, depth, corner, bevel) {
    const w = width / 2 - bevel;
    const h = height / 2 - bevel;
    const shape = new THREE.Shape();
    shape.moveTo(-w + corner, -h);
    shape.lineTo(w - corner, -h).quadraticCurveTo(w, -h, w, -h + corner);
    shape.lineTo(w, h - corner).quadraticCurveTo(w, h, w - corner, h);
    shape.lineTo(-w + corner, h).quadraticCurveTo(-w, h, -w, h - corner);
    shape.lineTo(-w, -h + corner).quadraticCurveTo(-w, -h, -w + corner, -h);
    return new THREE.ExtrudeGeometry(shape, {
      depth: depth - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 8,
    }).translate(0, 0, bevel).rotateY(-Math.PI / 2);
  }
  const parts = [
    [slab(0.43, 0.2, 0.16, 0.05, 0.012), fabric, -0.17, 0.375], // foam against the face
    [slab(0.47, 0.23, 0.15, 0.06, 0.03), shell, -0.315, 0.375],
    [slab(0.39, 0.15, 0.03, 0.045, 0.01), glass, -0.447, 0.375],
    // straps: around the head, and over the top
    [new THREE.CylinderGeometry(0.25, 0.256, 0.06, 40, 1, true).scale(1, 1, 1.03), fabric, HEAD.x, 0.385],
    [new THREE.CylinderGeometry(0.252, 0.252, 0.06, 32, 1, true, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), fabric, HEAD.x, HEAD.y],
  ];
  return () => {
    const headset = new THREE.Group();
    for (const [geometry, material, x, y] of parts) {
      const part = new THREE.Mesh(geometry, material);
      part.position.set(x, y, 0);
      headset.add(part);
    }
    return headset;
  };
})();

/* ---------- spawn the flock (no initial overlaps) ---------- */

const rand = (min, max) => min + Math.random() * (max - min);
const ducks = [];

// visible half-extents of the window at a given depth
const fovRad = (camera.fov * Math.PI) / 180;
function boundsAt(z) {
  const halfH = Math.tan(fovRad / 2) * (CAM_Z - z);
  return { halfW: halfH * safeAspect(), halfH };
}

function spawnDuck() {
  const duck = makeDuck();
  // the first few wear a headset; they are bigger and nearer, so it can be seen
  const gamer = duckTemplate && ducks.length < CONFIG.headsets;
  if (gamer) duck.add(makeHeadset());
  const [small, big] = CONFIG.duckSize;
  const scale = rand(gamer ? small + (big - small) * 0.6 : small, big);
  duck.scale.setScalar(scale);

  const radius = 1.0 * scale; // rough bounding sphere of the duck

  // rejection-sample a spawn spot that doesn't overlap the others
  for (let tries = 0; tries < 40; tries++) {
    const z = rand(gamer ? -1.4 : CONFIG.depth[0], CONFIG.depth[1]);
    const b = boundsAt(z);
    duck.position.set(
      rand(-b.halfW + radius, b.halfW - radius),
      rand(-b.halfH + radius, b.halfH - radius),
      z
    );
    if (ducks.every((o) => duck.position.distanceTo(o.position) > radius + o.userData.radius + 0.3)) break;
  }

  // spawn in a completely random orientation — ducks tumble freely
  duck.rotation.set(rand(-0.4, 0.4), gamer ? Math.PI / 2 + rand(-0.9, 0.9) : rand(0, Math.PI * 2), rand(-0.4, 0.4));
  duck.userData = {
    vel: new THREE.Vector3(rand(-0.5, 0.5), rand(-0.3, 0.3), rand(-0.2, 0.2)),
    angVel: new THREE.Vector3(rand(-0.7, 0.7), rand(-0.7, 0.7), rand(-0.7, 0.7)),
    radius,
    scale,
    gamer,
    poked: Infinity, // seconds since the last click on this duck
    mass: scale * scale * scale,
    phase: rand(0, Math.PI * 2),
    bobSpeed: rand(0.6, 1.2),
    wanderSeed: rand(0, 100),
  };

  // Every duck is on the back canvas. Those near the camera also get a copy on
  // the front one, faded per duck — hence their own materials.
  const canFront = duck.position.z > -1.5;
  duck.userData.front = 0; // 0 = behind the page, 1 = fully in front
  duck.userData.materials = [];
  if (canFront) {
    duck.traverse((o) => {
      if (!o.isMesh) return;
      const { onBeforeCompile } = o.material; // clone() leaves this out
      o.material = o.material.clone();
      o.material.onBeforeCompile = onBeforeCompile;
      if (o.material.name === "Outline") outlineMaterials.add(o.material);
      o.material.transparent = true; // set once: toggling it needs a shader recompile
      duck.userData.materials.push(o.material);
    });
  }
  duck.userData.canFront = canFront;

  ducks.push(duck);
  scene.add(duck);
}

for (let i = 0; i < CONFIG.duckCount; i++) spawnDuck();

// Secret-mode API: grow or shrink the flock live. Geometry and textures are
// shared with the template, so only a duck's own materials need disposing. The
// count is never persisted, so a reload always returns to CONFIG.duckCount.
function setDuckCount(n) {
  n = Math.max(1, Math.min(300, Math.round(n) || CONFIG.duckCount));
  while (ducks.length > n) {
    const duck = ducks.pop();
    scene.remove(duck);
    duck.userData.materials.forEach((m) => {
      m.dispose();
      outlineMaterials.delete(m);
    });
  }
  while (ducks.length < n) spawnDuck();
  return ducks.length;
}

/* ---------- dust motes (atmospheric depth behind the ducks) ----------
   A field of soft points spread through depth. Fog fades the far ones into
   the background and size-attenuation shrinks them, so the flat backdrop
   reads as deep space rather than a solid colour. */
function makeDustSprite() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.4, "rgba(255,255,255,0.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const DUST = {
  count: Math.min(reducedMotion ? 240 : 460, isMobile ? 160 : Infinity),
  spreadX: 44,
  spreadY: 28,
  depth: [-15, 3], // z range — behind, among and just in front of the flock
  swim: reducedMotion ? 0.06 : 0.16, // gentle wandering drift
  mouseRadius: 3.0, // world-space reach of the cursor push
  mouseForce: reducedMotion ? 8 : 20, // lighter than the ducks — motes scatter, not launch
  scrollFactor: 0.9, // dust rides the scroll slightly lighter than the ducks
  damping: 0.8,
  maxSpeed: reducedMotion ? 1.5 : 5,
};

const dustVel = new Float32Array(DUST.count * 3); // per-mote velocity
const dustSeed = new Float32Array(DUST.count); // per-mote wander phase

const dust = (() => {
  const positions = new Float32Array(DUST.count * 3);
  for (let i = 0; i < DUST.count; i++) {
    positions[i * 3 + 0] = rand(-DUST.spreadX / 2, DUST.spreadX / 2);
    positions[i * 3 + 1] = rand(-DUST.spreadY / 2, DUST.spreadY / 2);
    positions[i * 3 + 2] = rand(DUST.depth[0], DUST.depth[1]);
    dustSeed[i] = rand(0, 100);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.13,
    map: makeDustSprite(),
    color: 0xfff1cf, // warm, matching the site's palette
    transparent: true,
    opacity: 0.5,
    depthWrite: false, // faint motes shouldn't occlude the ducks
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    fog: true,
  });
  const points = new THREE.Points(geo, mat);
  points.layers.set(BACK_LAYER); // behind the page, never on the front canvas
  points.renderOrder = 1; // after the ducks, so motes can float in front of them
  return points;
})();
dust.layers.set(DUST_LAYER); // drawn after the ducks, so it isn't blurred with them
scene.add(dust);

// Per-mote physics: the same forces the ducks feel — wandering drift, cursor
// push, scroll drag — just lighter. No collisions, and positions wrap at the
// field edges so a big cursor shove never empties the scene.
function updateDust(t, dt) {
  const pos = dust.geometry.attributes.position.array;
  const damp = Math.max(0, 1 - DUST.damping * dt);
  const hx = DUST.spreadX / 2;
  const hy = DUST.spreadY / 2;
  const zMin = DUST.depth[0];
  const zMax = DUST.depth[1];
  const zSpan = zMax - zMin;

  let ox, oy, oz, rdx, rdy, rdz; // mouse ray origin + direction
  if (mouseActive) {
    raycaster.setFromCamera(mouseNDC, camera);
    ox = raycaster.ray.origin.x;
    oy = raycaster.ray.origin.y;
    oz = raycaster.ray.origin.z;
    rdx = raycaster.ray.direction.x;
    rdy = raycaster.ray.direction.y;
    rdz = raycaster.ray.direction.z;
  }

  for (let i = 0; i < DUST.count; i++) {
    const ix = i * 3;
    let px = pos[ix], py = pos[ix + 1], pz = pos[ix + 2];
    let vx = dustVel[ix], vy = dustVel[ix + 1], vz = dustVel[ix + 2];
    const s = dustSeed[i];

    // wandering drift (per-mote pseudo-noise, like the ducks' swim)
    vx += Math.sin(t * 0.29 + s) * DUST.swim * dt;
    vy += Math.sin(t * 0.23 + s * 1.7) * DUST.swim * 0.7 * dt;
    vz += Math.sin(t * 0.17 + s * 0.6) * DUST.swim * 0.5 * dt;

    // cursor push: distance from the mouse ray, at any depth
    if (mouseActive) {
      const wx = px - ox, wy = py - oy, wz = pz - oz;
      const along = wx * rdx + wy * rdy + wz * rdz;
      const rx = wx - rdx * along, ry = wy - rdy * along, rz = wz - rdz * along;
      const dist = Math.hypot(rx, ry, rz);
      if (dist < DUST.mouseRadius && dist > 0.001) {
        const falloff = 1 - dist / DUST.mouseRadius;
        const f = (DUST.mouseForce * falloff * falloff * dt) / dist;
        vx += rx * f;
        vy += ry * f;
        vz += rz * f;
      }
    }

    // scroll drag — same impulse the ducks receive
    vy += scrollPush * DUST.scrollFactor;

    // drag + speed cap
    vx *= damp;
    vy *= damp;
    vz *= damp;
    const sp = Math.hypot(vx, vy, vz);
    if (sp > DUST.maxSpeed) {
      const k = DUST.maxSpeed / sp;
      vx *= k;
      vy *= k;
      vz *= k;
    }

    // integrate + wrap
    px += vx * dt;
    py += vy * dt;
    pz += vz * dt;
    if (px > hx) px -= DUST.spreadX;
    else if (px < -hx) px += DUST.spreadX;
    if (py > hy) py -= DUST.spreadY;
    else if (py < -hy) py += DUST.spreadY;
    if (pz > zMax) pz -= zSpan;
    else if (pz < zMin) pz += zSpan;

    pos[ix] = px;
    pos[ix + 1] = py;
    pos[ix + 2] = pz;
    dustVel[ix] = vx;
    dustVel[ix + 1] = vy;
    dustVel[ix + 2] = vz;
  }
  dust.geometry.attributes.position.needsUpdate = true;
}

/* ---------- wireframe grid ----------
   The floor of an empty 3D scene, curving up into a back wall like a studio
   backdrop, that behaves like water: the cursor presses a dent into it, clicks send
   out rings, ducks leave wakes. It is one flat mesh and one draw call. The height of
   every point follows a simple wave equation on the CPU; the lines are drawn by the
   fragment shader. */
const GRID = {
  floor: -5.6, // height of the floor
  front: 4, // z where it starts, below the window
  bend: -10, // z where it starts to curve up
  radius: 7, // of that curve
  top: 17, // height of the wall
  line: 1.5, // distance between lines
  step: isMobile ? 0.5 : 0.4, // distance between simulated points
  speed: 7.5, // of the waves
  damping: 0.75, // lower = rings travel further
  settle: 2.2, // pull back to flat
  press: 1.5, // depth of the dent under the cursor
  pressSize: 1.15,
  click: 42, // speed of the drop
  duckPress: 0.6,
  scroll: 0.0035, // how far the lines slide per scrolled px
};

// The side view of the surface: position and normal at a distance v along it.
const GRID_FLAT = GRID.front - GRID.bend;
const GRID_CURVE = (GRID.radius * Math.PI) / 2;
const GRID_LENGTH = GRID_FLAT + GRID_CURVE + GRID.top - (GRID.floor + GRID.radius);
function gridProfile(v, out) {
  if (v < GRID_FLAT) {
    out.y = GRID.floor; out.z = GRID.front - v; out.ny = 1; out.nz = 0;
  } else if (v < GRID_FLAT + GRID_CURVE) {
    const a = (v - GRID_FLAT) / GRID.radius;
    out.ny = Math.cos(a); out.nz = Math.sin(a);
    out.y = GRID.floor + GRID.radius * (1 - out.ny); out.z = GRID.bend - GRID.radius * out.nz;
  } else {
    out.y = GRID.floor + GRID.radius + v - GRID_FLAT - GRID_CURVE; out.z = GRID.bend - GRID.radius; out.ny = 0; out.nz = 1;
  }
  return out;
}
const _profile = { y: 0, z: 0, ny: 0, nz: 0 };

// The point on the surface closest to (y, z), as a distance along it; returns [v, distance].
function nearestOnGrid(y, z) {
  const cy = GRID.floor + GRID.radius;
  if (z >= GRID.bend) {
    const wall = z - (GRID.bend - GRID.radius);
    if (y - GRID.floor <= wall || y < cy) return [GRID.front - z, y - GRID.floor];
    return [GRID_FLAT + GRID_CURVE + y - cy, wall];
  }
  if (y >= cy) return [GRID_FLAT + GRID_CURVE + y - cy, z - (GRID.bend - GRID.radius)];
  const a = Math.atan2(GRID.bend - z, cy - y);
  return [GRID_FLAT + a * GRID.radius, GRID.radius - Math.hypot(GRID.bend - z, cy - y)];
}

// The point of the surface under a screen position (-1 … 1), or null.
const _ray = new THREE.Vector3();
function gridUnder(x, y) {
  _ray.set(x, y, 0.5).unproject(camera).sub(camera.position);
  const slope = _ray.y / -_ray.z;
  const c = camera.position;
  const above = (v) => {
    gridProfile(v, _profile);
    return (_profile.y - c.y) / (c.z - _profile.z) - slope;
  };
  let low = 0;
  let high = GRID_LENGTH;
  if (above(low) > 0 || above(high) < 0) return null;
  for (let i = 0; i < 18; i++) {
    const mid = (low + high) / 2;
    if (above(mid) < 0) low = mid;
    else high = mid;
  }
  gridProfile(low, _profile);
  return { u: c.x + (_ray.x / -_ray.z) * (c.z - _profile.z), v: low };
}

const grid = CONFIG.grid && (() => {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      slide: { value: 0 },
      cursor: { value: new THREE.Vector3() }, // place on the surface, and strength
      px: { value: 1 }, // canvas pixels per CSS pixel
    },
    vertexShader: `
      attribute vec2 place; // across, along
      attribute float height;
      varying vec2 vPlace;
      varying float vHeight;
      void main() {
        vPlace = place;
        vHeight = height;
        gl_Position = projectionMatrix * viewMatrix * vec4(position + normal * height, 1.0);
      }`,
    fragmentShader: `
      uniform float slide, px;
      uniform vec3 cursor;
      varying vec2 vPlace;
      varying float vHeight;
      void main() {
        vec2 at = (vPlace - vec2(0.0, slide)) / ${GRID.line.toFixed(2)};
        vec2 perPixel = max(fwidth(at), 1e-5);
        vec2 off = abs(fract(at - 0.5) - 0.5) / perPixel; // pixels to the nearest lines
        vec2 near = 1.0 - smoothstep(px * 0.5 - 0.5, px * 0.5 + 0.7, off);
        near *= 1.0 - smoothstep(0.12, 0.4, perPixel); // too dense to draw: fade, don't flicker
        float line = max(near.x, near.y);
        float dot = 1.0 - smoothstep(px * 1.4 - 0.5, px * 1.4 + 0.7, length(off));

        float along = vPlace.y / ${GRID_LENGTH.toFixed(2)};
        float fade = smoothstep(0.02, 0.2, along) * (1.0 - 0.55 * smoothstep(0.35, 1.0, along));
        float glow = 1.0 - smoothstep(0.0, 5.0, distance(vPlace, cursor.xy));
        float wave = clamp(abs(vHeight) * 2.4, 0.0, 1.0);

        // still: dim and warm grey. Crests light up yellow, troughs red.
        vec3 color = mix(vec3(0.62, 0.6, 0.56), vHeight > 0.0 ? vec3(0.97, 0.82, 0.38) : vec3(0.88, 0.2, 0.16), min(1.0, wave * 1.6));
        float alpha = line * (0.15 + 0.6 * wave + 0.22 * glow * glow * cursor.z);
        if (dot > 0.0) {
          color = mix(color, vec3(0.97, 0.82, 0.38), dot * 0.7);
          alpha = max(alpha, dot * (0.3 + 0.5 * wave + 0.3 * glow * cursor.z));
        }
        alpha *= fade;
        gl_FragColor = vec4(color * alpha, alpha);
      }`,
    side: THREE.DoubleSide,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    // Painted underneath whatever the canvas already holds: behind the ducks' soft
    // blurred edges too.
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneMinusDstAlphaFactor,
    blendDst: THREE.OneFactor,
  });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2; // last
  mesh.layers.set(DUST_LAYER);
  scene.add(mesh);

  const g = { mesh, uniforms: material.uniforms, cols: 0, rows: Math.round(GRID_LENGTH / GRID.step) + 1, last: null };
  g.dv = GRID_LENGTH / (g.rows - 1);
  // just wide enough for the window, so a phone simulates far fewer points
  g.build = () => {
    const half = Math.tan(fovRad / 2) * (CAM_Z - GRID.bend + GRID.radius) * safeAspect() + 1.5;
    const cols = Math.min(220, Math.ceil((half * 2) / GRID.step) + 1);
    if (cols === g.cols) return;
    g.cols = cols;
    g.left = (-(cols - 1) * GRID.step) / 2;
    const count = cols * g.rows;
    const position = new Float32Array(count * 3);
    const normal = new Float32Array(count * 3);
    const place = new Float32Array(count * 2);
    const index = [];
    for (let r = 0; r < g.rows; r++) {
      const p = gridProfile(r * g.dv, _profile);
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const x = g.left + c * GRID.step;
        position.set([x, p.y, p.z], i * 3);
        normal.set([0, p.ny, p.nz], i * 3);
        place.set([x, r * g.dv], i * 2);
        if (r && c) index.push(i - cols - 1, i - cols, i, i - cols - 1, i, i - 1);
      }
    }
    mesh.geometry.dispose();
    mesh.geometry = new THREE.BufferGeometry();
    mesh.geometry.setIndex(index);
    mesh.geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
    mesh.geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    mesh.geometry.setAttribute("place", new THREE.BufferAttribute(place, 2));
    g.height = new THREE.BufferAttribute(new Float32Array(count), 1);
    g.height.setUsage(THREE.DynamicDrawUsage);
    mesh.geometry.setAttribute("height", g.height);
    g.speed = new Float32Array(count);
  };
  g.build();
  return g;
})();

// Run fn(index, weight 0 … 1) for the points in a soft circle around a place.
function gridAround(u, v, radius, fn) {
  const reach = radius * 2;
  const c0 = Math.max(1, Math.ceil((u - reach - grid.left) / GRID.step));
  const c1 = Math.min(grid.cols - 2, Math.floor((u + reach - grid.left) / GRID.step));
  const r0 = Math.max(1, Math.ceil((v - reach) / grid.dv));
  const r1 = Math.min(grid.rows - 2, Math.floor((v + reach) / grid.dv));
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const du = (grid.left + c * GRID.step - u) / radius;
      const dv = (r * grid.dv - v) / radius;
      const d = du * du + dv * dv;
      if (d < 4) fn(r * grid.cols + c, Math.exp(-d * 1.6));
    }
  }
}

// Push the surface down to a depth, as something resting on it would.
function pressGrid(u, v, radius, depth, amount) {
  const h = grid.height.array;
  gridAround(u, v, radius, (i, w) => {
    const target = -depth * w;
    if (h[i] <= target) return; // already deeper
    h[i] += (target - h[i]) * amount * w;
    grid.speed[i] *= 1 - amount * w;
  });
}

// A drop: the middle is knocked down and the ring travels outwards.
function splashGrid(u, v, strength) {
  if (!grid || reducedMotion) return;
  // down in the middle, up around it, so the ring has a crest as well as a trough
  gridAround(u, v, 1.6, (i, w) => {
    const change = strength * w * (1 + Math.log(w));
    grid.speed[i] = Math.max(-strength, Math.min(strength, grid.speed[i] - change)); // however often you click
  });
}

function updateGrid(dt) {
  if (!grid) return;
  const { uniforms, cols, rows, speed } = grid;
  const h = grid.height.array;
  uniforms.px.value = backRenderer.getPixelRatio();

  // scrolling moves the lines along the surface, slower than the page
  if (!reducedMotion) uniforms.slide.value += (scrollY * GRID.scroll - uniforms.slide.value) * (1 - Math.exp(-10 * dt));

  // the cursor drags its dent along; fast moves are filled in between two frames
  const spot = mouseActive && !reducedMotion ? gridUnder(mouseNDC.x, mouseNDC.y) : null;
  const light = uniforms.cursor.value;
  if (spot) {
    const from = grid.last || spot;
    const du = spot.u - from.u;
    const dv = spot.v - from.v;
    const n = Math.min(14, Math.ceil(Math.hypot(du, dv) / 0.5) || 1);
    const amount = 1 - Math.exp(-14 * dt);
    for (let k = 1; k <= n; k++) pressGrid(from.u + (du * k) / n, from.v + (dv * k) / n, GRID.pressSize, GRID.press, amount);
    light.x = spot.u;
    light.y = spot.v;
  }
  grid.last = spot;
  light.z += ((spot ? 1 : 0) - light.z) * (1 - Math.exp(-6 * dt));

  // ducks press it too, the closer the deeper
  for (const duck of ducks) {
    const { x, y, z } = duck.position;
    const r = duck.userData.radius;
    const [v, distance] = nearestOnGrid(y, z);
    const depth = GRID.duckPress * r * Math.exp(-Math.max(0, distance - r) / 1.3);
    if (depth > 0.04) pressGrid(x, v, r * 0.9, depth, 1 - Math.exp(-8 * dt));
  }

  // the wave equation: every point is pulled towards the average of its neighbours
  const steps = Math.max(1, Math.ceil(dt * 60 - 0.01));
  const step = dt / steps;
  const k = (GRID.speed / GRID.step) ** 2 * step;
  const keep = Math.exp(-GRID.damping * step);
  for (let n = 0; n < steps; n++) {
    for (let r = 1; r < rows - 1; r++) {
      // waves run out near the edges instead of bouncing back
      const edgeRow = Math.min(r, rows - 1 - r) < 6 ? 0.93 : 1;
      for (let c = 1, i = r * cols + 1; c < cols - 1; c++, i++) {
        const edge = c < 6 || c > cols - 7 ? 0.93 : edgeRow;
        const around = h[i - 1] + h[i + 1] + h[i - cols] + h[i + cols] - 4 * h[i];
        speed[i] = (speed[i] + around * k - h[i] * GRID.settle * step) * keep * edge;
      }
    }
    for (let i = 0; i < h.length; i++) h[i] += speed[i] * step;
  }
  grid.height.needsUpdate = true;
}

/* ---------- input: cursor + scroll ---------- */

const mouseNDC = new THREE.Vector2(10, 10); // offscreen until first move
const raycaster = new THREE.Raycaster();
let mouseActive = false;
let mouseStir = 0; // 0 = resting, 1 = sweeping fast; fades in tick()
let hoverTarget = null; // element under a real mouse, for the duck cursor

addEventListener("pointermove", (e) => {
  mouseStir = Math.min(1, mouseStir + Math.hypot(e.movementX, e.movementY) / 300);
  hoverTarget = e.pointerType === "mouse" ? e.target : null;
  mouseNDC.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  mouseActive = true;
});
addEventListener("pointerleave", () => (mouseActive = false));
document.documentElement.addEventListener("pointerleave", () => (hoverTarget = null)); // left the window
// touch has no hover: when the finger lifts, the "cursor" is gone — without
// this a single tap would push ducks away from that spot forever
addEventListener("pointerup", (e) => {
  if (e.pointerType !== "mouse") mouseActive = false;
});
addEventListener("pointercancel", () => (mouseActive = false));

// scrolling drags the flock: content moves up -> ducks get pushed up too
let lastScrollY = scrollY;
let scrollImpulse = 0;
let scrollPush = 0; // the part of it that acts in this frame
addEventListener("scroll", () => {
  scrollImpulse += (scrollY - lastScrollY) * CONFIG.scrollForce;
  lastScrollY = scrollY;
});

addEventListener("resize", () => {
  camera.aspect = safeAspect();
  camera.updateProjectionMatrix();
  backRenderer.setSize(innerWidth, innerHeight);
  frontRenderer.setSize(innerWidth, innerHeight);
  frontEmpty = false; // resizing wiped it
  lens.resize();
  if (grid) grid.build();
});

/* ---------- text / content avoidance ----------
   Keep the ducks off the readable areas of the page. We project each duck to
   screen pixels and push it out of any content rectangle — the same idea as
   the cursor push, but done in 2D screen space against the DOM layout. */
const AVOID_SELECTOR = [
  ".hero-inner", ".about-text", ".section-head", ".category-blurb", ".sub-title",
  ".project-card", ".project-row", ".xp-item", ".edu-item", ".skill-group",
  ".lang-item", ".contact-card",
].join(",");
// What front ducks may never cover. In the hero that's the actual text, photo
// and buttons, so they can still drift over the empty parts of its panel.
const COVER_SELECTOR = [
  "#hero-role", "#hero-name", "#hero-tagline", "#hero-location",
  ".hero .btn", ".hero-portrait", ".about-text", ".section-head", ".category-blurb",
  ".sub-title", ".pill", ".project-card", ".project-row", ".xp-item", ".info-col", ".contact-card", ".site-footer",
].join(",");

// Rects are measured in page coordinates now and then, and only shifted by the
// scroll position each frame — exact while scrolling, without a layout read.
function trackRects(selector) {
  const nodes = [...document.querySelectorAll(selector)];
  let page = [];
  return {
    rects: [],
    measure() {
      page = nodes
        .map((n) => n.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0) // hidden by the category filter
        .map((r) => ({ left: r.left, right: r.right, top: r.top + scrollY, bottom: r.bottom + scrollY }));
    },
    shift() {
      const y = scrollY;
      this.rects = page
        .map((r) => ({ left: r.left, right: r.right, top: r.top - y, bottom: r.bottom - y }))
        .filter((r) => r.bottom > -200 && r.top < innerHeight + 200);
    },
  };
}
const avoid = trackRects(AVOID_SELECTOR);
const cover = trackRects(COVER_SELECTOR);

const _proj = new THREE.Vector3();
function avoidText(duck, dt) {
  const d = duck.userData;
  _proj.copy(duck.position).project(camera); // world -> normalized device coords
  const sx = (_proj.x * 0.5 + 0.5) * innerWidth;
  const sy = (-_proj.y * 0.5 + 0.5) * innerHeight;
  const m = CONFIG.textMargin;

  for (const r of avoid.rects) {
    // closest point on the rect to the duck's screen position
    const cx = Math.max(r.left, Math.min(sx, r.right));
    const cy = Math.max(r.top, Math.min(sy, r.bottom));
    const dx = sx - cx;
    const dy = sy - cy;
    const dist = Math.hypot(dx, dy); // 0 when the duck is over the rect
    if (dist >= m) continue;

    let nx, ny;
    if (dist < 0.5) {
      // over the rect — shove out the nearest edge
      const l = sx - r.left, rr = r.right - sx, t = sy - r.top, b = r.bottom - sy;
      if (Math.min(l, rr) < Math.min(t, b)) { nx = l < rr ? -1 : 1; ny = 0; }
      else { nx = 0; ny = t < b ? -1 : 1; }
    } else {
      nx = dx / dist;
      ny = dy / dist;
    }
    const falloff = 1 - dist / m;
    const f = CONFIG.textForce * falloff * falloff * dt;
    d.vel.x += nx * f; // screen +x        -> world +x
    d.vel.y += -ny * f; // screen +y (down) -> world -y
  }
}

// Fade a near duck between the front canvas and the back one. It is drawn on
// both, so away from the content the switch is invisible; where a panel is in
// between, the duck appears to dip behind the frosted glass.
function updateDepth(duck, dt) {
  const d = duck.userData;
  if (!d.canFront) return;
  const { x: sx, y: sy, r } = screenCircle(duck);
  const reach = r + CONFIG.coverMargin;

  const covers = cover.rects.some((r) => {
    const dx = sx - Math.max(r.left, Math.min(sx, r.right));
    const dy = sy - Math.max(r.top, Math.min(sy, r.bottom));
    return dx * dx + dy * dy < reach * reach;
  });
  // distance blur only exists on the back canvas, so a duck leaves the front one before it starts
  const inFocus = duck.position.z > CONFIG.focus[0] + 0.3;
  const step = dt / CONFIG.coverFade;
  d.front = Math.max(0, Math.min(1, d.front + (covers || !inFocus ? -step : step)));
}

/* Lens blur for the back canvas. The distant ducks are drawn into a texture with
   their depth, then copied to the canvas while each pixel is averaged over a
   circle that grows with distance. That is by far the most expensive thing on the
   page, so only a small square around each of them is copied, not the whole
   screen. Near ducks and dust are drawn straight to the canvas afterwards; the
   copy passes the depth along, so everything still hides what is behind it. */
function setSharp(duck, sharp) {
  const d = duck.userData;
  if (d.sharp === sharp) return;
  d.sharp = sharp;
  duck.traverse((o) => {
    o.layers.disable(sharp ? BACK_LAYER : SHARP_LAYER);
    o.layers.enable(sharp ? SHARP_LAYER : BACK_LAYER);
  });
}

const lens = (() => {
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  target.depthTexture = new THREE.DepthTexture(1, 1);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      tColor: { value: target.texture },
      tDepth: { value: target.depthTexture },
      px: { value: new THREE.Vector2() }, // one CSS pixel, in texture coordinates
      near: { value: camera.near },
      far: { value: camera.far },
      focus: { value: new THREE.Vector2(CAM_Z - CONFIG.focus[0], CAM_Z - CONFIG.focus[1]) },
      blur: { value: CONFIG.blur },
    },
    vertexShader: `
      attribute vec4 square; // centre and half size, in texture coordinates
      varying vec2 vUv;
      void main() {
        vUv = square.xy + position.xy * square.zw;
        gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
      }`,
    fragmentShader: `
      #include <packing>
      varying vec2 vUv;
      uniform sampler2D tColor, tDepth;
      uniform vec2 px, focus;
      uniform float near, far, blur;

      // blur radius of whatever is at uv, in CSS px; -1 where there is nothing
      float radiusAt(vec2 uv) {
        float depth = texture2D(tDepth, uv).x;
        if (depth > 0.9999) return -1.0;
        return blur * smoothstep(focus.x, focus.y, -perspectiveDepthToViewZ(depth, near, far));
      }
      vec2 spiral(int i) { // evenly spread points in a unit circle
        float a = float(i) * 2.39996;
        return vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / 20.0);
      }

      void main() {
        vec4 color = texture2D(tColor, vUv);
        float own = radiusAt(vUv);
        float r = own;
        if (own < 0.0) // empty pixel: a blurred duck close by may spill into it
          for (int i = 0; i < 20; i++) r = max(r, radiusAt(vUv + spiral(i) * blur * px));
        if (r > 0.15) {
          float n = 1.0;
          for (int i = 0; i < 20; i++) {
            vec2 uv = vUv + spiral(i) * r * px;
            float other = radiusAt(uv);
            if (other >= 0.0 && other < r * 0.5) continue; // a sharp duck in front must not smear
            color += texture2D(tColor, uv);
            n += 1.0;
          }
          color /= n;
        }
        // colours arrive multiplied by alpha; tone mapping needs them plain
        gl_FragColor = vec4(color.rgb / max(color.a, 0.0001), color.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb *= gl_FragColor.a;
        gl_FragDepth = texture2D(tDepth, vUv).x;
      }`,
    blending: THREE.NoBlending,
    depthFunc: THREE.AlwaysDepth,
  });
  const MAX_DUCKS = 300;
  const plane = new THREE.PlaneGeometry(2, 2);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute("position", plane.attributes.position);
  const squares = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DUCKS * 4), 4);
  squares.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("square", squares);
  const copy = new THREE.Mesh(geometry, material);
  copy.frustumCulled = false;

  // Sort the ducks into blurred and sharp ones, and frame the blurred ones.
  function frame() {
    let n = 0;
    for (const duck of ducks) {
      const sharp = duck.position.z > CONFIG.focus[0];
      setSharp(duck, sharp);
      if (sharp) continue;
      const { x, y, r } = screenCircle(duck);
      const squash = Math.max(duck.scale.x, duck.scale.y) / duck.userData.scale;
      const half = r * 1.1 * Math.max(1, squash) + CONFIG.blur + 2;
      squares.setXYZW(n++, x / innerWidth, 1 - y / innerHeight, half / innerWidth, half / innerHeight);
    }
    geometry.instanceCount = n;
    squares.needsUpdate = true;
  }
  const size = new THREE.Vector2();
  return {
    enabled: !isMobile && CONFIG.blur > 0, // phones skip the extra pass
    resize() {
      backRenderer.getDrawingBufferSize(size);
      target.setSize(size.x, size.y);
      material.uniforms.px.value.set(1 / innerWidth, 1 / innerHeight);
    },
    render() {
      frame();
      backRenderer.setRenderTarget(target);
      backRenderer.render(scene, camera);
      backRenderer.setRenderTarget(null);
      backRenderer.render(copy, camera);
      camera.layers.set(SHARP_LAYER);
      camera.layers.enable(DUST_LAYER);
      backRenderer.autoClear = false;
      backRenderer.render(scene, camera);
      backRenderer.autoClear = true;
    },
  };
})();
lens.resize();

/* Quality safety net: if the device can't hold a smooth frame rate, step down —
   first the blur, then the resolution. It never steps back up, so no flicker.
   Some browsers cap every page at 30 fps (battery saving). Lower quality can't
   help there, so before the first step it holds the picture still for a few
   frames: if they are just as far apart with nothing to draw, it isn't us. */
const RATIOS = [1.5, 1.25];
const pace = { frames: 0, time: 0, limit: 1 / 40, probe: null, probed: false };
function watchPace(frameTime) {
  if (frameTime > 0.25) return; // tab was in the background
  pace.frames++;
  pace.time += frameTime;
  if (pace.time < 2) return;
  const slow = pace.time / pace.frames > pace.limit;
  pace.frames = pace.time = 0;
  if (!slow) return;
  if (!pace.probed) {
    pace.probe = [];
    return;
  }
  if (lens.enabled) {
    lens.enabled = false;
    return;
  }
  const lower = RATIOS.find((r) => r < backRenderer.getPixelRatio());
  if (lower) [backRenderer, frontRenderer].forEach((r) => r.setPixelRatio(lower));
}

// True while the frames above are being timed; tick() draws nothing then.
function probing(frameTime) {
  if (!pace.probe) return false;
  pace.probe.push(frameTime);
  if (pace.probe.length < 9) return true;
  const idle = pace.probe.slice(3).sort((a, b) => a - b)[3]; // the first ones still finish old work
  pace.limit = Math.max(pace.limit, idle * 1.25);
  pace.probed = true;
  pace.probe = null;
  return false;
}

let frontEmpty = false;
function renderLayers() {
  useEnvironment(BACK_LAYER);
  camera.layers.set(BACK_LAYER);
  if (lens.enabled) {
    lens.render();
  } else {
    camera.layers.enable(SHARP_LAYER);
    camera.layers.enable(DUST_LAYER);
    backRenderer.render(scene, camera);
  }

  // same ducks again, at their front opacity
  let anyFront = false;
  for (const duck of ducks) {
    const d = duck.userData;
    if (!d.canFront) continue;
    const front = d.front > 0;
    anyFront ||= front;
    d.materials.forEach((m) => (m.opacity = d.front));
    if (d.onFront === front) continue;
    d.onFront = front;
    duck.traverse((o) => (front ? o.layers.enable(FRONT_LAYER) : o.layers.disable(FRONT_LAYER)));
  }
  // an empty front canvas is drawn once, then left alone
  if (!anyFront && frontEmpty) {
    for (const duck of ducks) duck.userData.materials.forEach((m) => (m.opacity = 1));
    return;
  }
  frontEmpty = !anyFront;
  camera.layers.set(FRONT_LAYER);
  useEnvironment(FRONT_LAYER);
  frontRenderer.render(scene, camera);
  for (const duck of ducks) {
    duck.userData.materials.forEach((m) => (m.opacity = 1));
  }
}

/* ---------- clicking ducks ---------- */

// Projected circle of a duck, in screen pixels.
function screenCircle(duck) {
  _proj.copy(duck.position).project(camera);
  return {
    x: (_proj.x * 0.5 + 0.5) * innerWidth,
    y: (-_proj.y * 0.5 + 0.5) * innerHeight,
    r: (duck.userData.radius * innerHeight) / (2 * Math.tan(fovRad / 2) * (CAM_Z - duck.position.z)),
  };
}

// Real controls keep their clicks, and ducks hidden behind solid panels don't count.
const DUCK_BLOCKERS = [
  "a", "button", "input", "video", ".site-header", ".project-card", ".project-row", ".xp-item", ".edu-item",
  ".skill-group", ".lang-item", ".contact-card", ".hero-portrait", ".secret-panel", ".modal-backdrop",
].join(",");

// The nearest duck at a screen position, or null.
function duckAt(x, y, target) {
  if (target instanceof Element && target.closest(DUCK_BLOCKERS)) return null;
  let best = null;
  for (const duck of ducks) {
    const c = screenCircle(duck);
    if (Math.hypot(x - c.x, y - c.y) > c.r + CONFIG.pokeHalo) continue;
    if (!best || duck.position.z > best.position.z) best = duck;
  }
  return best;
}

const ripples = [];
const rippleGeo = new THREE.RingGeometry(0.965, 1, 64);

function addRipple(duck, delay) {
  const ring = new THREE.Mesh(
    rippleGeo,
    new THREE.MeshBasicMaterial({ color: 0xffe58a, transparent: true, opacity: 0, depthWrite: false, fog: false })
  );
  ring.position.copy(duck.position);
  ring.layers.set(SHARP_LAYER); // like the ducks, never over the content
  ring.userData = { age: -delay, radius: duck.userData.radius };
  ripples.push(ring);
  scene.add(ring);
}

function updateRipples(dt) {
  const life = 0.9; // seconds
  const growth = reducedMotion ? 0.5 : 2.4; // in duck radii
  for (let i = ripples.length - 1; i >= 0; i--) {
    const ring = ripples[i];
    const d = ring.userData;
    d.age += dt;
    const k = d.age / life;
    if (k >= 1) {
      scene.remove(ring);
      ring.material.dispose();
      ripples.splice(i, 1);
      continue;
    }
    if (k < 0) continue; // second ring waits its turn
    const eased = 1 - (1 - k) * (1 - k);
    ring.scale.setScalar(d.radius * (0.9 + growth * eased));
    ring.material.opacity = 0.65 * (1 - k);
    ring.quaternion.copy(camera.quaternion); // always face the viewer
  }
}

function pokeDuck(duck) {
  const d = duck.userData;
  d.poked = 0;
  tmp.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
  d.angVel.addScaledVector(tmp, CONFIG.pokeSpin);
  splashGrid(duck.position.x, nearestOnGrid(duck.position.y, duck.position.z)[0], GRID.click * 0.8);
  addRipple(duck, 0);
  if (!reducedMotion) addRipple(duck, 0.16);
}

// Jelly wobble: flat at first, then a few shrinking bounces back to shape.
function updateSquash(duck, dt) {
  const d = duck.userData;
  if (d.poked === Infinity) return;
  d.poked += dt;
  if (d.poked > 1.4) {
    d.poked = Infinity;
    duck.scale.setScalar(d.scale);
    return;
  }
  const s = CONFIG.pokeSquash * Math.exp(-4 * d.poked) * Math.cos(16 * d.poked);
  duck.scale.set(d.scale * (1 + s * 0.5), d.scale * (1 - s), d.scale * (1 + s * 0.5));
}

addEventListener("click", (e) => {
  if (!e.detail) return; // keyboard-triggered clicks have no position
  const duck = duckAt(e.clientX, e.clientY, e.target);
  if (duck) return pokeDuck(duck);
  if (!grid || (e.target instanceof Element && e.target.closest(DUCK_BLOCKERS))) return;
  const spot = gridUnder((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
  if (spot) splashGrid(spot.u, spot.v, GRID.click);
});

/* ---------- selection box ----------
   Point at a duck and corner brackets snap around it, like a selected object in a
   3D editor. It hints that ducks can be clicked. One box is enough: it moves to
   whichever duck is under the cursor, and turns and squashes along with it. */
const selection = (() => {
  const LINE = 2; // px
  const box = new THREE.Box3().setFromObject(makeDuck(), true); // of a duck at scale 1
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const arm = Math.min(size.x, size.y, size.z) * 0.26;

  const material = new THREE.MeshBasicMaterial({
    color: 0xfff6dc, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false,
  });
  const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, 24); // 3 at each corner
  bars.frustumCulled = false;
  bars.renderOrder = 3; // over the grid
  bars.position.copy(center);
  const holder = new THREE.Group();
  holder.add(bars);
  holder.visible = false;
  scene.add(holder);

  let duck = null;
  let shown = 0; // 0 … 1
  let speed = 0;
  const at = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const noTurn = new THREE.Quaternion();

  // bars keep the same width on screen, however far or big the duck is
  function fit() {
    const pxSize = (2 * Math.tan(fovRad / 2) * (CAM_Z - duck.position.z)) / innerHeight;
    const width = (LINE * pxSize) / duck.userData.scale;
    let n = 0;
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
      for (const axis of ["x", "y", "z"]) {
        at.set((x * size.x) / 2, (y * size.y) / 2, (z * size.z) / 2);
        at[axis] -= Math.sign(at[axis]) * (arm / 2 - width / 2);
        scale.setScalar(width);
        scale[axis] = arm;
        bars.setMatrixAt(n++, matrix.compose(at, noTurn, scale));
      }
    }
    bars.instanceMatrix.needsUpdate = true;
  }

  return {
    holder,
    get duck() { return duck; },
    update(over, dt) {
      if (over && over !== duck) {
        duck = over;
        shown = speed = 0;
        fit();
      }
      if (!duck) return;
      if (reducedMotion) {
        shown += ((over ? 1 : 0) - shown) * (1 - Math.exp(-12 * dt));
      } else if (over) {
        const h = dt / 4; // a quick spring: closes in, a touch too far, and settles
        for (let i = 0; i < 4; i++) {
          speed += ((1 - shown) * 420 - speed * 26) * h;
          shown += speed * h;
        }
      } else {
        speed = 0;
        shown *= Math.exp(-14 * dt);
      }
      if ((!over && shown < 0.02) || !ducks.includes(duck)) {
        duck = null;
        holder.visible = false;
        return;
      }
      holder.visible = true;
      holder.position.copy(duck.position);
      holder.quaternion.copy(duck.quaternion);
      holder.scale.copy(duck.scale).multiplyScalar(1.06 + (reducedMotion ? 0 : (1 - shown) * 0.4));
      material.opacity = Math.max(0, Math.min(1, shown));
      // on the same canvases as the duck itself
      bars.layers.set(SHARP_LAYER);
      if (duck.userData.front > 0) bars.layers.enable(FRONT_LAYER);
    },
  };
})();

/* ---------- physics ---------- */

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const closest = new THREE.Vector3();
const _spinQ = new THREE.Quaternion();

// Ducks are bottom-heavy: whatever knocked them over, they roll back upright,
// wobble a little and settle into a slow sway. Turning left/right stays free.
const _up = new THREE.Vector3();
const _upTarget = new THREE.Vector3();
function rightDuck(duck, t, dt) {
  const d = duck.userData;
  const grip = 1 - Math.exp(-2 * d.poked); // let a clicked duck finish its spin first
  _up.set(0, 1, 0).applyQuaternion(duck.quaternion);
  _upTarget
    .set(
      Math.sin(t * 0.5 + d.wanderSeed) * CONFIG.sway,
      1,
      0.12 + Math.sin(t * 0.37 + d.wanderSeed * 1.6) * CONFIG.sway // leaning slightly towards the viewer
    )
    .normalize();
  const angle = _up.angleTo(_upTarget);
  tmp.crossVectors(_up, _upTarget);
  if (tmp.lengthSq() < 1e-6) tmp.set(0, 0, angle > 1 ? 1 : 0); // exactly upside down: pick a side
  else tmp.normalize();
  d.angVel.addScaledVector(tmp, CONFIG.righting * Math.min(angle, 1.2) * grip * dt);
  const k = Math.max(0, 1 - CONFIG.rightingDamping * grip * dt);
  d.angVel.x *= k;
  d.angVel.z *= k;

  // ducks in a headset look around in the visitor's direction, so it can be seen
  if (d.gamer) {
    _up.set(-1, 0, 0).applyQuaternion(duck.quaternion); // where it looks
    const turn = Math.sin(t * 0.23 + d.wanderSeed) * 0.9 - Math.atan2(_up.x, _up.z);
    d.angVel.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * 1.3 * grip * dt;
    d.angVel.y *= Math.max(0, 1 - grip * dt);
  }
}

function applyForces(duck, t, dt) {
  const d = duck.userData;

  // soft wandering (per-duck pseudo-noise) + gentle buoyant bob
  tmp.set(
    Math.sin(t * 0.31 + d.wanderSeed) + Math.sin(t * 0.13 + d.wanderSeed * 2.7),
    Math.sin(t * 0.27 + d.wanderSeed * 1.3) * 0.6,
    Math.sin(t * 0.17 + d.wanderSeed * 0.7) * 0.5
  );
  d.vel.addScaledVector(tmp, CONFIG.swim * dt);
  d.vel.y += Math.sin(t * d.bobSpeed + d.phase) * CONFIG.buoyancy * dt;

  // lazy ambient tumble + rotational drag
  tmp.set(
    Math.sin(t * 0.21 + d.wanderSeed * 1.9),
    Math.sin(t * 0.16 + d.wanderSeed * 0.6),
    Math.sin(t * 0.11 + d.wanderSeed * 2.2)
  );
  d.angVel.addScaledVector(tmp, CONFIG.spin * dt);
  d.angVel.multiplyScalar(Math.max(0, 1 - CONFIG.spinDamping * dt));
  rightDuck(duck, t, dt);
  // a freshly clicked duck may spin faster, easing back to the normal limit
  const maxSpin = CONFIG.maxSpin + CONFIG.pokeSpin * Math.exp(-2.5 * d.poked);
  if (d.angVel.length() > maxSpin) d.angVel.setLength(maxSpin);

  // cursor push: distance from the mouse ray, at any depth
  if (mouseActive) {
    raycaster.setFromCamera(mouseNDC, camera);
    closest.copy(duck.position).sub(raycaster.ray.origin);
    const along = closest.dot(raycaster.ray.direction);
    closest.copy(raycaster.ray.direction).multiplyScalar(along).add(raycaster.ray.origin);
    tmp.copy(duck.position).sub(closest); // from ray toward duck
    const dist = tmp.length();
    if (dist < CONFIG.mouseRadius) {
      // dead-center hit has no sideways direction — push it deeper instead
      if (dist < 0.05) tmp.set(rand(-0.3, 0.3), rand(-0.3, 0.3), -1);
      const falloff = 1 - dist / CONFIG.mouseRadius;
      d.vel.addScaledVector(tmp.normalize(), CONFIG.mouseForce * mouseStir * falloff * falloff * dt);
      // the shove also sends the duck tumbling
      tmp2.crossVectors(tmp, raycaster.ray.direction);
      d.angVel.addScaledVector(tmp2, CONFIG.mouseForce * mouseStir * falloff * dt * 0.35);
    }
  }

  // scroll drag
  d.vel.y += scrollPush;

  // steer away from text / content areas
  avoidText(duck, dt);

  // water drag + speed cap
  d.vel.multiplyScalar(Math.max(0, 1 - CONFIG.damping * dt));
  if (d.vel.length() > CONFIG.maxSpeed) d.vel.setLength(CONFIG.maxSpeed);
}

function collideDucks() {
  for (let i = 0; i < ducks.length; i++) {
    for (let j = i + 1; j < ducks.length; j++) {
      const a = ducks[i], b = ducks[j];
      const ua = a.userData, ub = b.userData;
      tmp.copy(b.position).sub(a.position);
      const dist = tmp.length();
      const minDist = ua.radius + ub.radius;
      // NaN-proof guard: any weird distance must skip, never fall through
      if (!(dist < minDist) || !(dist > 0.0001)) continue;

      const n = tmp.divideScalar(dist); // collision normal a -> b
      const overlap = minDist - dist;
      const totalMass = ua.mass + ub.mass;

      // separate them proportionally to mass
      a.position.addScaledVector(n, (-overlap * ub.mass) / totalMass);
      b.position.addScaledVector(n, (overlap * ua.mass) / totalMass);

      // elastic impulse along the normal
      const relVel = ub.vel.dot(n) - ua.vel.dot(n);
      if (relVel < 0) {
        const impulse = (-(1 + CONFIG.restitution) * relVel) / totalMass;
        ua.vel.addScaledVector(n, -impulse * ub.mass);
        ub.vel.addScaledVector(n, impulse * ua.mass);

        // glancing hits spin both ducks (torque from tangential slip)
        tmp2.copy(ub.vel).sub(ua.vel).cross(n);
        ua.angVel.addScaledVector(tmp2, impulse * ub.mass * 0.4);
        ub.angVel.addScaledVector(tmp2, -impulse * ua.mass * 0.4);
      }
    }
  }
}

function collideWalls(duck) {
  const d = duck.userData;
  const r = d.radius;

  // self-heal: if anything ever corrupts a duck, respawn it in-bounds
  if (!Number.isFinite(duck.position.x + duck.position.y + duck.position.z)) {
    const bb = boundsAt(-4);
    duck.position.set(rand(-bb.halfW + r, bb.halfW - r), rand(-bb.halfH + r, bb.halfH - r), -4);
    d.vel.set(0, 0, 0);
    d.angVel.set(rand(-0.5, 0.5), rand(-0.5, 0.5), rand(-0.5, 0.5));
  }

  const b = boundsAt(duck.position.z);
  const bottom = grid ? Math.max(-b.halfH, GRID.floor) : -b.halfH; // they float on the grid

  if (duck.position.x > b.halfW - r) {
    duck.position.x = b.halfW - r;
    d.vel.x = -Math.abs(d.vel.x) * CONFIG.restitution;
  } else if (duck.position.x < -b.halfW + r) {
    duck.position.x = -b.halfW + r;
    d.vel.x = Math.abs(d.vel.x) * CONFIG.restitution;
  }

  if (duck.position.y > b.halfH - r) {
    duck.position.y = b.halfH - r;
    d.vel.y = -Math.abs(d.vel.y) * CONFIG.restitution;
  } else if (duck.position.y < bottom + r) {
    duck.position.y = bottom + r;
    d.vel.y = Math.abs(d.vel.y) * CONFIG.restitution;
  }

  if (duck.position.z > CONFIG.depth[1]) {
    duck.position.z = CONFIG.depth[1];
    d.vel.z = -Math.abs(d.vel.z) * CONFIG.restitution;
  } else if (duck.position.z < CONFIG.depth[0]) {
    duck.position.z = CONFIG.depth[0];
    d.vel.z = Math.abs(d.vel.z) * CONFIG.restitution;
  }
}

/* ---------- animation loop ---------- */

const clock = new THREE.Clock();

let frameCount = 0;

/* There is no frame rate limit: the ducks run as fast as the screen refreshes,
   and everything below is scaled by dt so they move the same at 30, 60 or 120
   fps. Only behind an open popup, where they are just a blur, about 30 is plenty. */
let lastFrame = -Infinity;
let nextMeasure = 0;
function tick(now = performance.now()) {
  const popup = document.body.classList.contains("modal-open");
  if (popup && now - lastFrame < 28) {
    requestAnimationFrame(tick);
    return;
  }
  lastFrame = now;
  const frameTime = clock.getDelta();
  if (probing(frameTime)) {
    requestAnimationFrame(tick);
    return;
  }
  // the first second is all loading, and a popup halves the rate on purpose
  if (clock.elapsedTime > 1 && !popup) watchPace(frameTime);
  const dt = Math.min(frameTime, 0.05); // clamp: no physics explosions after tab-switch
  const t = clock.getElapsedTime();

  // re-measure about twice a second to catch layout changes (filters, fonts)
  frameCount++;
  if (t >= nextMeasure) {
    nextMeasure = t + 0.5;
    avoid.measure();
    cover.measure();
  }
  avoid.shift();
  cover.shift();

  // the scroll impulse is spent over a few 60ths of a second, however many frames that is
  const scrollKeep = Math.pow(0.6, dt * 60);
  scrollPush = (scrollImpulse * (1 - scrollKeep)) / 0.4;
  scrollImpulse *= scrollKeep;

  for (const duck of ducks) {
    applyForces(duck, t, dt);
    duck.position.addScaledVector(duck.userData.vel, dt);
  }

  collideDucks();

  for (const duck of ducks) {
    collideWalls(duck);

    // free tumbling: integrate angular velocity (quaternion, no gimbal lock)
    const d = duck.userData;
    const w = d.angVel.length();
    if (w > 0.0001) {
      _spinQ.setFromAxisAngle(tmp.copy(d.angVel).divideScalar(w), w * dt);
      duck.quaternion.premultiply(_spinQ);
    }
    updateDepth(duck, dt);
    updateSquash(duck, dt);
  }
  updateRipples(dt);

  mouseStir *= Math.exp(-3 * dt); // the water calms once the cursor slows

  // the box and a pointer cursor hint that a duck can be clicked
  const over =
    mouseActive && hoverTarget
      ? duckAt((mouseNDC.x * 0.5 + 0.5) * innerWidth, (-mouseNDC.y * 0.5 + 0.5) * innerHeight, hoverTarget)
      : null;
  selection.update(over, dt);
  const pointer = over ? "pointer" : "";
  if (document.body.style.cursor !== pointer) document.body.style.cursor = pointer;

  // dust shares the ducks' 3D space and forces (wander / cursor / scroll)
  updateDust(t, dt);
  updateGrid(dt);

  // soft camera parallax toward the mouse
  // (centred until there is one: mouseNDC starts far offscreen)
  const sway = mouseActive ? CONFIG.parallax : 0;
  const ease = 1 - Math.pow(0.97, dt * 60);
  camera.position.x += (mouseNDC.x * sway - camera.position.x) * ease;
  camera.position.y += (mouseNDC.y * sway - camera.position.y) * ease;
  camera.lookAt(0, 0, 0);

  renderLayers();

  requestAnimationFrame(tick);
}

tick(); // draws the first frame immediately

// debug handle + secret-mode API (harmless in production)
window.__bg3d = { scene, camera, backRenderer, frontRenderer, ducks, dust, selection, grid, GRID, updateGrid, gridUnder, gridProfile, splashGrid, nearestOnGrid, useEnvironment, lens, watchPace, pace, CONFIG, setDuckCount, pokeDuck };
