// A thin bar over the app while a lost connection to the server is being retried quietly
// (RECONNECT_GRACE_MS in hooks/websocket-api.ts). On a busy headset the server can stop answering for a
// few seconds without crashing, so the app stays on screen instead of the "connection lost" page.
import { useLocalization } from '@fluent/react';
import { Typography } from '@/components/commons/Typography';

export function ReconnectingBar() {
  const { l10n } = useLocalization();
  return (
    <div
      role="status"
      className="fixed top-2 left-1/2 -translate-x-1/2 z-50 pointer-events-none px-4 py-2 rounded-lg bg-status-warning text-background-90 shadow-lg"
    >
      <Typography color="text-background-90" bold>
        {l10n.getString('slimequest-reconnecting')}
      </Typography>
    </div>
  );
}
