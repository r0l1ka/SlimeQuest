// SlimeQuest tracker models: a small library of 3D models and which tracker uses which.
//
// Built-in models are SlimeVR's own (public/models). User models are imported files converted to GLB
// (binary glTF, metres) and kept in IndexedDB; which model each tracker uses is kept in localStorage.
// A user model can have several parts (for example a printed case and its lid): each part is its own
// file, kept in the coordinates it was exported in, and can be turned on its own to fit the others.
// Files are kept once by their content (SHA-256): two parts made from the same file share it, in storage
// and when drawn (one blob URL, so the viewer loads its geometry once).
// homeModels.ts hands them to the Android side, which shows them in the headset.
import { useEffect, useState } from 'react';
import { DeviceDataT, TrackerDataT } from 'solarxr-protocol';

export const BUILTIN_TRACKER = 'builtin:tracker';
export const BUILTIN_EXTENSION = 'builtin:extension';

/**
 * Main tracker: the first IMU of a board. Extra tracker: another IMU on the same board (an extension).
 * A tracker without a model of its own shows SlimeVR's model for its kind.
 */
export type TrackerKind = 'main' | 'extension';

/** Quarter turns around X, Y and Z, applied in that order (to stand a model printed lying down). */
export type QuarterTurns = [number, number, number];
/** A shift along X, Y and Z, in model units (metres). */
export type Offset = [number, number, number];

export interface ModelPart {
  id: string;
  name: string;
  triangles: number;
  bytes: number;
  /** Turns the part around the origin of its own file, to fit it to the other parts. */
  rotation: QuarterTurns;
  /** Moves the part after turning it (model axes, metres). */
  offset: Offset;
  /** Colour the part is painted with ('#rrggbb'); null = the colours of its file. */
  color: string | null;
  /** The colour it got when imported, what "Reset" goes back to. */
  importColor: string | null;
}

export interface TrackerModel {
  id: string;
  name: string;
  builtin: boolean;
  /** Turns the whole model. */
  rotation: QuarterTurns;
  /** Only for user models (built-in ones have none). */
  parts: ModelPart[];
  triangles?: number;
  bytes?: number;
}

/** What a viewer needs to draw one part. */
export interface PartSource {
  url: string;
  /** The file's content hash (built-in models: its address): unlike [url], the same after a restart. */
  file: string;
  rotation: QuarterTurns;
  offset: Offset;
  color: string | null;
}

/** A model ready to be drawn: see loadTrackerModel in ModelViewer. */
export interface ResolvedModel {
  id: string;
  builtin: boolean;
  rotation: QuarterTurns;
  parts: PartSource[];
  /** The longest side in metres for models in other units; null = the model is in metres. */
  realLength: number | null;
}

/** A new part, as the importer makes it. */
export interface NewPart {
  name: string;
  glb: Blob;
  triangles: number;
  color: string | null;
}

interface StoredPart extends ModelPart {
  /** SHA-256 of the part's GLB, the key of its file in the files store. */
  file?: string;
  /** Parts saved before files were shared keep their GLB here until they are moved to the files store. */
  glb?: Blob;
}

interface StoredFile {
  hash: string;
  glb: Blob;
}

interface StoredModel {
  id: string;
  name: string;
  createdAt: number;
  rotation: QuarterTurns;
  parts: StoredPart[];
}

/** Records saved before models had parts. */
interface LegacyStoredModel {
  id: string;
  name: string;
  createdAt: number;
  triangles: number;
  bytes: number;
  rotation: QuarterTurns;
  glb: Blob;
}

export interface Assignments {
  /** Tracker key (see trackerKey) -> model id. */
  trackers: Record<string, string>;
}

/**
 * SlimeVR's models are not in metres, so their real size has to be known. Not measured: worked out from the
 * slots for the official straps (38 mm on the tracker, 25 mm on the extension), which fit both models when
 * one unit is 100 mm. Anything off is for the model's size setting.
 */
const BUILTIN: Record<string, { name: string; url: string; length: number }> = {
  [BUILTIN_TRACKER]: {
    name: 'SlimeVR tracker',
    url: '/models/tracker.gltf',
    length: 0.0741,
  },
  [BUILTIN_EXTENSION]: {
    name: 'SlimeVR extension',
    url: '/models/extension.gltf',
    length: 0.0357,
  },
};

const DB_NAME = 'slimequest-models';
const STORE = 'models';
const FILES = 'files';
const ASSIGNMENTS_KEY = 'slimequest-tracker-models';

const newId = (prefix: string) =>
  `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ---- change notifications ---------------------------------------------------------------------

const listeners = new Set<() => void>();
function changed() {
  listeners.forEach((l) => l());
}
function useChangeCounter() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const l = () => setN((x) => x + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return n;
}

// ---- IndexedDB --------------------------------------------------------------------------------

let dbPromise: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    // Version 2 added the files store (files shared by content).
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE))
        db.createObjectStore(STORE, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(FILES))
        db.createObjectStore(FILES, { keyPath: 'hash' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  }).then(async (db) => {
    await moveFilesToSharedStore(db);
    return db;
  });
  return dbPromise;
}

/** SHA-256 of a file's bytes, as hex. */
async function hashOf(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Once, for models saved before files were shared: puts each part's GLB into the files store and keeps
 * only its hash in the part. Hashing is done first, outside a transaction (it is asynchronous).
 */
async function moveFilesToSharedStore(db: IDBDatabase) {
  const all = (
    await request<(StoredModel | LegacyStoredModel)[]>(
      db.transaction(STORE, 'readonly').objectStore(STORE).getAll()
    )
  ).map(upgrade);
  const toMove = all.filter((m) => m.parts.some((p) => p.glb && !p.file));
  if (toMove.length === 0) return;
  const files: StoredFile[] = [];
  const moved: StoredModel[] = [];
  for (const model of toMove) {
    const parts: StoredPart[] = [];
    for (const part of model.parts) {
      if (part.glb && !part.file) {
        const hash = await hashOf(part.glb);
        files.push({ hash, glb: part.glb });
        const rest: StoredPart = { ...part, file: hash };
        delete rest.glb;
        parts.push(rest);
      } else {
        parts.push(part);
      }
    }
    moved.push({ ...model, parts });
  }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE, FILES], 'readwrite');
    files.forEach((f) => tx.objectStore(FILES).put(f));
    moved.forEach((m) => tx.objectStore(STORE).put(m));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Keeps [glb] in the files store (once, by content) and returns its hash. */
async function storeFile(glb: Blob): Promise<string> {
  const hash = await hashOf(glb);
  const db = await openDb();
  await request(
    db.transaction(FILES, 'readwrite').objectStore(FILES).put({ hash, glb })
  );
  return hash;
}

/** Removes files no part uses any more, and their blob URLs. */
async function deleteUnusedFiles() {
  const db = await openDb();
  const models = (
    await request<(StoredModel | LegacyStoredModel)[]>(
      db.transaction(STORE, 'readonly').objectStore(STORE).getAll()
    )
  ).map(upgrade);
  const used = new Set(models.flatMap((m) => m.parts.map((p) => p.file)));
  const hashes = await request<IDBValidKey[]>(
    db.transaction(FILES, 'readonly').objectStore(FILES).getAllKeys()
  );
  const unused = hashes.filter((h) => !used.has(h as string)) as string[];
  if (unused.length === 0) return;
  const tx = db.transaction(FILES, 'readwrite');
  unused.forEach((h) => {
    tx.objectStore(FILES).delete(h);
    forgetFile(h);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function upgrade(record: StoredModel | LegacyStoredModel): StoredModel {
  if ('parts' in record && Array.isArray(record.parts)) {
    // Parts saved before they could be moved or painted.
    return {
      ...record,
      parts: record.parts.map((p) => ({
        ...p,
        offset: p.offset ?? [0, 0, 0],
        color: p.color ?? null,
        importColor: p.importColor ?? null,
      })),
    };
  }
  const old = record as LegacyStoredModel;
  return {
    id: old.id,
    name: old.name,
    createdAt: old.createdAt,
    rotation: old.rotation,
    parts: [
      {
        id: `${old.id}/part`,
        name: old.name,
        triangles: old.triangles,
        bytes: old.bytes,
        rotation: [0, 0, 0],
        offset: [0, 0, 0],
        color: null,
        importColor: null,
        glb: old.glb,
      },
    ],
  };
}

async function getModel(id: string): Promise<StoredModel | undefined> {
  const record = await withStore<StoredModel | LegacyStoredModel | undefined>(
    'readonly',
    (s) => s.get(id)
  );
  return record && upgrade(record);
}

/** Changes a stored model in one transaction; [fn] returns null to delete it. */
async function modifyModel(id: string, fn: (model: StoredModel) => StoredModel | null) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const req = store.get(id);
    req.onsuccess = () => {
      if (!req.result) return;
      const next = fn(upgrade(req.result));
      if (next) store.put(next);
      else store.delete(id);
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  changed();
}

const toStoredPart = async (part: NewPart): Promise<StoredPart> => ({
  id: newId('part:'),
  name: part.name,
  triangles: part.triangles,
  bytes: part.glb.size,
  rotation: [0, 0, 0],
  offset: [0, 0, 0],
  color: part.color,
  importColor: part.color,
  file: await storeFile(part.glb),
});

/** Blob URLs of stored files, by hash (a file never changes), shared by every part made from it. */
const blobUrls = new Map<string, string>();
function forgetFile(hash: string) {
  const url = blobUrls.get(hash);
  if (url) URL.revokeObjectURL(url);
  blobUrls.delete(hash);
}

/** A blob URL for a part's file (null when the file is missing). */
async function partUrl(part: StoredPart): Promise<string | null> {
  if (!part.file) return part.glb ? URL.createObjectURL(part.glb) : null;
  const cached = blobUrls.get(part.file);
  if (cached) return cached;
  const db = await openDb();
  const file = await request<StoredFile | undefined>(
    db.transaction(FILES, 'readonly').objectStore(FILES).get(part.file)
  );
  if (!file) return null;
  const url = URL.createObjectURL(file.glb);
  blobUrls.set(part.file, url);
  return url;
}

/** Adds a model made of [parts] (at least one). */
export async function addUserModel(name: string, parts: NewPart[]): Promise<string> {
  const id = newId('user:');
  const model: StoredModel = {
    id,
    name,
    createdAt: Date.now(),
    rotation: [0, 0, 0],
    parts: await Promise.all(parts.map(toStoredPart)),
  };
  await withStore('readwrite', (s) => s.put(model));
  changed();
  return id;
}

export async function addModelParts(id: string, parts: NewPart[]) {
  // Files first: hashing can't happen inside the model's transaction.
  const stored = await Promise.all(parts.map(toStoredPart));
  await modifyModel(id, (m) => ({ ...m, parts: [...m.parts, ...stored] }));
}

export async function removeModelPart(id: string, partId: string) {
  await modifyModel(id, (m) =>
    m.parts.length > 1 ? { ...m, parts: m.parts.filter((p) => p.id !== partId) } : m
  );
  await deleteUnusedFiles();
}

/** True when a part was turned, moved or painted (deleting it then asks first). */
export function isPartCustomized(part: ModelPart): boolean {
  return (
    part.rotation.some((r) => r !== 0) ||
    part.offset.some((o) => o !== 0) ||
    part.color !== part.importColor
  );
}

/** True when a model or any of its parts was turned, moved or painted. */
export function isModelCustomized(model: TrackerModel): boolean {
  return model.rotation.some((r) => r !== 0) || model.parts.some(isPartCustomized);
}

export async function updateModelPart(
  id: string,
  partId: string,
  changes: Partial<Pick<ModelPart, 'rotation' | 'offset' | 'color'>>
) {
  await modifyModel(id, (m) => ({
    ...m,
    parts: m.parts.map((p) => (p.id === partId ? { ...p, ...changes } : p)),
  }));
}

/**
 * Turns a part 90° more (+1) or back (−1) around one axis. Counted from the saved turn inside the
 * same transaction, so quick presses one after another all count.
 */
export async function turnModelPart(
  id: string,
  partId: string,
  axis: 0 | 1 | 2,
  by: 1 | -1
) {
  await modifyModel(id, (m) => ({
    ...m,
    parts: m.parts.map((p) => {
      if (p.id !== partId) return p;
      const rotation = [...p.rotation] as QuarterTurns;
      rotation[axis] = (rotation[axis] + by + 4) % 4;
      return { ...p, rotation };
    }),
  }));
}

export async function updateUserModel(
  id: string,
  changes: Partial<Pick<StoredModel, 'name' | 'rotation'>>
) {
  await modifyModel(id, (m) => ({ ...m, ...changes }));
}

export async function deleteUserModel(id: string) {
  await withStore('readwrite', (s) => s.delete(id));
  await deleteUnusedFiles();
  removeIndicator(id);
  setModelSize(id, 100);
  // Trackers that used it go back to the default.
  const a = readAssignments();
  for (const [key, value] of Object.entries(a.trackers))
    if (value === id) delete a.trackers[key];
  writeAssignments(a);
  changed();
}

async function listUserModels(): Promise<TrackerModel[]> {
  const all = (
    await withStore<(StoredModel | LegacyStoredModel)[]>('readonly', (s) => s.getAll())
  ).map(upgrade);
  return all
    .sort((a, b) => a.createdAt - b.createdAt)
    .map(({ id, name, rotation, parts }) => ({
      id,
      name,
      builtin: false,
      rotation,
      parts: parts.map((p) => ({
        id: p.id,
        name: p.name,
        triangles: p.triangles,
        bytes: p.bytes,
        rotation: p.rotation,
        offset: p.offset,
        color: p.color,
        importColor: p.importColor,
      })),
      triangles: parts.reduce((n, p) => n + p.triangles, 0),
      bytes: parts.reduce((n, p) => n + p.bytes, 0),
    }));
}

/** Everything a viewer needs to draw a model (null when the model is gone). */
export async function resolveModel(id: string): Promise<ResolvedModel | null> {
  if (BUILTIN[id]) {
    return {
      id,
      builtin: true,
      rotation: [0, 0, 0],
      realLength: BUILTIN[id].length,
      parts: [
        {
          url: BUILTIN[id].url,
          file: BUILTIN[id].url,
          rotation: [0, 0, 0],
          offset: [0, 0, 0],
          color: null,
        },
      ],
    };
  }
  const model = await getModel(id);
  if (!model) return null;
  const parts: PartSource[] = [];
  for (const p of model.parts) {
    const url = await partUrl(p);
    if (url)
      parts.push({
        url,
        file: p.file ?? p.id,
        rotation: p.rotation,
        offset: p.offset,
        color: p.color,
      });
  }
  return { id, builtin: false, rotation: model.rotation, realLength: null, parts };
}

/** Changes only when what is drawn changes (not on a rename), so viewers know when to reload. */
export function modelSignature(model: ResolvedModel | null) {
  if (!model) return '';
  return [
    model.id,
    model.rotation.join(),
    ...model.parts.map(
      (p) => `${p.url}@${p.rotation.join()}+${p.offset.join()}#${p.color ?? ''}`
    ),
  ].join('|');
}

// ---- assignments ------------------------------------------------------------------------------

function readAssignments(): Assignments {
  try {
    // Earlier versions also kept default models here; only the trackers' own choices are left.
    const saved = JSON.parse(localStorage.getItem(ASSIGNMENTS_KEY) ?? '{}');
    return { trackers: saved.trackers ?? {} };
  } catch {
    return { trackers: {} };
  }
}

function writeAssignments(a: Assignments) {
  localStorage.setItem(ASSIGNMENTS_KEY, JSON.stringify(a));
}

/** Stable key of a tracker: its board's MAC address (or name) and its IMU number on that board. */
export function trackerKey(
  tracker: TrackerDataT,
  device?: DeviceDataT | null
): string | null {
  const num = tracker.trackerId?.trackerNum ?? 0;
  const hw = device?.hardwareInfo?.hardwareIdentifier as string | null | undefined;
  const name = device?.customName ?? tracker.info?.customName;
  const base =
    hw && hw !== ''
      ? hw
      : typeof name === 'string' && name !== ''
        ? `name:${name}`
        : null;
  return base ? `${base}#${num}` : null;
}

export function trackerKind(tracker: TrackerDataT | null | undefined): TrackerKind {
  return (tracker?.trackerId?.trackerNum ?? 0) > 0 ? 'extension' : 'main';
}

/** The model a kind of tracker shows when it has no model of its own: SlimeVR's. */
export function defaultModelId(kind: TrackerKind): string {
  return kind === 'main' ? BUILTIN_TRACKER : BUILTIN_EXTENSION;
}

/** null = follow the default. */
export function setTrackerModel(key: string, id: string | null) {
  const a = readAssignments();
  if (id === null) delete a.trackers[key];
  else a.trackers[key] = id;
  writeAssignments(a);
  changed();
}

/** Every tracker uses the default again. */
export function resetTrackerModels() {
  writeAssignments({ ...readAssignments(), trackers: {} });
  changed();
}

// ---- battery indicator ------------------------------------------------------------------------
//
// The battery indicator drawn on a tracker's model: the same four dots as on Meta's controllers (see
// batteryDots.ts). It is put on the model by clicking it and then set exactly, in millimetres from the
// model's middle. The surface there (found when drawing, see surface.ts) gives its height and the way it
// faces.
//
// Trackers with the same model can be looked at from different sides (one on an arm is seen from its edge),
// so a model can have several indicators and each tracker picks the one it shows: the first, unless chosen.

export type Vec3 = [number, number, number];

export interface BatteryPlacement {
  /** The side of the model it is on: the + or − end of X (0), Y (1) or Z (2), as shown. */
  axis: 0 | 1 | 2;
  sign: 1 | -1;
  /**
   * From the model's middle along X, Y and Z, as shown, in metres. The one along [axis] only tells which
   * layer is meant where there are several (a strap over the case): the closest one.
   */
  position: Vec3;
  /** Turned around X, Y and Z (in that order) from lying level on the surface, in degrees. */
  rotation: Vec3;
  /** Above the surface, in metres (below: negative). */
  height: number;
  /** Percent of the size on Meta's controllers. */
  size: number;
  /** Follows a round surface instead of staying flat. */
  bend: boolean;
}

export const DEFAULT_BATTERY_PLACEMENT: BatteryPlacement = {
  axis: 2,
  sign: 1,
  position: [0, 0, 1], // far in front: the outermost layer
  rotation: [0, 0, 0],
  height: 0,
  size: 100,
  bend: true,
};

/** One of a model's battery indicators, shown as "Indicator 1", "Indicator 2"... in their order. */
export interface BatteryIndicator {
  id: string;
  placement: BatteryPlacement;
}

/** Placements saved by the first version: one side of the model, shifted in percent. */
interface LegacyBatteryPlacement {
  face: 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right';
  turned: boolean;
}

/** The middle of the same side: the old shifts were in percent of a size that isn't known here. */
function upgradePlacement(
  p: BatteryPlacement | LegacyBatteryPlacement
): BatteryPlacement {
  if ('position' in p) return p;
  if (!('face' in p)) return DEFAULT_BATTERY_PLACEMENT;
  const faces = {
    top: [1, 1],
    bottom: [1, -1],
    front: [2, 1],
    back: [2, -1],
    right: [0, 1],
    left: [0, -1],
  } as const;
  const [axis, sign] = faces[p.face];
  const position: Vec3 = [0, 0, 0];
  const rotation: Vec3 = [0, 0, 0];
  position[axis] = sign;
  if (p.turned) rotation[axis] = 90;
  return { ...DEFAULT_BATTERY_PLACEMENT, axis, sign, position, rotation };
}

const BATTERY_KEY = 'slimequest-battery-indicators';

interface SavedIndicators {
  /** Model id -> its indicators. */
  models: Record<string, BatteryIndicator[]>;
  /** Tracker key -> id of the indicator it shows (no entry: its model's first). */
  trackers: Record<string, string>;
}

function readIndicators(): SavedIndicators {
  try {
    const saved = JSON.parse(localStorage.getItem(BATTERY_KEY) ?? '{}');
    const models: SavedIndicators['models'] = {};
    for (const [id, value] of Object.entries(saved.models ?? {}))
      // A model used to have one indicator, saved as just its place.
      models[id] = Array.isArray(value)
        ? value
        : [
            {
              id: `${id}/battery`,
              placement: upgradePlacement(
                value as BatteryPlacement | LegacyBatteryPlacement
              ),
            },
          ];
    const trackers: SavedIndicators['trackers'] = {};
    for (const [key, value] of Object.entries(saved.trackers ?? {}))
      if (typeof value === 'string') trackers[key] = value;
    return { models, trackers };
  } catch {
    return { models: {}, trackers: {} };
  }
}

function writeIndicators(saved: SavedIndicators) {
  localStorage.setItem(BATTERY_KEY, JSON.stringify(saved));
  changed();
}

/** Gives a model one more battery indicator and returns its id. */
export function addIndicator(modelId: string, placement: BatteryPlacement): string {
  const saved = readIndicators();
  const id = newId('battery:');
  saved.models[modelId] = [...(saved.models[modelId] ?? []), { id, placement }];
  writeIndicators(saved);
  return id;
}

export function moveIndicator(
  modelId: string,
  id: string,
  placement: BatteryPlacement
) {
  const saved = readIndicators();
  saved.models[modelId] = (saved.models[modelId] ?? []).map((i) =>
    i.id === id ? { ...i, placement } : i
  );
  writeIndicators(saved);
}

/** Takes away one of a model's indicators, or all of them (no [id]); trackers then show its first one. */
export function removeIndicator(modelId: string, id?: string) {
  const saved = readIndicators();
  const left = id ? (saved.models[modelId] ?? []).filter((i) => i.id !== id) : [];
  const gone = new Set(
    (saved.models[modelId] ?? []).filter((i) => !left.includes(i)).map((i) => i.id)
  );
  if (left.length > 0) saved.models[modelId] = left;
  else delete saved.models[modelId];
  for (const [key, shown] of Object.entries(saved.trackers))
    if (gone.has(shown)) delete saved.trackers[key];
  writeIndicators(saved);
}

/** Which of its model's indicators a tracker shows; null: the first one. */
export function setTrackerIndicator(key: string, id: string | null) {
  const saved = readIndicators();
  if (id) saved.trackers[key] = id;
  else delete saved.trackers[key];
  writeIndicators(saved);
}

/** The indicators of [modelId] and, of these, the one the tracker [key] shows (null: there are none). */
export function useIndicators(modelId: string | null, key?: string | null) {
  useChangeCounter();
  const saved = readIndicators();
  const indicators = (modelId && saved.models[modelId]) || [];
  const chosen = key ? saved.trackers[key] : undefined;
  return {
    indicators,
    shown: indicators.find((i) => i.id === chosen) ?? indicators[0] ?? null,
  };
}

// ---- size -------------------------------------------------------------------------------------
//
// In percent of the model's own size, for how big it is in the headset (previews fit the view anyway).

const SIZE_KEY = 'slimequest-model-sizes';

function readSizes(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(SIZE_KEY) ?? '{}');
  } catch {
    return {};
  }
}

export function setModelSize(modelId: string, percent: number) {
  const sizes = readSizes();
  if (percent === 100) delete sizes[modelId];
  else sizes[modelId] = percent;
  localStorage.setItem(SIZE_KEY, JSON.stringify(sizes));
  changed();
}

export function useModelSize(modelId: string | null): number {
  useChangeCounter();
  return (modelId && readSizes()[modelId]) || 100;
}

// ---- everything the headset shows ---------------------------------------------------------------

/** A model as the headset shows it. */
export interface HeadsetLook {
  modelId: string;
  placement: BatteryPlacement | null;
  /** Percent of its own size. */
  size: number;
}

/**
 * What every tracker is shown with: one look per kind, and the trackers that look different. Also calls
 * [onChange] whenever any of it may have changed.
 */
export function watchHeadsetLooks(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

export async function readHeadsetLooks() {
  const known = new Set([
    ...Object.keys(BUILTIN),
    ...(await listUserModels()).map((m) => m.id),
  ]);
  const { trackers } = readAssignments();
  const indicators = readIndicators();
  const sizes = readSizes();
  const look = (modelId: string, key?: string): HeadsetLook => {
    const own = indicators.models[modelId] ?? [];
    const chosen = key ? indicators.trackers[key] : undefined;
    return {
      modelId,
      placement: (own.find((i) => i.id === chosen) ?? own[0])?.placement ?? null,
      size: sizes[modelId] || 100,
    };
  };
  const kindOf = (key: string): TrackerKind =>
    key.endsWith('#0') ? 'main' : 'extension';
  const own = new Set([...Object.keys(trackers), ...Object.keys(indicators.trackers)]);
  return {
    main: look(defaultModelId('main')),
    extension: look(defaultModelId('extension')),
    trackers: Object.fromEntries(
      [...own].map((key) => {
        const id = trackers[key];
        return [key, look(id && known.has(id) ? id : defaultModelId(kindOf(key)), key)];
      })
    ),
  };
}

// ---- hooks ------------------------------------------------------------------------------------

export function useTrackerModels() {
  const version = useChangeCounter();
  const [userModels, setUserModels] = useState<TrackerModel[] | null>(null);
  useEffect(() => {
    listUserModels()
      .then(setUserModels)
      .catch(() => setUserModels([]));
  }, [version]);
  const builtins: TrackerModel[] = Object.entries(BUILTIN).map(([id, b]) => ({
    id,
    name: b.name,
    builtin: true,
    rotation: [0, 0, 0],
    parts: [],
  }));
  return {
    models: [...builtins, ...(userModels ?? [])],
    /** False until the user models have been read. */
    loaded: userModels !== null,
    assignments: readAssignments(),
    version,
  };
}

/** The model a viewer shows for [id], kept up to date. */
export function useResolvedModel(id: string | null) {
  const version = useChangeCounter();
  const [resolved, setResolved] = useState<ResolvedModel | null>(null);
  useEffect(() => {
    let alive = true;
    if (!id) setResolved(null);
    else resolveModel(id).then((m) => alive && setResolved(m));
    return () => {
      alive = false;
    };
  }, [id, version]);
  return resolved;
}

/** Model a tracker shows: its own choice, else SlimeVR's model for its kind. */
export function useTrackerModelFor(
  tracker: TrackerDataT | null | undefined,
  device?: DeviceDataT | null
) {
  const { models, assignments, loaded } = useTrackerModels();
  const key = tracker ? trackerKey(tracker, device) : null;
  const own = key ? assignments.trackers[key] : undefined;
  const kind = trackerKind(tracker);
  let id = own ?? defaultModelId(kind);
  if (!models.some((m) => m.id === id)) id = defaultModelId(kind);
  // Wait for the library, so a tracker doesn't first flash the SlimeVR model.
  const model = useResolvedModel(loaded ? id : null);
  const battery = useIndicators(id, key).shown?.placement ?? null;
  return { key, kind, ownChoice: own ?? null, model, modelId: id, battery };
}
