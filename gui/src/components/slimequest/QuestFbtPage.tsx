// /slimequest/questfbt: QuestFBT, the module that brings trackers into apps and games on the headset.
// One switch for all of it, then two ways an app gets trackers, each turned on and off by itself:
// FBT modules (one app each, maybe with their own settings) and apps built with QuestFBT support.
// The data comes from ./questfbt (example data outside the Android app).
import { useLocalization } from '@fluent/react';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Typography } from '@/components/commons/Typography';
import { Button } from '@/components/commons/Button';
import { CheckboxInternal } from '@/components/commons/Checkbox';
import { InputInside } from '@/components/commons/Input';
import { DropdownInside } from '@/components/commons/Dropdown';
import { SquaresIcon } from '@/components/commons/icon/SquaresIcon';
import {
  ArrowDownIcon,
  ArrowUpIcon,
} from '@/components/commons/icon/ArrowIcons';
import { TipBox, WarningBox } from '@/components/commons/TipBox';
import { Card, SubPage } from './common';
import {
  FbtApp,
  FbtModule,
  FbtSettingDef,
  FbtState,
  isFbtDemo,
  moduleFor,
  modulePath,
  splitModuleId,
  readFbtState,
  retryFbtInstall,
  setFbtAppEnabled,
  setFbtEnabled,
  setFbtModuleEnabled,
  setFbtSetting,
  settingValue,
} from './questfbt';

/** The QuestFBT state, read again every second and right after each change. */
export function useFbtState(): [FbtState, () => void] {
  const [state, setState] = useState(readFbtState);
  const reload = () => setState(readFbtState());
  useEffect(() => {
    const id = setInterval(reload, 1000);
    return () => clearInterval(id);
  }, []);
  return [state, reload];
}

function Toggle({
  name,
  checked,
  disabled = false,
  onChange,
}: {
  name: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <div className="w-12 shrink-0">
      <CheckboxInternal
        name={name}
        variant="toggle"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange((e.target as HTMLInputElement).checked)}
      />
    </div>
  );
}

function ModuleRow({
  module,
  state,
  reload,
}: {
  module: FbtModule;
  state: FbtState;
  reload: () => void;
}) {
  const { l10n } = useLocalization();
  return (
    <li className="flex flex-col gap-2 bg-background-70 rounded-lg p-3">
      <div className="flex items-center gap-3">
        <span className="flex flex-col min-w-0 flex-1">
          <Typography bold truncate>
            {module.name}
          </Typography>
          <Typography color="secondary" truncate>
            {module.appName
              ? l10n.getString('slimequest-fbt-module-for', {
                  author: splitModuleId(module.id).author,
                  app: module.appName,
                  version: module.version,
                })
              : l10n.getString('slimequest-fbt-module-for-missing', {
                  author: splitModuleId(module.id).author,
                  package: module.app,
                  version: module.version,
                })}
          </Typography>
        </span>
        {module.hasSettings && (
          <Button
            variant="tertiary"
            className="!px-3 !py-1.5"
            to={modulePath(module.id)}
          >
            {l10n.getString('slimequest-fbt-module-settings')}
          </Button>
        )}
        <Toggle
          name={`fbt-module-${module.id}`}
          checked={module.enabled}
          disabled={!state.enabled}
          onChange={(on) => {
            setFbtModuleEnabled(module.id, on);
            reload();
          }}
        />
      </div>
    </li>
  );
}

function AppRow({
  app,
  state,
  reload,
}: {
  app: FbtApp;
  state: FbtState;
  reload: () => void;
}) {
  const { l10n } = useLocalization();
  const module = moduleFor(state, app.package);
  // A module for this app wins over the app's own support (the core doesn't give the app its data),
  // so the own-support switch keeps its value but does nothing while the module is on.
  const overridden = app.supported && app.enabled && module !== null;
  return (
    <li className="flex flex-col gap-2 bg-background-70 rounded-lg p-3">
      <div className="flex items-center gap-3">
        <span className="flex flex-col min-w-0 flex-1">
          <Typography bold={app.supported} truncate>
            {app.name}
          </Typography>
          <Typography color="secondary" truncate>
            {app.supported
              ? l10n.getString('slimequest-fbt-app-supported')
              : module
                ? l10n.getString('slimequest-fbt-app-module', {
                    module: module.name,
                  })
                : l10n.getString('slimequest-fbt-app-unsupported')}
          </Typography>
        </span>
        {app.supported && (
          <Toggle
            name={`fbt-app-${app.package}`}
            checked={app.enabled}
            disabled={!state.enabled}
            onChange={(on) => {
              setFbtAppEnabled(app.package, on);
              reload();
            }}
          />
        )}
      </div>
      {overridden && (
        <WarningBox>
          {l10n.getString('slimequest-fbt-app-overridden', {
            module: module.name,
          })}
        </WarningBox>
      )}
    </li>
  );
}

/** Where QuestFBT is, when that's not simply "working": no root, installing, failed, conflict, reboot. */
function FbtPhaseBox({ state }: { state: FbtState }) {
  const { l10n } = useLocalization();
  switch (state.phase) {
    case 'noroot':
      return <TipBox>{l10n.getString('slimequest-fbt-phase-noroot')}</TipBox>;
    case 'installing':
      return (
        <TipBox>{l10n.getString('slimequest-fbt-phase-installing')}</TipBox>
      );
    case 'failed':
      return (
        <WarningBox>
          <div className="flex flex-col gap-2">
            <span>
              {l10n.getString('slimequest-fbt-phase-failed', {
                error: state.error ?? '',
              })}
            </span>
            <Button
              variant="secondary"
              className="w-fit"
              onClick={retryFbtInstall}
            >
              {l10n.getString('slimequest-fbt-phase-retry')}
            </Button>
          </div>
        </WarningBox>
      );
    case 'conflict':
      return (
        <WarningBox>
          {l10n.getString('slimequest-fbt-phase-conflict', {
            app: state.conflictHostName ?? state.conflictHost ?? '',
          })}
        </WarningBox>
      );
    default:
      return state.needsReboot ? (
        <WarningBox>{l10n.getString('slimequest-fbt-phase-reboot')}</WarningBox>
      ) : null;
  }
}

export function QuestFbtPage() {
  const { l10n } = useLocalization();
  const [state, reload] = useFbtState();
  const [showOthers, setShowOthers] = useState(false);
  const supported = state.apps.filter((a) => a.supported);
  const others = state.apps.filter((a) => !a.supported);
  const ready = state.phase === 'ready';

  return (
    <SubPage
      wide
      title={l10n.getString('slimequest-fbt')}
      description={l10n.getString('slimequest-fbt-description')}
      actions={
        <div className="flex items-center gap-3">
          <Toggle
            name="fbt-enabled"
            checked={state.enabled}
            disabled={!ready}
            onChange={(on) => {
              setFbtEnabled(on);
              reload();
            }}
          />
          <Typography bold>
            {l10n.getString(
              state.enabled ? 'slimequest-fbt-on' : 'slimequest-fbt-off'
            )}
          </Typography>
          {isFbtDemo() && (
            <Typography color="secondary">
              {l10n.getString('slimequest-fbt-demo')}
            </Typography>
          )}
        </div>
      }
    >
      <FbtPhaseBox state={state} />
      {ready && (
        <Typography color="secondary">
          {l10n.getString('slimequest-fbt-trackers', {
            count: state.trackers,
            version: state.version ?? '',
          })}
        </Typography>
      )}
      <div className="grid grid-cols-2 nmd:grid-cols-1 gap-4 items-start">
        <Card
          icon={<SquaresIcon />}
          title={l10n.getString('slimequest-fbt-modules')}
          description={l10n.getString('slimequest-fbt-modules-description')}
        >
          {state.modules.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {state.modules.map((m) => (
                <ModuleRow
                  key={m.id}
                  module={m}
                  state={state}
                  reload={reload}
                />
              ))}
            </ul>
          ) : (
            <Typography color="secondary">
              {l10n.getString('slimequest-fbt-modules-none')}
            </Typography>
          )}
          {/* Only when it matters: two or more modules installed for the same app */}
          {new Set(state.modules.map((m) => m.app)).size <
            state.modules.length && (
            <Typography color="secondary">
              {l10n.getString('slimequest-fbt-modules-one-per-app')}
            </Typography>
          )}
          {/* The module repository: shared by every QuestFBT build; not online yet */}
          <div className="flex items-center gap-3 border-t-2 border-background-50 pt-3">
            <span className="flex flex-col min-w-0 flex-1">
              <Typography bold>
                {l10n.getString('slimequest-fbt-repository')}
              </Typography>
              <Typography color="secondary">
                {l10n.getString('slimequest-fbt-repository-soon')}
              </Typography>
            </span>
            <Button variant="tertiary" disabled>
              {l10n.getString('slimequest-fbt-repository-open')}
            </Button>
          </div>
        </Card>

        <Card
          title={l10n.getString('slimequest-fbt-apps')}
          description={l10n.getString('slimequest-fbt-apps-description')}
        >
          {supported.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {supported.map((a) => (
                <AppRow key={a.package} app={a} state={state} reload={reload} />
              ))}
            </ul>
          ) : (
            <Typography color="secondary">
              {l10n.getString('slimequest-fbt-apps-none')}
            </Typography>
          )}
          {others.length > 0 && (
            <>
              <button
                type="button"
                className="flex items-center gap-2 text-standard text-background-10 fill-background-10"
                onClick={() => setShowOthers((v) => !v)}
              >
                {showOthers ? (
                  <ArrowUpIcon size={16} />
                ) : (
                  <ArrowDownIcon size={16} />
                )}
                {l10n.getString('slimequest-fbt-apps-others', {
                  count: others.length,
                })}
              </button>
              {showOthers && (
                <ul className="flex flex-col gap-2">
                  {others.map((a) => (
                    <AppRow
                      key={a.package}
                      app={a}
                      state={state}
                      reload={reload}
                    />
                  ))}
                </ul>
              )}
            </>
          )}
        </Card>
      </div>
    </SubPage>
  );
}

/** One setting from module.json, drawn by its type; a change is saved at once. */
function FbtSetting({
  module,
  def,
  reload,
}: {
  module: FbtModule;
  def: FbtSettingDef;
  reload: () => void;
}) {
  const { l10n } = useLocalization();
  const value = settingValue(module, def);
  const isSet = module.values?.[def.key] !== undefined;
  // Text and numbers are typed: kept here and saved when the field is left or Enter is pressed.
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const save = (v: string | null) => {
    setFbtSetting(module.id, def.key, v);
    reload();
  };
  const commit = () => {
    if (draft === value) return;
    if (def.type === 'number') {
      const n = Number(draft);
      const ok =
        draft.trim() !== '' &&
        Number.isFinite(n) &&
        (def.min === undefined || n >= def.min) &&
        (def.max === undefined || n <= def.max);
      if (!ok) return setDraft(value);
    }
    save(draft);
  };

  let control;
  switch (def.type) {
    case 'bool':
      control = (
        <Toggle
          name={`fbt-setting-${def.key}`}
          checked={value === 'true'}
          onChange={(on) => save(on ? 'true' : 'false')}
        />
      );
      break;
    case 'choice':
      control = (
        <DropdownInside
          name={`fbt-setting-${def.key}`}
          direction="auto"
          placeholder={def.title ?? def.key}
          items={(def.options ?? []).map((o) => ({
            value: o.value,
            label: o.title ?? o.value,
          }))}
          value={value}
          onChange={(v) => save(v)}
        />
      );
      break;
    case 'number':
    case 'text':
      control = (
        <div
          className="w-48 shrink-0"
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
        >
          <InputInside
            type={def.type === 'number' ? 'number' : 'text'}
            name={`fbt-setting-${def.key}`}
            value={draft}
            onChange={(e) => setDraft((e.target as HTMLInputElement).value)}
          />
        </div>
      );
      break;
    default:
      control = <Typography color="secondary">{value}</Typography>;
  }

  const range =
    def.type === 'number' && (def.min !== undefined || def.max !== undefined)
      ? l10n.getString('slimequest-fbt-setting-range', {
          min: def.min ?? '',
          max: def.max ?? '',
          unit: def.unit ?? '',
        })
      : null;
  return (
    <li className="flex items-center gap-3 bg-background-70 rounded-lg p-3">
      <span className="flex flex-col min-w-0 flex-1">
        <Typography bold>{def.title ?? def.key}</Typography>
        {def.description && (
          <Typography color="secondary">{def.description}</Typography>
        )}
        {range && <Typography color="secondary">{range}</Typography>}
      </span>
      {isSet && def.default !== undefined && def.default !== null && (
        <Button
          variant="tertiary"
          className="!px-3 !py-1.5"
          onClick={() => save(null)}
        >
          {l10n.getString('slimequest-fbt-setting-reset')}
        </Button>
      )}
      {control}
    </li>
  );
}

/** /slimequest/questfbt/moduleslist/:author/:name */
export function FbtModulePage() {
  const { l10n } = useLocalization();
  const { author = '', name = '' } = useParams();
  const moduleId = `${author}/${name}`;
  const [state, reload] = useFbtState();
  const module = state.modules.find((m) => m.id === moduleId);
  const settings = module?.settings ?? [];
  return (
    <SubPage
      backTo="/slimequest/questfbt"
      title={module?.name ?? moduleId}
      description={
        module
          ? module.description || undefined
          : l10n.getString('slimequest-fbt-module-missing')
      }
    >
      {module && (
        <Card>
          <Typography color="secondary">
            {l10n.getString('slimequest-fbt-module-about', {
              id: module.id,
              author: module.author || splitModuleId(module.id).author,
              app: module.appName ?? module.app,
              version: module.version,
            })}
          </Typography>
          {settings.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {settings.map((def) => (
                <FbtSetting
                  key={def.key}
                  module={module}
                  def={def}
                  reload={reload}
                />
              ))}
            </ul>
          ) : (
            <Typography color="secondary">
              {l10n.getString('slimequest-fbt-module-no-page')}
            </Typography>
          )}
          {settings.length > 0 && (
            <Typography color="secondary">
              {l10n.getString('slimequest-fbt-setting-restart')}
            </Typography>
          )}
        </Card>
      )}
    </SubPage>
  );
}
