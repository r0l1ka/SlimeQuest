import classNames from 'classnames';
import { MouseEventHandler, useMemo, useRef } from 'react';
import { BodyPart } from 'solarxr-protocol';
import { smoothVelocity, useVelocities } from '@/hooks/tracker';
import { Typography } from '@/components/commons/Typography';
import { useLocalization } from '@fluent/react';
import { WarningIcon } from '@/components/commons/icon/WarningIcon';
import { FlatDeviceTracker } from '@/store/app-store';
import { useBreakpoint } from '@/hooks/breakpoint';

export function TrackerPartCard({
  td,
  role,
  direction,
  roleError,
  onlyAssigned,
  onClick,
}: {
  td: FlatDeviceTracker[];
  role: BodyPart;
  roleError: string | undefined;
  onlyAssigned: boolean;
  direction: 'left' | 'right';
  onClick?: MouseEventHandler<HTMLDivElement>;
}) {
  const { isXs } = useBreakpoint('xs');
  const { l10n } = useLocalization();
  const cardRef = useRef<HTMLDivElement>(null);
  const smooth = useRef(smoothVelocity());

  useVelocities(td?.map(({ tracker }) => tracker) ?? [], (velocities) => {
    const size = td ? Math.floor(smooth.current(velocities)) * 3 : 0;
    if (cardRef.current)
      cardRef.current.style.boxShadow = `0px 0px ${size}px ${size}px rgb(var(--accent-background-30))`;
  });

  const showCard = useMemo(
    () => (onlyAssigned && td && td.length > 0) || !onlyAssigned,
    [onlyAssigned, td]
  );

  return (
    (showCard && (
      <div
        className={classNames(
          'flex flex-col gap-1 control xs:w-auto hover:bg-background-50 cursor-pointer px-2 py-1 rounded-md relative transition-[box-shadow] duration-200 ease-linear',
          direction === 'left' ? 'items-start' : 'items-end'
        )}
        id={BodyPart[role]}
        onClick={onClick}
        ref={cardRef}
      >
        {roleError && (
          <div
            className={classNames(
              'absolute text-status-warning scale-75 -top-1',
              direction === 'right' ? '-right-6' : '-left-6'
            )}
          >
            <WarningIcon />
          </div>
        )}
        <Typography
          variant={isXs ? 'section-title' : 'standard'}
          whitespace={isXs ? 'whitespace-nowrap' : undefined}
        >
          {l10n.getString('body_part-' + BodyPart[role])}
        </Typography>
        {td?.map(({ tracker }, index) => (
          <Typography key={index}>
            {`${tracker.info?.customName || tracker.info?.displayName}`}
          </Typography>
        ))}
        {!td && (
          <Typography color="text-background-30">
            {l10n.getString('tracker-part_card-unassigned')}
          </Typography>
        )}
      </div>
    )) || <></>
  );
}
