import {Bell, BellOff, BellRing, Check, Smartphone, X} from 'lucide-react';
import {GlassPanel} from '../glass';
import {androidJourneyBridge} from '../../services/journey/journeyEngine';
import type {JourneyActiveReminder, JourneyReminderSettings} from '../../types';

interface JourneyRemindersPanelProps {
  settings: JourneyReminderSettings;
  activeReminders: JourneyActiveReminder[];
  notificationPermission: NotificationPermission | 'unsupported';
  onUpdateSettings: (patch: Partial<JourneyReminderSettings>) => void;
  onRequestNotificationPermission: () => void;
  onDismissReminder: (key: string) => void;
}

const LEAD_OPTIONS = [10, 15, 20, 30, 45];

export function JourneyRemindersPanel({
  settings,
  activeReminders,
  notificationPermission,
  onUpdateSettings,
  onRequestNotificationPermission,
  onDismissReminder,
}: JourneyRemindersPanelProps) {
  const toggleRow = (
    key: keyof Pick<
      JourneyReminderSettings,
      'upcomingActivity' | 'departureTime' | 'plannedClosingTime' | 'mealBreaks' | 'scheduleDelays'
    >,
    label: string,
    hint: string,
  ) => {
    const checked = settings[key];
    return (
      <label className="flex items-start justify-between gap-3 py-2.5 border-b border-[var(--glass-border-subtle)] last:border-b-0 cursor-pointer">
        <span className="min-w-0">
          <span className="text-xs font-semibold text-[var(--text-primary)] block">{label}</span>
          <span className="text-[11px] text-[var(--text-muted)] block">{hint}</span>
        </span>
        <input
          type="checkbox"
          checked={checked}
          disabled={!settings.enabled}
          onChange={(e) => onUpdateSettings({[key]: e.target.checked})}
          className="mt-1 w-4 h-4 accent-[var(--primary)] cursor-pointer shrink-0"
        />
      </label>
    );
  };

  return (
    <GlassPanel variant="surface" goldBorder className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-[var(--accent-text)]">Foreground Alerts</p>
          <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            Journey Reminders
          </h3>
        </div>
        <button
          type="button"
          onClick={() => onUpdateSettings({enabled: !settings.enabled})}
          aria-pressed={settings.enabled}
          className={`min-h-[40px] px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            settings.enabled
              ? 'aevyra-gold-btn'
              : 'aevyra-glass-inner text-[var(--text-secondary)]'
          }`}
        >
          {settings.enabled ? (
            <>
              <Bell className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reminders On</span>
            </>
          ) : (
            <>
              <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Muted</span>
            </>
          )}
        </button>
      </div>

      {/* Live Foreground Reminders Queue */}
      {settings.enabled && activeReminders.length > 0 && (
        <div className="space-y-2" aria-live="polite">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
            Active Right Now ({activeReminders.length})
          </p>
          {activeReminders.map((rem) => (
            <div
              key={rem.key}
              className="rounded-2xl aevyra-glass-gold px-3.5 py-2.5 flex items-start justify-between gap-2 text-xs"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[var(--text-primary)]">{rem.title}</span>
                  <span className="text-[10px] font-mono-tabular text-[var(--accent-text)]">
                    {rem.basis === 'verified' ? 'Published Hours' : 'Planned Schedule'}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">{rem.message}</p>
              </div>
              <button
                type="button"
                onClick={() => onDismissReminder(rem.key)}
                aria-label={`Dismiss reminder ${rem.title}`}
                className="min-w-[36px] min-h-[36px] rounded-full aevyra-glass-inner flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Browser Notification Permission Control */}
      <div className="rounded-2xl aevyra-glass-inner p-3.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <div className="min-w-0 space-y-0.5">
          <p className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
            <BellRing className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>Browser Notifications</span>
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {notificationPermission === 'granted'
              ? 'Enabled for foreground tab reminders.'
              : notificationPermission === 'denied'
                ? 'Blocked in browser settings — in-app banners still work.'
                : notificationPermission === 'unsupported'
                  ? 'Not supported in this browser — using in-app banners.'
                  : 'Optional: request browser alerts while Aevyra is open.'}
          </p>
        </div>

        {notificationPermission === 'default' && (
          <button
            type="button"
            onClick={onRequestNotificationPermission}
            className="min-h-[40px] px-3.5 py-1.5 rounded-full aevyra-glass-inner border border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            Enable Browser Alerts
          </button>
        )}

        {notificationPermission === 'granted' && (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-text)] shrink-0">
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Allowed</span>
          </span>
        )}
      </div>

      {/* Individual Reminder Toggles */}
      <div className="rounded-2xl aevyra-glass-inner px-4 py-1">
        {toggleRow(
          'upcomingActivity',
          'Upcoming activity alerts',
          `Notify ${settings.upcomingLeadMinutes} min before planned arrival.`,
        )}

        {settings.enabled && settings.upcomingActivity && (
          <div className="py-2.5 border-b border-[var(--glass-border-subtle)] flex items-center justify-between gap-2 text-xs">
            <span className="text-[11px] text-[var(--text-secondary)]">Lead time before arrival</span>
            <select
              value={settings.upcomingLeadMinutes}
              onChange={(e) => onUpdateSettings({upcomingLeadMinutes: Number(e.target.value)})}
              aria-label="Upcoming activity reminder lead time"
              className="min-h-[36px] px-2.5 rounded-lg bg-[var(--glass-light)] border border-[var(--glass-border)] font-mono-tabular text-xs text-[var(--text-primary)] [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]"
            >
              {LEAD_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m} min
                </option>
              ))}
            </select>
          </div>
        )}

        {toggleRow(
          'departureTime',
          'Departure time reminders',
          'Alert when planned departure window approaches for an arrived stop.',
        )}
        {toggleRow(
          'plannedClosingTime',
          'Planned closing time alerts',
          'Triggers only when published opening hours exist for a stop.',
        )}
        {toggleRow(
          'mealBreaks',
          'Meal break reminders',
          'Prompts before planned breakfast, lunch, or dinner stops.',
        )}
        {toggleRow(
          'scheduleDelays',
          'Schedule delay notices',
          'Highlights activities with logged delays during this journey.',
        )}
      </div>

      {/* Browser vs Future Android Notification Transparency */}
      <p className="text-[11px] text-[var(--text-muted)] flex items-start gap-2">
        <Smartphone
          className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <span>
          {androidJourneyBridge.platformLabel}: Reminders run while this tab stays open. Background,
          screen-off, and geofence push alerts are reserved for the future Android app.
        </span>
      </p>
    </GlassPanel>
  );
}
