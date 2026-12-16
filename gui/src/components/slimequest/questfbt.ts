// SlimeQuest: link to QuestFBT (QuestFBT-SlimeQuest in code), the tracker bridge SlimeQuest hosts: it
// installs QuestFBT, shows its settings here and gives it the SlimeVR trackers. Apps get FBT in two ways,
// which can be turned on and off apart:
//  - modules: an FBT mod for exactly one app (by package name), possibly with its own settings, declared
//    in its module.json and drawn by this page;
//  - apps' own support: an app built with the QuestFBT SDK (marked in its manifest).
// When both are on for one app, the module wins: the core doesn't hand the app its data, and the
// own-support switch keeps its value for when the module is turned off again.
// Several modules can be installed for one app (each has its own id), but only one of them is on at a
// time: turning one on turns the others for that app off, or the app would get its trackers twice.
// A module's id is "<author>/<name>", like a GitHub repository.
//
// The Android side is `window.__ANDROID__.sqFbt*` (server/android: SlimeQuestJsBridge, fbt/QuestFbtHost).
// In a normal browser this runs on example data kept in localStorage, so the page can be designed and tried.

/** One setting a module offers (module.json "settings", see QuestFBT docs/MODULES.md). */
export interface FbtSettingDef {
  key: string;
  /** "bool", "number", "text" or "choice"; any other type is shown read-only. */
  type: string;
  title?: string;
  description?: string;
  default?: boolean | number | string | null;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: { value: string; title?: string }[];
}

/** An installed FBT module. */
export interface FbtModule {
  /** "<author>/<name>" from the module's module.json, unique among modules; its page is [modulePath]. */
  id: string;
  name: string;
  /** Package name of the one app it works for. */
  app: string;
  /** That app's name; null when the app isn't installed. */
  appName: string | null;
  version: string;
  author?: string;
  description?: string;
  enabled: boolean;
  /** The module has settings, shown on its page. */
  hasSettings: boolean;
  settings?: FbtSettingDef[];
  /** Values the user set, as text; a setting not in here has its default. */
  values?: Record<string, string>;
}

/** Author and name of a module id "<author>/<name>". */
export function splitModuleId(id: string): { author: string; name: string } {
  const slash = id.indexOf('/');
  return slash < 0
    ? { author: '', name: id }
    : { author: id.slice(0, slash), name: id.slice(slash + 1) };
}

/** Page of one module: /slimequest/questfbt/moduleslist/<author>/<name>. */
export function modulePath(id: string) {
  const { author, name } = splitModuleId(id);
  return `/slimequest/questfbt/moduleslist/${encodeURIComponent(author)}/${encodeURIComponent(name)}`;
}

/** An installed app, and whether it was built with QuestFBT support. */
export interface FbtApp {
  package: string;
  name: string;
  /** The app has QuestFBT support (marked in its manifest). */
  supported: boolean;
  /** Its own support is used (only for supported apps). */
  enabled: boolean;
}

/**
 * Where QuestFBT is: noroot (no root yet), installing, failed (install failed: [error]), conflict
 * (another app manages QuestFBT: [conflictHost]; the user has to keep one of the two), ready.
 */
export type FbtPhase = 'noroot' | 'installing' | 'failed' | 'conflict' | 'ready';

export interface FbtState {
  phase: FbtPhase;
  error: string | null;
  conflictHost: string | null;
  conflictHostName: string | null;
  /** Installed, but the headset has to restart before QuestFBT works (a new or updated core). */
  needsReboot: boolean;
  /** QuestFBT as a whole: off = no app gets trackers, whatever the rest says. */
  enabled: boolean;
  /** Version of the installed QuestFBT; null when it isn't installed. */
  version: string | null;
  /** How many trackers SlimeQuest gives QuestFBT now. */
  trackers: number;
  modules: FbtModule[];
  apps: FbtApp[];
}

interface FbtBridge {
  sqFbtState?: () => string;
  sqFbtSetEnabled?: (on: boolean) => void;
  sqFbtSetModuleEnabled?: (id: string, on: boolean) => void;
  sqFbtSetAppEnabled?: (pkg: string, on: boolean) => void;
  sqFbtSetSetting?: (id: string, key: string, value: string, reset: boolean) => void;
  sqFbtRetry?: () => void;
}

function bridge(): FbtBridge | null {
  const a = (window as unknown as { __ANDROID__?: FbtBridge }).__ANDROID__;
  return a && typeof a.sqFbtState === 'function' ? a : null;
}

// ---- example data -------------------------------------------------------------------------------

const DEMO_KEY = 'slimequest-fbt-demo-5';

const DEMO: FbtState = {
  phase: 'ready',
  error: null,
  conflictHost: null,
  conflictHostName: null,
  needsReboot: false,
  enabled: true,
  version: 'v0.1.0',
  trackers: 5,
  modules: [
    {
      id: 'questfbt/logger',
      name: 'Logger (example)',
      app: 'io.questfbt.viewer',
      appName: 'QuestFBT Viewer',
      version: 'v0.1.0',
      author: 'QuestFBT contributors',
      description: 'Example module: writes the trackers it gets to logcat.',
      enabled: false,
      hasSettings: true,
      settings: [
        {
          key: 'interval',
          type: 'number',
          title: 'Log every',
          description: 'Seconds between two logs.',
          default: 2,
          min: 0.5,
          max: 60,
          step: 0.5,
          unit: 's',
        },
        { key: 'poses', type: 'bool', title: 'Log positions', default: true },
      ],
      values: {},
    },
  ],
  apps: [
    {
      package: 'io.questfbt.viewer',
      name: 'QuestFBT Viewer',
      supported: true,
      enabled: true,
    },
    {
      package: 'VirtualDesktop.Android',
      name: 'Virtual Desktop',
      supported: false,
      enabled: false,
    },
    {
      package: 'com.vrchat.oculus.quest',
      name: 'VRChat',
      supported: false,
      enabled: false,
    },
  ],
};

function loadDemo(): FbtState {
  try {
    const saved = JSON.parse(localStorage.getItem(DEMO_KEY) ?? 'null');
    return saved ?? DEMO;
  } catch {
    return DEMO;
  }
}

function saveDemo(state: FbtState) {
  localStorage.setItem(DEMO_KEY, JSON.stringify(state));
}

// ---- API --------------------------------------------------------------------------------------

/** True while the page shows example data (not in the Android app). */
export const isFbtDemo = () => bridge() === null;

/** Empty state while the Android side has nothing yet. */
const NONE: FbtState = {
  ...DEMO,
  phase: 'noroot',
  version: null,
  trackers: 0,
  modules: [],
  apps: [],
};

export function readFbtState(): FbtState {
  const b = bridge();
  if (!b?.sqFbtState) return loadDemo();
  try {
    return JSON.parse(b.sqFbtState()) ?? NONE;
  } catch {
    return NONE;
  }
}

export function setFbtEnabled(on: boolean) {
  const b = bridge();
  if (b) return b.sqFbtSetEnabled?.(on);
  saveDemo({ ...loadDemo(), enabled: on });
}

export function setFbtModuleEnabled(id: string, on: boolean) {
  const b = bridge();
  if (b) return b.sqFbtSetModuleEnabled?.(id, on);
  const s = loadDemo();
  const app = s.modules.find((m) => m.id === id)?.app;
  saveDemo({
    ...s,
    modules: s.modules.map((m) =>
      m.id === id
        ? { ...m, enabled: on }
        : on && m.app === app
          ? { ...m, enabled: false }
          : m
    ),
  });
}

export function setFbtAppEnabled(pkg: string, on: boolean) {
  const b = bridge();
  if (b) return b.sqFbtSetAppEnabled?.(pkg, on);
  const s = loadDemo();
  saveDemo({
    ...s,
    apps: s.apps.map((a) => (a.package === pkg ? { ...a, enabled: on } : a)),
  });
}

/** Sets a module setting; null puts it back to the module's default. */
export function setFbtSetting(id: string, key: string, value: string | null) {
  const b = bridge();
  if (b) return b.sqFbtSetSetting?.(id, key, value ?? '', value === null);
  const s = loadDemo();
  saveDemo({
    ...s,
    modules: s.modules.map((m) => {
      if (m.id !== id) return m;
      const values = { ...m.values };
      if (value === null) delete values[key];
      else values[key] = value;
      return { ...m, values };
    }),
  });
}

export function retryFbtInstall() {
  bridge()?.sqFbtRetry?.();
}

/** The value of a setting as text: the one set, else the default. */
export function settingValue(module: FbtModule, def: FbtSettingDef): string {
  const set = module.values?.[def.key];
  if (set !== undefined) return set;
  return def.default === undefined || def.default === null ? '' : String(def.default);
}

/** The enabled module that works for [pkg], if any. */
export function moduleFor(state: FbtState, pkg: string): FbtModule | null {
  return state.modules.find((m) => m.app === pkg && m.enabled) ?? null;
}
