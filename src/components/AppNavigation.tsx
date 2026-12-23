import React from 'react';
import {
  LayoutDashboard,
  Receipt,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import { JarIcon } from './JarIcon';
import { Translations } from '../utils/translations/types';

export type AppTab = 'all' | 'jars' | 'fixed' | 'daily' | 'extraIncomes';

interface DesktopTabsBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  stickyHeaderHeight: number;
  desktopTabsRef: React.RefObject<HTMLDivElement | null>;
  t: Translations;
}

export const DesktopTabsBar: React.FC<DesktopTabsBarProps> = ({
  activeTab,
  onSelectTab,
  stickyHeaderHeight,
  desktopTabsRef,
  t,
}) => {
  return (
    <div
      ref={desktopTabsRef}
      style={{ top: `${stickyHeaderHeight}px` }}
      className="hidden sm:grid sm:grid-cols-3 lg:grid-cols-5 sm:sticky z-20 gap-1.5 p-1.5 lg:p-1 pc:p-1.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-t-0 border-slate-200 dark:border-slate-800 rounded-b-2xl w-full text-xs font-bold text-slate-600 dark:text-slate-300 shadow-sm transition-colors"
    >
      <button
        type="button"
        onClick={() => onSelectTab('all')}
        className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 xl:px-3 py-2 sm:py-2.5 lg:py-2 pc:py-2.5 rounded-xl transition-all cursor-pointer w-full text-center ${
          activeTab === 'all'
            ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-black'
            : 'hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/60'
        }`}
      >
        <LayoutDashboard className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-600 dark:text-blue-400 shrink-0" />
        <span className="truncate">{t.tabAll}</span>
      </button>

      <button
        type="button"
        onClick={() => onSelectTab('extraIncomes')}
        className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 xl:px-3 py-2 sm:py-2.5 lg:py-2 pc:py-2.5 rounded-xl transition-all cursor-pointer w-full text-center ${
          activeTab === 'extraIncomes'
            ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-black'
            : 'hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/60'
        }`}
      >
        <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-teal-600 dark:text-teal-400 shrink-0" />
        <span className="truncate">{t.tabExtraIncomes}</span>
      </button>

      <button
        type="button"
        onClick={() => onSelectTab('jars')}
        className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 xl:px-3 py-2 sm:py-2.5 lg:py-2 pc:py-2.5 rounded-xl transition-all cursor-pointer w-full text-center ${
          activeTab === 'jars'
            ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-black'
            : 'hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/60'
        }`}
      >
        <JarIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
        <span className="truncate">{t.tabJars}</span>
      </button>

      <button
        type="button"
        onClick={() => onSelectTab('fixed')}
        className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 xl:px-3 py-2 sm:py-2.5 lg:py-2 pc:py-2.5 rounded-xl transition-all cursor-pointer w-full text-center ${
          activeTab === 'fixed'
            ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-black'
            : 'hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/60'
        }`}
      >
        <Receipt className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-600 dark:text-blue-400 shrink-0" />
        <span className="truncate">{t.tabFixed}</span>
      </button>

      <button
        type="button"
        onClick={() => onSelectTab('daily')}
        className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 xl:px-3 py-2 sm:py-2.5 lg:py-2 pc:py-2.5 rounded-xl transition-all cursor-pointer w-full text-center ${
          activeTab === 'daily'
            ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-black'
            : 'hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/60'
        }`}
      >
        <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
        <span className="truncate">{t.tabDaily}</span>
      </button>
    </div>
  );
};

interface MobileBottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  t: Translations;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
  t,
}) => {
  return (
    <nav
      aria-label={t.mobileNavAria}
      className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/90 dark:border-slate-800 px-4 py-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(0,0,0,0.08)] dark:shadow-[0_-4px_20px_rgba(0,0,0,0.3)] transition-colors"
    >
      <div className="max-w-md mx-auto flex items-center justify-between gap-1">
        {/* 1. A la izquierda: INGRESOS EXTRAS */}
        <button
          type="button"
          onClick={() => onSelectTab('extraIncomes')}
          aria-label={t.tabExtraIncomes}
          title={t.tabExtraIncomes}
          className={`flex items-center justify-center w-11 h-11 rounded-2xl transition-all cursor-pointer active:scale-95 ${
            activeTab === 'extraIncomes'
              ? 'bg-teal-50 dark:bg-teal-950/70 border border-teal-200 dark:border-teal-800 shadow-xs scale-105'
              : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'
          }`}
        >
          <TrendingUp className="w-5 h-5 shrink-0 text-teal-600 dark:text-teal-400" />
        </button>

        {/* 2. Seguido a eso: LOS 5 FRASCOS */}
        <button
          type="button"
          onClick={() => onSelectTab('jars')}
          aria-label={t.tabJars}
          title={t.tabJars}
          className={`flex items-center justify-center w-11 h-11 rounded-2xl transition-all cursor-pointer active:scale-95 ${
            activeTab === 'jars'
              ? 'bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 shadow-xs scale-105'
              : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'
          }`}
        >
          <JarIcon className="w-5 h-5 shrink-0 text-indigo-600 dark:text-indigo-400" />
        </button>

        {/* 3. En el medio (y un poco más grande en tamaño): VISTA COMPLETA */}
        <button
          type="button"
          onClick={() => onSelectTab('all')}
          aria-label={t.tabAll}
          title={t.tabAll}
          className={`flex items-center justify-center w-14 h-14 rounded-2xl transition-all cursor-pointer active:scale-95 shadow-md -my-1 ${
            activeTab === 'all'
              ? 'bg-blue-50 dark:bg-blue-950/80 border-2 border-blue-500 dark:border-blue-400 shadow-blue-500/25 scale-105'
              : 'bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 hover:bg-slate-200 dark:hover:bg-slate-700'
          }`}
        >
          <LayoutDashboard className="w-6 h-6 shrink-0 text-blue-600 dark:text-blue-400" />
        </button>

        {/* 4. Seguido a eso: GASTOS FIJOS */}
        <button
          type="button"
          onClick={() => onSelectTab('fixed')}
          aria-label={t.tabFixed}
          title={t.tabFixed}
          className={`flex items-center justify-center w-11 h-11 rounded-2xl transition-all cursor-pointer active:scale-95 ${
            activeTab === 'fixed'
              ? 'bg-blue-50 dark:bg-blue-950/70 border border-blue-200 dark:border-blue-800 shadow-xs scale-105'
              : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'
          }`}
        >
          <Receipt className="w-5 h-5 shrink-0 text-blue-600 dark:text-blue-400" />
        </button>

        {/* 5. Por último: CONSUMOS DIARIOS */}
        <button
          type="button"
          onClick={() => onSelectTab('daily')}
          aria-label={t.tabDaily}
          title={t.tabDaily}
          className={`flex items-center justify-center w-11 h-11 rounded-2xl transition-all cursor-pointer active:scale-95 ${
            activeTab === 'daily'
              ? 'bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800 shadow-xs scale-105'
              : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'
          }`}
        >
          <ShoppingBag className="w-5 h-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        </button>
      </div>
    </nav>
  );
};
