import * as THREE from 'three';
import { newWorld, stepWorld } from '../../shared/combat';
import { createView } from './view';
import { createNet } from './net';
import { isHome } from './hud';
import { readControls } from './input';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#8fc1e3');
scene.fog = new THREE.Fog('#8fc1e3', 800, 3500);
const camera = new THREE.PerspectiveCamera(70, 1, 1, 5000);
const sun = new THREE.DirectionalLight('#fff2d0', 2);
sun.position.set(1, 2, 1);
scene.add(sun, new THREE.HemisphereLight('#cfe8ff', '#3a5a3a', 1.2));

const flat = (color: string) => new THREE.MeshLambertMaterial({ color, flatShading: true });

const ground = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000), flat('#4d7350'));
ground.rotation.x = -Math.PI / 2;
const grid = new THREE.GridHelper(8000, 80, '#6c936c', '#6c936c');
grid.position.y = 0.5;
scene.add(ground, grid);

// One instanced draw call for all mountains.
const hills = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 6), flat('#6f6a5c'), 80);
const dummy = new THREE.Object3D();
for (let i = 0; i < 80; i++) {
  const a = i * 2.4, r = 400 + (i * 397) % 2800, h = 60 + (i * 53) % 190;
  dummy.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
  dummy.scale.set(h, h, h);
  dummy.updateMatrix();
  hills.setMatrixAt(i, dummy.matrix);
}
scene.add(hills);

// Build each jet once, then clone it so copies share geometry.
const hangar = new Map<string, THREE.Group>();
function makeJet(color: string) {
  if (!hangar.has(color)) hangar.set(color, buildJet(color));
  return hangar.get(color)!.clone();
}
function buildJet(color: string) {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, c: string, y: number, z: number) => {
    const m = new THREE.Mesh(geo, flat(c));
    m.position.set(0, y, z);
    g.add(m);
  };
  add(new THREE.ConeGeometry(1, 5, 6).rotateX(-Math.PI / 2), color, 0, -4);
  add(new THREE.CylinderGeometry(1, 0.8, 6, 6).rotateX(Math.PI / 2), color, 0, 1.5);
  add(new THREE.BoxGeometry(11, 0.2, 2), color, 0, 1.5);
  add(new THREE.BoxGeometry(5, 0.2, 1.2), color, 0, 4);
  add(new THREE.BoxGeometry(0.2, 2.2, 1.4), '#ffb000', 1.4, 4);
  add(new THREE.SphereGeometry(0.7, 6, 4), '#18344a', 0.8, -1.5);
  g.rotation.order = 'YXZ';
  return g;
}
const model = makeJet('#c9d1d8');
scene.add(model);

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const view = createView(scene, camera, makeJet);
const STEP = 1 / 60;
const world = newWorld(), net = createNet();
let last = performance.now(), acc = 0, frames = 0, since = last, fps = 0;
const want = new THREE.Vector3(), look = new THREE.Vector3();

renderer.setAnimationLoop(now => {
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
  last = now;
  acc += dt;
  const controls = readControls(dt);
  if (isHome()) acc = 0; // the AI battle waits on the home screen
  while (acc >= STEP) { if (net.online) net.step(controls, STEP); else stepWorld(world, controls, STEP); acc -= STEP; }
  const active = net.online ? net.world : world;
  const { jet, prev } = active.player;

  // Interpolate between fixed steps for smooth motion.
  const t = acc / STEP;
  const mix = (k: keyof typeof jet) => prev[k] + (jet[k] - prev[k]) * t;
  const pitch = mix('pitch'), heading = mix('heading');
  model.position.set(mix('x'), mix('y'), mix('z'));
  model.rotation.set(pitch, heading, -mix('bank'));

  const fx = -Math.sin(heading) * Math.cos(pitch);
  const fy = Math.sin(pitch);
  const fz = -Math.cos(heading) * Math.cos(pitch);
  want.set(model.position.x - fx * 28, model.position.y - fy * 28 + 8, model.position.z - fz * 28);
  want.y = Math.max(3, want.y);
  camera.position.lerp(want, 1 - Math.exp(-12 * dt));
  look.set(fx, fy, fz).multiplyScalar(30).add(model.position);
  camera.lookAt(look);

  if (++frames && now - since > 500) {
    fps = Math.round(frames * 1000 / (now - since));
    frames = 0; since = now;
    // Trade a little sharpness for speed if the iPad is struggling.
    if (now > 5000 && fps < 45 && renderer.getPixelRatio() > 1) { renderer.setPixelRatio(1); resize(); }
  }
  view(active, net.online ? net.t() : t, `${Math.round(jet.speed * 3.6)} km/h   Altitude ${Math.round(jet.y)} m   ${fps} fps`);
  renderer.render(scene, camera);
});
