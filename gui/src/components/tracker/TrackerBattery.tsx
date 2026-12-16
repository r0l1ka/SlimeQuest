import { memo } from 'react';
import { useConfig } from '@/hooks/config';
import { useLocaleConfig } from '@/i18n/config';
import { BatteryIcon } from '@/components/commons/icon/BatteryIcon';
import { Typography } from '@/components/commons/Typography';
import { Tooltip } from '@/components/commons/Tooltip';

// Making a formatter is slow, and there is a battery for every tracker.
const formatters = new Map<string, Intl.NumberFormat>();
function formatter(kind: 'percent' | 'voltage', locales: string[]) {
  const key = `${kind} ${locales}`;
  let found = formatters.get(key);
  if (!found) {
    found = new Intl.NumberFormat(
      locales,
      kind === 'percent'
        ? { style: 'percent' }
        : { maximumFractionDigits: 2, minimumFractionDigits: 2 }
    );
    formatters.set(key, found);
  }
  return found;
}

export const TrackerBattery = memo(function TrackerBattery({
  value,
  voltage,
  runtime,
  disabled,
  moreInfo = false,
  textColor = 'primary',
}: {
  /**
   * Normally [0, 1] value range
   * Values >1 indicate fully charged
   * Values <0 or >2 (Byte was cast to UByte, so -1 -> 255) also indicate 0%
   */
  value: number;
  voltage?: number | null;
  runtime?: bigint | null;
  disabled?: boolean;
  moreInfo?: boolean;
  textColor?: string;
}) {
  const { currentLocales } = useLocaleConfig();
  const { config } = useConfig();
  const percentFormatter = formatter('percent', currentLocales);
  const voltageFormatter = formatter('voltage', currentLocales);

  const charging = (voltage || 0) > 4.3;
  const debug = config?.debug || config?.devSettings.moreInfo;
  const showVoltage = moreInfo && voltage && debug;

  const pct = value > 2 ? 0 : Math.min(Math.max(value, 0), 1);

  return (
    <Tooltip
      disabled={charging || !runtime || debug}
      preferedDirection="left"
      content=<Typography>{percentFormatter.format(pct)}</Typography>
    >
      <div className="flex gap-2">
        <div className="flex flex-col justify-around">
          <BatteryIcon value={value} disabled={disabled} charging={charging} />
        </div>
        {((!charging || showVoltage) && (
          <div className="w-15">
            {!charging && runtime != null && runtime > 0 && (
              <Typography color={textColor}>
                {(runtime / BigInt(3600000000)).toString() +
                  'h ' +
                  (
                    (runtime % BigInt(3600000000)) /
                    BigInt(60000000)
                  ).toString() +
                  'min'}
              </Typography>
            )}
            {!charging && (!runtime || debug) && (
              <Typography color={textColor}>
                {percentFormatter.format(pct)}
              </Typography>
            )}
            {showVoltage && (
              <Typography color={textColor}>
                {voltageFormatter.format(voltage)}V
              </Typography>
            )}
          </div>
        )) || (
          <div className="flex flex-col justify-center w-15">
            <div className="w-5 h-1 bg-background-30 rounded-full" />
          </div>
        )}
      </div>
    </Tooltip>
  );
});
