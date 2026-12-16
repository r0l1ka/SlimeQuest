import { atom } from 'jotai';
import {
  BodyPart,
  BoneT,
  DataFeedUpdateT,
  DeviceDataT,
  HardwareStatusT,
  TrackerDataT,
  TrackerStatus,
} from 'solarxr-protocol';
import { selectAtom } from 'jotai/utils';
import { isEqual } from '@react-hookz/deep-equal';
import { FEET_BODY_PARTS, FINGER_BODY_PARTS } from '@/hooks/body-parts';
import { sameExcept, share } from './share';

export interface FlatDeviceTracker {
  device?: DeviceDataT;
  tracker: TrackerDataT;
}

export const ignoredTrackersAtom = atom(new Set<string>());

const flatTrackers = (devices: DeviceDataT[]) =>
  devices.flatMap<FlatDeviceTracker>((device) =>
    device.trackers.map((tracker) => ({ tracker, device }))
  );

const datafeedStateAtom = atom(new DataFeedUpdateT());

/** What didn't change since the last update stays the same object (see share), also below this atom. */
export const datafeedAtom = atom(
  (get) => get(datafeedStateAtom),
  (get, set, update: DataFeedUpdateT) => {
    const datafeed = share(get(datafeedStateAtom), update);
    set(datafeedStateAtom, datafeed);

    const now = performance.now();
    if (now - get(readoutTimeAtom) < READOUT_MS) return;
    set(readoutTimeAtom, now);
    set(readoutStateAtom, datafeed);
  }
);

/** Numbers that move all the time are written at most this often (every second update of 10 a second). */
const READOUT_MS = 150;
const readoutTimeAtom = atom(0);
const readoutStateAtom = atom(new DataFeedUpdateT());

export const bonesAtom = atom<BoneT[]>([]);

/** How many skeleton previews are on screen: the server sends bones only while there is one. */
export const bonesViewersAtom = atom(0);

export const devicesAtom = atom((get) => get(datafeedStateAtom).devices);

export const serverGuardsAtom = atom((get) => get(datafeedStateAtom).serverGuards);

/**
 * Every tracker with all its data. It changes with every update (10 times a second) as long as a tracker is
 * on: only for what shows movement. Pages take flatTrackersAtom.
 */
export const liveTrackersAtom = atom((get) => flatTrackers(get(devicesAtom)));

/** The same, less often: for numbers to read (READOUT_MS). */
export const readoutTrackersAtom = atom((get) =>
  flatTrackers(get(readoutStateAtom).devices)
);

/** What changes all the time and is not a reason to draw a page again. */
const MOVING: ReadonlySet<string> = new Set<keyof TrackerDataT>([
  'rotation',
  'position',
  'rawAngularVelocity',
  'rawAcceleration',
  'linearAcceleration',
  'rotationReferenceAdjusted',
  'rotationIdentityAdjusted',
  'rawMagneticVector',
  'stayAligned',
  'temp',
  'tps',
]);
const COUNTERS: ReadonlySet<string> = new Set<keyof HardwareStatusT>([
  'packetLoss',
  'packetsLost',
  'packetsReceived',
]);
const PARTS: ReadonlySet<string> = new Set<keyof DeviceDataT>([
  'trackers',
  'hardwareStatus',
]);

const sameApartFromMovement = (a: FlatDeviceTracker, b: FlatDeviceTracker) =>
  sameExcept(a.tracker, b.tracker, MOVING) &&
  sameExcept(a.device, b.device, PARTS) &&
  sameExcept(a.device?.hardwareStatus, b.device?.hardwareStatus, COUNTERS);

/**
 * The trackers, changing only with something a list shows: name, body part, status, battery, signal...
 * The movement in it (and the packet counters, and `device.trackers`) is as old as the last such change: take
 * liveTrackersAtom or useLiveTracker for them.
 */
export const flatTrackersAtom = selectAtom(
  liveTrackersAtom,
  (live, previous?: FlatDeviceTracker[]) => {
    if (!previous) return live;
    const list = live.map((item, i) =>
      previous[i] && sameApartFromMovement(previous[i], item) ? previous[i] : item
    );
    return list.length === previous.length && list.every((t, i) => t === previous[i])
      ? previous
      : list;
  }
);

export const assignedTrackersAtom = atom((get) => {
  const trackers = get(flatTrackersAtom);
  return trackers.filter(({ tracker }) => tracker.info?.bodyPart !== BodyPart.NONE);
});

export const unassignedTrackersAtom = atom((get) => {
  const trackers = get(flatTrackersAtom);
  return trackers.filter(({ tracker }) => tracker.info?.bodyPart === BodyPart.NONE);
});

export const connectedTrackersAtom = atom((get) => {
  const trackers = get(flatTrackersAtom);
  return trackers.filter(
    ({ tracker }) => tracker.status !== TrackerStatus.DISCONNECTED
  );
});

export const connectedIMUTrackersAtom = atom((get) => {
  const trackers = get(connectedTrackersAtom);
  return trackers.filter(({ tracker }) => tracker.info?.isImu);
});

/** The body parts trackers are assigned to. */
export const assignedBodyPartsAtom = selectAtom(
  assignedTrackersAtom,
  (trackers) =>
    new Set(trackers.flatMap(({ tracker }) => tracker.info?.bodyPart ?? [])),
  isEqual
);

const syntheticTrackersAtom = atom((get) => get(datafeedStateAtom).syntheticTrackers);
export const computedTrackersAtom = atom((get) =>
  get(syntheticTrackersAtom).map((tracker) => ({ tracker }))
);

export const hasHMDTrackerAtom = atom((get) => {
  const trackers = get(liveTrackersAtom);

  return trackers.some(
    (tracker) =>
      tracker.tracker.info?.bodyPart === BodyPart.HEAD &&
      (tracker.tracker.info.isHmd || tracker.tracker.position?.y !== undefined)
  );
});

export const stayAlignedPoseAtom = atom(
  (get) => get(datafeedStateAtom).stayAlignedPose
);

const findTracker = (
  trackers: FlatDeviceTracker[],
  trackerNum: string | number | undefined,
  deviceId: string | number | undefined
) =>
  trackerNum && deviceId
    ? trackers.find(
        ({ tracker }) =>
          tracker?.trackerId?.trackerNum == trackerNum &&
          tracker?.trackerId?.deviceId?.id == deviceId
      )
    : undefined;

export const trackerFromIdAtom = ({
  trackerNum,
  deviceId,
}: {
  trackerNum: string | number | undefined;
  deviceId: string | number | undefined;
}) => atom((get) => findTracker(get(flatTrackersAtom), trackerNum, deviceId));

/** The newest data of a tracker from a list. */
export const findLiveTracker = (live: FlatDeviceTracker[], tracker: TrackerDataT) =>
  live.find(
    ({ tracker: { trackerId } }) =>
      trackerId?.trackerNum === tracker.trackerId?.trackerNum &&
      trackerId?.deviceId?.id === tracker.trackerId?.deviceId?.id
  );

export const feetAssignedTrackers = atom((get) =>
  FEET_BODY_PARTS.some((part) => get(assignedBodyPartsAtom).has(part))
);

export const fingerAssignedTrackers = atom((get) =>
  FINGER_BODY_PARTS.some((part) => get(assignedBodyPartsAtom).has(part))
);
