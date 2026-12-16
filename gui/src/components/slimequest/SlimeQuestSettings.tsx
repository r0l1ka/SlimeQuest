// /slimequest/settings: SlimeQuest's advanced settings, opened with the big button on the SlimeQuest tab.
// Built like SlimeVR's own Settings: the same grid, a sidebar with a category ("Headset") and its sections,
// and one page with all the sections of the category one under another; the sidebar links scroll to them.
// Back returns to the SlimeQuest tab. System status is a page of its own (from the SlimeQuest tab header).
import { useLocalization } from '@fluent/react';
import { ReactNode } from 'react';
import { Typography } from '@/components/commons/Typography';
import { Button } from '@/components/commons/Button';
import { CheckBox } from '@/components/commons/Checkbox';
import { HeadsetIcon } from '@/components/commons/icon/HeadsetIcon';
import { WrenchIcon } from '@/components/commons/icon/WrenchIcons';
import { CubeIcon } from '@/components/commons/icon/CubeIcon';
import { Navbar } from '@/components/Navbar';
import { TopBar } from '@/components/TopBar';
import { SettingsLink } from '@/components/settings/SettingsSidebar';
import {
  SettingsPageLayout,
  SettingsPagePaneLayout,
} from '@/components/settings/SettingsPageLayout';
import '@/components/settings/SettingsLayout.scss';
import { useSlimeQuestOptions } from './options';
import { useSlimeQuestStatus } from './common';

export const SETTINGS_PATH = '/slimequest/settings';
/** The section the page opens at (highlighted in the sidebar, like SlimeVR's Settings). */
export const FIRST_SECTION = 'quick-controls';

function SlimeQuestSettingsSidebar() {
  const { l10n } = useLocalization();
  return (
    <div className="flex flex-col px-5 py-5 gap-3 overflow-y-auto bg-background-70 rounded-lg h-full">
      <div>
        <Button variant="secondary" className="w-fit" to="/slimequest">
          {l10n.getString('slimequest-back')}
        </Button>
      </div>
      <Typography variant="main-title">
        {l10n.getString('slimequest-settings')}
      </Typography>
      <div className="flex flex-col gap-3">
        <Typography variant="section-title">
          {l10n.getString('slimequest-settings-sidebar-headset')}
        </Typography>
        <div className="flex flex-col gap-2">
          <SettingsLink
            to={SETTINGS_PATH}
            scrollTo="quick-controls"
            id="slimequest-system_menu"
          />
          <SettingsLink
            to={SETTINGS_PATH}
            scrollTo="display"
            id="slimequest-display"
          />
          <SettingsLink
            to={SETTINGS_PATH}
            scrollTo="background"
            id="slimequest-system"
          />
        </div>
      </div>
    </div>
  );
}

/** Same grid as SlimeVR's SettingsLayout, with the SlimeQuest sidebar. */
export function SlimeQuestSettingsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div className="settings-layout h-full">
      <div style={{ gridArea: 't' }}>
        <TopBar />
      </div>
      <div style={{ gridArea: 'n' }}>
        <Navbar />
      </div>
      <div style={{ gridArea: 's' }} className="my-2 mobile:hidden">
        <SlimeQuestSettingsSidebar />
      </div>
      <div
        style={{ gridArea: 'c' }}
        className="xs:pl-2 xs:pb-2 xs:mt-2 mobile:mt-7 overflow-y-auto"
      >
        {children}
      </div>
    </div>
  );
}

/** One section pane, like SlimeVR's settings panes: icon, title, description, then the settings. */
function Pane({
  id,
  icon,
  title,
  description,
  children,
}: {
  id: string;
  icon: ReactNode;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <SettingsPagePaneLayout icon={icon} id={id}>
      <div className="flex flex-col gap-1 pb-3">
        <Typography variant="main-title">{title}</Typography>
        {description && <Typography>{description}</Typography>}
      </div>
      {children}
    </SettingsPagePaneLayout>
  );
}

/** /slimequest/settings: all the "Headset" sections on one page. */
export function SlimeQuestSettingsPage() {
  const { l10n } = useLocalization();
  const status = useSlimeQuestStatus();
  const { control, watch } = useSlimeQuestOptions();
  const showInSystemMenu = watch('showInSystemMenu');

  return (
    <SettingsPageLayout>
      <div className="flex flex-col gap-2 w-full">
        <Pane
          id="quick-controls"
          icon={<HeadsetIcon width={20} />}
          title={l10n.getString('slimequest-system_menu')}
          description={l10n.getString('slimequest-system_menu-description')}
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <CheckBox
              variant="toggle"
              outlined
              control={control}
              name="showInSystemMenu"
              label={l10n.getString('slimequest-show_in_system_menu')}
            />
          </div>
          {/* Only when something needs attention; nothing to say while it works */}
          {showInSystemMenu && status.systemMenu !== 'active' && (
            <div className="pt-3">
              <Typography color="text-status-warning">
                {l10n.getString(
                  `slimequest-system_menu-state-${status.systemMenu}`
                )}
              </Typography>
            </div>
          )}
        </Pane>

        {/* Trackers and the skeleton shown in the system (slimequest/native/src/shell) */}
        <Pane
          id="display"
          icon={<CubeIcon />}
          title={l10n.getString('slimequest-display')}
          description={l10n.getString('slimequest-display-description')}
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <CheckBox
              variant="toggle"
              outlined
              control={control}
              name="showTrackersInSystem"
              label={l10n.getString('slimequest-display-trackers')}
            />
            <CheckBox
              variant="toggle"
              outlined
              control={control}
              name="showSkeleton"
              label={l10n.getString('slimequest-display-skeleton')}
            />
            <CheckBox
              variant="toggle"
              outlined
              control={control}
              name="softReflections"
              label={l10n.getString('slimequest-display-soft_reflections')}
            />
          </div>
          <div className="pt-3 pb-5">
            <Typography color="secondary">
              {l10n.getString('slimequest-display-place')}
            </Typography>
          </div>
          <div className="flex flex-col gap-2">
            <Typography variant="section-title">
              {l10n.getString('slimequest-display-passthrough')}
            </Typography>
            <div className="grid sm:grid-cols-2 gap-3">
              <CheckBox
                variant="toggle"
                outlined
                control={control}
                name="onlyOverWindows"
                label={l10n.getString('slimequest-display-only_over_windows')}
              />
            </div>
            <Typography color="secondary">
              {l10n.getString(
                'slimequest-display-only_over_windows-description'
              )}
            </Typography>
          </div>
        </Pane>

        <Pane
          id="background"
          icon={<WrenchIcon />}
          title={l10n.getString('slimequest-system')}
          description={l10n.getString('slimequest-system-description')}
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <CheckBox
              variant="toggle"
              outlined
              control={control}
              name="keepAlive"
              label={l10n.getString('slimequest-keep_alive')}
            />
            <CheckBox
              variant="toggle"
              outlined
              control={control}
              name="batteryNotification"
              label={l10n.getString('slimequest-battery_notification')}
            />
          </div>
        </Pane>
      </div>
    </SettingsPageLayout>
  );
}
