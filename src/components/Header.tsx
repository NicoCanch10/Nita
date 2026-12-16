import React from 'react';
import { MONTH_NAMES_ES } from '../utils/calendar';
import { getTranslations } from '../utils/languages';
import { CurrencyCode, FixedExpense, CategoryInfo } from '../types/budget';
import { ThemeMode } from '../hooks/useTheme';
import { DueDateAlertSettings } from '../utils/notifications';
import { NotificationCenter } from './NotificationCenter';
import { SettingsMenu } from './SettingsMenu';
import { 
  ChevronLeft, 
  ChevronRight,
  Cloud,
  WifiOff
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface HeaderProps {
  month: number;
  year: number;
  currency: CurrencyCode;
  daysInMonth: number;
  extraDays: number;
  expenses: FixedExpense[];
  categories: CategoryInfo[];
  currentDay: number | null;
  theme: ThemeMode;
  onToggleTheme: (theme: ThemeMode) => void;
  onOpenOnboarding: () => void;
  onResetMonth?: () => void;
  updateAvailable?: boolean;
  onApplyUpdate?: () => void;
  onCheckForUpdate?: () => void;
  isCheckingUpdate?: boolean;
  isUpdating?: boolean;
  lastUpdateMessage?: string | null;
  onForceCleanReload?: () => void;
  onMonthChange: (month: number) => void;
  onYearChange: (year: number) => void;
  onMonthYearChange?: (month: number, year: number) => void;
  onCurrencyChange: (currency: CurrencyCode) => void;
  onTogglePaid: (expenseId: string, monthKey?: string) => void;
  alertSettings?: DueDateAlertSettings;
  onAlertSettingsChange?: (settings: DueDateAlertSettings) => void;
  language?: string;
  onLanguageChange?: (code: string) => void;
  syncStatus?: 'idle' | 'syncing' | 'synced' | 'error' | 'offline' | 'unauthenticated';
  pendingSyncCount?: number;
  unresolvedConflictCount?: number;
  nextMonthExpenses?: FixedExpense[];
  nextMonthYear?: number;
  nextMonth?: number;
  onManualSync?: () => Promise<void> | void;
  isSyncingManual?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  month,
  year,
  currency,
  expenses,
  categories,
  currentDay,
  theme,
  onToggleTheme,
  onOpenOnboarding,
  onResetMonth,
  updateAvailable,
  onApplyUpdate,
  onCheckForUpdate,
  isCheckingUpdate,
  isUpdating,
  lastUpdateMessage,
  onForceCleanReload,
  onMonthChange,
  onYearChange,
  onMonthYearChange,
  onCurrencyChange,
  onTogglePaid,
  alertSettings,
  onAlertSettingsChange,
  language,
  onLanguageChange,
  syncStatus = 'idle',
  pendingSyncCount = 0,
  unresolvedConflictCount = 0,
  nextMonthExpenses,
  nextMonthYear,
  nextMonth,
  onManualSync,
  isSyncingManual = false,
}) => {
  const { user, isGuestMode, exitGuestMode, isOnline, isOfflineSession } = useAuth();
  const showOfflineBanner = Boolean(
    !isGuestMode && user && (!isOnline || isOfflineSession || syncStatus === 'offline')
  );
  const t = getTranslations(language || 'es');
  const monthNames = t.months || MONTH_NAMES_ES;
  const rawDisplayName = user?.displayName?.trim() || '';
  const firstName = rawDisplayName ? rawDisplayName.split(/\s+/)[0] : '';
  const userName = firstName || user?.email?.split('@')[0]?.trim() || '';
  const headerGreeting = !isGuestMode && userName
    ? t.headerGreeting.replace('{name}', userName)
    : t.appTitle;

  const handlePrevMonth = () => {
    if (month === 0) {
      if (onMonthYearChange) {
        onMonthYearChange(11, year - 1);
      } else {
        onMonthChange(11);
        onYearChange(year - 1);
      }
    } else {
      onMonthChange(month - 1);
    }
  };

  const handleNextMonth = () => {
    if (month === 11) {
      if (onMonthYearChange) {
        onMonthYearChange(0, year + 1);
      } else {
        onMonthChange(0);
        onYearChange(year + 1);
      }
    } else {
      onMonthChange(month + 1);
    }
  };

  const minYear = Math.min(2024, year - 2);
  const maxYear = Math.max(2030, year + 2);
  const years = Array.from({ length: maxYear - minYear + 1 }, (_, idx) => minYear + idx);

  return (
    <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-colors">
      {/* Banner de Modo Local cuando el usuario no ha iniciado sesión en este dispositivo */}
      {isGuestMode && (
        <div className="bg-amber-500/10 dark:bg-amber-500/20 border-b border-amber-500/20 px-3 sm:px-6 lg:px-5 pc:px-8 py-2 lg:py-1.5 pc:py-2">
          <div className="max-w-7xl pc:max-w-[1400px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 text-xs text-center sm:text-left">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-500 text-white font-black text-3xs shrink-0">!</span>
              <span>
                <strong>{t.guestBannerTitle}</strong> {t.guestBannerDesc}
              </span>
            </div>
            <button
              type="button"
              onClick={exitGuestMode}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-extrabold text-xs shadow-xs cursor-pointer transition-all shrink-0"
            >
              <Cloud className="w-3.5 h-3.5 shrink-0" />
              <span>{t.guestBannerAction}</span>
            </button>
          </div>
        </div>
      )}

      {showOfflineBanner && (
        <div
          data-testid="offline-status-banner"
          className="bg-amber-500/10 dark:bg-amber-500/15 border-b border-amber-500/20 px-3 sm:px-6 lg:px-5 pc:px-8 py-2 lg:py-1.5 pc:py-2"
        >
          <div className="max-w-7xl pc:max-w-[1400px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-1.5 sm:gap-3">
            <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 text-xs text-center sm:text-left">
              <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                <strong>{t.offlineBannerTitle}</strong> {t.offlineBannerDesc}
              </span>
            </div>
            {pendingSyncCount > 0 && (
              <span className="text-2xs font-bold text-amber-800 dark:text-amber-200 bg-amber-500/15 dark:bg-amber-400/15 border border-amber-500/25 rounded-lg px-2.5 py-0.5 tabular-nums shrink-0">
                {t.offlineBannerPending.replace('{count}', String(pendingSyncCount))}
              </span>
            )}
          </div>
        </div>
      )}

      <div className="max-w-7xl pc:max-w-[1400px] mx-auto px-3 sm:px-6 lg:px-5 pc:px-8 py-2.5 sm:py-3 lg:py-2 pc:py-3">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1.5 sm:flex sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          
          {/* Brand & Wordmark */}
          <div className="contents sm:flex sm:items-center sm:gap-3 sm:min-w-0">
            <div className="row-span-2 w-[60px] h-[60px] sm:row-span-1 sm:w-11 sm:h-11 lg:w-10 lg:h-10 pc:w-11 pc:h-11 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white shadow-xs shrink-0 flex items-center justify-center p-0.5">
              <img 
                src="/nita-logo.jpg" 
                alt="Logo NITA" 
                className="w-full h-full object-cover rounded-xl"
              />
            </div>
            <div className="col-start-2 row-start-1 min-w-0">
              <span className="text-sm sm:text-base lg:text-base pc:text-lg font-extrabold text-slate-900 dark:text-white block leading-snug py-0.5 truncate">
                {headerGreeting}
              </span>
            </div>
          </div>

          {/* Month / Year & Action Controls */}
          <div className="col-start-2 row-start-2 sm:col-auto sm:row-auto flex items-center justify-between sm:justify-end gap-1.5 sm:gap-2 min-w-0 sm:shrink-0 flex-wrap sm:flex-nowrap">
            {/* Month & Year Stepper */}
            <div className="inline-flex items-center bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-0.5 sm:p-1 text-slate-700 dark:text-slate-300 max-w-full">
              <button
                type="button"
                onClick={handlePrevMonth}
                title={t.previousMonth}
                className="p-1 sm:p-1.5 hover:bg-white dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white rounded-lg transition-colors text-slate-500 dark:text-slate-400 cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>

              <select
                value={month}
                onChange={(e) => onMonthChange(Number(e.target.value))}
                className="bg-transparent font-bold text-slate-800 dark:text-slate-200 text-[11px] sm:text-sm px-1 sm:px-2 py-0.5 sm:py-1 outline-hidden cursor-pointer min-w-0"
              >
                {monthNames.map((name, idx) => (
                  <option key={idx} value={idx} className="dark:bg-slate-800 dark:text-white">
                    {name}
                  </option>
                ))}
              </select>

              <select
                value={year}
                onChange={(e) => onYearChange(Number(e.target.value))}
                className="bg-transparent font-bold text-slate-800 dark:text-slate-200 text-[11px] sm:text-sm px-0.5 sm:px-1.5 py-0.5 sm:py-1 outline-hidden cursor-pointer shrink-0"
              >
                {years.map((y) => (
                  <option key={y} value={y} className="dark:bg-slate-800 dark:text-white">
                    {y}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleNextMonth}
                title={t.nextMonth}
                className="p-1 sm:p-1.5 hover:bg-white dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white rounded-lg transition-colors text-slate-500 dark:text-slate-400 cursor-pointer shrink-0"
              >
                <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            </div>

            {/* In-App Notifications Bell for Due Dates (respects alertSettings) */}
            <NotificationCenter
              expenses={expenses}
              categories={categories}
              currency={currency}
              currentDay={currentDay}
              onTogglePaid={onTogglePaid}
              alertSettings={alertSettings}
              language={language}
              year={year}
              month={month}
              nextMonthExpenses={nextMonthExpenses}
              nextMonthYear={nextMonthYear}
              nextMonth={nextMonth}
              userId={isGuestMode ? undefined : user?.uid}
              isGuestMode={isGuestMode}
            />

            {/* Settings Gear Button (Rueda de configuraciones con Modo Oscuro/Blanco, App, Actualizaciones, Avisos de vencimientos, etc.) */}
            <SettingsMenu
              currency={currency}
              onCurrencyChange={onCurrencyChange}
              theme={theme}
              onToggleTheme={onToggleTheme}
              onOpenOnboarding={onOpenOnboarding}
              onResetMonth={onResetMonth}
              activeMonthName={monthNames[month]}
              activeYear={year}
              alertSettings={alertSettings}
              onAlertSettingsChange={onAlertSettingsChange}
              language={language}
              onLanguageChange={onLanguageChange}
              updateAvailable={updateAvailable}
              onApplyUpdate={onApplyUpdate}
              onCheckForUpdate={onCheckForUpdate}
              isCheckingUpdate={isCheckingUpdate}
              isUpdating={isUpdating}
              lastUpdateMessage={lastUpdateMessage}
              onForceCleanReload={onForceCleanReload}
              onManualSync={onManualSync}
              isSyncingManual={isSyncingManual}
              syncStatus={syncStatus}
              pendingSyncCount={pendingSyncCount}
              unresolvedConflictCount={unresolvedConflictCount}
            />

          </div>
        </div>
      </div>
    </div>
  );
};
