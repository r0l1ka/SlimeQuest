// Shared pieces of the SlimeQuest pages: status polling, cards and the sub-page frame.
// Tracker battery is not shown here: it lives in the SlimeVR pages and the Quest system menu.
import { useLocalization } from '@fluent/react';
import classNames from 'classnames';
import { ReactNode, useEffect, useState } from 'react';
import { Typography } from '@/components/commons/Typography';
import { Button } from '@/components/commons/Button';
import { ArrowDownIcon } from '@/components/commons/icon/ArrowIcons';
import { readStatus, requestRoot, RootState, SlimeQuestStatus } from './bridge';

/** Polls the Android side once a second (demo values in a browser). */
export function useSlimeQuestStatus(): SlimeQuestStatus {
  const [status, setStatus] = useState(readStatus);
  useEffect(() => {
    const id = setInterval(() => setStatus(readStatus()), 1000);
    return () => clearInterval(id);
  }, []);
  return status;
}

/** Root status; when there is no root, "| Ask for root" asks again right away. */
export function RootStatus({
  root,
  className,
}: {
  root: RootState;
  className?: string;
}) {
  const { l10n } = useLocalization();
  return (
    <span
      className={classNames(
        'inline-flex items-center gap-2 text-standard',
        className
      )}
    >
      <span
        className={classNames({
          'text-status-success': root === 'yes',
          'text-status-critical': root === 'no',
          'text-background-20': root === 'unknown',
        })}
      >
        {l10n.getString(`slimequest-root-${root}`)}
      </span>
      {root === 'no' && (
        <>
          <span className="text-background-40" aria-hidden="true">
            |
          </span>
          <button
            type="button"
            className="text-accent-background-10 hover:underline"
            onClick={requestRoot}
          >
            {l10n.getString('slimequest-root-ask')}
          </button>
        </>
      )}
    </span>
  );
}

/** A dashboard card. */
export function Card({
  title,
  description,
  icon,
  action,
  children,
  className,
  background = 'bg-background-60',
}: {
  title?: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
  /** Card colour; the advanced settings use the darker one of SlimeVR's settings panes. */
  background?: string;
}) {
  return (
    <section
      className={classNames(
        background,
        'rounded-lg p-4 flex flex-col gap-3 min-w-0',
        className
      )}
    >
      {(title || action) && (
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {icon && (
              <div className="w-9 h-9 shrink-0 rounded-full bg-accent-background-40 flex items-center justify-center fill-background-10 text-background-10">
                {icon}
              </div>
            )}
            <div className="flex flex-col min-w-0">
              {title && (
                <Typography variant="section-title">{title}</Typography>
              )}
              {description && (
                <Typography color="secondary">{description}</Typography>
              )}
            </div>
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** A card that leads to another page. */
export function LinkCard({
  title,
  description,
  icon,
  disabled = false,
  onClick,
}: {
  title: string;
  description: string;
  icon: ReactNode;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={classNames(
        'bg-background-60 rounded-lg p-4 flex items-center gap-3 text-left w-full',
        disabled ? 'opacity-50 cursor-not-allowed' : 'hover:bg-background-50'
      )}
    >
      <div className="w-9 h-9 shrink-0 rounded-full bg-accent-background-40 flex items-center justify-center fill-background-10 text-background-10">
        {icon}
      </div>
      <div className="flex flex-col flex-grow min-w-0">
        <Typography variant="section-title">{title}</Typography>
        <Typography color="secondary">{description}</Typography>
      </div>
      <div className="-rotate-90 fill-background-10" aria-hidden="true">
        <ArrowDownIcon size={20} />
      </div>
    </button>
  );
}

/** Frame of a SlimeQuest sub-page (module or hotspot settings): back button, title and content. */
export function SubPage({
  title,
  description,
  wide = false,
  backTo = '/slimequest',
  actions,
  children,
}: {
  title: string;
  description?: string;
  /** For pages with two columns: use the whole width of the window. */
  wide?: boolean;
  /** Where Back leads: the page this one was opened from. */
  backTo?: string;
  /** Buttons next to Back, for example Save & Apply. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { l10n } = useLocalization();
  return (
    <div
      className={classNames(
        'flex flex-col gap-4 p-4 w-full',
        wide ? 'max-w-6xl' : 'max-w-4xl'
      )}
    >
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" className="w-fit" to={backTo}>
            {l10n.getString('slimequest-back')}
          </Button>
          {actions}
        </div>
        <Typography variant="main-title">{title}</Typography>
        {description && (
          <Typography color="secondary">{description}</Typography>
        )}
      </div>
      {children}
    </div>
  );
}
