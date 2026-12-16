// SlimeQuest: open the SlimeQuest tab when the app starts on the default page. The first-launch setup is
// SlimeVR's own wizard (with SlimeQuest's steps built in), opened by AppLayout.
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

export function useSlimeQuestLanding() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const done = useRef(false);

  useEffect(() => {
    if (done.current) return;
    done.current = true;
    if (pathname === '/') navigate('/slimequest', { replace: true });
  }, []);
}
