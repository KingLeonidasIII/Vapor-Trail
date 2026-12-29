import * as THREE from 'three';
import { newWorld, stepWorld } from '../../shared/combat';
import { createView } from './view';
import { createNet } from './net';
import { addScenery, makeJet } from './scenery';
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

addScenery(scene);
const model = makeJet('#c9d1d8');
scene.add(model);

function resize() {
  const { clientWidth: w, clientHeight: h } = renderer.domElement;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
// iPadOS can report the old size just after rotating, so measure again.
addEventListener('orientationchange', () => setTimeout(resize, 400));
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
  camera.position.lerp(want, 1 - Math.exp(-9 * dt));
  look.set(fx, fy, fz).multiplyScalar(30).add(model.position);
  camera.lookAt(look);
  camera.rotateZ(-mix('bank') * 0.35); // lean into turns
  camera.fov = 66 + (jet.speed - 70) * 0.08;
  camera.updateProjectionMatrix();
  model.getObjectByName('flame')!.scale.z = 0.25 + controls.throttle * (0.9 + Math.random() * 0.2);

  if (++frames && now - since > 500) {
    fps = Math.round(frames * 1000 / (now - since));
    frames = 0; since = now;
    // Trade a little sharpness for speed if the iPad is struggling.
    if (now > 5000 && fps < 45 && renderer.getPixelRatio() > 1) { renderer.setPixelRatio(1); resize(); }
  }
  view(active, net.online ? net.t() : t, `${Math.round(jet.speed * 3.6)} km/h   Altitude ${Math.round(jet.y)} m   ${fps} fps`);
  renderer.render(scene, camera);
});
