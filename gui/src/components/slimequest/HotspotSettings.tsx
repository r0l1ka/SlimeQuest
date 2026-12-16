// Headset hotspot settings: fields shared by the hotspot page and the setup wizard, and the page itself.
import { useLocalization } from '@fluent/react';
import { ReactNode, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Control, useForm, UseFormReturn, useWatch } from 'react-hook-form';
import { Typography } from '@/components/commons/Typography';
import { Button } from '@/components/commons/Button';
import { CheckBox } from '@/components/commons/Checkbox';
import { Input } from '@/components/commons/Input';
import { Radio } from '@/components/commons/Radio';
import { Dropdown } from '@/components/commons/Dropdown';
import { NumberSelector } from '@/components/commons/NumberSelector';
import { WarningBox } from '@/components/commons/TipBox';
import { WifiIcon } from '@/components/commons/icon/WifiIcon';
import { RouterIcon } from '@/components/commons/icon/RouterIcon';
import { ConnectedDevicesIcon } from '@/components/commons/icon/ConnectedDevicesIcon';
import {
  generateHotspotCredentials,
  HotspotCredentials,
  readHotspotPassword,
  restartHotspot,
  saveHotspot,
  SlimeQuestStatus,
  startHotspot,
  stopHotspot,
} from './bridge';
import { readOptions, SlimeQuestOptions, writeOptions } from './options';
import { Card, LinkCard, SubPage, useSlimeQuestStatus } from './common';

export type { HotspotCredentials };

/**
 * "Generate network SSID and password automatically". When trackers may already use the saved network,
 * it first says they will have to be set up again.
 */
export function GenerateCredentialsButton({
  savedSsid,
  onGenerate,
}: {
  savedSsid: string;
  onGenerate: (credentials: HotspotCredentials) => void;
}) {
  const { l10n } = useLocalization();
  const [confirming, setConfirming] = useState(false);
  const generate = () => {
    setConfirming(false);
    onGenerate(generateHotspotCredentials());
  };

  if (!confirming)
    return (
      <Button
        variant="tertiary"
        className="w-fit"
        onClick={() => (savedSsid ? setConfirming(true) : generate())}
      >
        {l10n.getString('slimequest-hotspot-generate')}
      </Button>
    );
  return (
    <div className="flex flex-col gap-2">
      <WarningBox>
        {l10n.getString('slimequest-hotspot-generate-warning', {
          ssid: savedSsid,
        })}
      </WarningBox>
      <div className="flex flex-wrap gap-3">
        <Button variant="primary" onClick={generate}>
          {l10n.getString('slimequest-hotspot-generate-confirm')}
        </Button>
        <Button variant="tertiary" onClick={() => setConfirming(false)}>
          {l10n.getString('slimequest-hotspot-generate-cancel')}
        </Button>
      </div>
    </div>
  );
}

/**
 * Network name and password form, filled with the saved ones. The password field is hidden until the
 * eye button is pressed; the headset keeps the password encrypted.
 */
export function useHotspotCredentials(savedSsid: string) {
  const form = useForm<HotspotCredentials>({
    defaultValues: { ssid: savedSsid, password: readHotspotPassword() },
    mode: 'onChange',
  });
  const save = (
    security: SlimeQuestOptions['hotspotSecurity'],
    hasPassword: boolean
  ) => {
    const { ssid, password } = form.getValues();
    const open = security === 'open';
    if (ssid && (open || password || hasPassword))
      saveHotspot(ssid, open ? '' : password);
  };
  return { form, save };
}

/** Puts made-up credentials into the form, as if the user had typed them. */
export function fillHotspotCredentials(
  form: UseFormReturn<HotspotCredentials>,
  { ssid, password }: HotspotCredentials
) {
  form.setValue('ssid', ssid, { shouldDirty: true, shouldValidate: true });
  form.setValue('password', password, {
    shouldDirty: true,
    shouldValidate: true,
  });
}

export function HotspotCredentialsFields({
  form,
  security,
  hasPassword,
}: {
  form: UseFormReturn<HotspotCredentials>;
  security: SlimeQuestOptions['hotspotSecurity'];
  hasPassword: boolean;
}) {
  const { l10n } = useLocalization();
  return (
    <>
      <div className="grid grid-cols-2 mobile:grid-cols-1 gap-3">
        <Input
          control={form.control}
          name="ssid"
          label={l10n.getString('slimequest-hotspot-ssid')}
          placeholder={l10n.getString('slimequest-hotspot-ssid-placeholder')}
          rules={{ maxLength: 32 }}
        />
        {security !== 'open' && (
          <Input
            control={form.control}
            name="password"
            type="password"
            label={l10n.getString('slimequest-hotspot-password')}
            placeholder={
              hasPassword
                ? l10n.getString('slimequest-hotspot-password-saved')
                : l10n.getString('slimequest-hotspot-password-placeholder')
            }
            rules={{ minLength: 8, maxLength: 63 }}
          />
        )}
      </div>
    </>
  );
}

export function HotspotSecurityField({
  control,
  stacked = false,
}: {
  control: Control<SlimeQuestOptions>;
  /** One radio under another (the hotspot page) instead of side by side (the setup wizard). */
  stacked?: boolean;
}) {
  const { l10n } = useLocalization();
  const security = useWatch({ control, name: 'hotspotSecurity' });
  return (
    <div className="flex flex-col gap-2">
      <Typography variant="section-title">
        {l10n.getString('slimequest-hotspot-security')}
      </Typography>
      <div
        className={
          stacked
            ? 'grid grid-cols-1 gap-2'
            : 'grid grid-cols-3 mobile:grid-cols-1 gap-3'
        }
      >
        {(['wpa2', 'wpa2_wpa3', 'open'] as const).map((value) => (
          <Radio
            key={value}
            control={control}
            name="hotspotSecurity"
            value={value}
            label={l10n.getString(`slimequest-hotspot-security-${value}`)}
            description={l10n.getString(
              `slimequest-hotspot-security-${value}-description`
            )}
          />
        ))}
      </div>
      {security === 'open' && (
        <WarningBox>
          {l10n.getString('slimequest-hotspot-security-open-warning')}
        </WarningBox>
      )}
    </div>
  );
}

function HotspotAdvancedFields({
  control,
}: {
  control: Control<SlimeQuestOptions>;
}) {
  const { l10n } = useLocalization();
  const channelItems = [
    { value: 'auto', label: l10n.getString('slimequest-hotspot-channel-auto') },
    ...Array.from({ length: 13 }, (_, i) => ({
      value: String(i + 1),
      label: l10n.getString('slimequest-hotspot-channel-number', {
        channel: i + 1,
      }),
    })),
  ];
  const autoOffItems = ['0', '10', '30', '60'].map((value) => ({
    value,
    label:
      value === '0'
        ? l10n.getString('slimequest-hotspot-auto_off-never')
        : l10n.getString('slimequest-hotspot-auto_off-minutes', {
            minutes: Number(value),
          }),
  }));

  return (
    <div className="flex flex-col gap-4">
      <OptionRow
        title={l10n.getString('slimequest-hotspot-max_clients')}
        description={l10n.getString(
          'slimequest-hotspot-max_clients-description'
        )}
      >
        <NumberSelector
          control={control}
          name="hotspotMaxClients"
          valueLabelFormat={(value) =>
            l10n.getString('slimequest-hotspot-max_clients-value', {
              count: value,
            })
          }
          min={1}
          max={32}
          step={1}
        />
      </OptionRow>
      <OptionRow
        title={l10n.getString('slimequest-hotspot-channel')}
        description={l10n.getString('slimequest-hotspot-band')}
      >
        <Dropdown
          control={control}
          name="hotspotChannel"
          display="block"
          placeholder={l10n.getString('slimequest-hotspot-channel-auto')}
          items={channelItems}
          maxHeight="240px"
        />
      </OptionRow>
      <OptionRow
        title={l10n.getString('slimequest-hotspot-auto_off')}
        description={l10n.getString('slimequest-hotspot-auto_off-description')}
      >
        <Dropdown
          control={control}
          name="hotspotAutoOffMinutes"
          display="block"
          placeholder={l10n.getString('slimequest-hotspot-auto_off-never')}
          items={autoOffItems}
        />
      </OptionRow>
      <CheckBox
        variant="toggle"
        outlined
        control={control}
        name="hotspotHidden"
        label={l10n.getString('slimequest-hotspot-hidden')}
      />
    </div>
  );
}

/** One hotspot option: its name and description on the left, its control on the right. */
function OptionRow({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-4 mobile:flex-col mobile:items-stretch">
      <div className="flex flex-col flex-1 min-w-0">
        <Typography variant="section-title">{title}</Typography>
        <Typography color="secondary">{description}</Typography>
      </div>
      <div className="w-64 shrink-0 mobile:w-full">{children}</div>
    </div>
  );
}

/**
 * The hotspot state in words: "Starting the hotspot…" while it starts, how many devices are connected
 * while it is on, and "ERROR: ..." when something went wrong (with the system's own text, if any).
 */
export function HotspotStatusLine({
  hotspot,
}: {
  hotspot: SlimeQuestStatus['hotspot'];
}) {
  const { l10n } = useLocalization();
  if (hotspot.error)
    return (
      <Typography color="text-status-critical">
        {l10n.getString('slimequest-hotspot-error', {
          message: l10n.getString(`slimequest-hotspot-error-${hotspot.error}`),
        })}
        {hotspot.errorDetail ? ` (${hotspot.errorDetail})` : ''}
      </Typography>
    );
  return (
    <Typography
      color={
        hotspot.state === 'on'
          ? 'text-status-success'
          : hotspot.state === 'failed'
            ? 'text-status-critical'
            : 'secondary'
      }
    >
      {hotspot.state === 'on'
        ? l10n.getString('slimequest-hotspot-state-on-clients', {
            count: hotspot.clients,
          })
        : l10n.getString(`slimequest-hotspot-state-${hotspot.state}`)}
    </Typography>
  );
}

/**
 * Start/stop button with the hotspot state. Starting uses the saved network name and password. While
 * the hotspot is starting or stopping the button waits.
 */
export function HotspotControls() {
  const { l10n } = useLocalization();
  const status = useSlimeQuestStatus();
  const { state } = status.hotspot;
  const busy = state === 'starting' || state === 'stopping';
  const on = state === 'on' || state === 'starting';
  return (
    <div className="flex flex-wrap items-center gap-3">
      {on ? (
        <Button variant="tertiary" disabled={busy} onClick={stopHotspot}>
          {l10n.getString('slimequest-hotspot-stop')}
        </Button>
      ) : (
        <Button variant="primary" disabled={busy} onClick={startHotspot}>
          {l10n.getString('slimequest-hotspot-start')}
        </Button>
      )}
      <HotspotStatusLine hotspot={status.hotspot} />
    </div>
  );
}

/** The options this page edits. Like the network name and password, they are kept as a draft until Save. */
const HOTSPOT_OPTIONS = [
  'hotspotSecurity',
  'hotspotHidden',
  'hotspotMaxClients',
  'hotspotChannel',
  'hotspotAutoOffMinutes',
] as const;

/** A thin vertical line between groups of buttons. */
function Divider() {
  return (
    <div
      className="w-0.5 h-7 rounded-full bg-background-40"
      aria-hidden="true"
    />
  );
}

/**
 * /slimequest/hotspot. Buttons: Back | (when something changed) Save & Apply, Save, Discard |
 * Start or Stop hotspot, Restart (while it is on).
 */
export function HotspotPage() {
  const { l10n } = useLocalization();
  const nav = useNavigate();
  const status = useSlimeQuestStatus();
  // Everything on this page is a draft until Save or Save & Apply; Discard goes back to what is saved.
  const options = useForm<SlimeQuestOptions>({ defaultValues: readOptions() });
  const { control } = options;
  const security = options.watch('hotspotSecurity');
  const credentials = useHotspotCredentials(status.hotspot.ssid);
  const { isValid } = credentials.form.formState;
  const changed =
    credentials.form.formState.isDirty || options.formState.isDirty;
  const busy =
    status.hotspot.state === 'starting' || status.hotspot.state === 'stopping';
  const running =
    status.hotspot.state === 'on' || status.hotspot.state === 'starting';

  const store = ({ ssid, password }: HotspotCredentials) => {
    const values = options.getValues();
    writeOptions(
      Object.fromEntries(
        HOTSPOT_OPTIONS.map((key) => [key, values[key]])
      ) as Partial<SlimeQuestOptions>
    );
    saveHotspot(ssid, values.hotspotSecurity === 'open' ? '' : password);
    // What was just saved is the new starting point: nothing is changed any more.
    options.reset(values);
    credentials.form.reset({ ssid, password });
  };
  const save = credentials.form.handleSubmit(store);
  // Apply restarts the hotspot (or starts it, when trackers use the hotspot), so it uses all of it now.
  const saveAndApply = credentials.form.handleSubmit((values) => {
    store(values);
    if (running || readOptions().connectionMode === 'hotspot') restartHotspot();
  });
  const discard = () => {
    options.reset();
    credentials.form.reset();
  };

  return (
    <SubPage
      wide
      title={l10n.getString('slimequest-hotspot')}
      description={l10n.getString('slimequest-hotspot-tested')}
      actions={
        <>
          <Divider />
          {changed && (
            <>
              <Button
                variant="primary"
                className="w-fit"
                disabled={!isValid || busy}
                onClick={saveAndApply}
              >
                {l10n.getString('slimequest-hotspot-save_apply')}
              </Button>
              <Button
                variant="tertiary"
                className="w-fit"
                disabled={!isValid || busy}
                onClick={save}
              >
                {l10n.getString('slimequest-hotspot-save')}
              </Button>
              <Button variant="tertiary" className="w-fit" onClick={discard}>
                {l10n.getString('slimequest-hotspot-discard')}
              </Button>
              <Divider />
            </>
          )}
          {/* Stop while the hotspot runs, Start while it is off */}
          <Button
            variant="tertiary"
            className="w-fit"
            disabled={busy}
            onClick={running ? stopHotspot : startHotspot}
          >
            {l10n.getString(
              running ? 'slimequest-hotspot-stop' : 'slimequest-hotspot-start'
            )}
          </Button>
          {status.hotspot.state === 'on' && (
            <Button
              variant="tertiary"
              className="w-fit"
              disabled={busy}
              onClick={restartHotspot}
            >
              {l10n.getString('slimequest-hotspot-restart')}
            </Button>
          )}
          <HotspotStatusLine hotspot={status.hotspot} />
        </>
      }
    >
      <LinkCard
        disabled={status.hotspot.state !== 'on'}
        icon={<ConnectedDevicesIcon />}
        title={l10n.getString('slimequest-hotspot-devices')}
        description={
          status.hotspot.state === 'on'
            ? l10n.getString('slimequest-hotspot-devices-count', {
                count: status.hotspot.devices.length,
              })
            : l10n.getString('slimequest-hotspot-devices-off')
        }
        onClick={() => nav('/slimequest/hotspot/devices')}
      />
      {/* Two cards side by side, so the page fits the 1280×800 window without scrolling */}
      <div className="grid grid-cols-2 nmd:grid-cols-1 gap-4 items-start">
        <Card
          icon={<WifiIcon variant="navbar" value={1} size={20} />}
          title={l10n.getString('slimequest-hotspot-network')}
          description={l10n.getString('slimequest-hotspot-description')}
        >
          <HotspotCredentialsFields
            form={credentials.form}
            security={security}
            hasPassword={status.hotspot.hasPassword}
          />
          <div className="border-t-2 border-background-50 pt-3">
            <HotspotSecurityField control={control} stacked />
          </div>
          {/* Below Security: a made-up network follows the chosen security (no password when open) */}
          <GenerateCredentialsButton
            savedSsid={status.hotspot.ssid}
            onGenerate={(c) => fillHotspotCredentials(credentials.form, c)}
          />
        </Card>
        <Card
          icon={<RouterIcon />}
          title={l10n.getString('slimequest-hotspot-options')}
          description={l10n.getString('slimequest-hotspot-options-description')}
        >
          <HotspotAdvancedFields control={control} />
        </Card>
      </div>
    </SubPage>
  );
}
