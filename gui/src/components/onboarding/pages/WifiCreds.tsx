import { Localized, useLocalization } from '@fluent/react';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useOnboarding } from '@/hooks/onboarding';
import { useWifiForm, WifiFormData } from '@/hooks/wifi-form';
import { Button } from '@/components/commons/Button';
import { Input } from '@/components/commons/Input';
import { Radio } from '@/components/commons/Radio';
import { Typography } from '@/components/commons/Typography';
import classNames from 'classnames';
import { WifiIcon } from '@/components/commons/icon/WifiIcon';
import { DongleSectionContent } from './Dongle';
// SlimeQuest: this step is "Network". Trackers can't be plugged into the headset, so nothing is written
// to them from here. Through a router they simply use the headset's Wi-Fi; with the headset hotspot the
// fields set the hotspot's name and password (which the trackers get in SlimeQuest-Helper). They start
// with the saved network, which the app made up on its first start.
import {
  readHotspotPassword,
  readStatus,
  saveHotspot,
  startHotspot,
} from '@/components/slimequest/bridge';
import { useSlimeQuestOptions } from '@/components/slimequest/options';
import {
  GenerateCredentialsButton,
  HotspotSecurityField,
} from '@/components/slimequest/HotspotSettings';
import { useSlimeQuestStatus } from '@/components/slimequest/common';

export function WifiCredsPage() {
  const { l10n } = useLocalization();
  const navigate = useNavigate();
  const { applyProgress, state } = useOnboarding();
  const {
    control,
    handleSubmit,
    submitWifiCreds,
    formState,
    hasWifiCreds,
    reset,
    setValue,
  } = useWifiForm();
  const options = useSlimeQuestOptions();
  const status = useSlimeQuestStatus();
  const hotspot = options.watch('connectionMode') === 'hotspot';
  const open = hotspot && options.watch('hotspotSecurity') === 'open';

  applyProgress(0.2);

  useEffect(() => {
    if (!hasWifiCreds)
      reset({
        ssid: readStatus().hotspot.ssid,
        password: readHotspotPassword(),
      });
  }, []);

  const fill = ({ ssid, password }: { ssid: string; password: string }) => {
    setValue('ssid', ssid, { shouldDirty: true, shouldValidate: true });
    setValue('password', password, { shouldDirty: true, shouldValidate: true });
  };

  const next = () =>
    navigate('/onboarding/connect-trackers', {
      state: { alonePage: state.alonePage },
    });

  const submitHotspot = (value: WifiFormData) => {
    saveHotspot(value.ssid, open ? '' : (value.password ?? ''));
    startHotspot();
    submitWifiCreds({ ssid: value.ssid, password: open ? '' : value.password });
  };

  const back = !state.alonePage ? (
    <Button
      variant="secondary"
      state={{ alonePage: state.alonePage }}
      to={'/onboarding/quiz/slime-set'}
      id="onboarding-wifi_creds-back-v2"
    />
  ) : (
    <div />
  );

  return (
    <div className="flex flex-col w-full h-full xs:justify-center items-center">
      <div
        className={classNames('grid gap-4 max-w-6xl p-4', {
          'xs:grid-cols-2': state.alonePage,
        })}
      >
        {state.alonePage && <DongleSectionContent />}
        <form
          className="flex flex-col gap-2"
          onSubmit={handleSubmit(submitHotspot)}
        >
          <div className="flex gap-2 items-center">
            <div className="bg-accent-background-30 rounded-full p-2 fill-background-10">
              <WifiIcon variant="navbar" value={1} size={24} />
            </div>
            <Typography variant="main-title">
              {l10n.getString('slimequest-setup-connection')}
            </Typography>
          </div>

          <div className="flex flex-col gap-2 w-full h-full p-2">
            <div className="grid grid-cols-2 mobile:grid-cols-1 gap-3 pb-2">
              <Radio
                control={options.control}
                name="connectionMode"
                value="router"
                label={l10n.getString('slimequest-connection-router')}
                description={l10n.getString(
                  'slimequest-connection-router-description'
                )}
              />
              <Radio
                control={options.control}
                name="connectionMode"
                value="hotspot"
                label={l10n.getString('slimequest-connection-hotspot')}
                description={l10n.getString(
                  'slimequest-connection-hotspot-description'
                )}
              />
            </div>
            <Typography whitespace="whitespace-pre-wrap">
              {l10n.getString(
                hotspot
                  ? 'slimequest-wifi-hotspot-description'
                  : 'slimequest-wifi-router-description'
              )}
            </Typography>
            <div
              className={classNames(
                'flex flex-col gap-3 p-5 rounded-xl sentry-mask',
                !state.alonePage && 'bg-background-70',
                state.alonePage && 'bg-background-60'
              )}
            >
              {hotspot && (
                <>
                  <Localized
                    id="onboarding-wifi_creds-ssid"
                    attrs={{ placeholder: true, label: true }}
                  >
                    <Input
                      control={control}
                      rules={{ required: true, maxLength: 32 }}
                      name="ssid"
                      type="text"
                      label="SSID"
                      placeholder="ssid"
                      variant="secondary"
                    />
                  </Localized>
                  {!open && (
                    <Localized
                      id="onboarding-wifi_creds-password"
                      attrs={{ placeholder: true, label: true }}
                    >
                      <Input
                        control={control}
                        rules={{
                          validate: {
                            validPassword: (v: string | undefined) =>
                              v !== undefined &&
                              new Blob([v]).size >= 8 &&
                              v.length <= 63,
                          },
                        }}
                        name="password"
                        type="password"
                        label="Password"
                        placeholder="password"
                        variant="secondary"
                      />
                    </Localized>
                  )}
                  <GenerateCredentialsButton
                    savedSsid={status.hotspot.ssid}
                    onGenerate={fill}
                  />
                  <HotspotSecurityField control={options.control} />
                  <Typography color="secondary">
                    {l10n.getString('slimequest-hotspot-tested')}
                  </Typography>
                </>
              )}
              <div className="flex flex-row gap-3 justify-between">
                {back}
                {hotspot ? (
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={!formState.isValid}
                  >
                    {l10n.getString('slimequest-setup-next')}
                  </Button>
                ) : (
                  <Button type="button" variant="primary" onClick={next}>
                    {l10n.getString('slimequest-setup-next')}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
