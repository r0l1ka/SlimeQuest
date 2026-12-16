import classNames from 'classnames';
import { IPv4 } from 'ip-num';
import { memo, ReactNode, useMemo } from 'react';
import { useConfig } from '@/hooks/config';
import { useLiveValue, useTracker } from '@/hooks/tracker';
import { BodyPartIcon } from '@/components/commons/BodyPartIcon';
import { Typography } from '@/components/commons/Typography';
import { formatVector3 } from '@/utils/formatting';
import { QuaternionToEulerDegrees } from '@/maths/quaternion';
import { TrackerBattery } from './TrackerBattery';
import { ShakeGlow } from './TrackerCard';
import { TrackerStatus } from './TrackerStatus';
import { TrackerWifi } from './TrackerWifi';
import { FlatDeviceTracker } from '@/store/app-store';
import { StayAlignedInfo } from '@/components/stay-aligned/StayAlignedInfo';
import { Tooltip } from '@/components/commons/Tooltip';
import { WarningIcon } from '@/components/commons/icon/WarningIcon';
import { FirmwareIcon } from '@/components/commons/FirmwareIcon';
import {
  BodyPart,
  TrackerDataT,
  TrackerStatus as TrackerStatusEnum,
  TrackingChecklistStepT,
} from 'solarxr-protocol';
import {
  highlightedTrackers,
  trackingchecklistIdtoLabel,
  useTrackingChecklist,
} from '@/hooks/tracking-checklist';

const isHMD = ({ tracker }: FlatDeviceTracker) =>
  tracker.info?.isHmd || tracker.info?.bodyPart === BodyPart.HEAD;

const isSlime = ({ device }: FlatDeviceTracker) =>
  device?.hardwareInfo?.manufacturer === 'SlimeVR' ||
  device?.hardwareInfo?.manufacturer === 'HID Device';

const getTrackerName = ({ tracker }: FlatDeviceTracker) =>
  tracker?.info?.customName?.toString() || '';

export const TrackerNameCell = memo(function TrackerNameCell({
  tracker,
  warning,
}: {
  tracker: TrackerDataT;
  warning: TrackingChecklistStepT | boolean;
}) {
  const { useName } = useTracker(tracker);

  const name = useName();

  return (
    <div className="flex gap-2">
      <div className="flex flex-col justify-center items-center fill-background-10 relative">
        {warning && (
          <div className="absolute -left-2 -top-1 text-status-warning ">
            <WarningIcon width={16} />
          </div>
        )}
        <div
          className={classNames(
            'border-[2px] border-opacity-80 rounded-md overflow-clip',
            {
              'border-status-warning': warning,
              'border-transparent': !warning,
            }
          )}
        >
          <BodyPartIcon bodyPart={tracker.info?.bodyPart} />
        </div>
      </div>
      <div className="flex flex-col flex-grow">
        <Typography bold whitespace="whitespace-nowrap">
          {name}
        </Typography>
        <TrackerStatus status={tracker.status} />
      </div>
    </div>
  );
});

const eulerOf = ({ tracker }: FlatDeviceTracker, referenceAdjusted: boolean) =>
  QuaternionToEulerDegrees(
    (referenceAdjusted && tracker.rotationReferenceAdjusted) || tracker.rotation
  );

/** A value that moves with the tracker. Only this text is drawn again, and only when it reads differently. */
function LiveText({
  tracker,
  color,
  text,
  variant = '',
}: {
  tracker: TrackerDataT;
  color: string;
  text: (live: FlatDeviceTracker) => string | null | undefined | 0 | false;
  /** Names the settings `text` depends on. */
  variant?: string;
}) {
  const shown = useLiveValue(tracker, text, variant);
  return (
    <>
      {shown && (
        <Typography color={color} whitespace="whitespace-nowrap">
          {shown}
        </Typography>
      )}
    </>
  );
}

function WifiCell({
  tracker,
  color,
}: {
  tracker: TrackerDataT;
  color: string;
}) {
  const status = useLiveValue(tracker, ({ device }) => device?.hardwareStatus);
  if (status?.rssi == null && status?.ping == null) return <></>;
  return (
    <TrackerWifi
      rssi={status.rssi}
      rssiShowNumeric
      ping={status.ping}
      disabled={tracker.status === TrackerStatusEnum.DISCONNECTED}
      textColor={color}
      showPacketLoss
      packetLoss={status.packetLoss}
      packetsLost={status.packetsLost}
      packetsReceived={status.packetsReceived}
    />
  );
}

function StayAlignedCell({
  tracker,
  color,
}: {
  tracker: TrackerDataT;
  color: 'primary' | 'secondary';
}) {
  const live = useLiveValue(tracker, (live) => live.tracker);
  return <StayAlignedInfo color={color} tracker={live} />;
}

function Header({
  name,
  first = false,
  last = false,
  show = true,
}: {
  first?: boolean;
  last?: boolean;
  name: string;
  className?: string;
  show?: boolean;
}) {
  return (
    <div
      className={classNames('text-start px-2 flex items-center', {
        hidden: !show,
        'pl-4': first,
        'pr-4': last,
      })}
    >
      <Typography id={name} whitespace="whitespace-nowrap" />
    </div>
  );
}

function Cell({
  children,
  first = false,
  last = false,
  show = true,
}: {
  children: ReactNode;
  first?: boolean;
  last?: boolean;
  show?: boolean;
}) {
  return (
    <div
      className={classNames('py-2 group overflow-hidden', { hidden: !show })}
    >
      <div
        className={classNames(
          { 'rounded-l-md ml-3': first, 'rounded-r-md mr-3': last },
          'bg-background-60 group-hover:bg-background-50 hover:cursor-pointer p-2 h-[50px] flex items-center'
        )}
      >
        {children}
      </div>
    </div>
  );
}

const Row = memo(function Row({
  data,
  highlightedTrackers,
  clickedTracker,
  gridTemplateColumns,
}: {
  data: FlatDeviceTracker;
  highlightedTrackers: highlightedTrackers | undefined;
  clickedTracker: (tracker: TrackerDataT) => void;
  gridTemplateColumns: string;
}) {
  const { config } = useConfig();
  const fontColor = config?.devSettings?.highContrast ? 'primary' : 'secondary';
  const moreInfo = config?.devSettings?.moreInfo;
  const precise = !!config?.devSettings?.preciseRotation;
  const raw = !!config?.devSettings?.rawSlimeRotation;

  const { tracker, device } = data;

  const warning =
    !!highlightedTrackers?.trackers.find(
      (t) =>
        t?.deviceId?.id === tracker.trackerId?.deviceId?.id &&
        t?.trackerNum === tracker.trackerId?.trackerNum
    ) && highlightedTrackers.step;

  return (
    <>
      <div className="relative z-10">
        <div className="absolute top-2 left-5">
          <FirmwareIcon tracker={tracker} device={device} />
        </div>
      </div>
      <Tooltip
        disabled={!warning}
        preferedDirection="top"
        content={
          warning && (
            <div className="flex gap-1 items-center text-status-warning">
              <WarningIcon width={20} />
              <Typography id={trackingchecklistIdtoLabel[warning.id]} />
            </div>
          )
        }
        spacing={-5}
      >
        <>
          <div
            className="group grid items-center relative"
            style={{ gridTemplateColumns }}
            onClick={() => clickedTracker(tracker)}
          >
            <div className="absolute inset-0 overflow-hidden pointer-events-none">
              <ShakeGlow
                tracker={tracker}
                className="inset-x-3 inset-y-2 rounded-md"
              />
            </div>
            <Cell first>
              <TrackerNameCell tracker={tracker} warning={warning} />
            </Cell>
            <Cell>
              <Typography color={fontColor}>
                {device?.hardwareInfo?.manufacturer || '--'}
              </Typography>
            </Cell>
            <Cell>
              {device?.hardwareStatus?.batteryPctEstimate != null && (
                <TrackerBattery
                  value={device.hardwareStatus.batteryPctEstimate / 100}
                  voltage={device.hardwareStatus.batteryVoltage}
                  runtime={device.hardwareStatus.batteryRuntimeEstimate}
                  disabled={tracker.status === TrackerStatusEnum.DISCONNECTED}
                  moreInfo={config?.devSettings.moreInfo}
                  textColor={fontColor}
                />
              )}
            </Cell>
            <Cell>
              <WifiCell tracker={tracker} color={fontColor} />
            </Cell>
            <Cell>
              <LiveText
                tracker={tracker}
                color={fontColor}
                text={({ tracker }) => tracker.tps && `${tracker.tps}`}
              />
            </Cell>
            <Cell>
              <LiveText
                tracker={tracker}
                color={fontColor}
                variant={`${precise} ${raw}`}
                text={(live) =>
                  formatVector3(eulerOf(live, !raw), precise ? 2 : 0)
                }
              />
            </Cell>
            <Cell last={!moreInfo}>
              <LiveText
                tracker={tracker}
                color={fontColor}
                text={({ tracker }) =>
                  tracker.temp?.temp && tracker.temp.temp.toFixed(2)
                }
              />
            </Cell>
            {moreInfo && (
              <>
                <Cell>
                  <LiveText
                    tracker={tracker}
                    color={fontColor}
                    text={({ tracker }) =>
                      tracker.linearAcceleration &&
                      formatVector3(tracker.linearAcceleration, 1)
                    }
                  />
                </Cell>
                <Cell>
                  <LiveText
                    tracker={tracker}
                    color={fontColor}
                    text={({ tracker }) =>
                      tracker.position && formatVector3(tracker.position, 2)
                    }
                  />
                </Cell>
                <Cell>
                  <StayAlignedCell color={fontColor} tracker={tracker} />
                </Cell>
              </>
            )}
            <Cell last={moreInfo} show={moreInfo}>
              <Typography color={fontColor} whitespace="whitespace-nowrap">
                udp://
                {IPv4.fromNumber(
                  device?.hardwareInfo?.ipAddress?.addr || 0
                ).toString()}
              </Typography>
            </Cell>
          </div>
        </>
      </Tooltip>
    </>
  );
});

export function TrackersTable({
  flatTrackers,
  clickedTracker,
}: {
  clickedTracker: (tracker: TrackerDataT) => void;
  flatTrackers: FlatDeviceTracker[];
}) {
  const { config } = useConfig();
  const { highlightedTrackers } = useTrackingChecklist();

  const filteringEnabled =
    config?.debug && config?.devSettings?.filterSlimesAndHMD;
  const sortingEnabled = config?.debug && config?.devSettings?.sortByName;

  const filteredSortedTrackers = useMemo(() => {
    const list = filteringEnabled
      ? flatTrackers.filter((t) => isHMD(t) || isSlime(t))
      : flatTrackers;

    if (sortingEnabled) {
      return list.toSorted((a, b) =>
        getTrackerName(a).localeCompare(getTrackerName(b))
      );
    }
    return list;
  }, [flatTrackers, filteringEnabled, sortingEnabled]);

  const moreInfo = config?.devSettings?.moreInfo;

  const gridTemplateColumns = useMemo(() => {
    const cols = [
      'minmax(15rem, 1.5fr)', // Name
      '9rem', // Type
      '9rem', // Battery
      '9rem', // Ping (w-24)
      '5rem', // TPS
      config?.devSettings?.preciseRotation ? '11rem' : '9rem', // Rotation
      '9rem', // Temp
    ];

    if (moreInfo) {
      cols.push('9rem'); // Linear Acc
      cols.push('9rem'); // Position
      cols.push('9rem'); // Stay Aligned
      cols.push('11rem'); // URL
    }

    return cols.join(' ');
  }, [config?.devSettings?.preciseRotation, moreInfo]);

  return (
    <div className="w-full overflow-x-auto py-2 px-2">
      <div className="min-w-fit">
        <div className="grid items-center mb-1" style={{ gridTemplateColumns }}>
          <Header name={'tracker-table-column-name'} first />
          <Header name={'tracker-table-column-type'} />
          <Header name={'tracker-table-column-battery'} />
          <Header name={'tracker-table-column-ping'} />
          <Header name={'tracker-table-column-tps'} />
          <Header name={'tracker-table-column-rotation'} />
          <Header name={'tracker-table-column-temperature'} last={!moreInfo} />
          <Header
            name={'tracker-table-column-linear-acceleration'}
            show={moreInfo}
          />
          <Header name={'tracker-table-column-position'} show={moreInfo} />
          <Header name={'tracker-table-column-stay_aligned'} show={moreInfo} />
          <Header
            name={'tracker-table-column-url'}
            show={moreInfo}
            last={moreInfo}
          />
        </div>
        <div className="flex flex-col gap-y-0">
          {filteredSortedTrackers.map((data, index) => (
            <Row
              key={index}
              clickedTracker={clickedTracker}
              data={data}
              highlightedTrackers={highlightedTrackers}
              gridTemplateColumns={gridTemplateColumns}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
