// A tracker model for the headset's Home. Home draws SlimeQuest's trackers the way it draws controllers, so
// it wants a model built like theirs: a body and a small "batteryIndicator" mesh, both on bones, with KTX2
// textures. One of the system's own controller models (read on the headset while the app runs) gives the
// bones and the dots' texture; the shapes and the colours come from the user's model.
import {
  Box3,
  Color,
  Matrix3,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { systemControllerModel } from '@/components/slimequest/bridge';
import { BatteryView } from './batteryDots';
import { reduce } from './import';
import { loadTrackerModel } from './ModelViewer';
import { ResolvedModel } from './store';

/**
 * Triangles of a whole tracker in Home (a controller there has about 4 000). More can't be seen on
 * something this small, and up to ten trackers are drawn at once, over everything else.
 */
const MAX_TRIANGLES = 16_000;
/** Home's index buffers have 16 bits. */
const MAX_VERTICES = 65_535;
/** Part of the models' names (homeModels.ts): files made in another way get other names. */
export const MODEL_FORMAT = 1;
/** Edges sharper than this stay sharp. */
const CREASE = Math.cos((35 * Math.PI) / 180);
/** Colours in the body's texture: one column of 4×4 blocks each. */
const MAX_COLORS = 16;
const FLOATS = 5126;
const BYTES = 5121;
const SHORTS = 5123;

interface Shape {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}
const emptyShape = (): Shape => ({ positions: [], normals: [], uvs: [], indices: [] });

/** The model's longest, middle and shortest sides as shown (X, Y, Z), in metres, at 100 %. */
export async function modelDimensions(model: ResolvedModel): Promise<Vector3> {
  const fitted = await loadTrackerModel(model);
  return (fitted.userData.size as Vector3)
    .clone()
    .multiplyScalar(fitted.userData.metresPerUnit as number);
}

/**
 * [model] as a GLB for Home, in metres, centred; null when the system's own model can't be read. Without
 * [reflections] it is matte. (Change MODEL_FORMAT when the same input starts giving another file.)
 */
export async function makeHeadsetModel(
  model: ResolvedModel,
  battery: BatteryView | null,
  reflections = true
): Promise<Uint8Array | null> {
  const controller = systemControllerModel();
  if (!controller) return null;

  const fitted = await loadTrackerModel(model, undefined, { battery });
  fitted.updateMatrixWorld(true);
  const toMetres = new Matrix4().makeScale(
    ...(fitted.scale
      .toArray()
      .map((s) => (fitted.userData.metresPerUnit as number) / s) as [
      number,
      number,
      number,
    ])
  );

  const meshes: Mesh[] = [];
  const dots = emptyShape();
  fitted.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    if (mesh.userData.isIndicator) addMesh(dots, mesh, toMetres);
    else meshes.push(mesh);
  });

  const triangles = meshes.reduce((n, m) => n + triangleCount(m), 0);
  const colors: { color: Color; roughness: number }[] = [];
  let body = emptyShape();
  for (let budget = Math.min(triangles, MAX_TRIANGLES); ; budget *= 0.7) {
    body = emptyShape();
    colors.length = 0;
    for (const mesh of meshes) {
      const material = (
        Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
      ) as MeshStandardMaterial;
      const column = Math.min(colors.length, MAX_COLORS - 1);
      colors[column] = {
        color: material.color ?? new Color(1, 1, 1),
        roughness: reflections ? (material.roughness ?? 0.6) : 1,
      };
      const share = Math.ceil((triangleCount(mesh) / triangles) * budget);
      addMesh(body, mesh, toMetres, share, (column + 0.5) / MAX_COLORS);
    }
    if (body.positions.length / 3 <= MAX_VERTICES) break;
  }
  return buildGlb(
    Uint8Array.from(atob(controller), (c) => c.charCodeAt(0)),
    body,
    dots,
    colors
  );
}

/**
 * A bone of the skeleton for Home: a long diamond along Y, thickest near its start (the top). It is 1 m long
 * and thick, and drawn as long and thick as the real bone.
 */
export function makeBoneModel(): Uint8Array | null {
  const controller = systemControllerModel();
  if (!controller) return null;
  const body = emptyShape();
  const thickest = 0.5 - 0.12;
  const around = [0, 1, 2, 3].map((i) => {
    const angle = ((i + 0.5) * Math.PI) / 2;
    return [Math.sin(angle) * 0.5, thickest, Math.cos(angle) * 0.5];
  });
  around.forEach((from, i) => {
    const to = around[(i + 1) % 4];
    // Straight to the side: what Home does to normals of something stretched would spoil any other.
    const angle = ((i + 1) * Math.PI) / 2;
    const normal = [Math.sin(angle), 0, Math.cos(angle)];
    for (const corner of [from, to, [0, 0.5, 0], to, from, [0, -0.5, 0]]) {
      body.indices.push(body.positions.length / 3);
      body.positions.push(...corner);
      body.normals.push(...normal);
      body.uvs.push(0.5 / MAX_COLORS, 0.5);
    }
  });
  return buildGlb(
    Uint8Array.from(atob(controller), (c) => c.charCodeAt(0)),
    body,
    emptyShape(),
    [{ color: new Color('#ece6f5'), roughness: 0.7 }]
  );
}

// ---- shapes -----------------------------------------------------------------------------------

const triangleCount = ({ geometry: g }: Mesh) =>
  (g.index ? g.index.count : g.getAttribute('position').count) / 3;

/** Adds [mesh] to [shape] in metres, with at most about [maxTriangles]; [u]: where its colour is. */
function addMesh(
  shape: Shape,
  mesh: Mesh,
  toMetres: Matrix4,
  maxTriangles = Infinity,
  u?: number
) {
  const matrix = toMetres.clone().multiply(mesh.matrixWorld);
  let geometry = mesh.geometry;
  const first = shape.positions.length / 3;
  const point = new Vector3();

  // Its own normals are kept when all of it is.
  const normals = geometry.getAttribute('normal');
  if (normals && triangleCount(mesh) <= maxTriangles) {
    const turn = new Matrix3().getNormalMatrix(matrix);
    const positions = geometry.getAttribute('position');
    const uvs = geometry.getAttribute('uv');
    for (let i = 0; i < positions.count; i++) {
      shape.positions.push(
        ...point.fromBufferAttribute(positions, i).applyMatrix4(matrix).toArray()
      );
      shape.normals.push(
        ...point
          .fromBufferAttribute(normals, i)
          .applyMatrix3(turn)
          .normalize()
          .toArray()
      );
      // glTF counts a picture's rows from the top, three.js from the bottom.
      if (u === undefined) shape.uvs.push(uvs.getX(i), 1 - uvs.getY(i));
      else shape.uvs.push(u, 0.5);
    }
    const count = geometry.index ? geometry.index.count : positions.count;
    for (let i = 0; i < count; i++)
      shape.indices.push(first + (geometry.index ? geometry.index.getX(i) : i));
    return;
  }

  if (geometry.index) geometry = geometry.toNonIndexed();
  geometry = reduce(
    geometry.clone().applyMatrix4(matrix).getAttribute('position')
      .array as Float32Array,
    maxTriangles,
    1
  );
  addWithNormals(
    shape,
    geometry.getAttribute('position').array,
    geometry.index!.array,
    u ?? 0
  );
}

/** Adds a surface without normals: smooth, but edges sharper than CREASE stay. */
function addWithNormals(
  shape: Shape,
  positions: ArrayLike<number>,
  indices: ArrayLike<number>,
  u: number
) {
  const corner = (i: number) => new Vector3().fromArray(positions, indices[i] * 3);
  const faces: { normal: Vector3; weighted: Vector3 }[] = [];
  const around: number[][] = Array.from({ length: positions.length / 3 }, () => []);
  for (let i = 0; i < indices.length; i += 3) {
    const a = corner(i);
    // As long as the triangle is big: bigger ones count more.
    const weighted = corner(i + 1)
      .sub(a)
      .cross(corner(i + 2).sub(a));
    for (let k = 0; k < 3; k++) around[indices[i + k]].push(faces.length);
    faces.push({ normal: weighted.clone().normalize(), weighted });
  }
  const made = new Map<string, number>();
  for (let i = 0; i < indices.length; i++) {
    const vertex = indices[i];
    const own = faces[Math.floor(i / 3)].normal;
    const normal = new Vector3();
    for (const f of around[vertex])
      if (faces[f].normal.dot(own) > CREASE) normal.add(faces[f].weighted);
    if (normal.lengthSq() === 0) normal.copy(own);
    normal.normalize();
    const key = `${vertex}:${normal
      .toArray()
      .map((v) => Math.round(v * 60))
      .join()}`;
    let id = made.get(key);
    if (id === undefined) {
      id = shape.positions.length / 3;
      made.set(key, id);
      shape.positions.push(...corner(i).toArray());
      shape.normals.push(...normal.toArray());
      shape.uvs.push(u, 0.5);
    }
    shape.indices.push(id);
  }
}

// ---- texture ----------------------------------------------------------------------------------

/** One 4×4 block of one colour in UASTC (its mode 8). */
function plainBlock(color: Color, roughness: number): Uint8Array {
  const hex = color.getHex(); // sRGB
  const rgb = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
  let bits = 0n;
  let at = 0n;
  const put = (value: number, size: number) => {
    bits |= BigInt(value) << at;
    at += BigInt(size);
  };
  put(0x17, 5);
  rgb.forEach((c) => put(c, 8));
  put(Math.round(roughness * 255), 8); // Home takes the alpha for roughness
  // Hints for turning it into ETC1: the closest colour of 5 bits a channel.
  put(1, 1);
  put(0, 3);
  put(1, 2);
  rgb.forEach((c) => put(Math.round((c * 31) / 255), 5));
  return Uint8Array.from({ length: 16 }, (_, i) =>
    Number((bits >> BigInt(i * 8)) & 255n)
  );
}

/** A KTX2 file like [example] (its format), with a column of every colour. */
function colorTexture(
  example: Uint8Array,
  colors: { color: Color; roughness: number }[]
) {
  const side = MAX_COLORS * 4;
  const blocks = new Uint8Array(MAX_COLORS * MAX_COLORS * 16);
  for (let column = 0; column < MAX_COLORS; column++) {
    const { color, roughness } = colors[Math.min(column, colors.length - 1)];
    const block = plainBlock(color, roughness);
    for (let row = 0; row < MAX_COLORS; row++)
      blocks.set(block, (row * MAX_COLORS + column) * 16);
  }
  // Zstandard, as in the example, but with the blocks simply stored.
  const packed = new Uint8Array(4 + 1 + 2 + 3 + blocks.length);
  const pack = new DataView(packed.buffer);
  pack.setUint32(0, 0xfd2fb528, true);
  pack.setUint8(4, 0x60); // a single piece, its length in 2 bytes
  pack.setUint16(5, blocks.length - 256, true);
  const header = 1 | (blocks.length << 3); // the last block, stored
  pack.setUint16(7, header & 0xffff, true);
  pack.setUint8(9, header >> 16);
  packed.set(blocks, 10);

  const from = new DataView(example.buffer, example.byteOffset, example.byteLength);
  const piece = (at: number) =>
    example.subarray(
      from.getUint32(at, true),
      from.getUint32(at, true) + from.getUint32(at + 4, true)
    );
  const format = piece(48);
  const about = piece(56);
  const start = 80 + 24;
  const aboutAt = start + format.length;
  const dataAt = aboutAt + about.length;
  const file = new Uint8Array(dataAt + packed.length);
  file.set(example.subarray(0, 48));
  const to = new DataView(file.buffer);
  to.setUint32(20, side, true);
  to.setUint32(24, side, true);
  to.setUint32(40, 1, true); // one level
  [start, format.length, aboutAt, about.length].forEach((v, i) =>
    to.setUint32(48 + i * 4, v, true)
  );
  [dataAt, packed.length, blocks.length].forEach((v, i) =>
    to.setBigUint64(80 + i * 8, BigInt(v), true)
  );
  file.set(format, start);
  file.set(about, aboutAt);
  file.set(packed, dataAt);
  return file;
}

// ---- file -------------------------------------------------------------------------------------

function buildGlb(
  controller: Uint8Array,
  body: Shape,
  dots: Shape,
  colors: { color: Color; roughness: number }[]
): Uint8Array {
  const view = new DataView(controller.buffer);
  const textLength = view.getUint32(12, true);
  const old = JSON.parse(
    new TextDecoder().decode(controller.subarray(20, 20 + textLength))
  );
  const oldData = controller.subarray(28 + textLength);

  // Everything goes into a new file; the old one's pieces are copied when something needs them.
  const gltf = { ...old, accessors: [] as any[], bufferViews: [] as any[] };
  const chunks: Uint8Array[] = [];
  let length = 0;
  const addView = (bytes: Uint8Array, extra: object = {}) => {
    const padding = (16 - (length % 16)) % 16;
    chunks.push(new Uint8Array(padding), bytes);
    length += padding;
    gltf.bufferViews.push({
      buffer: 0,
      byteOffset: length,
      byteLength: bytes.length,
      ...extra,
    });
    length += bytes.length;
    return gltf.bufferViews.length - 1;
  };
  const oldView = (i: number): Uint8Array => {
    const { byteOffset = 0, byteLength } = old.bufferViews[i];
    return oldData.subarray(byteOffset, byteOffset + byteLength);
  };
  const views = new Map<number, number>();
  const keepView = (i: number) => {
    if (!views.has(i)) {
      const { byteStride, target } = old.bufferViews[i];
      views.set(i, addView(oldView(i), { byteStride, target }));
    }
    return views.get(i)!;
  };
  const accessors = new Map<number, number>();
  const keepAccessor = (i: number) => {
    if (!accessors.has(i)) {
      const a = old.accessors[i];
      accessors.set(
        i,
        gltf.accessors.push({ ...a, bufferView: keepView(a.bufferView) }) - 1
      );
    }
    return accessors.get(i)!;
  };

  // How a hand holds it has no meaning for a tracker.
  gltf.nodes = old.nodes.map((node: any) => {
    if (node.name !== 'grip') return node;
    const { rotation: _r, translation: _t, ...rest } = node;
    return rest;
  });
  const skin = old.skins[0];
  const shift = boneShift(
    gltf.nodes,
    skin.joints[0],
    oldAccessorMatrix(old, oldData, skin.inverseBindMatrices)
  );
  gltf.skins = [
    { ...skin, inverseBindMatrices: keepAccessor(skin.inverseBindMatrices) },
  ];
  gltf.animations = old.animations?.map((animation: any) => ({
    ...animation,
    samplers: animation.samplers.map((s: any) => ({
      ...s,
      input: keepAccessor(s.input),
      output: keepAccessor(s.output),
    })),
  }));

  const imageOf = (mesh: any): number => {
    const material = old.materials[mesh.primitives[0].material];
    const texture = old.textures[material.pbrMetallicRoughness.baseColorTexture.index];
    return texture.extensions?.KHR_texture_basisu?.source ?? texture.source;
  };
  const isDots = (mesh: any) => mesh.name.startsWith('batteryIndicator');
  const bodyImage = imageOf(old.meshes.find((m: any) => !isDots(m)));
  gltf.images = old.images.map((image: any, i: number) => ({
    ...image,
    bufferView:
      i === bodyImage
        ? addView(colorTexture(oldView(image.bufferView), colors))
        : keepView(image.bufferView),
  }));
  gltf.meshes = old.meshes.map((mesh: any) => {
    const { attributes, indices } = addShape(isDots(mesh) ? dots : body);
    return { ...mesh, primitives: [{ ...mesh.primitives[0], attributes, indices }] };
  });

  function addShape(shape: Shape) {
    // No dots on this model: one that can't be seen, Home looks for the mesh.
    const s = shape.indices.length
      ? shape
      : {
          positions: Array(9).fill(0),
          normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
          uvs: Array(6).fill(0),
          indices: [0, 1, 2],
        };
    const count = s.positions.length / 3;
    const stride = 52;
    const bytes = new Uint8Array(count * stride);
    const data = new DataView(bytes.buffer);
    const turn = new Matrix3().setFromMatrix4(shift);
    const box = new Box3();
    const v = new Vector3();
    for (let i = 0; i < count; i++) {
      const floats = [
        ...v
          .fromArray(s.positions, i * 3)
          .applyMatrix4(shift)
          .toArray(),
        ...new Vector3()
          .fromArray(s.normals, i * 3)
          .applyMatrix3(turn)
          .toArray(),
        s.uvs[i * 2],
        s.uvs[i * 2 + 1],
      ];
      box.expandByPoint(v);
      floats.forEach((f, k) => data.setFloat32(i * stride + k * 4, f, true));
      data.setFloat32(i * stride + 36, 1, true); // all of it on the first bone (number 0 at 32)
    }
    const bufferView = addView(bytes, { byteStride: stride, target: 34962 });
    const add = (accessor: object) => gltf.accessors.push(accessor) - 1;
    const attribute = (
      byteOffset: number,
      type: string,
      componentType = FLOATS,
      extra = {}
    ) =>
      add({
        bufferView,
        byteOffset,
        componentType,
        normalized: false,
        count,
        type,
        ...extra,
      });
    const single = (t: Vector3) => t.toArray().map(Math.fround);
    const attributes = {
      POSITION: attribute(0, 'VEC3', FLOATS, {
        min: single(box.min),
        max: single(box.max),
      }),
      NORMAL: attribute(12, 'VEC3'),
      TEXCOORD_0: attribute(24, 'VEC2'),
      JOINTS_0: attribute(32, 'VEC4', BYTES),
      WEIGHTS_0: attribute(36, 'VEC4'),
    };
    const indices = add({
      bufferView: addView(new Uint8Array(Uint16Array.from(s.indices).buffer), {
        target: 34963,
      }),
      byteOffset: 0,
      componentType: SHORTS,
      normalized: false,
      count: s.indices.length,
      type: 'SCALAR',
    });
    return { attributes, indices };
  }

  gltf.buffers = [{ byteLength: length }];
  const text = new TextEncoder().encode(JSON.stringify(gltf));
  const textEnd = 20 + Math.ceil(text.length / 4) * 4;
  const total = textEnd + 8 + Math.ceil(length / 4) * 4;
  const file = new Uint8Array(total);
  file.fill(0x20, 20, textEnd);
  file.set(text, 20);
  const out = new DataView(file.buffer);
  [0x46546c67, 2, total, textEnd - 20, 0x4e4f534a].forEach((n, i) =>
    out.setUint32(i * 4, n, true)
  );
  out.setUint32(textEnd, total - textEnd - 8, true);
  out.setUint32(textEnd + 4, 0x004e4942, true);
  let at = textEnd + 8;
  for (const chunk of chunks) {
    file.set(chunk, at);
    at += chunk.length;
  }
  return file;
}

/** The first matrix of an accessor. */
function oldAccessorMatrix(gltf: any, data: Uint8Array, index: number): Matrix4 {
  const accessor = gltf.accessors[index];
  const at =
    (gltf.bufferViews[accessor.bufferView].byteOffset ?? 0) +
    (accessor.byteOffset ?? 0);
  const view = new DataView(data.buffer, data.byteOffset + at, 64);
  return new Matrix4().fromArray(
    Array.from({ length: 16 }, (_, i) => view.getFloat32(i * 4, true))
  );
}

/** What undoes the first bone's own turn and shift, so that shapes end up where they were made. */
function boneShift(nodes: any[], joint: number, inverseBind: Matrix4): Matrix4 {
  const bone = new Matrix4();
  for (let i = joint; i >= 0; i = nodes.findIndex((n) => n.children?.includes(i))) {
    const {
      translation = [0, 0, 0],
      rotation = [0, 0, 0, 1],
      scale = [1, 1, 1],
    } = nodes[i];
    bone.premultiply(
      new Matrix4().compose(
        new Vector3().fromArray(translation),
        new Quaternion().fromArray(rotation).normalize(),
        new Vector3().fromArray(scale)
      )
    );
  }
  return bone.multiply(inverseBind).invert();
}
