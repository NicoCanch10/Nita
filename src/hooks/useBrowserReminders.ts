import { useEffect } from 'react';
import { FixedExpense } from '../types/budget';
import { DueDateAlertSettings } from '../utils/notifications';
import {
  dispatchDueExpenseBrowserNotifications,
  getBrowserNotificationPermission,
  loadBrowserNotificationsEnabled,
} from '../utils/browserNotifications';

export const BROWSER_NOTIFICATIONS_CHANGED_EVENT = 'nita:browser-notifications-changed';
const REMINDER_CHECK_INTERVAL_MS = 30 * 60 * 1000;

interface UseBrowserRemindersParams {
  expenses: FixedExpense[];
  nextMonthExpenses?: FixedExpense[] | null;
  alertSettings: DueDateAlertSettings;
  language: string;
  year: number;
  month: number;
  nextMonthYear?: number;
  nextMonth?: number;
  currentDay?: number | null;
  userId?: string | null;
  isGuestMode?: boolean;
}

/**
 * Triggers deduplicated local browser notifications for pending fixed-expense
 * due dates while the app is open, resumed, or running in the background.
 * Only notifies when the user explicitly opts in and grants browser permission.
 */
export function useBrowserReminders({
  expenses,
  nextMonthExpenses,
  alertSettings,
  language,
  year,
  month,
  nextMonthYear,
  nextMonth,
  currentDay,
  userId,
  isGuestMode,
}: UseBrowserRemindersParams): void {
  useEffect(() => {
    const runCheck = () => {
      if (!alertSettings.enabled) return;
      if (!loadBrowserNotificationsEnabled(userId, isGuestMode)) return;
      if (getBrowserNotificationPermission() !== 'granted') return;

      void dispatchDueExpenseBrowserNotifications({
        expenses,
        nextMonthExpenses,
        alertSettings,
        language,
        year,
        month,
        nextMonthYear,
        nextMonth,
        referenceDay: currentDay,
        userId,
        isGuest: isGuestMode,
      });
    };

    runCheck();

    const handleVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      runCheck();
    };

    const handleSettingsToggle = () => {
      runCheck();
    };

    const intervalId = window.setInterval(runCheck, REMINDER_CHECK_INTERVAL_MS);
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener(BROWSER_NOTIFICATIONS_CHANGED_EVENT, handleSettingsToggle);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener(BROWSER_NOTIFICATIONS_CHANGED_EVENT, handleSettingsToggle);
    };
  }, [
    expenses,
    nextMonthExpenses,
    alertSettings,
    language,
    year,
    month,
    nextMonthYear,
    nextMonth,
    currentDay,
    userId,
    isGuestMode,
  ]);
}
