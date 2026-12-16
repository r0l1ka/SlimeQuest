// Drawing tracker models: putting a model's parts together, and a small 3D preview for the model
// library and tracker settings (turns slowly by itself; drag it to look around).
import { useLocalization } from '@fluent/react';
import { useEffect, useRef, useState } from 'react';
import {
  AmbientLight,
  AxesHelper,
  Box3,
  Color,
  DirectionalLight,
  Group,
  Intersection,
  LineBasicMaterial,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls';
import { BatteryView, makeBatteryIndicator } from './batteryDots';
import {
  BatteryPlacement,
  modelSignature,
  QuarterTurns,
  ResolvedModel,
  Vec3,
} from './store';

/** Largest size a model is shown at, in scene units. SlimeVR's own tracker is drawn about this big. */
export const FIT_SIZE = 4.8;

/** Colours of the X, Y and Z axes, in the preview and on the buttons that move parts. */
export const AXIS_COLORS = ['#ef5b5b', '#5bc46a', '#5b8def'] as const;

function turn(object: Object3D, rotation: QuarterTurns) {
  object.rotation.set(
    (rotation[0] * Math.PI) / 2,
    (rotation[1] * Math.PI) / 2,
    (rotation[2] * Math.PI) / 2,
    'XYZ'
  );
}

/**
 * Wraps a loaded model so it is centred, sized to [fitSize] and turned by [rotation] (quarter turns
 * around X, Y, Z). SlimeVR's built-in models keep their own orientation (stood up by 90° around X).
 */
export function fitModel(
  model: Object3D,
  rotation: QuarterTurns,
  builtin: boolean,
  fitSize = FIT_SIZE
): Group {
  const turned = new Group();
  turned.add(model);
  if (builtin) turned.rotation.x = Math.PI / 2;
  else turn(turned, rotation);
  turned.updateMatrixWorld(true);
  const box = new Box3().setFromObject(turned);
  const size = box.getSize(new Vector3());
  const center = box.getCenter(new Vector3());
  const scale = fitSize / Math.max(size.x, size.y, size.z, 1e-6);
  const fitted = new Group();
  // The model's size as shown, before scaling: where things are put on its sides (battery indicator).
  fitted.userData.size = size;
  turned.position.sub(center);
  fitted.add(turned);
  fitted.scale.setScalar(scale);
  return fitted;
}

/** Loaded files by URL; each use gets a copy (geometry and materials are shared). */
const scenes = new Map<string, Promise<Object3D>>();
function loadScene(url: string): Promise<Object3D> {
  let scene = scenes.get(url);
  if (!scene) {
    scene = new GLTFLoader().loadAsync(url).then((gltf) => gltf.scene);
    scene.catch(() => scenes.delete(url));
    scenes.set(url, scene);
  }
  return scene.then((s) => s.clone(true));
}

/** Paints every mesh of [object] in one plain colour (the loaded file stays as it is). */
function paint(object: Object3D, color: string) {
  object.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.material = new MeshStandardMaterial({
      color,
      roughness: 0.6,
      metalness: 0,
      // Print files are saved without normals: shade them flat, as the loader does.
      flatShading: !mesh.geometry.getAttribute('normal'),
    });
  });
}

/** What one unit of a loaded model is in metres ([size]: the model's size as shown, before scaling). */
function metresPerUnit(model: ResolvedModel, size: Vector3): number {
  if (model.realLength == null) return 1;
  return model.realLength / Math.max(size.x, size.y, size.z, 1e-6);
}

/** A clicked point of a model: the side it is on and where, from the model's middle, in metres. */
export type PickedPoint = Pick<BatteryPlacement, 'axis' | 'sign' | 'position'>;

function pickedPoint(fitted: Object3D, hit: Intersection): PickedPoint {
  const metres = fitted.userData.metresPerUnit as number;
  const normal = hit
    .face!.normal.clone()
    .transformDirection(hit.object.matrixWorld)
    .applyQuaternion(fitted.getWorldQuaternion(new Quaternion()).invert())
    .toArray();
  const steepness = normal.map(Math.abs);
  const axis = steepness.indexOf(Math.max(...steepness)) as 0 | 1 | 2;
  const position = fitted
    .worldToLocal(hit.point.clone())
    .toArray()
    // A click is only roughly right anyway: half millimetres, to go on from with the number fields.
    .map((v) => Math.round(v * metres * 2000) / 2000) as Vec3;
  return { axis, sign: normal[axis] < 0 ? -1 : 1, position };
}

/**
 * Loads every part of [model], turns and moves each one into place and fits the whole model (see
 * fitModel). With [axes], also draws the X, Y and Z axes from the model's origin, always on top
 * (for SlimeVR's own models too, pointing the same way as for the user's models). With [battery], also
 * draws the battery indicator where it was placed.
 */
export async function loadTrackerModel(
  model: ResolvedModel,
  fitSize = FIT_SIZE,
  {
    axes = false,
    battery = null,
  }: { axes?: boolean; battery?: BatteryView | null } = {}
): Promise<Group> {
  const parts = await Promise.all(model.parts.map((p) => loadScene(p.url)));
  const assembled = new Group();
  parts.forEach((scene, i) => {
    const source = model.parts[i];
    if (source.color) paint(scene, source.color);
    const part = new Group();
    part.add(scene);
    turn(part, source.rotation);
    part.position.fromArray(source.offset);
    assembled.add(part);
  });
  const fitted = fitModel(assembled, model.rotation, model.builtin, fitSize);
  fitted.userData.metresPerUnit = metresPerUnit(
    model,
    fitted.userData.size as Vector3
  );
  if (battery) fitted.add(await makeBatteryIndicator(fitted, battery));
  if (axes) {
    const size = new Box3().setFromObject(assembled).getSize(new Vector3());
    const helper = new AxesHelper(Math.max(size.x, size.y, size.z) * 0.75);
    helper.setColors(
      new Color(AXIS_COLORS[0]),
      new Color(AXIS_COLORS[1]),
      new Color(AXIS_COLORS[2])
    );
    (helper.material as LineBasicMaterial).depthTest = false;
    helper.raycast = () => {}; // clicks go to the model
    helper.renderOrder = 1;
    // SlimeVR's models are stood up by 90° (fitModel): turn the axes back, so they point the same way
    // as for the user's models (X right, Y up, Z to the viewer) and the two can be compared.
    if (model.builtin) helper.rotation.x = -Math.PI / 2;
    assembled.add(helper);
  }
  return fitted;
}

export type { BatteryView } from './batteryDots';

export function ModelViewer({
  model,
  height = 220,
  spin = true,
  axes = false,
  battery = null,
  onPick,
}: {
  model: ResolvedModel | null;
  height?: number;
  spin?: boolean;
  axes?: boolean;
  /** A battery indicator to draw on the model. */
  battery?: BatteryView | null;
  /** Called with the point of the model that was clicked (not dragged). */
  onPick?: (point: PickedPoint) => void;
}) {
  const { l10n } = useLocalization();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const holderRef = useRef<Group | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const [failed, setFailed] = useState(false);
  const [fitted, setFitted] = useState<Group | null>(null);
  const signature = modelSignature(model);
  const batterySignature = battery ? JSON.stringify(battery) : '';

  // The view itself stays while the model changes, so the angle the user picked is kept.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let frame = 0;
    const renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
    });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(canvas.clientWidth, height, false);
    const scene = new Scene();
    const camera = new PerspectiveCamera(
      35,
      canvas.clientWidth / height,
      0.1,
      100
    );
    camera.position.set(0, 2.5, 10);
    scene.add(new AmbientLight(0xffffff, 1.2));
    const light = new DirectionalLight(0xffffff, 2.2);
    light.position.set(4, 6, 8);
    camera.add(light); // the light follows the view, so the side you look at is always lit
    scene.add(camera);
    const holder = new Group();
    scene.add(holder);
    holderRef.current = holder;

    const controls = new OrbitControls(camera, canvas);
    controlsRef.current = controls;
    controls.enablePan = false;
    controls.enableZoom = false; // the mouse wheel keeps scrolling the page
    controls.enableDamping = true;
    controls.autoRotate = spin;
    controls.autoRotateSpeed = 4;
    // Once the user turns the view, it stays where they left it.
    controls.addEventListener('start', () => {
      controls.autoRotate = false;
    });

    // A click that didn't turn the view picks a point of the model.
    let down: Vector2 | null = null;
    const onDown = (e: PointerEvent) => {
      down = new Vector2(e.clientX, e.clientY);
    };
    const onUp = (e: PointerEvent) => {
      const start = down;
      down = null;
      if (!pickRef.current || !start) return;
      if (start.distanceTo(new Vector2(e.clientX, e.clientY)) > 5) return;
      const model = holder.children[0];
      if (!model) return;
      const rect = canvas.getBoundingClientRect();
      const ray = new Raycaster();
      ray.setFromCamera(
        new Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        ),
        camera
      );
      const hit = ray.intersectObject(model, true).find((h) => h.face);
      if (!hit?.face) return;
      pickRef.current(pickedPoint(model, hit));
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerup', onUp);

    const animate = () => {
      frame = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();
    return () => {
      cancelAnimationFrame(frame);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      controls.dispose();
      renderer.dispose();
      scene.clear();
      holderRef.current = null;
      controlsRef.current = null;
    };
  }, [height, spin]);

  useEffect(() => {
    const holder = holderRef.current;
    if (!holder || !model) return;
    let current = true;
    setFailed(false);
    loadTrackerModel(model, FIT_SIZE, { axes })
      .then((loaded) => {
        if (!current) return;
        holder.clear();
        holder.add(loaded);
        setFitted(loaded);
      })
      .catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [signature, axes, height, spin]);

  // While the indicator is being placed, the model stands still and the side it is on is turned to the
  // viewer when it can't be seen.
  const placing = onPick && battery ? battery.placement : null;
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls || !placing) return;
    controls.autoRotate = false;
    const camera = controls.object;
    const side = new Vector3().setComponent(placing.axis, placing.sign);
    if (camera.position.clone().normalize().dot(side) > 0.05) return;
    const distance = camera.position.length();
    side.add(new Vector3(placing.axis === 0 ? 0 : 0.25, 0.25, 0.4));
    camera.position.copy(side.setLength(distance));
    controls.update();
  }, [fitted, placing?.axis, placing?.sign, !placing]);

  // The indicator is put on by itself, so moving it doesn't load the model again.
  useEffect(() => {
    if (!fitted || !battery) return;
    let current = true;
    let indicator: Object3D | null = null;
    makeBatteryIndicator(fitted, battery).then((object) => {
      if (!current) return;
      indicator = object;
      fitted.add(object);
    });
    return () => {
      current = false;
      if (indicator) fitted.remove(indicator);
    };
  }, [fitted, batterySignature]);

  return (
    <div className="relative w-full" style={{ height }}>
      <canvas
        ref={canvasRef}
        className={onPick ? 'w-full cursor-crosshair' : 'w-full cursor-grab'}
        style={{ height, background: 'transparent' }}
      />
      {failed && (
        <div className="absolute inset-0 flex items-center justify-center text-standard text-status-critical">
          {l10n.getString('slimequest-models-load_failed')}
        </div>
      )}
    </div>
  );
}
