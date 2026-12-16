// The surface of a tracker model under its battery indicator: where it is, which way it faces and how it
// bends. Measured with rays over the indicator's whole area and averaged (a fitted curved surface), so an
// uneven triangle, a seam or a logo under one spot doesn't tilt the indicator.
// Works in the model's own units, as shown (see fitModel in ModelViewer).
import { Group, Matrix4, Mesh, Ray, Vector3 } from 'three';

/** Every triangle of [fitted], 9 numbers each, in its own coordinates. Kept with it after the first use. */
function trianglesOf(fitted: Group): Float32Array {
  if (fitted.userData.triangles) return fitted.userData.triangles;
  fitted.updateWorldMatrix(true, true);
  const toFitted = fitted.matrixWorld.clone().invert();
  const all: number[] = [];
  const v = new Vector3();
  fitted.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || mesh.userData.isIndicator) return;
    const matrix = new Matrix4().multiplyMatrices(toFitted, mesh.matrixWorld);
    const position = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.getIndex();
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(matrix);
      all.push(v.x, v.y, v.z);
    }
  });
  const triangles = new Float32Array(all);
  fitted.userData.triangles = triangles;
  return triangles;
}

/** The triangles that come closer than [radius] to [center], so many rays there stay fast. */
function trianglesNear(
  triangles: Float32Array,
  center: Vector3,
  radius: number
): Float32Array {
  const near: number[] = [];
  const c = center.toArray();
  for (let i = 0; i < triangles.length; i += 9) {
    let inside = true;
    for (let axis = 0; axis < 3 && inside; axis++) {
      const p = triangles[i + axis];
      const q = triangles[i + 3 + axis];
      const r = triangles[i + 6 + axis];
      inside =
        Math.min(p, q, r) <= c[axis] + radius && Math.max(p, q, r) >= c[axis] - radius;
    }
    if (inside) for (let k = 0; k < 9; k++) near.push(triangles[i + k]);
  }
  return new Float32Array(near);
}

/**
 * How high above [point] (below: negative) the surface is along [up], looking down at it from [reach]
 * above. With several layers (a strap over the case) the one closest to [point]; null: nothing there.
 */
function heightAt(
  triangles: Float32Array,
  point: Vector3,
  up: Vector3,
  reach: number
): number | null {
  const ray = new Ray(point.clone().addScaledVector(up, reach), up.clone().negate());
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const hit = new Vector3();
  let best: number | null = null;
  for (let i = 0; i < triangles.length; i += 9) {
    a.fromArray(triangles, i);
    b.fromArray(triangles, i + 3);
    c.fromArray(triangles, i + 6);
    if (!ray.intersectTriangle(a, b, c, true, hit)) continue;
    const height = reach - hit.distanceTo(ray.origin);
    if (best === null || Math.abs(height) < Math.abs(best)) best = height;
  }
  return best;
}

/** Solves [m]·x = [y] (Gauss); null when it can't be told. */
function solve(m: number[][], y: number[]): number[] | null {
  const n = y.length;
  const rows = m.map((row, i) => [...row, y[i]]);
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++)
      if (Math.abs(rows[r][i]) > Math.abs(rows[pivot][i])) pivot = r;
    if (Math.abs(rows[pivot][i]) < 1e-12) return null;
    [rows[i], rows[pivot]] = [rows[pivot], rows[i]];
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = rows[r][i] / rows[i][i];
      for (let k = i; k <= n; k++) rows[r][k] -= f * rows[i][k];
    }
  }
  return rows.map((row, i) => row[n] / row[i]);
}

/** A piece of surface: h(u, v) = height + slope·(u, v) + bend·(u², u·v, v²), from its middle. */
interface Fit {
  bend: [number, number, number];
  slope: [number, number];
  height: number;
}

/** [samples]: [u, v, h]. The ones that don't follow the rest (a logo, an edge) hardly count. */
function fitSurface(
  samples: [number, number, number][],
  radius: number,
  tolerance: number
): Fit | null {
  if (samples.length < 12) return null;
  const terms = samples.map(([u, v]) => {
    const x = u / radius;
    const y = v / radius;
    return [x * x, x * y, y * y, x, y, 1];
  });
  let weights = samples.map(() => 1);
  let found: number[] = [];
  for (let pass = 0; pass < 6; pass++) {
    const m = Array.from({ length: 6 }, () => new Array<number>(6).fill(0));
    const y = new Array<number>(6).fill(0);
    terms.forEach((t, s) => {
      for (let i = 0; i < 6; i++) {
        y[i] += weights[s] * t[i] * samples[s][2];
        for (let k = 0; k < 6; k++) m[i][k] += weights[s] * t[i] * t[k];
      }
    });
    // A little pull to flat, for the bend across the short side, which few samples tell about.
    for (let i = 0; i < 3; i++) m[i][i] += samples.length * 1e-4;
    const solved = solve(m, y);
    if (!solved) return null;
    found = solved;
    weights = terms.map((t, s) => {
      const off = t.reduce((sum, term, i) => sum + term * solved[i], -samples[s][2]);
      return 1 / (1 + (off / tolerance) ** 2);
    });
  }
  const [a, b, c, d, e, f] = found;
  return {
    bend: [a / radius ** 2, b / radius ** 2, c / radius ** 2],
    slope: [d / radius, e / radius],
    height: f,
  };
}

/** The surface under an indicator. */
export interface Surface {
  /** The middle, on the surface. */
  center: Vector3;
  /** Which way it faces there. */
  normal: Vector3;
  /** How much it curves from the middle along [direction] (unit, on the surface); < 0: bulges. */
  curvature: (direction: Vector3) => number;
  /** The most the surface sticks out above [points] along the normal, up to [limit]. */
  reliefOver: (points: Vector3[], limit: number) => number;
}

/**
 * Finds the surface of [fitted] seen from outside along [facing] at [position]. [frame] gives the
 * indicator's row and the way across it on a surface facing some way; [length] and [width] are the area
 * it covers. [millimetre]: one, in the model's units.
 */
export function surfaceUnder(
  fitted: Group,
  position: Vector3,
  facing: Vector3,
  frame: (normal: Vector3) => { along: Vector3; across: Vector3 },
  length: number,
  width: number,
  millimetre: number
): Surface {
  const all = trianglesOf(fitted);
  const half = (fitted.userData.size as Vector3).clone().multiplyScalar(0.5);
  const center = position.clone();
  const found = heightAt(all, position, facing, half.length() * 2 + position.length());
  if (found !== null) center.addScaledVector(facing, found);
  // Beside the model: next to its edge rather than far away from it.
  else center.clamp(half.clone().negate(), half);

  const halfLength = length / 2;
  const halfWidth = Math.max(width * 0.75, 1.5 * millimetre);
  const radius = Math.hypot(halfLength, halfWidth);
  const near = trianglesNear(all, center, radius * 2.5);
  const normal = facing.clone();
  let axes = frame(normal);
  let bend: Fit['bend'] = [0, 0, 0];

  // First seen along the model's axis, then straight onto the surface that was found.
  for (const steepest of [1.5, 0.7]) {
    axes = frame(normal);
    const samples: [number, number, number][] = [];
    for (let i = -8; i <= 8; i++)
      for (let j = -4; j <= 4; j++) {
        const u = (i / 8) * halfLength;
        const v = (j / 4) * halfWidth;
        const point = center
          .clone()
          .addScaledVector(axes.along, u)
          .addScaledVector(axes.across, v);
        const h = heightAt(near, point, normal, radius * 2);
        const limit = steepest * Math.hypot(u, v) + millimetre / 2;
        if (h !== null && Math.abs(h) < limit) samples.push([u, v, h]);
      }
    const fit = fitSurface(samples, radius, 0.1 * millimetre);
    if (!fit) break;
    center.addScaledVector(normal, fit.height);
    normal
      .addScaledVector(axes.along, -fit.slope[0])
      .addScaledVector(axes.across, -fit.slope[1])
      .normalize();
    bend = fit.bend;
  }

  const strongest = 1 / (3 * millimetre);
  return {
    center,
    normal,
    curvature: (direction) => {
      const u = direction.dot(axes.along);
      const v = direction.dot(axes.across);
      const k = 2 * (bend[0] * u * u + bend[1] * u * v + bend[2] * v * v);
      return Math.min(Math.max(k, -strongest), strongest);
    },
    reliefOver: (points, limit) =>
      points.reduce((most, point) => {
        const h = heightAt(near, point, normal, limit);
        return h === null ? most : Math.max(most, h);
      }, 0),
  };
}
