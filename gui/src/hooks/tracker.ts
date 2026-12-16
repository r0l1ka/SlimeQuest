import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { BodyPart, TrackerDataT, TrackerInfoT } from 'solarxr-protocol';
import { QuaternionFromQuatT, QuaternionToEulerDegrees } from '@/maths/quaternion';
import { ReactLocalization, useLocalization } from '@fluent/react';
import { useFeedMaxTps } from './datafeed-config';
import { Quaternion, Vector3 } from 'three';
import { Vector3FromVec3fT } from '@/maths/vector3';
import { atom, useAtomValue, useStore } from 'jotai';
import {
  datafeedAtom,
  findLiveTracker,
  FlatDeviceTracker,
  liveTrackersAtom,
  readoutTrackersAtom,
  trackerFromIdAtom,
} from '@/store/app-store';

export function getTrackerName(l10n: ReactLocalization, info: TrackerInfoT | null) {
  if (info?.customName) return info?.customName;
  if (info?.bodyPart) return l10n.getString('body_part-' + BodyPart[info?.bodyPart]);
  return info?.displayName || 'NONE';
}

export function useTracker(tracker: TrackerDataT) {
  const { l10n } = useLocalization();

  return {
    useName: () =>
      useMemo(() => getTrackerName(l10n, tracker.info), [tracker.info, l10n]),
    useRawRotationEulerDegrees: () =>
      useMemo(() => QuaternionToEulerDegrees(tracker?.rotation), [tracker.rotation]),
    useRefAdjRotationEulerDegrees: () =>
      useMemo(
        () =>
          tracker?.rotationReferenceAdjusted &&
          QuaternionToEulerDegrees(tracker?.rotationReferenceAdjusted),
        [tracker.rotationReferenceAdjusted]
      ),
    useIdentAdjRotationEulerDegrees: () =>
      useMemo(
        () =>
          tracker?.rotationIdentityAdjusted &&
          QuaternionToEulerDegrees(tracker?.rotationIdentityAdjusted),
        [tracker.rotationIdentityAdjusted]
      ),
  };
}

/** A tracker with its movement, for a component that shows it: draws it again with every update. */
export function useLiveTracker(tracker: TrackerDataT): FlatDeviceTracker {
  const live = useAtomValue(liveTrackersAtom);
  return findLiveTracker(live, tracker) ?? { tracker };
}

/**
 * One value of a tracker with its movement, to read (so not at the full rate): draws the component again only when that value changes.
 * `key` names everything else `select` depends on.
 */
export function useLiveValue<T>(
  tracker: TrackerDataT,
  select: (live: FlatDeviceTracker) => T,
  key = ''
): T {
  const valueAtom = useMemo(
    () =>
      atom((get) =>
        select(findLiveTracker(get(readoutTrackersAtom), tracker) ?? { tracker })
      ),
    [tracker, key]
  );
  return useAtomValue(valueAtom);
}

/** How much a tracker moves, 0 to 1, from one update to the next. */
function velocityMeter(feedMaxTps: number) {
  let previous: { rot: Quaternion; acc: Vector3 } | undefined;
  const deltas: number[] = [];

  return (tracker: TrackerDataT): number | undefined => {
    if (!tracker.rotation) return undefined;
    const rot = QuaternionFromQuatT(tracker.rotation);
    const acc = Vector3FromVec3fT(tracker.linearAcceleration);
    const turn = rot.clone().multiply((previous?.rot ?? rot).clone().invert());
    const push = acc.clone().sub(previous?.acc ?? acc);
    previous = { rot, acc };

    const dif = Math.min(
      1,
      (turn.x ** 2 + turn.y ** 2 + turn.z ** 2) * 50 +
        (push.x ** 2 + push.y ** 2 + push.z ** 2) / 1000
    );
    // Use sum of the rotation and acceleration delta vector lengths over 0.3sec
    // for smoother movement and better detection of slow movement.
    if (deltas.length >= 0.5 * feedMaxTps) deltas.shift();
    deltas.push(dif);
    return Math.min(
      1,
      deltas.reduce((a, b) => a + b)
    );
  };
}

/**
 * Tells how much each tracker moves, with every update, without drawing the component again: the glow of
 * moving trackers is set on the element itself (10 updates a second for 20 trackers were too much for
 * the headset as React updates).
 */
export function useVelocities(
  trackers: TrackerDataT[],
  onChange: (velocities: number[]) => void,
  enabled = true
) {
  const store = useStore();
  const feedMaxTps = useFeedMaxTps();
  const saved = useRef({ trackers, onChange });
  useLayoutEffect(() => {
    saved.current = { trackers, onChange };
  });

  useEffect(() => {
    if (!enabled) return;
    const meters: ReturnType<typeof velocityMeter>[] = [];
    let last: number[] = [];
    const update = () => {
      const live = store.get(liveTrackersAtom);
      const velocities = saved.current.trackers.map((tracker, i) => {
        meters[i] ??= velocityMeter(feedMaxTps);
        return meters[i](findLiveTracker(live, tracker)?.tracker ?? tracker) ?? 0;
      });
      if (
        velocities.length === last.length &&
        velocities.every((v, i) => v === last[i])
      )
        return;
      last = velocities;
      saved.current.onChange(velocities);
    };
    update();
    return store.sub(datafeedAtom, update);
  }, [store, enabled, feedMaxTps]);
}

/** One value for the trackers of a body part: the sum of their last 4 velocities, per tracker. */
export function smoothVelocity() {
  const last: number[] = [];
  return (velocities: number[]) => {
    for (const velocity of velocities) {
      if (last.length > 3) last.shift();
      last.push(velocity);
    }
    return last.reduce((a, b) => a + b, 0) / (velocities.length || 1);
  };
}

export function useTrackerFromId(
  trackerNum: string | number | undefined,
  deviceId: string | number | undefined
) {
  const trackerAtom = useMemo(
    () => trackerFromIdAtom({ trackerNum, deviceId }),
    [trackerNum, deviceId]
  );
  return useAtomValue(trackerAtom);
}
