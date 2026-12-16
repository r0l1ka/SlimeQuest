// /slimequest/status: Information & Status, opened by the root and module states in the SlimeQuest tab
// header. Left: the app (top) and the QuestFBT Magisk module (bottom). Right: the headset and the
// controllers paired with it. Only what helps to understand the setup; nothing to fill the space.
import { useLocalization } from '@fluent/react';
import classNames from 'classnames';
import { ReactNode, useEffect, useState } from 'react';
import { Typography } from '@/components/commons/Typography';
import { Button } from '@/components/commons/Button';
import { SquaresIcon } from '@/components/commons/icon/SquaresIcon';
import { HeadsetIcon } from '@/components/commons/icon/HeadsetIcon';
import { WarningBox } from '@/components/commons/TipBox';
import {
  controllerModelName,
  formatSlimeQuestVersion,
  installMagiskModule,
  openMagiskApp,
  readDetails,
  refreshDetails,
  SlimeQuestDetails,
  uninstallMagiskModule,
} from './bridge';
import { Card, RootStatus, SubPage, useSlimeQuestStatus } from './common';
import { MagiskStatus } from './MagiskModule';
import { SlimeQuestIcon } from './SlimeQuestIcon';

/** Polls the details once a second, like the status, and asks for a fresh check when opened. */
function useDetails(): SlimeQuestDetails {
  const [details, setDetails] = useState(readDetails);
  useEffect(() => {
    refreshDetails();
    const id = setInterval(() => setDetails(readDetails()), 1000);
    return () => clearInterval(id);
  }, []);
  return details;
}

/** Label and value rows. */
function Rows({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 items-baseline">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <Typography color="secondary">{label}</Typography>
          <div className="min-w-0 break-words">{value}</div>
        </div>
      ))}
    </div>
  );
}

/** A coloured state word: good, bad or waiting. */
function State({
  text,
  tone,
}: {
  text: string;
  tone: 'good' | 'bad' | 'wait';
}) {
  return (
    <span
      className={classNames('text-standard', {
        'text-status-success': tone === 'good',
        'text-status-critical': tone === 'bad',
        'text-status-warning': tone === 'wait',
      })}
    >
      {text}
    </span>
  );
}

function AppCard({ details }: { details: SlimeQuestDetails }) {
  const { l10n } = useLocalization();
  const status = useSlimeQuestStatus();
  const { vector } = details;
  // Vector is usable when its app is there and its Magisk module is on.
  const vectorState: [string, 'good' | 'bad' | 'wait'] =
    vector.appVersion === null
      ? ['slimequest-info-vector-no_app', 'wait']
      : vector.module === 'on'
        ? ['slimequest-info-vector-on', 'good']
        : vector.module === 'unknown'
          ? ['slimequest-info-vector-unknown', 'wait']
          : ['slimequest-info-vector-module_off', 'bad'];
  return (
    <Card
      icon={
        <div className="text-background-10">
          <SlimeQuestIcon size={24} className="" />
        </div>
      }
      title={l10n.getString('slimequest-info-app')}
    >
      <Rows
        rows={[
          [
            l10n.getString('slimequest-info-app-version'),
            <Typography>{formatSlimeQuestVersion(details.app.version)}</Typography>,
          ],
          [
            l10n.getString('slimequest-info-root'),
            <RootStatus root={status.root} />,
          ],
          [
            l10n.getString('slimequest-info-vector'),
            <State
              tone={vectorState[1]}
              text={l10n.getString(vectorState[0])}
            />,
          ],
        ]}
      />
    </Card>
  );
}

function ModuleCard({ details }: { details: SlimeQuestDetails }) {
  const { l10n } = useLocalization();
  const status = useSlimeQuestStatus();
  const { state } = status.magisk;
  const canReinstall =
    status.root === 'yes' &&
    state !== 'installing' &&
    state !== 'disabled' &&
    state !== 'reboot';
  // The module is there (on, off in Magisk or waiting for a restart): it can be deleted, after a warning.
  const canDelete =
    status.root === 'yes' &&
    (state === 'installed' || state === 'disabled' || state === 'reboot');
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <Card icon={<SquaresIcon />} title={l10n.getString('slimequest-info-module')}>
      <Typography color="secondary">
        {l10n.getString('slimequest-info-module-description')}
      </Typography>
      <Rows
        rows={[
          [
            l10n.getString('slimequest-info-module-state'),
            <MagiskStatus magisk={status.magisk} root={status.root} />,
          ],
          [
            l10n.getString('slimequest-info-module-version'),
            details.magisk.installedVersion ? (
              <Typography>{details.magisk.installedVersion}</Typography>
            ) : (
              <Typography color="secondary">—</Typography>
            ),
          ],
        ]}
      />
      {/* The delete warning takes the place of the buttons, so the page still fits the window */}
      {canDelete && confirmDelete ? (
        <div className="flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <WarningBox>
              {l10n.getString('slimequest-info-module-delete-warning')}
            </WarningBox>
          </div>
          <Button
            variant="primary"
            onClick={() => {
              setConfirmDelete(false);
              uninstallMagiskModule();
            }}
          >
            {l10n.getString('slimequest-info-module-delete')}
          </Button>
          <Button variant="tertiary" onClick={() => setConfirmDelete(false)}>
            {l10n.getString('slimequest-info-module-delete-cancel')}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          {canReinstall && (
            <Button variant="tertiary" onClick={installMagiskModule}>
              {l10n.getString('slimequest-info-module-reinstall')}
            </Button>
          )}
          {canDelete && (
            <Button variant="tertiary" onClick={() => setConfirmDelete(true)}>
              {l10n.getString('slimequest-info-module-delete')}
            </Button>
          )}
          {status.magisk.app && (
            <Button variant="tertiary" onClick={openMagiskApp}>
              {l10n.getString('slimequest-magisk-open')}
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}

function SystemCard({ details }: { details: SlimeQuestDetails }) {
  const { l10n } = useLocalization();
  const { headset, controllers } = details.system;
  const controllerName = (model: number) =>
    controllerModelName(model) ??
    // As text: Fluent would print a number with a thousands separator ("7,001").
    l10n.getString('slimequest-info-controller-model', { model: String(model) });
  return (
    <Card icon={<HeadsetIcon width={20} />} title={l10n.getString('slimequest-info-system')}>
      <Rows
        rows={[
          [
            l10n.getString('slimequest-info-headset'),
            <Typography>
              {l10n.getString('slimequest-info-headset-value', {
                model: headset.model,
                codename: headset.codename,
              })}
            </Typography>,
          ],
          ...(controllers.length > 0
            ? controllers.map(
                (c): [string, ReactNode] => [
                  l10n.getString(`slimequest-info-controller-${c.hand}`),
                  <Typography>{controllerName(c.model)}</Typography>,
                ]
              )
            : [
                [
                  l10n.getString('slimequest-info-controllers'),
                  <Typography color="secondary">
                    {l10n.getString('slimequest-info-controllers-none')}
                  </Typography>,
                ] as [string, ReactNode],
              ]),
        ]}
      />
    </Card>
  );
}

export function InformationPage() {
  const { l10n } = useLocalization();
  const details = useDetails();
  return (
    <SubPage
      wide
      title={l10n.getString('slimequest-info')}
      description={l10n.getString('slimequest-info-description')}
    >
      <div className="grid grid-cols-2 nmd:grid-cols-1 gap-4 items-start">
        <div className="flex flex-col gap-4 min-w-0">
          <AppCard details={details} />
          <ModuleCard details={details} />
        </div>
        <SystemCard details={details} />
      </div>
    </SubPage>
  );
}
