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


const DUCK_MODEL = "public/models/bobby.gltf";

const CONFIG = {
  duckCount: 24,
  depth: [-8, 1], // z range (camera sits at z = 14)
  swim: 0.5, // wandering force strength
  buoyancy: 0.35, // gentle bobbing force
  damping: 0.55, // velocity lost per second (water drag)
  restitution: 0.8, // bounciness of collisions
  mouseRadius: 3.4, // world-space reach of the cursor push
  mouseForce: 30, // at full cursor speed; a resting cursor doesn't push, so ducks can be clicked
  pokeSquash: 0.4, // how flat a clicked duck gets (0–1)
  pokeSpin: 11, // extra spin from a click
  pokeHalo: 12, // px of forgiveness around a duck when clicking
  textForce: 3, // strength of the push away from text/content areas (soft — ducks still drift across sometimes)
  coverMargin: 26, // px — front ducks finish sinking behind the page this far before they'd touch content
  coverFade: 0.18, // seconds that takes
  textMargin: 46, // px halo around each content rect where the push applies
  scrollForce: 0.012, // how hard scrolling drags the flock
  maxSpeed: 7,
  spin: 0.5, // ambient tumbling torque
  spinDamping: 0.35,
  maxSpin: 3,
  parallax: 0.4, // camera sway following the mouse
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

// Mobile / small-screen tier: phones can't afford two antialiased 2x-DPR
// canvases with a full flock. Fewer ducks & motes, no antialias, capped
// pixel ratio, no parallax (there's no cursor to follow on touch).
const isMobile =
  window.matchMedia("(pointer: coarse)").matches || Math.min(innerWidth, innerHeight) < 560;
if (isMobile) {
  CONFIG.duckCount = 12;
  CONFIG.parallax = 0;
  CONFIG.textMargin = 28; // content spans nearly the full width on phones
}

/* ---------- stage ---------- */

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x0c0d11, 14, 30);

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
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: !isMobile });
  r.setClearColor(0x000000, 0); // transparent — page glows show through
  r.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1.25 : 2));
  r.setSize(innerWidth, innerHeight);
  r.toneMapping = THREE.ACESFilmicToneMapping;
  c.appendChild(r.domElement);
  return r;
}
const BACK_LAYER = 0;
const FRONT_LAYER = 1;
const backRenderer = makeLayer("bg3d-back", "-1");
const frontRenderer = makeLayer("bg3d-front", "40");

/* image-based environment lighting so PBR/metallic materials in the
   model read correctly (a metalness-1 material is black without this) */
const pmrem = new THREE.PMREMGenerator(backRenderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

/* near-neutral lights — let the model's own texture colors show,
   with just a hint of the site's warm/red mood.
   enableAll() so they light ducks on both the back and front layers. */
const ambient = new THREE.AmbientLight(0xfff6e0, 0.35);
scene.add(ambient);
const key = new THREE.DirectionalLight(0xffffff, 1.2);
key.position.set(6, 8, 10);
scene.add(key);
const rim = new THREE.DirectionalLight(0xd84433, 0.5);
rim.position.set(-8, -4, -6);
scene.add(rim);
[ambient, key, rim].forEach((l) => l.layers.enableAll());

/* ---------- the duck ---------- */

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

    obj.material = obj.material.clone();

    if (obj.material.map) {
      obj.material.map.colorSpace = THREE.SRGBColorSpace;
    }

    obj.material.needsUpdate = true;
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
  const scale = rand(0.45, 1.05);
  duck.scale.setScalar(scale);

  const radius = 1.0 * scale; // rough bounding sphere of the duck

  // rejection-sample a spawn spot that doesn't overlap the others
  for (let tries = 0; tries < 40; tries++) {
    const z = rand(CONFIG.depth[0], CONFIG.depth[1]);
    const b = boundsAt(z);
    duck.position.set(
      rand(-b.halfW + radius, b.halfW - radius),
      rand(-b.halfH + radius, b.halfH - radius),
      z
    );
    if (ducks.every((o) => duck.position.distanceTo(o.position) > radius + o.userData.radius + 0.3)) break;
  }

  // spawn in a completely random orientation — ducks tumble freely
  duck.rotation.set(rand(0, Math.PI * 2), rand(0, Math.PI * 2), rand(0, Math.PI * 2));
  duck.userData = {
    vel: new THREE.Vector3(rand(-0.5, 0.5), rand(-0.3, 0.3), rand(-0.2, 0.2)),
    angVel: new THREE.Vector3(rand(-0.7, 0.7), rand(-0.7, 0.7), rand(-0.7, 0.7)),
    radius,
    scale,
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
      o.material = o.material.clone();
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
    duck.userData.materials.forEach((m) => m.dispose());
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
  points.renderOrder = -1;
  return points;
})();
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
    vy += scrollImpulse * DUST.scrollFactor;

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
// touch has no hover: when the finger lifts, the "cursor" is gone — without
// this a single tap would push ducks away from that spot forever
addEventListener("pointerup", (e) => {
  if (e.pointerType !== "mouse") mouseActive = false;
});
addEventListener("pointercancel", () => (mouseActive = false));

// scrolling drags the flock: content moves up -> ducks get pushed up too
let lastScrollY = scrollY;
let scrollImpulse = 0;
addEventListener("scroll", () => {
  scrollImpulse += (scrollY - lastScrollY) * CONFIG.scrollForce;
  lastScrollY = scrollY;
});

addEventListener("resize", () => {
  camera.aspect = safeAspect();
  camera.updateProjectionMatrix();
  backRenderer.setSize(innerWidth, innerHeight);
  frontRenderer.setSize(innerWidth, innerHeight);
});

/* ---------- text / content avoidance ----------
   Keep the ducks off the readable areas of the page. We project each duck to
   screen pixels and push it out of any content rectangle — the same idea as
   the cursor push, but done in 2D screen space against the DOM layout. */
const AVOID_SELECTOR = [
  ".hero-inner", ".about-text", ".section-head", ".group-head",
  ".project-card", ".xp-item", ".edu-item", ".skill-group",
  ".lang-item", ".contact-card",
].join(",");
// What front ducks may never cover. In the hero that's the actual text, photo
// and buttons, so they can still drift over the empty parts of its panel.
const COVER_SELECTOR = [
  "#hero-role", "#hero-name", "#hero-tagline", "#hero-location",
  ".hero .btn", ".hero-portrait", ".about-text", ".section-head", ".group-head",
  ".pill", ".project-card", ".xp-item", ".info-col", ".contact-card", ".site-footer",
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
  const step = dt / CONFIG.coverFade;
  d.front = Math.max(0, Math.min(1, d.front + (covers ? -step : step)));
}

function renderLayers() {
  camera.layers.set(BACK_LAYER);
  backRenderer.render(scene, camera);

  // same ducks again, at their front opacity
  for (const duck of ducks) {
    const d = duck.userData;
    if (!d.canFront) continue;
    d.materials.forEach((m) => (m.opacity = d.front));
    duck.traverse((o) => (d.front > 0 ? o.layers.enable(FRONT_LAYER) : o.layers.disable(FRONT_LAYER)));
  }
  camera.layers.set(FRONT_LAYER);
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
  "a", "button", "input", "video", ".site-header", ".project-card", ".xp-item", ".edu-item",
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
  ring.layers.set(BACK_LAYER); // like the ducks, never over the content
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
  if (duck) pokeDuck(duck);
});

/* ---------- physics ---------- */

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const closest = new THREE.Vector3();
const _spinQ = new THREE.Quaternion();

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
  d.vel.y += scrollImpulse;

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
  } else if (duck.position.y < -b.halfH + r) {
    duck.position.y = -b.halfH + r;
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

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05); // clamp: no physics explosions after tab-switch
  const t = clock.getElapsedTime();

  // re-measure about twice a second to catch layout changes (filters, fonts)
  if (frameCount++ % 30 === 0) {
    avoid.measure();
    cover.measure();
  }
  avoid.shift();
  cover.shift();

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

  // pointer cursor over a duck hints that it can be clicked
  if (frameCount % 6 === 0) {
    const over =
      mouseActive && hoverTarget &&
      duckAt((mouseNDC.x * 0.5 + 0.5) * innerWidth, (-mouseNDC.y * 0.5 + 0.5) * innerHeight, hoverTarget);
    document.body.style.cursor = over ? "pointer" : "";
  }

  scrollImpulse *= 0.6; // impulse fades quickly after the scroll stops

  // dust shares the ducks' 3D space and forces (wander / cursor / scroll)
  updateDust(t, dt);

  // soft camera parallax toward the mouse
  camera.position.x += (mouseNDC.x * CONFIG.parallax - camera.position.x) * 0.03;
  camera.position.y += (mouseNDC.y * CONFIG.parallax - camera.position.y) * 0.03;
  camera.lookAt(0, 0, 0);

  renderLayers();

  requestAnimationFrame(tick);
}

tick(); // draws the first frame immediately

// debug handle + secret-mode API (harmless in production)
window.__bg3d = { scene, camera, backRenderer, frontRenderer, ducks, dust, CONFIG, setDuckCount, pokeDuck };
