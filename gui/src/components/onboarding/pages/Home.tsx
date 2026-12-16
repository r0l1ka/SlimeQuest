import { useLocalization } from '@fluent/react';
import { useOnboarding } from '@/hooks/onboarding';
import { Button } from '@/components/commons/Button';
import { LangSelector } from '@/components/commons/LangSelector';
import { Typography } from '@/components/commons/Typography';
import { useNavigate } from 'react-router-dom';
// SlimeQuest: the setup is one wizard, SlimeVR's with SlimeQuest's steps built in. Its first page
// welcomes to SlimeQuest and checks what it needs: root and the SlimeQuest Magisk module (which the app
// installs by itself once it has root). The language choice stays in the corner like in SlimeVR.
import { SlimeQuestIcon } from '@/components/slimequest/SlimeQuestIcon';
import {
  RootStatus,
  useSlimeQuestStatus,
} from '@/components/slimequest/common';
import {
  magiskReady,
  MagiskStatus,
} from '@/components/slimequest/MagiskModule';

export function HomePage() {
  const nav = useNavigate();
  const { l10n } = useLocalization();
  const { applyProgress, onboardingStarted } = useOnboarding();
  const status = useSlimeQuestStatus();

  applyProgress(0.1);

  const ready = status.root !== 'no' && magiskReady(status.magisk.state);

  const start = () => {
    onboardingStarted();
    nav('/onboarding/quiz/slime-set');
  };

  return (
    <>
      <div className="flex relative flex-col gap-5 h-full items-center w-full justify-center px-4 overflow-clip">
        <div className="flex flex-col gap-4 items-center z-10 mb-20 max-w-xl text-center">
          <div className="w-24 h-24 rounded-full bg-accent-background-40 flex items-center justify-center text-background-10">
            <SlimeQuestIcon size={68} className="" />
          </div>
          <Typography variant="main-title">
            {l10n.getString('slimequest-setup-welcome')}
          </Typography>
          <Typography whitespace="whitespace-pre-wrap" textAlign="text-center">
            {l10n.getString('slimequest-setup-welcome-description')}
          </Typography>
          <div className="flex flex-col items-center gap-1">
            <RootStatus root={status.root} className="font-bold" />
            <MagiskStatus
              magisk={status.magisk}
              root={status.root}
              className="font-bold"
            />
          </div>
          <Button variant="primary" onClick={start} disabled={!ready}>
            {l10n.getString('onboarding-home-start')}
          </Button>
        </div>
        <div className="absolute right-4 bottom-4 z-50">
          <LangSelector />
        </div>
        <div
          className="absolute bg-accent-background-50 w-full rounded-full"
          style={{
            bottom: 'calc(-300vw / 1.04)',
            height: '300vw',
            width: '300vw',
          }}
        />
        <img
          className="absolute"
          src="/images/slime-girl.webp"
          style={{
            width: '35%',
            maxWidth: 800,
            bottom: '1%',
            left: '9%',
          }}
        />
        <img
          className="absolute"
          src="/images/slimes.webp"
          style={{
            width: '35%',
            maxWidth: 800,
            bottom: '1%',
            right: '9%',
          }}
        />
      </div>
    </>
  );
}
