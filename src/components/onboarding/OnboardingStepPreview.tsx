import React from 'react';
import {
  Wallet,
  Receipt,
  Check,
  CheckCircle2,
  Circle,
  Bell,
  Sun,
  Moon,
  Globe,
  Coins,
  Smartphone,
  RefreshCw,
  AlertTriangle,
  ArrowRight,
  ArrowDown,
  PiggyBank,
  TrendingUp,
} from 'lucide-react';
import { JarIcon } from '../JarIcon';
import { GuideUiCopy } from './onboardingData';
import { Translations } from '../../utils/translations/types';

export interface DemoJarItem {
  id: number;
  title: string;
  assigned: string;
  spent: string;
  available: string;
  pct: number;
  isCurrent?: boolean;
  isExtra?: boolean;
}

interface OnboardingStepPreviewProps {
  stepId: number;
  t: Translations;
  uiCopy: GuideUiCopy;
  demoSavingsRate: number;
  onDemoSavingsRateChange: (rate: number) => void;
  demoExpensePaid: boolean;
  onToggleDemoExpensePaid: () => void;
  demoExtraPos: 'start' | 'end';
  onDemoExtraPosChange: (pos: 'start' | 'end') => void;
  demoExtraBoost: number;
  onDemoExtraBoostChange: (boost: number) => void;
  demoExtraImpact: 'income' | 'jar';
  onDemoExtraImpactChange: (impact: 'income' | 'jar') => void;
  orderedDemoJars: DemoJarItem[];
  formatDemoMoney: (amount: number) => string;
}

export const OnboardingStepPreview: React.FC<OnboardingStepPreviewProps> = ({
  stepId,
  t,
  uiCopy,
  demoSavingsRate,
  onDemoSavingsRateChange,
  demoExpensePaid,
  onToggleDemoExpensePaid,
  demoExtraPos,
  onDemoExtraPosChange,
  demoExtraBoost,
  onDemoExtraBoostChange,
  demoExtraImpact,
  onDemoExtraImpactChange,
  orderedDemoJars,
  formatDemoMoney,
}) => {
  return (
    <>
            {stepId === 1 && (
              <div className="rounded-2xl bg-linear-to-br from-blue-700 via-blue-600 to-indigo-800 text-white p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-blue-100 flex items-center gap-1.5">
                    <Wallet className="w-3.5 h-3.5 text-sky-200" />
                    <span>{t.netIncome}</span>
                  </span>
                  <span className="text-[11px] font-semibold text-sky-100">
                    {uiCopy.step1ReadOnlyHint}
                  </span>
                </div>

                <div>
                  <span className="text-2xl sm:text-3xl font-black tracking-tight tabular-nums block">
                    {uiCopy.step1DemoAmount}
                  </span>
                </div>

                <div className="pt-2.5 border-t border-white/20 flex items-center justify-between gap-2 text-xs">
                  <span className="text-blue-100 font-semibold">{t.variableExpenses}</span>
                  <span className="font-black tabular-nums text-white">{uiCopy.step1DemoVariableAmount}</span>
                </div>
              </div>
            )}

            {stepId === 2 && (() => {
              const baseIncome = 1000000;
              const baseJarAvailable = 45000;
              const updatedIncome = baseIncome + demoExtraBoost;
              const updatedJarAvailable = baseJarAvailable + demoExtraBoost;
              const isIncomeTarget = demoExtraImpact === 'income';
              return (
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 rounded-lg bg-teal-100/80 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400">
                        <TrendingUp className="w-4 h-4" />
                      </div>
                      <span className="text-xs font-black text-slate-900 dark:text-white">
                        {t.extraIncomesTitle}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {[0, 20000, 50000].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => onDemoExtraBoostChange(val)}
                          className={`py-1 px-2 rounded-lg text-[10px] font-bold tabular-nums transition-colors cursor-pointer ${
                            demoExtraBoost === val
                              ? 'bg-teal-600 text-white'
                              : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                          }`}
                        >
                          {val === 0 ? '$ 0' : `+${formatDemoMoney(val)}`}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Selector interactivo de Impacta en: Todos los frascos vs Un frasco en particular */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onDemoExtraImpactChange('income')}
                      className={`px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer flex items-center gap-2 ${
                        isIncomeTarget
                          ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-500 text-blue-900 dark:text-blue-100'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/70'
                      }`}
                    >
                      <Wallet className={`w-3.5 h-3.5 shrink-0 ${isIncomeTarget ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}`} />
                      <span className="text-[11px] font-extrabold truncate">{t.extraIncomeImpactIncomeLabel}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDemoExtraImpactChange('jar')}
                      className={`px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer flex items-center gap-2 ${
                        !isIncomeTarget
                          ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-500 text-teal-900 dark:text-teal-100'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/70'
                      }`}
                    >
                      <JarIcon className={`w-3.5 h-3.5 shrink-0 ${!isIncomeTarget ? 'text-teal-600 dark:text-teal-400' : 'text-slate-400'}`} />
                      <span className="text-[11px] font-extrabold truncate">{t.extraIncomeImpactJarLabel}</span>
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                    <div className="flex-1 rounded-xl bg-white dark:bg-slate-800 border border-teal-200 dark:border-teal-800/70 px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-slate-900 dark:text-white block truncate">
                          {isIncomeTarget ? uiCopy.step2DemoSalaryExample : uiCopy.step2DemoExtraExample}
                        </span>
                        <span className="text-[11px] text-teal-700 dark:text-teal-400 block truncate">
                          {isIncomeTarget ? t.extraIncomeImpactIncomeLabel : `${t.jarWeekPrefix} 2`}
                        </span>
                      </div>
                      <span className="text-xs font-black text-teal-700 dark:text-teal-400 tabular-nums shrink-0">
                        +{formatDemoMoney(demoExtraBoost)}
                      </span>
                    </div>

                    <div className="flex items-center justify-center text-teal-600 dark:text-teal-400 shrink-0">
                      <ArrowRight className="hidden sm:block w-4 h-4" />
                      <ArrowDown className="sm:hidden w-4 h-4" />
                    </div>

                    <div className={`flex-1 rounded-xl px-3 py-2 space-y-1 border ${
                      isIncomeTarget
                        ? 'bg-blue-50/80 dark:bg-blue-950/35 border-blue-300 dark:border-blue-700'
                        : 'bg-teal-50/70 dark:bg-teal-950/35 border-teal-300 dark:border-teal-700'
                    }`}>
                      <div className="flex items-center justify-between gap-1 text-[11px]">
                        <span className="font-black text-blue-800 dark:text-blue-300 truncate">
                          {t.netIncome}
                        </span>
                        <span className="font-black text-blue-700 dark:text-blue-300 tabular-nums">
                          {formatDemoMoney(updatedIncome)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-slate-600 dark:text-slate-300 truncate">
                          {isIncomeTarget ? t.extraIncomeImpactIncomeLabel : `${t.jarWeekPrefix} 2 · ${t.available}`}
                        </span>
                        <span className={`font-black tabular-nums ${
                          isIncomeTarget ? 'text-blue-700 dark:text-blue-300' : 'text-teal-700 dark:text-teal-300'
                        }`}>
                          {isIncomeTarget ? `+${formatDemoMoney(demoExtraBoost)}` : formatDemoMoney(updatedJarAvailable)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {stepId === 3 && (
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <div className="p-2 rounded-xl bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
                      <PiggyBank className="w-4 h-4" />
                    </div>
                    <span className="text-sm font-black text-slate-900 dark:text-white">
                      {t.savingsBarTitle}
                    </span>
                  </div>
                  <div className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-right">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                      {t.savingsAmountLabel}
                    </span>
                    <span className="text-sm font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                      {formatDemoMoney((1000000 * demoSavingsRate) / 100)}
                    </span>
                  </div>
                </div>

                {/* Barra de ahorro interactiva ilustrativa */}
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                    0%
                  </span>
                  <div className="relative flex-1 h-6 bg-slate-200 dark:bg-slate-700/80 rounded-full overflow-hidden">
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="text-xs font-black text-slate-700 dark:text-slate-100 tabular-nums">
                        {demoSavingsRate}%
                      </span>
                    </div>
                    <div
                      className="h-full bg-emerald-500 rounded-full transition-[width] duration-150"
                      style={{ width: `${demoSavingsRate}%` }}
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 flex items-center justify-center transition-[clip-path] duration-150"
                      style={{ clipPath: `inset(0 ${100 - demoSavingsRate}% 0 0)` }}
                    >
                      <span className="text-xs font-black text-white tabular-nums">
                        {demoSavingsRate}%
                      </span>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                    100%
                  </span>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
                    {t.shortcuts}
                  </span>
                  {[0, 10, 20, 30, 50].map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => onDemoSavingsRateChange(rate)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                        demoSavingsRate === rate
                          ? 'bg-emerald-600 text-white font-black'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {rate}%
                    </button>
                  ))}
                </div>
              </div>
            )}

            {stepId === 4 && (
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => onToggleDemoExpensePaid()}
                    className="flex items-center gap-2.5 text-left min-w-0 flex-1 min-h-[44px] cursor-pointer group focus-visible:outline-hidden"
                  >
                    {demoExpensePaid ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <Circle className="w-5 h-5 text-slate-400 group-hover:text-blue-600 dark:text-slate-500 dark:group-hover:text-sky-400 shrink-0 transition-colors" />
                    )}
                    <div className="min-w-0">
                      <span
                        className={`font-bold block truncate ${
                          demoExpensePaid
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {uiCopy.step4DemoConcept}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {uiCopy.step4DemoDueLabel} ·{' '}
                        <span
                          className={
                            demoExpensePaid
                              ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                              : 'text-amber-700 dark:text-amber-400 font-bold'
                          }
                        >
                          {demoExpensePaid ? t.paidStatus : t.pendingStatus}
                        </span>
                      </span>
                    </div>
                  </button>

                  <div className="text-right shrink-0">
                    <span className="font-black text-sm text-slate-900 dark:text-white tabular-nums block">
                      {uiCopy.step4DemoAmount}
                    </span>
                    <span className="text-[10px] text-sky-700 dark:text-sky-400 font-semibold">
                      {uiCopy.step4DemoToggleHint}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                  <Bell className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>{uiCopy.step4AlertRangeNote}</span>
                </div>
              </div>
            )}

            {stepId === 5 && (
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3">
                {/* Selector interactivo real de ubicación de Días Extras */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {uiCopy.step5ToggleHint}
                  </span>
                  <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl">
                    <button
                      type="button"
                      onClick={() => onDemoExtraPosChange('start')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        demoExtraPos === 'start'
                          ? 'bg-blue-600 text-white shadow-2xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {t.extraDaysFirst}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDemoExtraPosChange('end')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        demoExtraPos === 'end'
                          ? 'bg-blue-600 text-white shadow-2xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {t.extraDaysLast}
                    </button>
                  </div>
                </div>

                {/* Representación visual fiel de los 5 Frascos */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {orderedDemoJars.map((jar) => {
                    const isCurrent = 'isCurrent' in jar && jar.isCurrent;
                    const isExtra = 'isExtra' in jar && jar.isExtra;
                    const isZeroAvailable = jar.pct === 100;
                    return (
                      <div
                        key={jar.id}
                        className={`rounded-xl border p-2.5 flex flex-col justify-between gap-1.5 transition-colors ${
                          isCurrent
                            ? 'bg-sky-50/70 dark:bg-sky-950/40 border-sky-500 dark:border-sky-400'
                            : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <JarIcon
                            className={`w-4 h-4 shrink-0 ${
                              isCurrent
                                ? 'text-sky-600 dark:text-sky-400'
                                : isExtra
                                ? 'text-blue-600 dark:text-blue-400'
                                : 'text-slate-500 dark:text-slate-300'
                            }`}
                          />
                          <span
                            className={`text-[10px] font-bold truncate ${
                              isCurrent
                                ? 'text-sky-700 dark:text-sky-300'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {isCurrent
                              ? t.inProgress
                              : isExtra
                              ? uiCopy.step5DemoExtraDaysCount
                              : uiCopy.step5DemoWeekDaysCount}
                          </span>
                        </div>

                        <div>
                          <span
                            className={`text-[11px] font-black block truncate ${
                              isCurrent
                                ? 'text-sky-700 dark:text-sky-300'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {jar.title}
                          </span>
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500 block mt-0.5 truncate">
                            {t.available}
                          </span>
                          <span
                            className={`text-xs font-black tabular-nums block ${
                              isZeroAvailable
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {jar.available}
                          </span>
                        </div>

                        <div className="space-y-1">
                          <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                isZeroAvailable
                                  ? 'bg-amber-500'
                                  : isCurrent
                                  ? 'bg-sky-500'
                                  : 'bg-emerald-500'
                              }`}
                              style={{ width: `${jar.pct}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums block truncate">
                            {t.spent} {jar.spent} ({jar.pct}%)
                          </span>
                        </div>

                        <div className="pt-1 border-t border-slate-100 dark:border-slate-700/70">
                          <span className="text-[10px] text-slate-400 dark:text-slate-500 block truncate">
                            {t.assignedAmount}
                          </span>
                          <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200 tabular-nums block">
                            {jar.assigned}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {stepId === 6 && (
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                  <div className="flex-1 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-900 dark:text-white block truncate">
                        {uiCopy.step6DemoMerchant}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                        {uiCopy.step6DemoCategory}
                      </span>
                    </div>
                    <span className="text-xs font-black text-rose-600 dark:text-rose-400 tabular-nums shrink-0">
                      {uiCopy.step6DemoAmount}
                    </span>
                  </div>

                  <div className="flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
                    <ArrowRight className="hidden sm:block w-4 h-4" />
                    <ArrowDown className="sm:hidden w-4 h-4" />
                  </div>

                  <div className="flex-1 rounded-xl bg-sky-50/70 dark:bg-sky-950/35 border border-sky-300 dark:border-sky-700 px-3 py-2 space-y-1">
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="font-black text-sky-800 dark:text-sky-300">
                        {t.jarWeekPrefix} 2 · {t.inProgress}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 line-through tabular-nums">
                        {uiCopy.step6DemoBefore}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        {t.available}
                      </span>
                      <span className="text-sm font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {uiCopy.step6DemoAfter}
                      </span>
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {uiCopy.step6ExampleText}
                </p>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 text-[11px] text-rose-700 dark:text-rose-300 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>{uiCopy.step6OverbudgetNote}</span>
                </div>
              </div>
            )}

            {stepId === 7 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {[
                  { icon: Sun, secondaryIcon: Moon, item: uiCopy.step7Items[0] },
                  { icon: Globe, secondaryIcon: Coins, item: uiCopy.step7Items[1] },
                  { icon: Bell, secondaryIcon: null, item: uiCopy.step7Items[2] },
                  { icon: Smartphone, secondaryIcon: RefreshCw, item: uiCopy.step7Items[3] },
                ].map((entry, idx) => {
                  const Icon = entry.icon;
                  const SecondaryIcon = entry.secondaryIcon;
                  return (
                    <div
                      key={idx}
                      className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-start gap-2.5"
                    >
                      <div className="p-2 rounded-xl bg-blue-50 dark:bg-slate-800 text-blue-600 dark:text-sky-400 shrink-0 flex items-center gap-1">
                        <Icon className="w-4 h-4" />
                        {SecondaryIcon && <SecondaryIcon className="w-3.5 h-3.5 text-sky-600 dark:text-sky-300" />}
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-slate-900 dark:text-white block">
                          {entry.item.title}
                        </span>
                        <span className="text-[11px] text-slate-600 dark:text-slate-300 block mt-0.5 leading-snug">
                          {entry.item.desc}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
    </>
  );
};
