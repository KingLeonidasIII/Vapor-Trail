import * as THREE from 'three';
import { height } from '../../shared/terrain';

const HAZE = '#b9d2e4';

export function addScenery(scene: THREE.Scene) {
  scene.fog = new THREE.Fog(HAZE, 900, 4200);

  // Sky: a gradient dome that travels with the camera.
  const dome = new THREE.SphereGeometry(3000, 24, 16);
  const top = new THREE.Color('#2f6db5'), low = new THREE.Color(HAZE), c = new THREE.Color();
  const paint = (g: THREE.BufferGeometry, pick: (y: number) => THREE.Color) => {
    const p = g.attributes.position, colors: number[] = [];
    for (let i = 0; i < p.count; i++) colors.push(...pick(p.getY(i)).toArray());
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  };
  paint(dome, y => c.copy(low).lerp(top, Math.min(1, Math.max(0, y / 1400))));
  const sky = new THREE.Mesh(dome, new THREE.MeshBasicMaterial(
    { vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  const sun = new THREE.Mesh(new THREE.SphereGeometry(90, 12, 8),
    new THREE.MeshBasicMaterial({ color: '#fff6d8', fog: false, depthWrite: false }));
  sun.position.set(1200, 1500, 900);
  sky.add(sun);
  sky.renderOrder = -2; sun.renderOrder = -1;
  sky.frustumCulled = false;
  sky.onBeforeRender = (_r, _s, cam) => { sky.position.copy(cam.position); sky.updateMatrixWorld(); };
  scene.add(sky);

  // Terrain coloured by height: water, sand, forest, rock, snow.
  const land = new THREE.PlaneGeometry(10000, 10000, 170, 170).rotateX(-Math.PI / 2);
  const p = land.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
  const bands: [number, THREE.Color][] = ([[0.5, '#2b5f86'], [8, '#b5a47a'], [60, '#48703f'],
    [110, '#5d6b45'], [165, '#77706a'], [999, '#eef2f5']] as const).map(([h, col]): [number, THREE.Color] => [h, new THREE.Color(col)]);
  paint(land, y => bands.find(b => y < b[0])![1]);
  land.computeVertexNormals();
  scene.add(new THREE.Mesh(land, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));

  // Clouds give a sense of speed.
  const clouds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false }), 150);
  const o = new THREE.Object3D();
  for (let i = 0; i < 150; i++) {
    const g = Math.floor(i / 5), a = g * 2.4, r = 300 + (g * 617) % 2800, s = 30 + (i * 37) % 45;
    o.position.set(Math.cos(a) * r + (i % 5) * 45, 520 + (g * 71) % 200 + (i % 2) * 15, Math.sin(a) * r + (i % 3) * 35);
    o.scale.set(s * 1.6, s * 0.55, s);
    o.updateMatrix();
    clouds.setMatrixAt(i, o.matrix);
  }
  scene.add(clouds);
}

const hangar = new Map<string, THREE.Group>();
export function makeJet(color: string) {
  if (!hangar.has(color)) hangar.set(color, buildJet(color));
  return hangar.get(color)!.clone();
}

function buildJet(color: string) {
  const g = new THREE.Group();
  const paint = new THREE.MeshPhongMaterial({ color, shininess: 60, flatShading: true });
  const dark = new THREE.MeshPhongMaterial({ color: '#2b3138', shininess: 30 });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    g.add(mesh);
    return mesh;
  };
  const plate = (points: number[][]) => new THREE.ExtrudeGeometry(
    new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.18, bevelEnabled: false });
  const profile = [[0.55, -4.6], [0.85, -3], [1.05, 0], [0.85, 2.5], [0.55, 4.8], [0, 7.4]];
  add(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 10).rotateX(-Math.PI / 2), paint);
  add(plate([[0, 2.8], [6, -1.8], [6, -2.8], [0, -2.4], [-6, -2.8], [-6, -1.8]]).rotateX(-Math.PI / 2), paint);
  add(plate([[0, -2.6], [2.8, -4.5], [2.8, -5.2], [-2.8, -5.2], [-2.8, -4.5]]).rotateX(-Math.PI / 2), paint);
  for (const side of [-1, 1]) {
    add(plate([[-1.8, 0], [-3.9, 2.6], [-4.8, 2.6], [-4.4, 0]]).rotateY(Math.PI / 2), paint, side * 0.9, 0.5)
      .rotation.z = -side * 0.28;
    add(new THREE.BoxGeometry(0.8, 0.9, 3.6), dark, side * 1.15, -0.35, 0);
  }
  add(new THREE.SphereGeometry(0.62, 10, 8).scale(1, 0.85, 2.4),
    new THREE.MeshPhongMaterial({ color: '#163a55', specular: '#ffffff', shininess: 120 }), 0, 0.8, -2.6);
  add(new THREE.CylinderGeometry(0.55, 0.65, 0.8, 10).rotateX(Math.PI / 2), dark, 0, 0, 4.8);
  add(new THREE.ConeGeometry(0.45, 4, 8).rotateX(Math.PI / 2).translate(0, 0, 2),
    new THREE.MeshBasicMaterial({ color: '#ffa04a', transparent: true, opacity: 0.8,
      blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0, 5.1).name = 'flame';
  g.rotation.order = 'YXZ';
  return g;
}
