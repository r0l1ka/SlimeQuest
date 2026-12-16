import { Localized, useLocalization } from '@fluent/react';
import classNames from 'classnames';
import { ReactNode, useMemo, useState } from 'react';
import {
  TrackingChecklistPublicNetworksT,
  TrackingChecklistStepId,
} from 'solarxr-protocol';
import { useOnboarding } from '@/hooks/onboarding';
import { Button } from '@/components/commons/Button';
import { TipBox, WarningBox } from '@/components/commons/TipBox';
import { Typography } from '@/components/commons/Typography';
import { TrackerCard } from '@/components/tracker/TrackerCard';
import './ConnectTracker.scss';
import { useAtomValue } from 'jotai';
import { connectedIMUTrackersAtom } from '@/store/app-store';
import { A } from '@/components/commons/A';
import { useTrackingChecklist } from '@/hooks/tracking-checklist';
import { MoreSetsConfirm } from './quiz/MoreSetsConfirm';
import { useSlimeQuestStatus } from '@/components/slimequest/common';
import { readOptions } from '@/components/slimequest/options';
import { readHotspotPassword } from '@/components/slimequest/bridge';

// SlimeQuest: in the setup wizard this page is a short guide to setting up trackers; opened from the
// navbar it only shows a placeholder for the full guide. The headset doesn't write Wi-Fi to trackers over
// USB: it couldn't charge or stay connected to a PC meanwhile. A new tracker gets
// the network in SlimeQuest-Helper, a cut-down SlimeVR for an Android phone (Wi-Fi setup only) or a PC
// (Wi-Fi and firmware flashing). The network name and password are shown in the clear for that.
// Trackers then join over Wi-Fi and appear on the right.

export function InvalidNetworkProfileWarning({
  extraData,
}: {
  extraData: TrackingChecklistPublicNetworksT;
}) {
  return (
    <div className="pt-4">
      <Localized
        id="tracking_checklist-NETWORK_PROFILE_PUBLIC-desc"
        elems={{
          PublicFixLink: (
            <A href="https://docs.slimevr.dev/common-issues.html#network-profile-is-currently-set-to-public" />
          ),
        }}
        vars={{
          count: extraData.adapters.length,
          adapters: extraData.adapters.join(', '),
        }}
      >
        <WarningBox whitespace={false}>WARNING</WarningBox>
      </Localized>
    </div>
  );
}

function GuideStep({
  number,
  children,
}: {
  number: number;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span className="w-6 h-6 shrink-0 rounded-full bg-accent-background-40 text-background-10 flex items-center justify-center text-standard">
        {number}
      </span>
      <div className="flex flex-col gap-1 min-w-0 pt-0.5">{children}</div>
    </li>
  );
}

export function ConnectTrackersPage() {
  const { l10n } = useLocalization();
  const { visibleSteps } = useTrackingChecklist();
  const connectedIMUTrackers = useAtomValue(connectedIMUTrackersAtom);
  const { applyProgress, state } = useOnboarding();
  const status = useSlimeQuestStatus();
  const hotspot = readOptions().connectionMode === 'hotspot';
  const [password] = useState(readHotspotPassword);

  applyProgress(0.4);

  const invalidNetworkProfile = useMemo(() => {
    return visibleSteps.find(
      (step) =>
        step.id === TrackingChecklistStepId.NETWORK_PROFILE_PUBLIC &&
        !step.valid
    );
  }, [visibleSteps]);

  // From the navbar ("Connect Trackers"): only a placeholder until the real setup guide is made.
  if (state.alonePage)
    return (
      <div className="flex flex-col gap-3 h-full p-4">
        <Typography variant="main-title">
          {l10n.getString('onboarding-connect_tracker-title')}
        </Typography>
        <div className="flex-grow rounded-xl border-2 border-dashed border-background-50 flex items-center justify-center p-6">
          <Typography color="secondary">
            {l10n.getString('slimequest-connect-placeholder')}
          </Typography>
        </div>
      </div>
    );

  return (
    <div className="connect-tracker-layout h-full">
      <div style={{ gridArea: 's' }} className="p-4 flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <Typography variant="main-title">
            {l10n.getString('onboarding-connect_tracker-title')}
          </Typography>
          <Typography>
            {l10n.getString('slimequest-connect-description')}
          </Typography>
        </div>

        <div
          className={classNames(
            'rounded-xl p-3 flex flex-col gap-3',
            state.alonePage ? 'bg-background-60' : 'bg-background-70'
          )}
        >
          <Typography bold>
            {l10n.getString('slimequest-connect-guide')}
          </Typography>
          <ol className="flex flex-col gap-3">
            <GuideStep number={1}>
              <Typography>
                {l10n.getString('slimequest-connect-step-helper')}
              </Typography>
              <Typography color="secondary">
                {l10n.getString('slimequest-connect-step-helper-link')}
              </Typography>
            </GuideStep>
            <GuideStep number={2}>
              <Typography>
                {l10n.getString('slimequest-connect-step-cable')}
              </Typography>
            </GuideStep>
            <GuideStep number={3}>
              <Typography>
                {hotspot
                  ? l10n.getString('slimequest-connect-step-network-hotspot')
                  : l10n.getString('slimequest-connect-step-network-router')}
              </Typography>
              {hotspot && (
                // Shown in the clear: the user is in the headset and types them into SlimeQuest-Helper.
                <div className="flex flex-col gap-0.5">
                  <Typography color="secondary">
                    {l10n.getString('slimequest-hotspot-ssid')}
                  </Typography>
                  <Typography bold>{status.hotspot.ssid}</Typography>
                  {password && (
                    <>
                      <Typography color="secondary">
                        {l10n.getString('slimequest-hotspot-password')}
                      </Typography>
                      <span className="font-mono text-standard text-background-10 select-all">
                        {password}
                      </span>
                    </>
                  )}
                </div>
              )}
            </GuideStep>
            <GuideStep number={4}>
              <Typography>
                {l10n.getString('slimequest-connect-step-on')}
              </Typography>
            </GuideStep>
          </ol>
        </div>

        {connectedIMUTrackers.length > 0 && (
          <Localized
            id="tips-find_tracker"
            elems={{ em: <em className="italic" />, b: <b /> }}
          >
            <TipBox>Tip</TipBox>
          </Localized>
        )}
        {invalidNetworkProfile && (
          <InvalidNetworkProfileWarning
            extraData={
              invalidNetworkProfile.extraData as TrackingChecklistPublicNetworksT
            }
          />
        )}

        <div className="flex flex-row mt-1 gap-3">
          <Button
            variant="secondary"
            state={{ alonePage: state.alonePage }}
            to="/onboarding/wifi-creds"
          >
            {state.alonePage
              ? l10n.getString('onboarding-connect_tracker-back')
              : l10n.getString('onboarding-previous_step')}
          </Button>
          {state.alonePage && (
            <Button
              variant="primary"
              to={'/'}
              className="ml-auto"
              id="onboarding-connect_tracker-next"
            />
          )}
          {!state.alonePage && <MoreSetsConfirm />}
        </div>
      </div>
      <div style={{ gridArea: 't' }} className="flex items-center px-5 pt-5">
        <Typography bold>
          {l10n.getString('onboarding-connect_tracker-connected_trackers', {
            amount: connectedIMUTrackers.length,
          })}
        </Typography>
      </div>
      <div style={{ gridArea: 'c' }} className="xs:overflow-y-auto">
        <div className="grid lg:grid-cols-2 md:grid-cols-1 gap-2 pr-1 mx-5 py-4">
          {Array.from({
            ...connectedIMUTrackers,
            length: Math.max(connectedIMUTrackers.length, 1),
          }).map((tracker, index) => (
            <div key={index}>
              {!tracker && (
                <div
                  className={classNames(
                    'rounded-xl h-16 animate-pulse',
                    state.alonePage ? 'bg-background-80' : 'bg-background-70'
                  )}
                />
              )}
              {tracker && (
                <TrackerCard
                  tracker={tracker.tracker}
                  device={tracker.device}
                  smol
                />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
