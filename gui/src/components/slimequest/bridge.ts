// SlimeQuest: link between the SlimeQuest tab and the Android side of the app.
//
// Inside the SlimeQuest app the WebView exposes `window.__ANDROID__` (see MainActivity / AndroidJsObject).
// SlimeQuest adds `sq*` methods to it that return JSON strings. In a normal browser (SlimeVR GUI on a PC)
// those methods do not exist, so the tab runs in demo mode with example values, clearly marked.

import { BodyPart, TrackerInfoT } from 'solarxr-protocol';

export type HotspotState =
  | 'off'
  | 'starting'
  | 'on'
  | 'stopping'
  | 'failed'
  | 'unknown';
export type RootState = 'yes' | 'no' | 'unknown';
/** The trackers' battery in Quick controls: SlimeQuest runs there as a Vector module. */
export type SystemMenuState = 'active' | 'needs-scope' | 'off';
/**
 * The SlimeQuest Magisk module, which the app installs by itself once it has root. 'reboot' = installed
 * through the Magisk app, applied on Magisk's next start; 'disabled' = turned off in the Magisk app.
 */
export type MagiskState =
  | 'installed'
  | 'installing'
  | 'failed'
  | 'reboot'
  | 'disabled'
  | 'missing'
  | 'unknown';

/** A device on the headset's hotspot. The page finds its tracker by the address. */
export interface HotspotDevice {
  /** Hardware address, lower case: "aa:bb:cc:dd:ee:ff". */
  mac: string;
  /** Null until the headset has talked to it. */
  ip: string | null;
  /** Wi-Fi signal in dBm; null when unknown. */
  signal: number | null;
  /** How long it has been connected, in seconds; null when unknown. */
  seconds: number | null;
  /** How it joined; null when unknown. */
  security: 'open' | 'wpa2' | 'wpa3' | 'other' | null;
  /** The name it gave itself in the network; trackers give none. */
  host: string | null;
  /** Its trackers as the settings know them, also when it isn't connected to the server. */
  saved: { name: string; bodyPart: number }[];
  /** Demo only: what the server would say about it; in a browser there is no server. */
  demo?: TrackerDevice;
}

/** What the hotspot's list of devices needs from the SlimeVR server. */
export interface TrackerDevice {
  /** The trackers' data reaches the server now; false when they were there but stopped. */
  online: boolean;
  /** `num` 0 is the main tracker, the others are its extensions; `page` is null in the demo. */
  trackers: { num: number; page: string | null; info: TrackerInfoT | null }[];
  /** Wi-Fi signal in dBm as the tracker sees it. */
  signal: number | null;
}

export interface SlimeQuestStatus {
  /** False in a normal browser: values are examples. */
  onHeadset: boolean;
  device: string | null;
  root: RootState;
  hotspot: {
    state: HotspotState;
    ssid: string;
    hasPassword: boolean;
    /** Devices connected to the hotspot right now. */
    clients: number;
    devices: HotspotDevice[];
    /**
     * What went wrong last, as a code (slimequest-hotspot-error-<code>), shown as "ERROR: ...";
     * null when fine. `errorDetail` is the system's own text (English), may be empty.
     */
    error?: string | null;
    errorDetail?: string;
  };
  /** SlimeQuest needs its Magisk module; `app` = a Magisk app is installed (to turn it back on). */
  magisk: { state: MagiskState; app: boolean };
  systemMenu: SystemMenuState;
}

interface AndroidBridge {
  sqStatus?: () => string;
  /** Details for the System status page, as JSON ([SlimeQuestDetails]). */
  sqDetails?: () => string;
  /** Checks the Magisk module and Vector again right away (the System status page was opened). */
  sqRefreshDetails?: () => void;
  /** The system's own left controller model (GLB, base64), or '' when it can't be read. */
  sqControllerModel?: () => string;
  /** Names of the models made for Home that the app already has, as a JSON list. */
  sqHomeModelFiles?: () => string;
  /** Keeps a model made for Home (GLB, base64) under a name of 16 hex digits. */
  sqPutHomeModel?: (name: string, glb: string) => void;
  /** Which of them every tracker is shown with, as JSON ([HomeModelTable]). */
  sqSetHomeModels?: (json: string) => void;
  /** Opens the Vector app; false when it can't be opened. */
  sqVectorOpen?: () => boolean;
  /** The saved hotspot password (kept encrypted on the headset, shown only in this app). */
  sqHotspotPassword?: () => string;
  /** A new network name and password as JSON `{ssid, password}`, not saved yet. */
  sqHotspotGenerate?: () => string;
  sqHotspotSave?: (ssid: string, password: string) => void;
  sqHotspotStart?: () => void;
  sqHotspotStop?: () => void;
  /** Disconnects a device; it may join again at once. */
  sqHotspotDisconnect?: (mac: string) => void;
  /** Restarts the hotspot with the saved settings (Save & Apply). */
  sqHotspotRestart?: () => void;
  sqSetOption?: (key: string, value: string) => void;
  /** Checks root again right away (the root manager may ask the user). */
  sqRequestRoot?: () => void;
  /** Installs the Magisk module again (it is installed by itself once root is there). */
  sqMagiskInstall?: () => void;
  /** Deletes the Magisk module (installed again the next time SlimeQuest starts). */
  sqMagiskUninstall?: () => void;
  /** Opens the Magisk app; false when there is none. */
  sqMagiskOpen?: () => boolean;
}

function android(): AndroidBridge | null {
  const a = (window as unknown as { __ANDROID__?: AndroidBridge }).__ANDROID__;
  return a && typeof a.sqStatus === 'function' ? a : null;
}

export const isOnHeadset = () => android() !== null;

// ---- demo mode (browser) ------------------------------------------------------------------------

const DEMO_KEY = 'slimequest-demo';

interface DemoState {
  hotspotOn: boolean;
  ssid: string;
  /** Demo only (a PC browser): the headset keeps the real one encrypted. */
  password: string;
  magisk: MagiskState;
}

function loadDemo(): DemoState {
  const empty: DemoState = {
    hotspotOn: false,
    ssid: '',
    password: '',
    magisk: 'installed',
  };
  let demo = empty;
  try {
    demo = { ...empty, ...JSON.parse(localStorage.getItem(DEMO_KEY) ?? '{}') };
  } catch {
    // Broken demo state: start over.
  }
  // Like the app on its first start: a made-up network until the user picks their own.
  if (!demo.ssid) {
    demo = { ...demo, ...demoGenerate() };
    saveDemo(demo);
  }
  return demo;
}

/** Password characters without look-alikes (i, l, 1, o, 0). Same rules as HotspotController.kt. */
const PASSWORD_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';

function demoGenerate(): HotspotCredentials {
  const random = (max: number) => {
    // Rejection sampling keeps every value equally likely.
    const limit = 256 - (256 % max);
    for (;;) {
      const [b] = crypto.getRandomValues(new Uint8Array(1));
      if (b < limit) return b % max;
    }
  };
  const suffix = Array.from({ length: 6 }, () => random(16).toString(16)).join('');
  const group = () =>
    Array.from({ length: 4 }, () => PASSWORD_CHARS[random(PASSWORD_CHARS.length)]).join(
      ''
    );
  return {
    ssid: `SlimeQuest ${suffix}`,
    password: [group(), group(), group()].join('-'),
  };
}

function saveDemo(s: DemoState) {
  localStorage.setItem(DEMO_KEY, JSON.stringify(s));
}

/** A tracker alone, one with an extension, one that doesn't reach the server, one without a place, a phone. */
const DEMO_DEVICES: HotspotDevice[] = (
  [
    [[BodyPart.CHEST], -48, 4210],
    [[BodyPart.HIP], -52, 4190],
    [[BodyPart.LEFT_FOOT, BodyPart.LEFT_LOWER_LEG], -66, 2400],
    [[BodyPart.RIGHT_FOOT, BodyPart.RIGHT_LOWER_LEG], null, 35],
    [[BodyPart.NONE], -79, 4175],
    [[], null, 310],
  ] as [BodyPart[], number | null, number][]
).map(([bodyParts, signal, seconds], i) => ({
  mac: `02:00:00:0b:6a:7${i + 1}`,
  ip: `192.168.43.${21 + i}`,
  signal: null,
  seconds,
  security: 'wpa2',
  host: bodyParts.length === 0 ? 'Phone' : null,
  saved: bodyParts.map((bodyPart) => ({ name: '', bodyPart })),
  demo:
    signal === null
      ? undefined
      : {
          online: true,
          signal,
          trackers: bodyParts.map((bodyPart, num) => {
            const info = new TrackerInfoT();
            info.bodyPart = bodyPart;
            return { num, page: null, info };
          }),
        },
}));

function demoStatus(): SlimeQuestStatus {
  const d = loadDemo();
  const devices = d.hotspotOn ? DEMO_DEVICES : [];
  return {
    onHeadset: false,
    device: 'Quest Pro',
    root: 'yes',
    hotspot: {
      state: d.hotspotOn ? 'on' : 'off',
      ssid: d.ssid,
      hasPassword: d.password !== '',
      clients: devices.length,
      devices,
    },
    magisk: { state: d.magisk, app: true },
    systemMenu: 'active',
  };
}

// ---- API ----------------------------------------------------------------------------------------

/** A controller paired with the headset, as the system tracking lists it. */
export interface HeadsetController {
  hand: 'left' | 'right';
  /** The system's model number, for example 7001 for Touch Pro. */
  model: number;
}

/** What the Information & Status page shows besides [SlimeQuestStatus]. */
export interface SlimeQuestDetails {
  /** SlimeQuest's version, for example "a/d0.4.0.0". */
  app: { version: string };
  /** The headset and the controllers paired with it. */
  system: {
    /** Model name (for example "Quest Pro") and codename (for example "seacliff"). */
    headset: { model: string; codename: string };
    /** Paired controllers; empty without root or when the system lists none. */
    controllers: HeadsetController[];
  };
  magisk: {
    /** "version (versionCode)" of the installed module, null when not installed. */
    installedVersion: string | null;
    /** The module this app brings. */
    bundledVersion: string | null;
    path: string;
  };
  /** Vector (Xposed framework) that Quick controls need. */
  vector: {
    /** Version of the Vector app; null when it is not installed. */
    appVersion: string | null;
    canOpen: boolean;
    /** Vector's Magisk module; 'unknown' without root. */
    module: 'on' | 'off' | 'missing' | 'unknown';
    moduleVersion: string | null;
  };
  /** Headset and controller poses from the system tracking: SlimeVR's HMD and hands. */
  systemTracking: {
    state: 'off' | 'starting' | 'running' | 'idle' | 'unsupported' | 'failed';
    /** New headset poses per second. */
    rate: number;
    /** Controllers seen in the last two seconds. */
    controllers: number;
    /**
     * The play area (boundary) the poses are placed in, in metres; `floor` is its height in the
     * system's own coordinates. Null until the boundary service has told it.
     */
    zone: { width: number; depth: number; floor: number } | null;
  };
}

const DEMO_DETAILS: SlimeQuestDetails = {
  app: { version: __SQ_VERSION__ },
  system: {
    headset: { model: 'Quest Pro', codename: 'seacliff' },
    controllers: [
      { hand: 'left', model: 7001 },
      { hand: 'right', model: 7001 },
    ],
  },
  magisk: {
    installedVersion: 'dev (1)',
    bundledVersion: 'dev (1)',
    path: '/data/adb/modules/slimequest',
  },
  vector: {
    appVersion: '1.0',
    canOpen: true,
    module: 'on',
    moduleVersion: 'v1.0',
  },
  systemTracking: {
    state: 'running',
    rate: 200,
    controllers: 2,
    zone: { width: 2.5, depth: 2.1, floor: -1.6 },
  },
};

/**
 * SlimeQuest's version written out: "a/d0.4.0.0" → "alpha & dev v0.4.0.0", "b0.6" → "beta v0.6",
 * "1.0" → "v1.0", "d1.0" → "dev v1.0". Stages: a alpha, b beta, none release; d a development build.
 */
export function formatSlimeQuestVersion(version: string): string {
  const match = /^([ab])?(?:\/)?(d)?(\d.*)$/.exec(version.trim());
  if (!match) return version;
  const [, stage, dev, number] = match;
  const words = [
    stage === 'a' ? 'alpha' : stage === 'b' ? 'beta' : null,
    dev ? 'dev' : null,
  ].filter(Boolean);
  return words.length ? `${words.join(' & ')} v${number}` : `v${number}`;
}

/**
 * Names of controller models by the system's model number. Only Touch Pro (7001) is known for sure
 * (seen with Touch Pro controllers on a Quest Pro); other numbers are shown as they are.
 */
const CONTROLLER_MODELS: Record<number, string> = {
  7001: 'Touch Pro',
};

export function controllerModelName(model: number): string | null {
  return CONTROLLER_MODELS[model] ?? null;
}

export function readDetails(): SlimeQuestDetails {
  const a = android();
  if (!a?.sqDetails) return DEMO_DETAILS;
  try {
    return { ...DEMO_DETAILS, ...JSON.parse(a.sqDetails()) };
  } catch {
    return DEMO_DETAILS;
  }
}

/** The system's own left controller model (GLB, base64); null outside the headset or when it can't be read. */
export function systemControllerModel(): string | null {
  return android()?.sqControllerModel?.() || null;
}

/** A model in Home: its file's name, how many times its size it is shown, its thickness (Z) in metres. */
export interface HomeModel {
  file: string;
  scale: number;
  depth: number;
}

/** What the headset shows everything with (Android side: HomeModels.kt). */
export interface HomeModelTable {
  main: HomeModel;
  extension: HomeModel;
  /** Trackers that don't look like the rest of their kind, by [trackerKey]. */
  trackers: Record<string, HomeModel>;
  /** The skeleton's bones. */
  bone: HomeModel;
}

/** Home's models live only on the headset. */
export function hasHomeModels(): boolean {
  return android()?.sqSetHomeModels !== undefined;
}

export function homeModelFiles(): string[] {
  return JSON.parse(android()?.sqHomeModelFiles?.() ?? '[]');
}

export function putHomeModel(name: string, glb: Uint8Array) {
  let text = '';
  for (let i = 0; i < glb.length; i += 0x8000)
    text += String.fromCharCode(...glb.subarray(i, i + 0x8000));
  android()?.sqPutHomeModel?.(name, btoa(text));
}

export function setHomeModels(table: HomeModelTable) {
  android()?.sqSetHomeModels?.(JSON.stringify(table));
}

export function refreshDetails() {
  android()?.sqRefreshDetails?.();
}

export function openVector(): boolean {
  const a = android();
  if (a?.sqVectorOpen) return a.sqVectorOpen();
  return true;
}

export function readStatus(): SlimeQuestStatus {
  const a = android();
  if (!a?.sqStatus) return demoStatus();
  try {
    return {
      // Older app builds don't report the module.
      magisk: { state: 'unknown', app: false },
      ...JSON.parse(a.sqStatus()),
      onHeadset: true,
    };
  } catch {
    return demoStatus();
  }
}

/** The saved hotspot password, to show it where the user sets up their trackers. */
export function readHotspotPassword(): string {
  const a = android();
  if (a?.sqHotspotPassword) {
    try {
      return a.sqHotspotPassword();
    } catch {
      return '';
    }
  }
  return loadDemo().password;
}

export interface HotspotCredentials {
  ssid: string;
  password: string;
}

/**
 * A new network for the hotspot, for example "SlimeQuest 1f287a" with a password like "k7mp-q2xz-9ab4".
 * Nothing is saved until [saveHotspot].
 */
export function generateHotspotCredentials(): HotspotCredentials {
  const a = android();
  if (a?.sqHotspotGenerate) {
    try {
      return JSON.parse(a.sqHotspotGenerate());
    } catch {
      // Fall through to the browser generator.
    }
  }
  return demoGenerate();
}

export function saveHotspot(ssid: string, password: string) {
  const a = android();
  if (a?.sqHotspotSave) return a.sqHotspotSave(ssid, password);
  const demo = loadDemo();
  saveDemo({ ...demo, ssid, password: password || demo.password });
}

export function startHotspot() {
  const a = android();
  if (a?.sqHotspotStart) return a.sqHotspotStart();
  saveDemo({ ...loadDemo(), hotspotOn: true });
}

export function stopHotspot() {
  const a = android();
  if (a?.sqHotspotStop) return a.sqHotspotStop();
  saveDemo({ ...loadDemo(), hotspotOn: false });
}

/** Save & Apply: restarts the hotspot so it uses the saved settings. */
export function restartHotspot() {
  const a = android();
  if (a?.sqHotspotRestart) return a.sqHotspotRestart();
  saveDemo({ ...loadDemo(), hotspotOn: true });
}

export function requestRoot() {
  android()?.sqRequestRoot?.();
}

/** Installs the Magisk module again, for "Install" / "Try again". */
export function installMagiskModule() {
  const a = android();
  if (a?.sqMagiskInstall) return a.sqMagiskInstall();
  saveDemo({ ...loadDemo(), magisk: 'installed' });
}

/** "Delete" on the System status page. */
export function uninstallMagiskModule() {
  const a = android();
  if (a?.sqMagiskUninstall) return a.sqMagiskUninstall();
  saveDemo({ ...loadDemo(), magisk: 'missing' });
}

export function openMagiskApp(): boolean {
  const a = android();
  if (a?.sqMagiskOpen) return a.sqMagiskOpen();
  return true;
}

const OPTIONS_KEY = 'slimequest-options';

export function loadOptions<T extends object>(defaults: T): T {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? '{}') };
  } catch {
    return defaults;
  }
}

export function saveOptions(options: object) {
  localStorage.setItem(OPTIONS_KEY, JSON.stringify(options));
  const a = android();
  if (a?.sqSetOption) {
    for (const [key, value] of Object.entries(options))
      a.sqSetOption(key, String(value));
  }
}

/** Disconnects a device from the hotspot; a tracker then joins again by itself. */
export function disconnectDevice(mac: string) {
  android()?.sqHotspotDisconnect?.(mac);
}
