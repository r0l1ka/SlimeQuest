// Battery indicator settings: the indicators of a model (model page: put in place by clicking the model
// and then set exactly) and which of them a tracker shows (IndicatorDropdown). How they look is in
// batteryDots.ts, how they are kept in store (BatteryIndicator).
import { useState } from 'react';
import { useLocalization } from '@fluent/react';
import classNames from 'classnames';
import { Typography } from '@/components/commons/Typography';
import { Button } from '@/components/commons/Button';
import { DropdownInside } from '@/components/commons/Dropdown';
import { PickedPoint } from './ModelViewer';
import { BatteryView } from './batteryDots';
import { AXES, Axis, fromMm, NumberField, Row, ROWS, toMm } from './fields';
import {
  addIndicator,
  BatteryPlacement,
  DEFAULT_BATTERY_PLACEMENT,
  moveIndicator,
  removeIndicator,
  setTrackerIndicator,
  useIndicators,
  Vec3,
} from './store';

/** Charge the previews show until the user moves the slider. */
const PREVIEW_CHARGE = 80;

const chip = (selected: boolean) =>
  classNames(
    'rounded-md px-3 py-1.5 text-standard text-background-10',
    selected
      ? 'bg-accent-background-50 outline outline-2 outline-accent-background-30'
      : 'bg-background-50 hover:bg-background-40'
  );

/** Where it is, its turn, height, size and shape, and the charge the preview shows. */
function BatteryPlacementEditor({
  placement,
  onChange,
  charge,
  onCharge,
}: {
  placement: BatteryPlacement;
  onChange: (placement: BatteryPlacement) => void;
  charge: number;
  onCharge: (charge: number) => void;
}) {
  const { l10n } = useLocalization();
  const set = (changes: Partial<BatteryPlacement>) =>
    onChange({ ...placement, ...changes });
  const change = (values: Vec3, axis: Axis, value: number) =>
    values.map((v, i) => (i === axis ? value : v)) as Vec3;
  const text = (id: string) => l10n.getString(`slimequest-battery-${id}`);
  return (
    <div className="flex flex-col gap-3">
      <Typography color="secondary">{text('click_hint')}</Typography>
      <div className={ROWS}>
        <Row label={text('position')}>
          {/* Along the axis it is looked at, the surface itself gives the place. */}
          {AXES.filter((axis) => axis !== placement.axis).map((axis) => (
            <NumberField
              key={axis}
              axis={axis}
              label={text('position')}
              value={toMm(placement.position[axis])}
              step={0.5}
              onChange={(mm) =>
                set({ position: change(placement.position, axis, fromMm(mm)) })
              }
            />
          ))}
        </Row>
        <Row label={text('rotation')}>
          {AXES.map((axis) => (
            <NumberField
              key={axis}
              axis={axis}
              label={text('rotation')}
              value={placement.rotation[axis]}
              step={5}
              min={-180}
              max={180}
              onChange={(degrees) =>
                set({ rotation: change(placement.rotation, axis, degrees) })
              }
            />
          ))}
        </Row>
        <Row label={text('height')}>
          <NumberField
            label={text('height')}
            value={toMm(placement.height)}
            step={0.1}
            min={-5}
            max={20}
            onChange={(mm) => set({ height: fromMm(mm) })}
          />
        </Row>
        <Row label={text('size')}>
          <NumberField
            label={text('size')}
            value={placement.size}
            step={10}
            min={50}
            max={400}
            onChange={(size) => set({ size })}
          />
        </Row>
        <Row label={text('shape')}>
          <div className="flex flex-wrap items-center gap-2">
            {[true, false].map((bend) => (
              <button
                key={String(bend)}
                type="button"
                className={chip(placement.bend === bend)}
                onClick={() => set({ bend })}
              >
                {text(bend ? 'shape-bend' : 'shape-flat')}
              </button>
            ))}
          </div>
        </Row>
        <Row label={text('preview_charge')}>
          <input
            type="range"
            aria-label={text('preview_charge')}
            min={0}
            max={100}
            value={charge}
            className="flex-1 min-w-0 accent-[rgb(var(--accent-background-30))]"
            onChange={(e) => onCharge(Number(e.target.value))}
          />
          <span className="w-12 text-right text-standard text-background-10 tabular-nums">
            {charge}%
          </span>
        </Row>
      </div>
    </div>
  );
}

/**
 * The model page's battery indicators, one edited at a time: shared by its preview (what to draw, what a
 * click does) and by ModelBatterySection.
 */
export function useIndicatorEditor(modelId: string | null) {
  const { indicators } = useIndicators(modelId);
  const [selectedId, select] = useState<string | null>(null);
  const [charge, setCharge] = useState(PREVIEW_CHARGE);
  const edited =
    indicators.find((i) => i.id === selectedId) ?? indicators[0] ?? null;
  const place = (placement: BatteryPlacement) => {
    if (modelId && edited) moveIndicator(modelId, edited.id, placement);
  };
  const view: BatteryView | null = edited && {
    placement: edited.placement,
    level: charge / 100,
  };
  return {
    indicators,
    edited,
    select,
    place,
    /** A new one starts as a copy of the one that was open. */
    add: () => {
      if (modelId)
        select(
          addIndicator(modelId, edited?.placement ?? DEFAULT_BATTERY_PLACEMENT)
        );
    },
    remove: () => {
      if (modelId && edited) removeIndicator(modelId, edited.id);
    },
    charge,
    setCharge,
    view,
    onPick: edited
      ? (point: PickedPoint) => place({ ...edited.placement, ...point })
      : undefined,
  };
}

/** Model page: adds, removes and places the model's battery indicators. */
export function ModelBatterySection({
  editor,
}: {
  editor: ReturnType<typeof useIndicatorEditor>;
}) {
  const { l10n } = useLocalization();
  const { indicators, edited } = editor;
  const text = (id: string) => l10n.getString(`slimequest-battery${id}`);
  return (
    <div className="flex flex-col gap-3 bg-background-70 rounded-lg p-3">
      <div className="flex items-center gap-2">
        <span className="flex flex-col min-w-0 flex-1">
          <Typography bold>{text('')}</Typography>
          <Typography color="secondary">{text('-description')}</Typography>
        </span>
        <Button
          variant="tertiary"
          className="!px-3 !py-1.5 shrink-0"
          onClick={editor.add}
        >
          {text(edited ? '-add_another' : '-add')}
        </Button>
        {edited && (
          <Button
            variant="tertiary"
            className="!px-3 !py-1.5 shrink-0"
            onClick={editor.remove}
          >
            {text('-remove')}
          </Button>
        )}
      </div>
      {indicators.length > 1 && (
        <>
          <div className="flex flex-wrap gap-2">
            {indicators.map((indicator, i) => (
              <button
                key={indicator.id}
                type="button"
                className={chip(indicator === edited)}
                onClick={() => editor.select(indicator.id)}
              >
                {l10n.getString('slimequest-battery-number', {
                  number: i + 1,
                })}
              </button>
            ))}
          </div>
          <Typography color="secondary">{text('-choose_hint')}</Typography>
        </>
      )}
      {edited && (
        <BatteryPlacementEditor
          placement={edited.placement}
          onChange={editor.place}
          charge={editor.charge}
          onCharge={editor.setCharge}
        />
      )}
    </div>
  );
}

/** Which of its model's indicators a tracker shows; nothing when there is nothing to choose from. */
export function IndicatorDropdown({
  modelId,
  trackerKey,
  direction = 'auto',
}: {
  modelId: string;
  trackerKey: string;
  direction?: 'up' | 'down' | 'auto';
}) {
  const { l10n } = useLocalization();
  const { indicators, shown } = useIndicators(modelId, trackerKey);
  if (indicators.length < 2 || !shown) return null;
  return (
    <DropdownInside
      name={`battery-${trackerKey}`}
      display="block"
      direction={direction}
      placeholder={l10n.getString('slimequest-battery')}
      value={shown.id}
      onChange={(id) =>
        setTrackerIndicator(trackerKey, id === indicators[0].id ? null : id)
      }
      items={indicators.map((indicator, i) => ({
        value: indicator.id,
        label: l10n.getString('slimequest-battery-choice', { number: i + 1 }),
      }))}
    />
  );
}
