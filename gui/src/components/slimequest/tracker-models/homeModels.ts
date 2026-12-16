// Keeps the models in the headset's Home the same as in the library, by itself: whenever a model, its size,
// its battery indicator or a tracker's choice changes, the files Home needs are made (headsetModel.ts) and
// handed to the Android side, which shows the trackers with them also while this page isn't open.
import { useEffect } from 'react';
import {
  HomeModel,
  hasHomeModels,
  homeModelFiles,
  putHomeModel,
  setHomeModels,
} from '@/components/slimequest/bridge';
import { readOptions, watchOptions } from '@/components/slimequest/options';
import {
  makeBoneModel,
  makeHeadsetModel,
  MODEL_FORMAT,
  modelDimensions,
} from './headsetModel';
import {
  HeadsetLook,
  readHeadsetLooks,
  resolveModel,
  watchHeadsetLooks,
} from './store';

/** Wait this long after the last change: moving a part is many small ones. */
const SETTLE_MS = 700;

/** A name for what a file is made from: the same input, the same name. */
async function nameOf(input: unknown): Promise<string> {
  const text = new TextEncoder().encode(JSON.stringify([MODEL_FORMAT, input]));
  const digest = await crypto.subtle.digest('SHA-256', text);
  return Array.from(new Uint8Array(digest, 0, 8), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
}

let sent = '';

async function update() {
  const { main, extension, trackers } = await readHeadsetLooks();
  const reflections = readOptions().softReflections;
  const ready = new Set(homeModelFiles());

  const make = async (look: HeadsetLook): Promise<HomeModel> => {
    const model = await resolveModel(look.modelId);
    if (!model) throw new Error(`model ${look.modelId} is gone`);
    const file = await nameOf([
      model.rotation,
      model.realLength,
      model.parts.map((p) => [p.file, p.rotation, p.offset, p.color]),
      look.placement,
      reflections,
    ]);
    if (!ready.has(file)) {
      const glb = await makeHeadsetModel(
        model,
        look.placement && { placement: look.placement, level: 1 },
        reflections
      );
      if (!glb) throw new Error('the system\'s controller model can\'t be read');
      putHomeModel(file, glb);
      ready.add(file);
    }
    return { file, scale: look.size / 100, depth: (await modelDimensions(model)).z };
  };

  const bone: HomeModel = { file: await nameOf('bone'), scale: 1, depth: 0 };
  if (!ready.has(bone.file)) {
    const glb = makeBoneModel();
    if (!glb) throw new Error('the system\'s controller model can\'t be read');
    putHomeModel(bone.file, glb);
  }
  const table = {
    main: await make(main),
    extension: await make(extension),
    trackers: {} as Record<string, HomeModel>,
    bone,
  };
  for (const [key, look] of Object.entries(trackers))
    // One broken model must not take the others along: its tracker gets the usual one.
    try {
      table.trackers[key] = await make(look);
    } catch (e) {
      console.error(`No model for Home for tracker ${key}`, e);
    }
  const text = JSON.stringify(table);
  if (text === sent) return;
  setHomeModels(table);
  sent = text;
}

/** For the whole app, once. */
export function useHomeModels() {
  useEffect(() => {
    if (!hasHomeModels()) return;
    let timer: ReturnType<typeof setTimeout>;
    let running: Promise<void> = Promise.resolve();
    const changed = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        running = running
          .then(update)
          .catch((e) => console.error('Updating Home\'s models failed', e));
      }, SETTLE_MS);
    };
    changed();
    const stops = [watchHeadsetLooks(changed), watchOptions(changed)];
    return () => {
      clearTimeout(timer);
      stops.forEach((stop) => stop());
    };
  }, []);
}
