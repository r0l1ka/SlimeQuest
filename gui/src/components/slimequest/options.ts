// SlimeQuest options shared by the SlimeQuest tab, module settings and the setup wizard.
// Stored by the bridge (localStorage, plus the Android side when running in the SlimeQuest app).
import { useEffect } from 'react';
import { DefaultValues, Path, useForm } from 'react-hook-form';
import { loadOptions, saveOptions } from './bridge';

export interface SlimeQuestOptions {
  connectionMode: 'router' | 'hotspot';
  /** ESP8266 trackers only do WPA2, so WPA2 is the safe default. */
  hotspotSecurity: 'wpa2' | 'wpa2_wpa3' | 'open';
  hotspotHidden: boolean;
  hotspotMaxClients: number;
  /** 'auto' or a 2.4 GHz channel number, 1-13. */
  hotspotChannel: string;
  hotspotAutoStart: boolean;
  /** Minutes without connected trackers before the hotspot turns off; '0' = never. */
  hotspotAutoOffMinutes: string;
  /** Trackers in the Quest system menu (Navigator), through Vector. */
  showInSystemMenu: boolean;
  /** Tracker models shown in the system (Home, passthrough) where the trackers are, like controllers. */
  showTrackersInSystem: boolean;
  /** The SlimeVR skeleton shown in the system along with the trackers. */
  showSkeleton: boolean;
  /** Soft reflections on the trackers shown in the system (otherwise they are matte). */
  softReflections: boolean;
  /**
   * Home's own way in passthrough: hands, controllers and trackers are cut off outside its windows.
   * Off = SlimeQuest has them shown everywhere.
   */
  onlyOverWindows: boolean;
  keepAlive: boolean;
  batteryNotification: boolean;
}

export const DEFAULT_OPTIONS: SlimeQuestOptions = {
  connectionMode: 'router',
  hotspotSecurity: 'wpa2',
  hotspotHidden: false,
  hotspotMaxClients: 16,
  hotspotChannel: 'auto',
  hotspotAutoStart: true,
  // Android turns an idle hotspot off after 10 minutes by default; trackers need it to stay on.
  hotspotAutoOffMinutes: '0',
  showInSystemMenu: true,
  showTrackersInSystem: true,
  showSkeleton: false,
  softReflections: true,
  onlyOverWindows: false,
  keepAlive: true,
  batteryNotification: true,
};

export const readOptions = () => loadOptions(DEFAULT_OPTIONS);

const watchers = new Set<() => void>();

export function writeOptions(changes: Partial<SlimeQuestOptions>) {
  saveOptions({ ...readOptions(), ...changes });
  watchers.forEach((w) => w());
}

/** Calls [onChange] after every change of the options; returns how to stop. */
export function watchOptions(onChange: () => void) {
  watchers.add(onChange);
  return () => {
    watchers.delete(onChange);
  };
}

/**
 * A form over the SlimeQuest options. Every change is saved right away, merged into the stored options,
 * so several pages can each edit their own part.
 */
export function useSlimeQuestOptions() {
  const form = useForm<SlimeQuestOptions>({
    defaultValues: readOptions() as DefaultValues<SlimeQuestOptions>,
  });
  useEffect(() => {
    const sub = form.watch((values) =>
      writeOptions(values as Partial<SlimeQuestOptions>)
    );
    return () => sub.unsubscribe();
  }, [form.watch]);
  return form;
}

export type OptionName = Path<SlimeQuestOptions>;
