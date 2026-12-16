// "Your trackers" on the model page: every tracker with its own model choice, so trackers that look
// different (a chest tracker with another case, trackers from other makers) can each show their model.
import { useLocalization } from '@fluent/react';
import { useAtomValue } from 'jotai';
import classNames from 'classnames';
import { TrackerStatus } from 'solarxr-protocol';
import { flatTrackersAtom } from '@/store/app-store';
import { getTrackerName } from '@/hooks/tracker';
import { Typography } from '@/components/commons/Typography';
import { Button } from '@/components/commons/Button';
import { Card } from '@/components/slimequest/common';
import { TrackerModelDropdown } from './TrackerModelPicker';
import { IndicatorDropdown } from './BatteryIndicator';
import {
  Assignments,
  defaultModelId,
  resetTrackerModels,
  TrackerModel,
  trackerKey,
  trackerKind,
} from './store';

export function TrackerModelList({
  models,
  assignments,
}: {
  models: TrackerModel[];
  assignments: Assignments;
}) {
  const { l10n } = useLocalization();
  const ownModels = Object.keys(assignments.trackers).length;
  const trackers = useAtomValue(flatTrackersAtom)
    .filter(
      ({ tracker, device }) =>
        tracker.info?.isImu && trackerKey(tracker, device)
    )
    // Boards in order, the main tracker of each board before its extra trackers.
    .sort(
      (a, b) =>
        (a.device?.id?.id ?? 0) - (b.device?.id?.id ?? 0) ||
        (a.tracker.trackerId?.trackerNum ?? 0) -
          (b.tracker.trackerId?.trackerNum ?? 0)
    );

  return (
    <Card
      title={l10n.getString('slimequest-models-trackers')}
      description={l10n.getString('slimequest-models-trackers-description')}
    >
      {trackers.length === 0 ? (
        <Typography color="secondary">
          {l10n.getString('slimequest-models-trackers-empty')}
        </Typography>
      ) : (
        <ul className="flex flex-col gap-2">
          {trackers.map(({ tracker, device }) => {
            const kind = trackerKind(tracker);
            const key = trackerKey(tracker, device)!;
            const own = assignments.trackers[key];
            const modelId = models.some((m) => m.id === own)
              ? own
              : defaultModelId(kind);
            const off = tracker.status === TrackerStatus.DISCONNECTED;
            return (
              <li
                key={key}
                className={classNames(
                  'flex flex-wrap items-center gap-x-3 gap-y-2 bg-background-70 rounded-lg px-3 py-2',
                  kind === 'extension' && 'ml-4'
                )}
              >
                <span
                  className={classNames(
                    'flex flex-col min-w-0 grow basis-40',
                    off && 'opacity-60'
                  )}
                >
                  <Typography bold truncate>
                    {getTrackerName(l10n, tracker.info)}
                  </Typography>
                  <Typography color="secondary" truncate>
                    {l10n.getString(`slimequest-models-kind-${kind}`)}
                    {off &&
                      ` · ${l10n.getString('slimequest-models-tracker-off')}`}
                  </Typography>
                </span>
                <div className="min-w-0 grow basis-64 flex flex-col gap-2">
                  <TrackerModelDropdown
                    tracker={tracker}
                    device={device}
                    models={models}
                    assignments={assignments}
                  />
                  <IndicatorDropdown modelId={modelId} trackerKey={key} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {ownModels > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Typography color="secondary">
            {l10n.getString('slimequest-models-custom_count', {
              count: ownModels,
            })}
          </Typography>
          <Button variant="tertiary" onClick={resetTrackerModels}>
            {l10n.getString('slimequest-models-reset_all')}
          </Button>
        </div>
      )}
    </Card>
  );
}
