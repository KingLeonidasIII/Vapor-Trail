// One height function for the graphics and the physics, so they always agree.
export function height(x: number, z: number) {
  const n = Math.sin(x * 0.0021) * Math.cos(z * 0.0017) + 0.5 * Math.sin((x + z) * 0.0043 + 1.7)
    + 0.25 * Math.sin(x * 0.011) * Math.sin(z * 0.009);
  return Math.max(0, n - 0.15) * 150;
}
