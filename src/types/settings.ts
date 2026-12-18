export type SyncIntervalMin = 5 | 10 | 15 | 30;
export type ReminderLeadMin = 0 | 10 | 15 | 30 | 60;
export type TimeFormat = '24h' | '12h';
export type SortBy = 'due' | 'priority' | 'updated';

export interface AppSettings {
  teamId: string | null;
  defaultListId: string | null;
  rememberLastList: boolean;
  lastUsedListId: string | null;
  syncIntervalMin: SyncIntervalMin;
  timeFormat: TimeFormat;
  timeTrackingEnabled: boolean;
  defaultBillable: boolean;
  dailyDigestEnabled: boolean;
  /** Hora local "HH:mm" del resumen diario. */
  dailyDigestTime: string;
  newTaskAlerts: boolean;
  reminderLeadMin: ReminderLeadMin;
  dueNowAlerts: boolean;
  /** Accelerator de Electron, ej. "Control+Shift+Space". */
  globalShortcut: string;
  launchAtStartup: boolean;
  alwaysCompact: boolean;
  sortBy: SortBy;
  onboardingComplete: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  teamId: null,
  defaultListId: null,
  rememberLastList: false,
  lastUsedListId: null,
  syncIntervalMin: 10,
  timeFormat: '24h',
  timeTrackingEnabled: true,
  defaultBillable: false,
  dailyDigestEnabled: true,
  dailyDigestTime: '09:00',
  newTaskAlerts: true,
  reminderLeadMin: 15,
  dueNowAlerts: true,
  globalShortcut: 'Control+Shift+Space',
  launchAtStartup: false,
  alwaysCompact: false,
  sortBy: 'due',
  onboardingComplete: false,
};
