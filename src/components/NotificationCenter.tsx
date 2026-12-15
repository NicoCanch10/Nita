import React, { useState, useEffect, useRef } from 'react';
import { FixedExpense, CurrencyCode, CategoryInfo } from '../types/budget';
import { 
  getExpenseNotifications, 
  requestNotificationPermission, 
  checkAndNotifyBrowser,
  sendBrowserNotification,
  DueDateAlertSettings,
  DEFAULT_ALERT_SETTINGS,
  getAlertSettingsDescription,
  isPushPromptDismissed,
  dismissPushPrompt
} from '../utils/notifications';
import { formatCurrency, getCategoryInfo } from '../utils/currency';
import { getTranslations } from '../utils/languages';
import { 
  Bell, 
  AlertTriangle, 
  Clock, 
  CheckCircle, 
  X, 
  Check, 
  Calendar,
  Sparkles
} from 'lucide-react';

interface NotificationCenterProps {
  expenses: FixedExpense[];
  categories: CategoryInfo[];
  currency: CurrencyCode;
  currentDay: number | null;
  onTogglePaid: (expenseId: string, monthKey?: string) => void;
  alertSettings?: DueDateAlertSettings;
  language?: string;
  year?: number;
  month?: number;
  nextMonthExpenses?: FixedExpense[];
  nextMonthYear?: number;
  nextMonth?: number;
  userId?: string | null;
  isGuestMode?: boolean;
  initialOpen?: boolean;
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  expenses,
  categories,
  currency,
  currentDay,
  onTogglePaid,
  alertSettings = DEFAULT_ALERT_SETTINGS,
  language = 'es',
  year,
  month,
  nextMonthExpenses,
  nextMonthYear,
  nextMonth,
  userId,
  isGuestMode,
  initialOpen = false,
}) => {
  const t = getTranslations(language);
  const [isOpen, setIsOpen] = useState(initialOpen);
  const [permission, setPermission] = useState<string>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'default'
  );
  const [isPushPromptDismissedState, setIsPushPromptDismissedState] = useState<boolean>(() =>
    isPushPromptDismissed(userId, isGuestMode)
  );
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setIsPushPromptDismissedState(isPushPromptDismissed(userId, isGuestMode));
  }, [userId, isGuestMode]);

  const notifications = getExpenseNotifications(
    expenses,
    currentDay,
    alertSettings,
    language,
    year,
    month,
    undefined,
    nextMonthExpenses,
    nextMonthYear,
    nextMonth
  );
  const criticalCount = notifications.filter(n => n.type === 'today' || n.type === 'in_3_days' || n.type === 'upcoming').length;
  const totalAlerts = notifications.length;

  // Check and trigger native notifications on load if permission is granted
  useEffect(() => {
    if (permission === 'granted' && notifications.length > 0) {
      checkAndNotifyBrowser(notifications, alertSettings, language, userId, isGuestMode);
    }
  }, [permission, notifications, alertSettings, language, userId, isGuestMode]);

  // Close on outside click or Escape
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleRequestPermission = async () => {
    const res = await requestNotificationPermission();
    setPermission(res);
    if (res === 'granted') {
      sendBrowserNotification(
        '🔔 ' + t.notificationsTitle + ' - NITA',
        t.alertScheduleNote.replace('{days}', String(alertSettings.daysInAdvance))
      );
      checkAndNotifyBrowser(notifications, alertSettings, language, userId, isGuestMode);
    }
  };

  const handleDismissPushPrompt = () => {
    dismissPushPrompt(userId, isGuestMode);
    setIsPushPromptDismissedState(true);
  };

  return (
    <div className="relative" ref={menuRef}>
      {/* Bell Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`relative p-2 rounded-xl transition-all cursor-pointer ${
          criticalCount > 0 
            ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 hover:bg-rose-100 ring-1 ring-rose-200 dark:ring-rose-900' 
            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
        title={totalAlerts > 0 ? `${totalAlerts} ${t.upcomingCountTitle}` : t.noUpcomingDues}
        aria-label={t.notificationsTitle}
      >
        <Bell className={`w-4 h-4 ${criticalCount > 0 ? 'animate-bounce' : ''}`} />
        
        {totalAlerts > 0 && (
          <span className={`absolute -top-1 -right-1 text-2xs font-extrabold text-white rounded-full w-4 h-4 flex items-center justify-center ${
            criticalCount > 0 ? 'bg-rose-600 shadow-xs' : 'bg-blue-600'
          }`}>
            {totalAlerts}
          </span>
        )}
      </button>

      {/* Dropdown Panel - Centered on mobile device screen */}
      {isOpen && (
        <div
          role="dialog"
          aria-label={t.notificationsTitle}
          className="fixed inset-x-3 top-16 mx-auto max-w-sm sm:max-w-none sm:w-96 sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:mt-2 sm:mx-0 bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150 transition-colors"
        >
          
          {/* Header */}
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 rounded-xl">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-black text-slate-900 dark:text-white">
                  {t.notificationsTitle}
                </h4>
                <p className="text-2xs text-slate-500 dark:text-slate-400">
                  {getAlertSettingsDescription(alertSettings, language)}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              title={t.closeModal}
              aria-label={t.closeModal}
              className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Browser / Device Push Permission Banner */}
          {permission !== 'granted' && !isPushPromptDismissedState && (
            <div className="relative p-3 pr-9 bg-indigo-50/80 dark:bg-indigo-950/60 border-b border-indigo-100 dark:border-indigo-900 text-xs text-indigo-900 dark:text-indigo-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span className="text-2xs font-semibold leading-tight">
                  {t.enableNotificationsPrompt}
                </span>
              </div>
              <button
                type="button"
                onClick={handleRequestPermission}
                className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-2xs font-extrabold rounded-lg transition-colors cursor-pointer shrink-0 shadow-2xs"
              >
                {t.enableNotificationsBtn}
              </button>
              <button
                type="button"
                onClick={handleDismissPushPrompt}
                title={t.dismissAlert}
                aria-label={t.dismissAlert}
                data-testid="dismiss-push-prompt-btn"
                className="absolute top-1.5 right-1.5 p-1 text-indigo-400 hover:text-indigo-700 dark:text-indigo-300/70 dark:hover:text-indigo-100 hover:bg-indigo-100/70 dark:hover:bg-indigo-900/50 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Notifications List */}
          <div className="max-h-80 lg:max-h-64 pc:max-h-80 overflow-y-auto no-scrollbar divide-y divide-slate-100 dark:divide-slate-800">
            {notifications.length === 0 ? (
              <div className="py-8 text-center px-4">
                <CheckCircle className="w-7 h-7 text-emerald-500 mx-auto mb-1.5" />
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">{t.noUpcomingDues}</p>
              </div>
            ) : (
              notifications.map((item) => {
                const cat = getCategoryInfo(item.category, categories, language);
                const isToday = item.type === 'today';

                return (
                  <div
                    key={`${item.expenseId}-${item.type}`}
                    data-testid="notification-center-item"
                    className={`p-3.5 flex flex-col gap-2 transition-colors ${
                      isToday
                        ? 'bg-rose-50/50 dark:bg-rose-950/20'
                        : item.type === 'in_3_days'
                        ? 'bg-amber-50/40 dark:bg-amber-950/20'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    {/* Top Row: Due badge (top-left) + Mark as paid button (top-right) */}
                    <div className="flex items-center justify-between gap-2 w-full">
                      {isToday ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-extrabold bg-rose-600 text-white animate-pulse">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>{item.message}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-bold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                          <Calendar className="w-3 h-3 shrink-0" />
                          <span>{item.message}</span>
                        </span>
                      )}

                      {/* Quick Pay Action */}
                      <button
                        type="button"
                        onClick={() => onTogglePaid(item.expenseId, item.monthKey)}
                        className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-2xs font-bold rounded-xl transition-colors cursor-pointer shrink-0 shadow-2xs"
                        title={t.markPaid}
                      >
                        <Check className="w-3 h-3" />
                        <span>{t.markPaidBtn}</span>
                      </button>
                    </div>

                    {/* Bottom Row: Name -> Category -> Amount -> Due Day */}
                    <div className="w-full flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm leading-snug">
                      <span className="font-bold text-slate-900 dark:text-white min-w-0 break-words">
                        {item.name}
                      </span>

                      <span
                        className="px-1.5 py-0.5 rounded text-[10px] leading-tight font-bold shrink-0"
                        style={{
                          backgroundColor: `${cat.color}15`,
                          color: cat.color,
                        }}
                      >
                        {cat.label}
                      </span>

                      <span className="font-black text-slate-800 dark:text-slate-200 tabular-nums whitespace-nowrap shrink-0">
                        {formatCurrency(item.amount, currency)}
                      </span>

                      <span className="min-w-0 text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                        {t.dueDayShort}: {item.dueDate}
                        {item.isNextMonth && item.monthName ? ` (${item.monthName})` : ''}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

        </div>
      )}
    </div>
  );
};
