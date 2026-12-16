// /slimequest/models: the tracker model library. Import models (also made of several parts, like a
// printed case and its lid), put the parts together, paint them and pick the defaults.
import { useLocalization } from '@fluent/react';
import classNames from 'classnames';
import { useEffect, useRef, useState } from 'react';
import { Typography } from '@/components/commons/Typography';
import { Button } from '@/components/commons/Button';
import {
  ArrowDownIcon,
  ArrowUpIcon,
} from '@/components/commons/icon/ArrowIcons';
import { WarningBox } from '@/components/commons/TipBox';
import { Card, SubPage } from '@/components/slimequest/common';
import { ModelViewer } from './ModelViewer';
import {
  AXES,
  Axis,
  AXIS_NAMES,
  AxisLetter,
  fromMm,
  NumberField,
  Row,
  ROWS,
  smallButton,
  toMm,
} from './fields';
import {
  addModelParts,
  addUserModel,
  BUILTIN_EXTENSION,
  BUILTIN_TRACKER,
  deleteUserModel,
  isModelCustomized,
  isPartCustomized,
  ModelPart,
  Offset,
  removeModelPart,
  TrackerModel,
  turnModelPart,
  updateModelPart,
  updateUserModel,
  useResolvedModel,
  useTrackerModels,
} from './store';
import { ModelBatterySection, useIndicatorEditor } from './BatteryIndicator';
import { ImportButton } from './ImportButton';
import { ModelSizeSection } from './ModelSize';
import { TrackerModelList } from './TrackerModelList';

export function modelLabel(
  l10n: { getString: (id: string) => string },
  model: TrackerModel
) {
  if (model.id === BUILTIN_TRACKER)
    return l10n.getString('slimequest-models-builtin-tracker');
  if (model.id === BUILTIN_EXTENSION)
    return l10n.getString('slimequest-models-builtin-extension');
  return model.name;
}

/** "2 parts | 18 420 triangles": the whole model made from the user's files. */
function modelSummary(
  l10n: {
    getString: (id: string, args?: Record<string, string | number>) => string;
  },
  model: TrackerModel
) {
  return l10n.getString('slimequest-models-summary', {
    parts: l10n.getString('slimequest-models-parts-count', {
      count: model.parts.length,
    }),
    triangles: l10n.getString('slimequest-models-triangles', {
      count: model.triangles ?? 0,
    }),
  });
}

/** Whether the "Parts" section is open, remembered between visits. */
const PARTS_OPEN_KEY = 'slimequest-models-parts-open';

/** "X [<] 90° [>]": turns a part around one axis, 90° at a time; the number is its turn now. */
function TurnField({
  axis,
  turns,
  onTurn,
}: {
  axis: Axis;
  turns: number;
  onTurn: (by: 1 | -1) => void;
}) {
  const { l10n } = useLocalization();
  const back = l10n.getString('slimequest-models-part-turn-back', {
    axis: AXIS_NAMES[axis],
  });
  const forward = l10n.getString('slimequest-models-part-turn-forward', {
    axis: AXIS_NAMES[axis],
  });
  return (
    <div className="flex items-center gap-1">
      <AxisLetter axis={axis} />
      <Button
        variant="tertiary"
        className={smallButton}
        aria-label={back}
        title={back}
        onClick={() => onTurn(-1)}
      >
        &lt;
      </Button>
      <span className="w-12 text-center text-standard text-background-10">
        {turns * 90}°
      </span>
      <Button
        variant="tertiary"
        className={smallButton}
        aria-label={forward}
        title={forward}
        onClick={() => onTurn(1)}
      >
        &gt;
      </Button>
    </div>
  );
}

/** Shown for "the file's own colours" (a GLB keeps its materials) and for a custom colour not picked yet. */
const RAINBOW =
  'conic-gradient(#e5484d, #f5d547, #4cc38a, #2fb5b5, #3e8ef2, #8e5cf6, #f27ab8, #e5484d)';

/** Two choices: the original colour (what the part was imported with) or a custom one. */
function ColorPicker({
  model,
  part,
}: {
  model: TrackerModel;
  part: ModelPart;
}) {
  const { l10n } = useLocalization();
  const isCustom = part.color !== part.importColor;
  const set = (color: string | null) =>
    updateModelPart(model.id, part.id, { color });
  // The system colour picker reports every move: save once it settles.
  const pending = useRef<ReturnType<typeof setTimeout>>();
  const setLater = (color: string) => {
    clearTimeout(pending.current);
    pending.current = setTimeout(() => set(color), 150);
  };
  useEffect(() => () => clearTimeout(pending.current), []);

  const chip = (selected: boolean) =>
    classNames(
      'relative flex items-center gap-2 rounded-md px-3 py-1.5 cursor-pointer text-standard text-background-10',
      selected
        ? 'bg-accent-background-50 outline outline-2 outline-accent-background-30'
        : 'bg-background-50 hover:bg-background-40'
    );
  const swatch = (background: string) => (
    <span
      className="w-4 h-4 rounded-full border border-background-30 shrink-0"
      style={{ background }}
    />
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={chip(!isCustom)}
        onClick={() => set(part.importColor)}
      >
        {swatch(part.importColor ?? RAINBOW)}
        {l10n.getString('slimequest-models-part-color-original')}
      </button>
      <label className={chip(isCustom)}>
        {swatch(isCustom && part.color ? part.color : RAINBOW)}
        {l10n.getString('slimequest-models-part-color-custom')}
        <input
          type="color"
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          value={part.color ?? part.importColor ?? '#d8d6e6'}
          onChange={(e) => setLater(e.target.value)}
        />
      </label>
    </div>
  );
}

/** A warning with Delete and Cancel, in place of a delete button. */
function ConfirmDelete({
  warning,
  onDelete,
  onCancel,
}: {
  warning: string;
  onDelete: () => void;
  onCancel: () => void;
}) {
  const { l10n } = useLocalization();
  return (
    <div className="flex items-center gap-3">
      <div className="flex-1 min-w-0">
        <WarningBox>{warning}</WarningBox>
      </div>
      <Button variant="primary" onClick={onDelete}>
        {l10n.getString('slimequest-models-confirm-delete')}
      </Button>
      <Button variant="tertiary" onClick={onCancel}>
        {l10n.getString('slimequest-models-confirm-cancel')}
      </Button>
    </div>
  );
}

function PartCard({ model, part }: { model: TrackerModel; part: ModelPart }) {
  const { l10n } = useLocalization();
  const [confirming, setConfirming] = useState(false);
  const move = (axis: Axis, mm: number) => {
    const offset = [...part.offset] as Offset;
    offset[axis] = fromMm(mm);
    updateModelPart(model.id, part.id, { offset });
  };
  return (
    <li className="flex flex-col gap-3 bg-background-70 rounded-lg p-3">
      <div className="flex items-center gap-2">
        <span className="flex flex-col min-w-0 flex-1">
          <Typography bold truncate>
            {part.name}
          </Typography>
          <Typography color="secondary">
            {l10n.getString('slimequest-models-triangles', {
              count: part.triangles,
            })}
          </Typography>
        </span>
        {model.parts.length > 1 && !confirming && (
          <Button
            variant="tertiary"
            className="!px-3 !py-1.5"
            onClick={() =>
              // A part that was turned, moved or painted asks first.
              isPartCustomized(part)
                ? setConfirming(true)
                : removeModelPart(model.id, part.id)
            }
          >
            {l10n.getString('slimequest-models-part-remove')}
          </Button>
        )}
      </div>
      {confirming && (
        <ConfirmDelete
          warning={l10n.getString('slimequest-models-part-remove-warning')}
          onDelete={() => removeModelPart(model.id, part.id)}
          onCancel={() => setConfirming(false)}
        />
      )}
      <div className={ROWS}>
        <Row label={l10n.getString('slimequest-models-part-turn')}>
          {AXES.map((axis) => (
            <TurnField
              key={axis}
              axis={axis}
              turns={part.rotation[axis]}
              onTurn={(by) => turnModelPart(model.id, part.id, axis, by)}
            />
          ))}
        </Row>
        <Row label={l10n.getString('slimequest-models-part-move')}>
          {AXES.map((axis) => (
            <NumberField
              key={axis}
              axis={axis}
              label={l10n.getString('slimequest-models-part-move')}
              value={toMm(part.offset[axis])}
              onChange={(mm) => move(axis, mm)}
            />
          ))}
        </Row>
        <Row label={l10n.getString('slimequest-models-part-color')}>
          <ColorPicker model={model} part={part} />
        </Row>
      </div>
    </li>
  );
}

function PartsSection({ model }: { model: TrackerModel }) {
  const { l10n } = useLocalization();
  const [open, setOpen] = useState(
    () => localStorage.getItem(PARTS_OPEN_KEY) !== 'false'
  );
  const toggle = () => {
    localStorage.setItem(PARTS_OPEN_KEY, String(!open));
    setOpen(!open);
  };
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex items-center justify-between gap-3 w-full text-left rounded-lg px-3 py-2 bg-background-70 hover:bg-background-50"
      >
        <span className="flex items-baseline gap-2">
          <Typography variant="section-title">
            {l10n.getString('slimequest-models-parts')}
          </Typography>
          <Typography color="secondary">{modelSummary(l10n, model)}</Typography>
        </span>
        <span className="fill-background-10">
          {open ? <ArrowUpIcon size={16} /> : <ArrowDownIcon size={16} />}
        </span>
      </button>
      {open && (
        <>
          <Typography color="secondary">
            {l10n.getString('slimequest-models-parts-description')}
          </Typography>
          <ul className="flex flex-col gap-2">
            {model.parts.map((part) => (
              <PartCard key={part.id} model={model} part={part} />
            ))}
          </ul>
          <ImportButton
            label={l10n.getString('slimequest-models-add_part')}
            startIndex={model.parts.length}
            onImport={(parts) => addModelParts(model.id, parts)}
          />
        </>
      )}
    </div>
  );
}

/** A pencil, for "rename". */
function PencilIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
    </svg>
  );
}

/**
 * The open model's name as the card title. The user's models have a pencil next to it: it turns the
 * name into a field; Enter or leaving the field saves, Escape keeps the old name.
 */
function ModelTitle({ model }: { model: TrackerModel }) {
  const { l10n } = useLocalization();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(model.name);
  useEffect(() => {
    setEditing(false);
    setName(model.name);
  }, [model.id]);

  const save = () => {
    const value = name.trim();
    if (value && value !== model.name)
      updateUserModel(model.id, { name: value });
    else setName(model.name);
    setEditing(false);
  };

  if (editing)
    return (
      <input
        autoFocus
        className="w-full h-9 px-2 rounded-md text-section-title text-background-10 bg-background-50 border-background-50 focus:ring-transparent focus:border-accent-background-40"
        value={name}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setName(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
          if (e.key === 'Escape') {
            setName(model.name);
            setEditing(false);
          }
        }}
      />
    );
  return (
    // Same box as the field (height, padding, border), so the name stays in place when it turns into one.
    <div className="flex items-center gap-2 min-w-0 h-9 px-2 border border-transparent rounded-md">
      <Typography variant="section-title" truncate>
        {modelLabel(l10n, model)}
      </Typography>
      {!model.builtin && (
        <button
          type="button"
          className="w-7 h-7 shrink-0 rounded-md flex items-center justify-center fill-background-20 hover:fill-background-10 hover:bg-background-50"
          title={l10n.getString('slimequest-models-rename')}
          aria-label={l10n.getString('slimequest-models-rename')}
          onClick={() => setEditing(true)}
        >
          <PencilIcon />
        </button>
      )}
    </div>
  );
}

export function TrackerModelsPage() {
  const { l10n } = useLocalization();
  const { models, assignments } = useTrackerModels();
  const [selectedId, setSelectedId] = useState<string>(BUILTIN_TRACKER);
  const selected = models.find((m) => m.id === selectedId) ?? models[0];
  const resolved = useResolvedModel(selected?.id ?? null);
  const battery = useIndicatorEditor(selected?.id ?? null);
  // The "delete this model?" question belongs to the model it was asked for.
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  useEffect(() => setConfirmingDelete(false), [selected?.id]);

  return (
    <SubPage
      wide
      title={l10n.getString('slimequest-models')}
      description={l10n.getString('slimequest-models-description')}
    >
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] mobile:grid-cols-1 gap-4 items-start">
        <div className="flex flex-col gap-4 min-w-0">
          <Card title={l10n.getString('slimequest-models-library')}>
            <ul className="flex flex-col gap-2">
              {models.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(m.id)}
                    className={classNames(
                      'w-full text-left rounded-lg px-3 py-2 flex items-center justify-between gap-3 border-2',
                      m.id === selected?.id
                        ? 'border-accent-background-30 bg-background-50'
                        : 'border-transparent bg-background-70 hover:bg-background-50'
                    )}
                  >
                    <span className="flex flex-col min-w-0">
                      <Typography bold truncate>
                        {modelLabel(l10n, m)}
                      </Typography>
                      <Typography color="secondary">
                        {m.builtin
                          ? l10n.getString('slimequest-models-builtin')
                          : modelSummary(l10n, m)}
                      </Typography>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <ImportButton
              label={l10n.getString('slimequest-models-import')}
              onImport={async (parts) => {
                const name = parts.map((p) => p.name).join(' + ');
                setSelectedId(await addUserModel(name, parts));
              }}
            />
            <Typography color="secondary">
              {l10n.getString('slimequest-models-formats')}
            </Typography>
          </Card>
          <TrackerModelList models={models} assignments={assignments} />
        </div>

        {selected && (
          <Card>
            <ModelTitle model={selected} />
            {/* Stays in view while the parts below are scrolled, so changes can be watched. It must be
                a direct child of the card: a sticky element only sticks inside its parent. */}
            <div className="sticky top-0 z-20 -mx-4 -my-2 px-4 py-2 bg-background-60">
              <div className="bg-background-70 rounded-lg">
                <ModelViewer
                  model={resolved}
                  height={260}
                  axes
                  battery={battery.view}
                  // Clicking the model puts the open battery indicator there.
                  onPick={battery.onPick}
                />
              </div>
              {/* Rounded corners for what scrolls under the preview: the parts are cut by a rounded edge,
                  like the preview's own corners, instead of a straight line */}
              <span
                aria-hidden="true"
                className="absolute top-full left-4 w-2 h-2 pointer-events-none"
                style={{
                  background:
                    'radial-gradient(circle at 100% 100%, transparent 8px, rgb(var(--background-60)) 8.5px)',
                }}
              />
              <span
                aria-hidden="true"
                className="absolute top-full right-4 w-2 h-2 pointer-events-none"
                style={{
                  background:
                    'radial-gradient(circle at 0% 100%, transparent 8px, rgb(var(--background-60)) 8.5px)',
                }}
              />
            </div>
            <Typography color="secondary">
              {l10n.getString('slimequest-models-preview-hint')}
            </Typography>
            {!selected.builtin && <PartsSection model={selected} />}
            <ModelSizeSection modelId={selected.id} model={resolved} />
            <ModelBatterySection editor={battery} />
            {selected.builtin ? (
              <Typography color="secondary">
                {l10n.getString(
                  `slimequest-models-builtin-${selected.id === BUILTIN_TRACKER ? 'tracker' : 'extension'}-description`
                )}
              </Typography>
            ) : confirmingDelete ? (
              <ConfirmDelete
                warning={l10n.getString('slimequest-models-delete-warning')}
                onDelete={() => {
                  setConfirmingDelete(false);
                  deleteUserModel(selected.id);
                  setSelectedId(BUILTIN_TRACKER);
                }}
                onCancel={() => setConfirmingDelete(false)}
              />
            ) : (
              <div className="flex justify-end pt-1">
                <Button
                  variant="tertiary"
                  onClick={() => {
                    // A model whose turns, shifts or colours were changed asks first.
                    if (isModelCustomized(selected)) {
                      setConfirmingDelete(true);
                      return;
                    }
                    deleteUserModel(selected.id);
                    setSelectedId(BUILTIN_TRACKER);
                  }}
                >
                  {l10n.getString('slimequest-models-delete')}
                </Button>
              </div>
            )}
          </Card>
        )}
      </div>
    </SubPage>
  );
}
