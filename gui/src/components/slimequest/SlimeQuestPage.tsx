// SlimeQuest tab: the main page of the SlimeQuest mod of the SlimeVR app.
// A dashboard of how trackers reach the headset: connection, tracker models, QuestFBT, and the About notice
// at the bottom. It fits the 1280×800 window without scrolling, so the rest lives on its
// own pages: advanced settings with Quick controls, display and background work (/slimequest/settings),
// Information & Status (/slimequest/status), hotspot (/slimequest/hotspot) and
// QuestFBT (/slimequest/questfbt).
// Tracker lists and battery stay in the SlimeVR pages.
// Strings: public/i18n/<locale>/slimequest.ftl. Android link: ./bridge.ts.
import { useLocalization } from '@fluent/react';
import { useNavigate } from 'react-router-dom';
import { Typography } from '@/components/commons/Typography';
import { ArrowDownIcon } from '@/components/commons/icon/ArrowIcons';
import { Button } from '@/components/commons/Button';
import { CheckBox } from '@/components/commons/Checkbox';
import { Radio } from '@/components/commons/Radio';
import { RouterIcon } from '@/components/commons/icon/RouterIcon';
import { SquaresIcon } from '@/components/commons/icon/SquaresIcon';
import { GearIcon } from '@/components/commons/icon/GearIcon';
import { SlimeQuestIcon } from './SlimeQuestIcon';
import { useSlimeQuestOptions } from './options';
import { useFbtState } from './QuestFbtPage';
import { Card, LinkCard, RootStatus, useSlimeQuestStatus } from './common';
import { HotspotControls } from './HotspotSettings';
import { CubeIcon } from '@/components/commons/icon/CubeIcon';
import { useTrackerModels } from './tracker-models/store';
import { MagiskStatus } from './MagiskModule';

export function SlimeQuestPage() {
  const { l10n } = useLocalization();
  const nav = useNavigate();
  const status = useSlimeQuestStatus();
  const { control, watch } = useSlimeQuestOptions();
  const connectionMode = watch('connectionMode');
  const [fbt] = useFbtState();
  const { assignments } = useTrackerModels();
  const ownModels = Object.keys(assignments.trackers).length;

  return (
    <div className="flex flex-col gap-3 p-4 min-h-full">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-4">
        <div className="w-12 h-12 rounded-full bg-accent-background-40 flex items-center justify-center text-background-10">
          <SlimeQuestIcon size={34} className="" />
        </div>
        <div className="flex flex-col flex-grow min-w-0">
          <div className="flex items-center gap-3">
            <Typography variant="main-title">
              {l10n.getString('slimequest-title')}
            </Typography>
            {/* Outside the headset app (a PC browser) the states are examples: a badge, not a whole row,
                so the page still fits the window */}
            {!status.onHeadset && (
              <span
                className="px-2 py-0.5 rounded-md bg-accent-background-50 text-standard text-background-10"
                title={l10n.getString('slimequest-demo')}
              >
                {l10n.getString('slimequest-demo-short')}
              </span>
            )}
          </div>
          <Typography color="secondary">
            {l10n.getString('slimequest-subtitle', {
              device:
                status.device ?? l10n.getString('slimequest-device-unknown'),
            })}
          </Typography>
        </div>
        {/* Root and module states: the whole box opens the details (Information & Status). The small
            buttons inside ("Ask for root", "Try again", "Open Magisk") keep doing their own thing. */}
        <div
          role="link"
          tabIndex={0}
          title={l10n.getString('slimequest-info-open')}
          className="flex items-center gap-2 px-3 py-1 rounded-md bg-background-60 hover:bg-background-50 cursor-pointer fill-background-10"
          onClick={(e) => {
            if (!(e.target as HTMLElement).closest('button'))
              nav('/slimequest/status');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.target === e.currentTarget)
              nav('/slimequest/status');
          }}
        >
          <div className="flex flex-col items-end gap-1">
            <RootStatus root={status.root} />
            <MagiskStatus magisk={status.magisk} root={status.root} />
          </div>
          <div className="-rotate-90" aria-hidden="true">
            <ArrowDownIcon size={16} />
          </div>
        </div>
      </div>

      {/* Left: how trackers connect, how they look, then the advanced settings. Right: modules.
          Everything fits the 1280×800 window without scrolling. */}
      <div className="grid grid-cols-2 nmd:grid-cols-1 gap-4 items-start">
        <div className="flex flex-col gap-3 min-w-0">
          {/* Tracker connection */}
          <Card
            icon={<RouterIcon />}
            title={l10n.getString('slimequest-connection')}
            description={l10n.getString('slimequest-connection-description')}
          >
            <div className="flex flex-col gap-2">
              <Radio
                control={control}
                name="connectionMode"
                value="router"
                label={l10n.getString('slimequest-connection-router')}
                description={l10n.getString(
                  'slimequest-connection-router-description'
                )}
              />
              <Radio
                control={control}
                name="connectionMode"
                value="hotspot"
                label={l10n.getString('slimequest-connection-hotspot')}
                description={l10n.getString(
                  'slimequest-connection-hotspot-description'
                )}
              />
            </div>
            {connectionMode === 'hotspot' && (
              <div className="flex flex-col gap-3 pt-1">
                <CheckBox
                  variant="toggle"
                  outlined
                  control={control}
                  name="hotspotAutoStart"
                  label={l10n.getString('slimequest-hotspot-auto_start')}
                />
                <div className="flex flex-wrap items-center gap-3">
                  <HotspotControls />
                  <Button
                    variant="tertiary"
                    className="w-fit ml-auto"
                    to="/slimequest/hotspot"
                  >
                    {l10n.getString('slimequest-hotspot-settings')}
                  </Button>
                </div>
              </div>
            )}
          </Card>

          {/* Tracker models */}
          <Card
            icon={<CubeIcon />}
            title={l10n.getString('slimequest-models')}
            description={
              ownModels > 0
                ? l10n.getString('slimequest-models-custom_count', {
                    count: ownModels,
                  })
                : l10n.getString('slimequest-models-card-all_slimevr')
            }
            action={
              <Button
                variant="tertiary"
                className="w-fit shrink-0"
                to="/slimequest/models"
              >
                {l10n.getString('slimequest-models-open')}
              </Button>
            }
          />

          {/* Advanced settings: Quick controls, display, background work, system status */}
          <LinkCard
            icon={<GearIcon />}
            title={l10n.getString('slimequest-settings')}
            description={l10n.getString('slimequest-settings-description')}
            onClick={() =>
              nav('/slimequest/settings', {
                state: { scrollTo: 'quick-controls' },
              })
            }
          />
        </div>

        {/* Right column: QuestFBT */}
        <div className="flex flex-col gap-4 min-w-0">
          <Card
            icon={<SquaresIcon />}
            title={l10n.getString('slimequest-fbt')}
            description={l10n.getString('slimequest-fbt-card-description')}
          >
            <Typography color="secondary">
              {fbt.enabled
                ? l10n.getString('slimequest-fbt-summary', {
                    modules: fbt.modules.filter((m) => m.enabled).length,
                    apps: fbt.apps.filter((a) => a.supported && a.enabled).length,
                  })
                : l10n.getString('slimequest-fbt-off')}
            </Typography>
            <Button variant="tertiary" className="w-fit ml-auto" to="/slimequest/questfbt">
              {l10n.getString('slimequest-fbt-open')}
            </Button>
          </Card>
        </div>
      </div>

      {/* About: two centred lines at the very bottom of the page, under a thin line */}
      <footer className="mt-auto flex flex-col items-center gap-0.5 pt-3 border-t border-background-60">
        {l10n
          .getString('slimequest-about-description')
          .split('\n')
          .map((line, i) => (
            <Typography key={i} color="secondary" textAlign="text-center">
              {line}
            </Typography>
          ))}
      </footer>
    </div>
  );
}
