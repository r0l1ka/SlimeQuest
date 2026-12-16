// Picking the model of one tracker: the dropdown (used in the "Your trackers" list of the model page)
// and the "Tracker model" card on a tracker's settings page.
import { useLocalization } from '@fluent/react';
import { DeviceDataT, TrackerDataT } from 'solarxr-protocol';
import { Typography } from '@/components/commons/Typography';
import { DropdownInside } from '@/components/commons/Dropdown';
import { ArrowLink } from '@/components/commons/ArrowLink';
import {
  Assignments,
  defaultModelId,
  setTrackerModel,
  TrackerModel,
  trackerKey,
  trackerKind,
  useTrackerModelFor,
  useTrackerModels,
} from './store';
import { modelLabel } from './TrackerModelsPage';
import { IndicatorDropdown } from './BatteryIndicator';

const FOLLOW_DEFAULT = 'default';

/** "Default (SlimeVR tracker)" or one of the models; null when the tracker can't be told apart. */
export function TrackerModelDropdown({
  tracker,
  device,
  models,
  assignments,
  direction = 'auto',
}: {
  tracker: TrackerDataT;
  device?: DeviceDataT | null;
  models: TrackerModel[];
  assignments: Assignments;
  direction?: 'up' | 'down' | 'auto';
}) {
  const { l10n } = useLocalization();
  const key = trackerKey(tracker, device);
  if (!key) return null;
  const own = assignments.trackers[key];
  const defaultModel = models.find(
    (m) => m.id === defaultModelId(trackerKind(tracker))
  );
  const followDefault = defaultModel
    ? l10n.getString('slimequest-models-follow_default-named', {
        name: modelLabel(l10n, defaultModel),
      })
    : l10n.getString('slimequest-models-follow_default');

  return (
    <DropdownInside
      name={`model-${key}`}
      display="block"
      direction={direction}
      placeholder={followDefault}
      value={own && models.some((m) => m.id === own) ? own : FOLLOW_DEFAULT}
      onChange={(value) =>
        setTrackerModel(key, value === FOLLOW_DEFAULT ? null : value)
      }
      items={[
        { value: FOLLOW_DEFAULT, label: followDefault },
        ...models.map((m) => ({ value: m.id, label: modelLabel(l10n, m) })),
      ]}
    />
  );
}

export function TrackerModelPicker({
  tracker,
  device,
}: {
  tracker: TrackerDataT;
  device?: DeviceDataT | null;
}) {
  const { l10n } = useLocalization();
  const { models, assignments } = useTrackerModels();
  const { key, modelId } = useTrackerModelFor(tracker, device);
  if (!key) return null;

  return (
    <div className="bg-background-70 flex flex-col p-3 rounded-lg gap-2">
      <Typography variant="section-title">
        {l10n.getString('slimequest-models-tracker')}
      </Typography>
      <Typography color="secondary">
        {l10n.getString('slimequest-models-tracker-description')}
      </Typography>
      <TrackerModelDropdown
        tracker={tracker}
        device={device}
        models={models}
        assignments={assignments}
      />
      <IndicatorDropdown modelId={modelId} trackerKey={key} />
      <ArrowLink to="/slimequest/models" direction="right">
        {l10n.getString('slimequest-models-open')}
      </ArrowLink>
    </div>
  );
}
