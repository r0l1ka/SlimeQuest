// The battery indicator on tracker models, the same as on Meta's controllers when the system shows them
// (found in the Horizon OS shell of v2.7):
// a small rectangle with four round dots. Its texture holds the dots' shape in the red channel and, in the
// blue one, a step per dot (0.18, 0.5, 0.75, 1); a dot is lit when its step is at least 1 − threshold, and
// the threshold and colour come from the charge (batteryLook).
//
// On the headset the texture is read from the system's own controller model while the app runs (Android
// side: sqControllerModel); elsewhere (a browser on a PC) an identical one is drawn here.
import {
  CanvasTexture,
  Color,
  DoubleSide,
  Euler,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  NoColorSpace,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  Texture,
  Vector3,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader';
import { systemControllerModel } from '@/components/slimequest/bridge';
import { BatteryPlacement } from './store';
import { surfaceUnder } from './surface';

/** A battery indicator to draw on a model, and the charge it shows (0…1). */
export interface BatteryView {
  placement: BatteryPlacement;
  level: number;
}

/**
 * Size of the indicator in metres (100 %): as high as on the controllers. There it is 9.6 mm long, which
 * stretches the dots a little; here it is as long as makes them round (the texture is 4:1).
 */
const INDICATOR_HEIGHT = 0.00205;
const INDICATOR_LENGTH = INDICATOR_HEIGHT * 4;
/** How far above the surface it lies, in metres, so the surface doesn't show through. */
const LIFT = 0.0002;

const LIT = new Color().setRGB(0.41, 0.89, 0.4); // above 20 %
const LOW = new Color().setRGB(1, 0.62, 0.4); // 10–20 %
const CRITICAL = new Color().setRGB(1, 0.35, 0.35); // blinks with OFF at 10 % and below
const OFF = new Color().setRGB(0.38, 0.38, 0.38);

/** What the system's controllers show at a charge (0…1): the dots' threshold and the lit dots' colour. */
export function batteryLook(
  level: number,
  seconds: number
): { threshold: number; lit: Color } {
  const threshold = level > 0.75 ? 1 : level > 0.5 ? 0.65 : level > 0.25 ? 0.35 : 0.15;
  if (level > 0.2) return { threshold, lit: LIT };
  if (level > 0.1) return { threshold, lit: LOW };
  // Fades from red to grey and back, changing direction every second.
  const phase = Math.floor(seconds) % 2;
  const t = seconds - Math.floor(seconds);
  return { threshold, lit: CRITICAL.clone().lerp(OFF, phase === 0 ? t : 1 - t) };
}

// ---- texture ----------------------------------------------------------------------------------

/** The indicator's texture drawn here: four dots (red), their soft edge (green), a step per dot (blue). */
function drawIndicatorTexture(): Texture {
  const width = 256;
  const height = 64;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const steps = [45, 127, 191, 255];
  const image = ctx.createImageData(width, height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const dot = Math.floor((x * 4) / width);
      const distance = Math.hypot(x + 0.5 - (dot + 0.5) * 64, y + 0.5 - 32);
      const i = (y * width + x) * 4;
      image.data[i] = 255 * Math.min(Math.max(25.5 - distance, 0), 1);
      image.data[i + 1] = 255 * Math.min(Math.max((28 - distance) / 6, 0), 1);
      image.data[i + 2] = steps[dot];
      image.data[i + 3] = 255;
    }
  ctx.putImageData(image, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.minFilter = LinearMipmapLinearFilter;
  return texture;
}

/** The system's own texture, from its controller model; null when there is none (not on the headset). */
async function systemIndicatorTexture(): Promise<Texture | null> {
  const glb = systemControllerModel();
  if (!glb) return null;
  const bytes = Uint8Array.from(atob(glb), (c) => c.charCodeAt(0));
  const renderer = new WebGLRenderer();
  const ktx2 = new KTX2Loader().setTranscoderPath('/basis/').detectSupport(renderer);
  try {
    const gltf = await new GLTFLoader()
      .setKTX2Loader(ktx2)
      .parseAsync(bytes.buffer, '');
    let texture: Texture | null = null;
    gltf.scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!texture && mesh.isMesh && mesh.name.startsWith('batteryIndicator'))
        texture = (mesh.material as MeshStandardMaterial).map;
    });
    return texture;
  } finally {
    ktx2.dispose();
    renderer.dispose();
  }
}

let texturePromise: Promise<Texture> | null = null;
function indicatorTexture(): Promise<Texture> {
  texturePromise ??= systemIndicatorTexture()
    .catch(() => null)
    .then((system) => {
      const texture = system ?? drawIndicatorTexture();
      // Data, not a picture: the steps are compared with the threshold as they are.
      texture.colorSpace = NoColorSpace;
      texture.magFilter = LinearFilter;
      texture.needsUpdate = true;
      return texture;
    });
  return texturePromise;
}

// ---- drawing ----------------------------------------------------------------------------------

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D map;
  uniform float threshold;
  uniform vec3 lit;
  uniform vec3 off;
  varying vec2 vUv;
  void main() {
    vec3 m = texture2D(map, vUv).rgb;
    float edge = fwidth(m.r);
    float alpha = smoothstep(0.5 - edge, 0.5 + edge, m.r);
    if (alpha < 0.01) discard;
    float on = step(0.999 - threshold, m.b);
    gl_FragColor = vec4(mix(off, lit, on), alpha);
  }
`;

/** The way "right" is on a surface facing [normal], level (on the top and bottom: along X). */
function surfaceRight(normal: Vector3): Vector3 {
  const up =
    Math.abs(normal.y) > 0.99 ? new Vector3(0, 0, -normal.y) : new Vector3(0, 1, 0);
  return up.cross(normal).normalize();
}

/** Turns +Z to [normal] with the dots' row level. */
function surfaceRotation(normal: Vector3): Matrix4 {
  const right = surfaceRight(normal);
  return new Matrix4().makeBasis(right, normal.clone().cross(right), normal);
}

/** Reliefs up to this high (metres) don't cut the indicator: it lies on top of them. */
const MAX_RELIEF = 0.001;

/**
 * The indicator on [fitted] (a model loaded by loadTrackerModel), in its real size, where [placement]
 * puts it: lying on the surface there, bent along it when it is round. Blinks by itself when drawn.
 */
export async function makeBatteryIndicator(
  fitted: Group,
  { placement, level }: BatteryView
): Promise<Object3D> {
  const map = await indicatorTexture();
  const metresPerUnit = fitted.userData.metresPerUnit as number;
  const unit = (metres: number) => metres / metresPerUnit;
  const length = unit((INDICATOR_LENGTH * placement.size) / 100);
  const width = unit((INDICATOR_HEIGHT * placement.size) / 100);

  const [x, y, z] = placement.rotation.map((degrees) => (degrees * Math.PI) / 180);
  const turn = new Matrix4().makeRotationFromEuler(new Euler(x, y, z, 'XYZ'));
  const planeOn = (normal: Vector3) => turn.clone().multiply(surfaceRotation(normal));
  const surface = surfaceUnder(
    fitted,
    new Vector3(...placement.position.map(unit)),
    new Vector3().setComponent(placement.axis, placement.sign),
    (normal) => {
      const along = new Vector3(1, 0, 0)
        .transformDirection(planeOn(normal))
        .projectOnPlane(normal);
      // Turned to stand on end: any direction will do.
      if (along.length() < 0.01) along.copy(surfaceRight(normal));
      along.normalize();
      return { along, across: normal.clone().cross(along) };
    },
    length,
    width,
    unit(0.001)
  );

  const geometry = new PlaneGeometry(length, width, 24, 6);
  const plane = planeOn(surface.normal);
  const position = geometry.getAttribute('position');
  const points = Array.from({ length: position.count }, (_, i) => {
    const offset = new Vector3().fromBufferAttribute(position, i);
    const distance = offset.length();
    offset.applyMatrix4(plane);
    const direction = offset.clone().projectOnPlane(surface.normal).normalize();
    // Laid along an arc, so the dots keep their size on the surface.
    const angle = placement.bend ? surface.curvature(direction) * distance : 0;
    if (Math.abs(angle) > 1e-4)
      offset
        .multiplyScalar(Math.sin(angle) / angle)
        .addScaledVector(surface.normal, (distance * (1 - Math.cos(angle))) / angle);
    return offset.add(surface.center);
  });
  const raise =
    surface.reliefOver(points, unit(MAX_RELIEF)) + unit(LIFT + placement.height);
  points.forEach((point, i) => {
    point.addScaledVector(surface.normal, raise);
    position.setXYZ(i, point.x, point.y, point.z);
  });

  const look = batteryLook(level, 0);
  const material = new ShaderMaterial({
    uniforms: {
      map: { value: map },
      threshold: { value: look.threshold },
      lit: { value: look.lit.clone() },
      off: { value: OFF },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    side: DoubleSide,
  });
  const dots = new Mesh(geometry, material);
  dots.userData.isIndicator = true;
  // Clicking the model to place the indicator must hit the model, not the indicator.
  dots.raycast = () => {};
  dots.onBeforeRender = () => {
    if (level > 0.1) return;
    (material.uniforms.lit.value as Color).copy(
      batteryLook(level, performance.now() / 1000).lit
    );
  };
  return dots;
}
