// Importing tracker models: GLB/glTF are kept as they are (when not too heavy); STL and OBJ (3D print
// files) are reduced to at most MAX_TRIANGLES, converted from millimetres to metres and saved as GLB.
// Reduction is vertex clustering: fast, good enough for a preview of a tracker case.
// Files keep their own coordinates (nothing is centred here): parts of one tracker exported from the
// same project then fit together, and the viewer centres the whole model.
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
} from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter';
import { IMPORT_COLORS } from './colors';

export const MAX_TRIANGLES = 50_000;
export const ACCEPTED_EXTENSIONS = ['.glb', '.gltf', '.stl', '.obj'];

export type ImportStep = 'reading' | 'reducing' | 'saving';

export class ImportError extends Error {
  constructor(
    public readonly reason: 'format' | 'empty' | 'gltf_external' | 'failed',
    detail?: string
  ) {
    super(detail ?? reason);
  }
}

export interface ImportedModel {
  name: string;
  glb: Blob;
  triangles: number;
  originalTriangles: number;
  /** The colour it was painted with (STL and OBJ have none of their own); null = the file's colours. */
  color: string | null;
}

const tick = () => new Promise((r) => setTimeout(r, 0));

/** [partIndex]: place of the file among the model's parts, picks its colour (STL and OBJ only). */
export async function importModelFile(
  file: File,
  onStep: (step: ImportStep) => void = () => undefined,
  partIndex = 0
): Promise<ImportedModel> {
  const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
  const name = file.name.slice(0, file.name.lastIndexOf('.')) || file.name;
  if (!ACCEPTED_EXTENSIONS.includes(ext)) throw new ImportError('format');
  onStep('reading');
  await tick();
  const data = await file.arrayBuffer();

  let positions: Float32Array;
  let scale = 1;
  if (ext === '.stl') {
    positions = new STLLoader().parse(data).getAttribute('position')
      .array as Float32Array;
    scale = 0.001; // print files are in millimetres
  } else if (ext === '.obj') {
    positions = collectPositions(new OBJLoader().parse(new TextDecoder().decode(data)));
    scale = 0.001;
  } else {
    const gltf = await parseGltf(data);
    const triangles = countTriangles(gltf);
    if (triangles === 0) throw new ImportError('empty');
    if (triangles <= MAX_TRIANGLES * 3) {
      // Light enough: keep the file (materials and colours included).
      const glb =
        ext === '.glb'
          ? new Blob([data], { type: 'model/gltf-binary' })
          : await exportGlb(gltf);
      return { name, glb, triangles, originalTriangles: triangles, color: null };
    }
    positions = collectPositions(gltf);
  }

  const originalTriangles = positions.length / 9;
  if (originalTriangles === 0) throw new ImportError('empty');
  onStep('reducing');
  await tick();
  const geometry = reduce(positions, MAX_TRIANGLES, scale);
  onStep('saving');
  await tick();
  const color = IMPORT_COLORS[partIndex % IMPORT_COLORS.length];
  const mesh = new Mesh(
    geometry,
    new MeshStandardMaterial({ color, roughness: 0.6, metalness: 0 })
  );
  mesh.name = name;
  const glb = await exportGlb(mesh);
  return { name, glb, triangles: geometry.index!.count / 3, originalTriangles, color };
}

async function parseGltf(data: ArrayBuffer): Promise<Object3D> {
  try {
    const gltf = await new GLTFLoader().parseAsync(data, '');
    return gltf.scene;
  } catch (e) {
    // A .gltf that points to separate .bin or texture files cannot be read from a single file.
    throw new ImportError('gltf_external', String(e));
  }
}

function countTriangles(root: Object3D) {
  let n = 0;
  root.traverse((o) => {
    const g = (o as Mesh).geometry as BufferGeometry | undefined;
    if (!(o as Mesh).isMesh || !g) return;
    n += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  });
  return n;
}

/** All triangles of all meshes as a flat list of positions (world space). */
function collectPositions(root: Object3D): Float32Array {
  root.updateMatrixWorld(true);
  const parts: Float32Array[] = [];
  let total = 0;
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const g = (
      mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
    ).applyMatrix4(mesh.matrixWorld);
    const p = g.getAttribute('position').array as Float32Array;
    parts.push(p);
    total += p.length;
  });
  const out = new Float32Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

/**
 * Vertex clustering: snaps vertices to a grid and merges the ones in the same cell, dropping triangles
 * that collapse. The grid is refined while the result stays under the triangle budget.
 * The result keeps the file's coordinates multiplied by [scale]; it has no normals, so viewers shade it
 * flat (crisp edges for a mechanical part).
 */
export function reduce(
  positions: Float32Array,
  maxTriangles: number,
  scale: number
): BufferGeometry {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let a = 0; a < 3; a++) {
      const v = positions[i + a];
      if (v < min[a]) min[a] = v;
      if (v > max[a]) max[a] = v;
    }
  }
  const size = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) || 1;

  let best: { pos: Float32Array; idx: Uint32Array } | null = null;
  if (positions.length / 9 <= maxTriangles) {
    // Light enough already: only join identical vertices, keep every detail.
    best = weld(positions);
  } else {
    // Coarse to fine; keep the finest grid that fits the budget.
    for (const resolution of [96, 160, 256, 400, 640, 1024]) {
      const result = cluster(positions, min, size / resolution, resolution);
      if (result.idx.length / 3 > maxTriangles) break;
      best = result;
    }
    if (!best) best = cluster(positions, min, size / 64, 64);
  }

  const pos = best.pos;
  for (let i = 0; i < pos.length; i++) pos[i] *= scale;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(pos, 3));
  geometry.setIndex(new BufferAttribute(best.idx, 1));
  return geometry;
}

/** Joins vertices with exactly the same position (STL repeats each vertex for every triangle). */
function weld(positions: Float32Array) {
  const ids = new Map<string, number>();
  const pos: number[] = [];
  const idx: number[] = [];
  for (let v = 0; v < positions.length / 3; v++) {
    const x = positions[v * 3];
    const y = positions[v * 3 + 1];
    const z = positions[v * 3 + 2];
    const key = `${x},${y},${z}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = pos.length / 3;
      ids.set(key, id);
      pos.push(x, y, z);
    }
    idx.push(id);
  }
  const triangles: number[] = [];
  for (let t = 0; t < idx.length; t += 3) {
    if (idx[t] === idx[t + 1] || idx[t + 1] === idx[t + 2] || idx[t] === idx[t + 2])
      continue;
    triangles.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(triangles) };
}

function cluster(
  positions: Float32Array,
  min: number[],
  cell: number,
  resolution: number
) {
  const r = resolution + 1;
  const cellOf = new Map<number, number>();
  const sums: number[] = [];
  const counts: number[] = [];
  const vertexCount = positions.length / 3;
  const remap = new Uint32Array(vertexCount);
  for (let v = 0; v < vertexCount; v++) {
    const x = positions[v * 3];
    const y = positions[v * 3 + 1];
    const z = positions[v * 3 + 2];
    const key =
      Math.floor((x - min[0]) / cell) +
      r * (Math.floor((y - min[1]) / cell) + r * Math.floor((z - min[2]) / cell));
    let id = cellOf.get(key);
    if (id === undefined) {
      id = counts.length;
      cellOf.set(key, id);
      counts.push(0);
      sums.push(0, 0, 0);
    }
    counts[id]++;
    sums[id * 3] += x;
    sums[id * 3 + 1] += y;
    sums[id * 3 + 2] += z;
    remap[v] = id;
  }
  const idx: number[] = [];
  const seen = new Set<string>();
  for (let t = 0; t < vertexCount; t += 3) {
    const a = remap[t];
    const b = remap[t + 1];
    const c = remap[t + 2];
    if (a === b || b === c || a === c) continue;
    const key =
      a < b
        ? a < c
          ? `${a},${b},${c}`
          : `${c},${a},${b}`
        : b < c
          ? `${b},${c},${a}`
          : `${c},${a},${b}`;
    if (seen.has(key)) continue;
    seen.add(key);
    idx.push(a, b, c);
  }
  const pos = new Float32Array(counts.length * 3);
  for (let i = 0; i < counts.length; i++) {
    pos[i * 3] = sums[i * 3] / counts[i];
    pos[i * 3 + 1] = sums[i * 3 + 1] / counts[i];
    pos[i * 3 + 2] = sums[i * 3 + 2] / counts[i];
  }
  return { pos, idx: new Uint32Array(idx) };
}

async function exportGlb(object: Object3D | Group): Promise<Blob> {
  const result = await new GLTFExporter().parseAsync(object, { binary: true });
  return new Blob([result as ArrayBuffer], { type: 'model/gltf-binary' });
}
