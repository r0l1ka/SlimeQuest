// The SlimeQuest Magisk module, which SlimeQuest needs. Once the app has root it installs the module by
// itself (Android side: root/MagiskModule.kt), so the GUI only shows the state, like the root state, with
// "Try again" when installing failed and "Open Magisk" when the user turned the module off there.
import { useLocalization } from '@fluent/react';
import classNames from 'classnames';
import {
  installMagiskModule,
  MagiskState,
  openMagiskApp,
  RootState,
  SlimeQuestStatus,
} from './bridge';

/** Whether the module lets SlimeQuest go on (installed, or installed and waiting for a restart). */
export const magiskReady = (state: MagiskState) =>
  state === 'installed' || state === 'reboot';

function Action({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <>
      <span className="text-background-40" aria-hidden="true">
        |
      </span>
      <button
        type="button"
        className="text-accent-background-10 hover:underline"
        onClick={onClick}
      >
        {label}
      </button>
    </>
  );
}

/** One line with the module state, next to the root state. */
export function MagiskStatus({
  magisk,
  root,
  className,
}: {
  magisk: SlimeQuestStatus['magisk'];
  root: RootState;
  className?: string;
}) {
  const { l10n } = useLocalization();
  const { state, app } = magisk;
  // Without root the module folders can't be read.
  const key = state === 'unknown' && root !== 'yes' ? 'no_root' : state;
  return (
    <span
      className={classNames(
        'inline-flex items-center gap-2 text-standard',
        className
      )}
    >
      <span
        className={classNames({
          'text-status-success': state === 'installed',
          'text-status-warning': state === 'reboot',
          'text-status-critical':
            state === 'missing' || state === 'failed' || state === 'disabled',
          'text-background-20': state === 'unknown' || state === 'installing',
        })}
      >
        {l10n.getString(`slimequest-magisk-${key}`)}
      </span>
      {root === 'yes' && (state === 'missing' || state === 'failed') && (
        <Action
          label={l10n.getString(
            state === 'failed'
              ? 'slimequest-magisk-retry'
              : 'slimequest-magisk-install'
          )}
          onClick={installMagiskModule}
        />
      )}
      {state === 'disabled' && app && (
        <Action
          label={l10n.getString('slimequest-magisk-open')}
          onClick={openMagiskApp}
        />
      )}
    </span>
  );
}
