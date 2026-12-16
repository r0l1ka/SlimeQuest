// SlimeQuest steps at the end of the (single) setup wizard, after body proportions:
// /onboarding/streaming -> /onboarding/system-menu -> /onboarding/finish.
// They replace SlimeVR's "what are you using your trackers for" questions, which do not fit the headset.
import { useLocalization } from '@fluent/react';
import { ReactNode, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useOnboarding } from '@/hooks/onboarding';
import { SlimeQuestIcon } from './SlimeQuestIcon';
import { Typography } from '@/components/commons/Typography';
import { Button } from '@/components/commons/Button';
import { CheckBox } from '@/components/commons/Checkbox';
import { QuizButton } from '@/components/onboarding/pages/quiz/SlimeSetQuestion';
import { useSlimeQuestOptions } from './options';

/** SteamVR streaming apps. Only Virtual Desktop has a SlimeQuest module so far. */
const STREAMING_APPS = ['vd', 'steamlink', 'horizonlink', 'alvr', 'none'] as const;
type StreamingApp = (typeof STREAMING_APPS)[number];

function StepFrame({
  title,
  children,
  back,
  next,
}: {
  title: string;
  children: ReactNode;
  back: string;
  next: ReactNode;
}) {
  const { l10n } = useLocalization();
  return (
    <div className="flex w-full h-full justify-center items-center overflow-y-auto">
      <div className="flex flex-col gap-6 max-w-2xl w-full p-4">
        <Typography variant="main-title">{title}</Typography>
        {children}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="secondary" to={back}>
            {l10n.getString('slimequest-setup-back')}
          </Button>
          {next}
        </div>
      </div>
    </div>
  );
}

/** /onboarding/streaming */
export function StreamingStep() {
  const { l10n } = useLocalization();
  const nav = useNavigate();
  const { applyProgress } = useOnboarding();
  applyProgress(0.85);
  const [app, setApp] = useState<StreamingApp | null>(null);

  return (
    <StepFrame
      title={l10n.getString('slimequest-setup-streaming')}
      back="/onboarding/body-proportions/scaled"
      next={
        <Button variant="primary" disabled={app === null} onClick={() => nav('/onboarding/system-menu')}>
          {l10n.getString('slimequest-setup-next')}
        </Button>
      }
    >
      <div className="grid grid-cols-2 mobile:grid-cols-1 gap-4">
        {STREAMING_APPS.map((a) => (
          <QuizButton
            key={a}
            active={app === a}
            icon={null}
            name={`slimequest-setup-streaming-${a}`}
            onClick={() => setApp(a)}
          />
        ))}
      </div>
      {app === 'vd' && (
        <div className="flex flex-col gap-4 bg-background-60 rounded-lg p-4">
          <Typography>{l10n.getString('slimequest-setup-vd-install')}</Typography>
          <Typography>{l10n.getString('slimequest-setup-vd-settings')}</Typography>
        </div>
      )}
      {app !== null && app !== 'vd' && app !== 'none' && (
        <Typography color="secondary">
          {l10n.getString('slimequest-setup-streaming-unsupported', {
            app: l10n.getString(`slimequest-setup-streaming-${app}`),
          })}
        </Typography>
      )}
      {app === 'none' && (
        <Typography color="secondary">{l10n.getString('slimequest-setup-vd-later')}</Typography>
      )}
    </StepFrame>
  );
}

/** /onboarding/system-menu */
export function SystemMenuStep() {
  const { l10n } = useLocalization();
  const nav = useNavigate();
  const { applyProgress } = useOnboarding();
  applyProgress(0.92);
  const { control } = useSlimeQuestOptions();

  return (
    <StepFrame
      title={l10n.getString('slimequest-system_menu')}
      back="/onboarding/streaming"
      next={
        <Button variant="primary" onClick={() => nav('/onboarding/finish')}>
          {l10n.getString('slimequest-setup-next')}
        </Button>
      }
    >
      <Typography>{l10n.getString('slimequest-system_menu-description')}</Typography>
      <div className="flex flex-col gap-3">
        <CheckBox
          variant="toggle"
          outlined
          control={control}
          name="showInSystemMenu"
          label={l10n.getString('slimequest-show_in_system_menu')}
        />
      </div>
      <Typography color="secondary">{l10n.getString('slimequest-setup-system_menu-vector')}</Typography>
    </StepFrame>
  );
}

/** /onboarding/finish: ends the whole setup (SlimeVR's and SlimeQuest's). */
export function FinishStep() {
  const { l10n } = useLocalization();
  const nav = useNavigate();
  const { applyProgress, onboardingEnded } = useOnboarding();
  applyProgress(1);

  return (
    <div className="flex w-full h-full justify-center items-center overflow-y-auto">
      {/* Scaled up like the first page of the SlimeVR setup */}
      <div className="flex flex-col items-center gap-6 max-w-2xl w-full p-6 text-center scale-125">
        <div className="w-28 h-28 rounded-full bg-accent-background-40 flex items-center justify-center text-background-10">
          <SlimeQuestIcon size={80} className="" />
        </div>
        <Typography variant="main-title">{l10n.getString('slimequest-setup-done')}</Typography>
        <Typography variant="section-title" textAlign="text-center">
          {l10n.getString('slimequest-setup-done-description')}
        </Typography>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Button variant="secondary" to="/onboarding/system-menu">
            {l10n.getString('slimequest-setup-back')}
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              onboardingEnded();
              nav('/slimequest');
            }}
          >
            {l10n.getString('slimequest-setup-finish')}
          </Button>
        </div>
      </div>
    </div>
  );
}
