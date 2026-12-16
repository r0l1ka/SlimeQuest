// The devices connected to the headset's hotspot, on their own page.
//
// Two sources are put together by the hardware address: the access point says who is on the network
// (bridge.ts, HotspotDevice), the SlimeVR server says what it knows about the tracker (TrackerDevice). So
// the page also shows a tracker that has joined the network but doesn't reach the server. From the server it
// takes only the name, whether the tracker reaches it and the signal (Quest Pro's Wi-Fi driver doesn't tell
// it); the rest is on the tracker's own page.
import { useLocalization } from '@fluent/react';
import { isEqual } from '@react-hookz/deep-equal';
import classNames from 'classnames';
import { useAtomValue } from 'jotai';
import { selectAtom } from 'jotai/utils';
import { useEffect, useMemo, useState } from 'react';
import { BodyPart, DeviceDataT, TrackerStatus } from 'solarxr-protocol';
import { Button } from '@/components/commons/Button';
import { Typography } from '@/components/commons/Typography';
import { WifiIcon } from '@/components/commons/icon/WifiIcon';
import { devicesAtom } from '@/store/app-store';
import { disconnectDevice, HotspotDevice, TrackerDevice } from './bridge';
import { SubPage, useSlimeQuestStatus } from './common';

/** Only what this page shows, so it isn't drawn again at every movement of a tracker. */
const trackerDevicesAtom = selectAtom(
  devicesAtom,
  (devices) =>
    devices.map(({ hardwareInfo, hardwareStatus, trackers }) => ({
      address: hardwareInfo?.hardwareIdentifier?.toString().toLowerCase(),
      server: {
        online:
          trackers.length === 0 ||
          trackers.some(
            ({ status }) =>
              status !== TrackerStatus.DISCONNECTED &&
              status !== TrackerStatus.TIMED_OUT
          ),
        trackers: trackers
          .map(({ trackerId, info }) => ({
            num: trackerId?.trackerNum ?? 0,
            page: `/tracker/${trackerId?.trackerNum}/${trackerId?.deviceId?.id}`,
            info,
          }))
          .sort((a, b) => a.num - b.num),
        signal: hardwareStatus?.rssi ?? null,
      } satisfies TrackerDevice,
    })),
  isEqual
);

interface Entry {
  device: HotspotDevice;
  /** Undefined: it hasn't talked to the server since SlimeQuest started. */
  server: TrackerDevice | undefined;
  /** The tracker and where it is worn; undefined when it isn't a known tracker. */
  name: string | undefined;
}

/** The end of the address tells trackers apart; the server names them the same way. */
const trackerName = (mac: string) =>
  `SlimeVR Tracker ${mac.replaceAll(':', '').slice(-5).toUpperCase()}`;

function useEntries(devices: HotspotDevice[]): Entry[] {
  const { l10n } = useLocalization();
  const known = useAtomValue(trackerDevicesAtom);
  return useMemo(() => {
    const find = (address: string | null) =>
      address ? known.find((k) => k.address === address)?.server : undefined;
    return (
      devices
        .map((device) => {
          // A tracker that doesn't tell its hardware address is known by its IP address.
          const server = device.demo ?? find(device.mac) ?? find(device.ip);
          const trackers = server?.trackers.length
            ? server.trackers.map(({ info }) => ({
                name: info?.customName?.toString() ?? '',
                bodyPart: info?.bodyPart ?? BodyPart.NONE,
              }))
            : device.saved;
          if (!server && trackers.length === 0)
            return { device, server, name: undefined };
          const tracker = trackerName(device.mac);
          const parts = trackers
            .filter(({ name, bodyPart }) => name || bodyPart !== BodyPart.NONE)
            .map(
              ({ name, bodyPart }) =>
                name || l10n.getString(`body_part-${BodyPart[bodyPart]}`)
            )
            .join('; ');
          const name = parts
            ? l10n.getString('slimequest-hotspot-devices-name', {
                tracker,
                parts,
              })
            : tracker;
          return { device, server, name };
        })
        // Trackers by name, then other devices. The address keeps the order steady.
        .sort(
          (a, b) =>
            Number(!a.name) - Number(!b.name) ||
            (a.name ?? '').localeCompare(b.name ?? '') ||
            a.device.mac.localeCompare(b.device.mac)
        )
    );
  }, [devices, known, l10n]);
}

function useDuration() {
  const { l10n } = useLocalization();
  return (seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    if (minutes < 1) return l10n.getString('slimequest-hotspot-devices-now');
    return minutes < 60
      ? l10n.getString('slimequest-hotspot-devices-minutes', { minutes })
      : l10n.getString('slimequest-hotspot-devices-hours', {
          hours: Math.floor(minutes / 60),
          minutes: minutes % 60,
        });
  };
}

/** Waits after a press: the access point needs a moment, then the list changes by itself. */
function DisconnectButton({ mac }: { mac: string }) {
  const { l10n } = useLocalization();
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    if (!pressed) return;
    const id = setTimeout(() => setPressed(false), 5000);
    return () => clearTimeout(id);
  }, [pressed]);
  return (
    <Button
      variant="tertiary"
      className="w-fit shrink-0"
      disabled={pressed}
      onClick={() => {
        setPressed(true);
        disconnectDevice(mac);
      }}
    >
      {l10n.getString('slimequest-hotspot-devices-disconnect')}
    </Button>
  );
}

/**
 * Does it reach the SlimeVR server? 'lost' and 'wifi' mean trouble: a tracker SlimeQuest knows (it has been
 * connected before: 'lost' since SlimeQuest started, 'wifi' earlier) is on the network but sends nothing.
 */
function serverState({ server, name }: Entry) {
  if (server) return server.online ? 'online' : 'lost';
  return name ? 'wifi' : 'other';
}

function ServerState({ state }: { state: ReturnType<typeof serverState> }) {
  const { l10n } = useLocalization();
  return (
    <span
      className={classNames('text-standard', {
        'text-status-success': state === 'online',
        'text-status-warning': state === 'lost' || state === 'wifi',
        'text-background-20': state === 'other',
      })}
    >
      {l10n.getString(`slimequest-hotspot-devices-state-${state}`)}
    </span>
  );
}

/** What is known about the device's Wi-Fi connection; what isn't known is left out. */
function WifiDetails({
  device,
  signal,
  twoColumns = false,
}: {
  device: HotspotDevice;
  signal: number | null;
  twoColumns?: boolean;
}) {
  const { l10n } = useLocalization();
  const duration = useDuration();
  const own = (id: string) =>
    l10n.getString(`slimequest-hotspot-devices-${id}`);
  const rows = [
    ['mac', device.mac.toUpperCase()],
    ['ip', device.ip],
    ['host', device.host],
    ['time', device.seconds !== null && duration(device.seconds)],
    ['signal', signal !== null && `${signal} dBm`],
    ['security', device.security && own(`security-${device.security}`)],
  ] as const;
  return (
    <dl
      className={classNames(
        'grid gap-x-6',
        twoColumns ? 'grid-cols-2 gap-y-1' : 'grid-cols-1 gap-y-2'
      )}
    >
      {rows
        .filter(([, value]) => value)
        .map(([id, value]) => (
          <div key={id} className="flex justify-between gap-3 min-w-0">
            <dt>
              <Typography color={twoColumns ? 'secondary' : 'primary'}>
                {own(id)}
              </Typography>
            </dt>
            <dd>
              <Typography textAlign="text-end">{value}</Typography>
            </dd>
          </div>
        ))}
    </dl>
  );
}

/** On a tracker's page: its connection to the headset's hotspot. Nothing when it came another way. */
export function TrackerHotspotCard({ device }: { device: DeviceDataT | null }) {
  const { hotspot } = useSlimeQuestStatus();
  const address = device?.hardwareInfo?.hardwareIdentifier
    ?.toString()
    .toLowerCase();
  const found = hotspot.devices.find(
    ({ mac, ip }) => address && (mac === address || ip === address)
  );
  if (!found) return null;
  return (
    <div className="flex flex-col bg-background-70 p-3 rounded-lg gap-2">
      <Typography
        variant="section-title"
        id="slimequest-hotspot-devices-wifi"
      />
      <WifiDetails
        device={found}
        signal={found.signal ?? device?.hardwareStatus?.rssi ?? null}
      />
    </div>
  );
}

function DeviceCard(entry: Entry) {
  const { device, server, name } = entry;
  const state = serverState(entry);
  const { l10n } = useLocalization();
  const own = (id: string) =>
    l10n.getString(`slimequest-hotspot-devices-${id}`);
  const signal = device.signal ?? (server?.online ? server.signal : null);
  return (
    <li className="bg-background-60 rounded-lg p-4 flex flex-col gap-3 min-w-0">
      <div className="flex items-center gap-3 min-w-0">
        <div className="relative shrink-0">
          <WifiIcon value={signal} disabled={signal === null} size={20} />
          {(state === 'lost' || state === 'wifi') && (
            <span
              className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-status-warning ring-2 ring-background-60"
              aria-hidden="true"
            />
          )}
        </div>
        <div className="flex flex-col flex-1 min-w-0">
          <Typography variant="section-title">
            {name ?? device.host ?? own('unknown')}
          </Typography>
          <ServerState state={state} />
        </div>
      </div>
      <WifiDetails device={device} signal={signal} twoColumns />
      <div className="flex flex-wrap items-center gap-3 mt-auto">
        {/* Everything else about a tracker is on its own page; an extension has its own one */}
        {server?.trackers.map(({ num, page }) => (
          <Button
            key={num}
            variant="tertiary"
            className="w-fit"
            to={page ?? undefined}
          >
            {server.trackers.length === 1
              ? own('open')
              : num === 0
                ? own('open-main')
                : server.trackers.length === 2
                  ? own('open-extension')
                  : `${own('open-extension')} ${num}`}
          </Button>
        ))}
        {/* Without the time the list isn't from the access point, so it can't be told to disconnect anything */}
        {device.seconds !== null && (
          <div className="ml-auto">
            <DisconnectButton mac={device.mac} />
          </div>
        )}
      </div>
    </li>
  );
}

/** /slimequest/hotspot/devices, opened from the hotspot page. */
export function HotspotDevicesPage() {
  const { l10n } = useLocalization();
  const { hotspot } = useSlimeQuestStatus();
  const entries = useEntries(hotspot.devices);
  return (
    <SubPage
      wide
      backTo="/slimequest/hotspot"
      title={l10n.getString('slimequest-hotspot-devices')}
      description={
        hotspot.state === 'on'
          ? l10n.getString('slimequest-hotspot-devices-count', {
              count: entries.length,
            })
          : l10n.getString('slimequest-hotspot-devices-off')
      }
    >
      {entries.length > 0 && (
        <ul className="grid grid-cols-2 nmd:grid-cols-1 gap-3 items-start">
          {entries.map((entry) => (
            <DeviceCard key={entry.device.mac} {...entry} />
          ))}
        </ul>
      )}
    </SubPage>
  );
}
