import * as THREE from 'three';
import type { Fighter, Shot, World } from '../../shared/combat';
import { drawHud } from './hud';

export function createView(scene: THREE.Scene, camera: THREE.Camera, makeJet: (c: string) => THREE.Group) {
  const el = (id: string) => document.getElementById(id)!;
  const radar = el('radar') as HTMLCanvasElement, g = radar.getContext('2d')!;
  const models = new Map<Fighter, THREE.Group>();
  const dots = (color: string, size: number, max: number) => {
    const m = new THREE.InstancedMesh(new THREE.SphereGeometry(size, 5, 4),
      new THREE.MeshBasicMaterial({ color }), max);
    m.frustumCulled = false;
    scene.add(m);
    return m;
  };
  const bullets = dots('#ffe066', 0.7, 200), missiles = dots('#ff4422', 2, 20), flares = dots('#ffffff', 2.5, 40);
  const o = new THREE.Object3D(), v = new THREE.Vector3();
  const put = (m: THREE.InstancedMesh, list: Shot[]) => {
    m.count = Math.min(list.length, m.instanceMatrix.count);
    for (let i = 0; i < m.count; i++) {
      o.position.set(list[i].x, list[i].y, list[i].z); o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  };

  const blasts: { mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>; at: number }[] = [];
  const ball = new THREE.SphereGeometry(1, 10, 8);
  const explode = (at: THREE.Vector3) => {
    const mesh = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color: '#ff9a3c', transparent: true, depthWrite: false }));
    mesh.position.copy(at); scene.add(mesh);
    blasts.push({ mesh, at: performance.now() });
  };

  return (w: World, t: number, info: string) => {
    for (let i = blasts.length - 1; i >= 0; i--) {
      const { mesh, at } = blasts[i], age = (performance.now() - at) / 700;
      mesh.scale.setScalar(4 + age * 26); mesh.material.opacity = Math.max(0, 1 - age);
      if (age >= 1) { scene.remove(mesh); mesh.material.dispose(); blasts.splice(i, 1); }
    }
    for (const [f, m] of models) if (!w.enemies.includes(f)) { if (f.hp <= 0) explode(m.position); scene.remove(m); models.delete(f); }
    for (const e of w.enemies) {
      let m = models.get(e);
      if (!m) { m = makeJet('#b5473c'); models.set(e, m); scene.add(m); }
      const mix = (k: keyof typeof e.jet) => e.prev[k] + (e.jet[k] - e.prev[k]) * t;
      m.position.set(mix('x'), mix('y'), mix('z'));
      m.rotation.set(mix('pitch'), mix('heading'), -mix('bank'));
    }
    put(bullets, w.bullets); put(missiles, w.missiles); put(flares, w.flares);

    const p = w.player;
    drawHud(w, info);
    el('warn').textContent = p.hp <= 0 ? 'Shot down. Respawning…'
      : w.missiles.some(m => m.target === p) ? 'MISSILE! Drop flares'
      : w.enemies.some(e => e.lock > 1) ? 'Enemy locking on' : '';

    // Box around the current target; red once locked.
    const mark = el('mark'), tm = w.target && models.get(w.target);
    if (tm) camera.updateMatrixWorld(), v.copy(tm.position).project(camera);
    mark.style.display = tm && v.z < 1 ? 'block' : 'none';
    mark.style.left = `${(v.x + 1) * 50}%`; mark.style.top = `${(1 - v.y) * 50}%`;
    mark.style.borderColor = p.lock > 0.8 ? '#f33' : '#fff';

    // Radar: your nose is up.
    g.clearRect(0, 0, 140, 140);
    g.strokeStyle = '#9fe8ff55';
    g.beginPath();
    for (const r of [33, 65]) { g.moveTo(70 + r, 70); g.arc(70, 70, r, 0, Math.PI * 2); }
    g.moveTo(70, 70); g.lineTo(24, 24); g.moveTo(70, 70); g.lineTo(116, 24);
    g.stroke();
    const dot = (x: number, z: number, color: string) => {
      const dx = x - p.jet.x, dz = z - p.jet.z, c = Math.cos(p.jet.heading), s = Math.sin(p.jet.heading);
      let rx = (dx * c - dz * s) / 25, ry = (dx * s + dz * c) / 25;
      const k = Math.max(1, Math.hypot(rx, ry) / 65);
      g.fillStyle = color; g.fillRect(70 + rx / k - 3, 70 + ry / k - 3, 6, 6);
    };
    g.fillStyle = '#fff';
    g.beginPath(); g.moveTo(70, 62); g.lineTo(76, 76); g.lineTo(64, 76); g.fill();
    for (const e of w.enemies) dot(e.jet.x, e.jet.z, '#f55');
    for (const m of w.missiles) dot(m.x, m.z, '#fd0');
  };
}
