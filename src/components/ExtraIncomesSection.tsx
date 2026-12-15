import React, { useState, useEffect } from 'react';
import {
  ExtraIncome,
  ExtraIncomeImpactTarget,
  ExtraDaysPosition,
  CurrencyCode,
  CategoryInfo,
} from '../types/budget';
import {
  EXTRA_INCOME_CATEGORIES,
  CURRENCIES,
  getExtraIncomeCategoryInfo,
  formatCurrency,
  parseAmountInput,
  formatAmountInputValue,
  formatAmountForInput,
  computeFormattedCaretIndex,
} from '../utils/currency';
import {
  formatDateByLanguage,
  getTranslations,
  getSyllableHyphenationLocale,
  normalizeLanguageCode,
} from '../utils/languages';
import { CategoryManagerModal } from './CategoryManagerModal';
import { MonthCalendarInput } from './MonthCalendarInput';
import { JarIcon } from './JarIcon';
import {
  normalizeIsoDateToMonthBounds,
  findJarRangeForDate,
  getMonthJarRanges,
} from '../utils/calendar';
import {
  Plus,
  Trash2,
  TrendingUp,
  Search,
  Clock,
  Palette,
  Pencil,
  Check,
  X,
  Wallet,
} from 'lucide-react';

interface ExtraIncomesSectionProps {
  extraIncomes: ExtraIncome[];
  categories: CategoryInfo[];
  currency: CurrencyCode;
  month: number;
  year: number;
  daysInMonth: number;
  extraDaysPosition?: ExtraDaysPosition;
  language?: string;
  onAddExtraIncome: (income: Omit<ExtraIncome, 'id'>) => void;
  onDeleteExtraIncome: (id: string) => void;
  onUpdateExtraIncome?: (id: string, updated: Partial<ExtraIncome>) => void;
  onAddCategory: (category: CategoryInfo) => void;
  onUpdateCategoryColor: (id: string, color: string) => void;
  onUpdateCategoryLabel?: (id: string, label: string) => void;
  onDeleteCategory: (id: string) => void;
  initialAddModalOpen?: boolean;
}

export const ExtraIncomesSection: React.FC<ExtraIncomesSectionProps> = ({
  extraIncomes,
  categories,
  currency,
  month,
  year,
  daysInMonth,
  extraDaysPosition = 'end',
  language = 'es',
  onAddExtraIncome,
  onDeleteExtraIncome,
  onUpdateExtraIncome,
  onAddCategory,
  onUpdateCategoryColor,
  onUpdateCategoryLabel,
  onDeleteCategory,
  initialAddModalOpen = false,
}) => {
  const t = getTranslations(language);
  const hyphenLocale = getSyllableHyphenationLocale(language);

  const getDefaultIncomeDate = (targetYear: number, targetMonth: number, maxDays: number): string => {
    const now = new Date();
    const currentY = now.getFullYear();
    const currentM = now.getMonth();
    const currentD = now.getDate();

    if (currentY === targetYear && currentM === targetMonth) {
      const validDay = Math.min(maxDays || 31, Math.max(1, currentD));
      return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(validDay).padStart(2, '0')}`;
    }

    return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-01`;
  };

  const activeJarRanges = getMonthJarRanges(year, month, extraDaysPosition, {
    extraDaysTitle: t.jarExtraDaysTitle,
    weekPrefix: t.jarWeekPrefix,
  }).filter((j) => j.daysCount > 0);

  const resolveDefaultJarNumber = (targetDate: string): number => {
    const matched = findJarRangeForDate(targetDate, year, month, extraDaysPosition, {
      extraDaysTitle: t.jarExtraDaysTitle,
      weekPrefix: t.jarWeekPrefix,
    });
    if (matched && activeJarRanges.some((j) => j.number === matched.number)) {
      return matched.number;
    }
    return activeJarRanges[0]?.number ?? 2;
  };

  const defaultCatId =
    categories.find((c) => c.id === 'extra_interest')?.id || categories[0]?.id || 'extra_interest';

  const initialDefaultDate = getDefaultIncomeDate(year, month, daysInMonth);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<string>(defaultCatId);
  const [date, setDate] = useState(() => initialDefaultDate);
  const [impactTarget, setImpactTarget] = useState<ExtraIncomeImpactTarget>('income');
  const [targetJarNumber, setTargetJarNumber] = useState<number>(() =>
    resolveDefaultJarNumber(initialDefaultDate)
  );
  const [hasCustomTargetJar, setHasCustomTargetJar] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(initialAddModalOpen);

  useEffect(() => {
    if (categories.length > 0 && (!category || !categories.some((c) => c.id === category))) {
      setCategory(categories.find((c) => c.id === 'extra_interest')?.id || categories[0].id);
    }
  }, [categories, category]);

  const [editingIncomeId, setEditingIncomeId] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState<string>('');
  const [editCategory, setEditCategory] = useState<string>('');
  const [editDate, setEditDate] = useState<string>('');
  const [editImpactTarget, setEditImpactTarget] = useState<ExtraIncomeImpactTarget>('income');
  const [editTargetJarNumber, setEditTargetJarNumber] = useState<number>(() =>
    resolveDefaultJarNumber(initialDefaultDate)
  );
  const [editHasCustomTargetJar, setEditHasCustomTargetJar] = useState(false);

  useEffect(() => {
    const nextDate = getDefaultIncomeDate(year, month, daysInMonth);
    setDate(nextDate);
    setIsAddModalOpen(false);
    setEditingIncomeId(null);
    setAmount('');
    setImpactTarget('income');
    setTargetJarNumber(resolveDefaultJarNumber(nextDate));
    setHasCustomTargetJar(false);
  }, [year, month, daysInMonth]);

  useEffect(() => {
    if (categoryFilter !== 'all' && !categories.some((c) => c.id === categoryFilter)) {
      setCategoryFilter('all');
    }
  }, [categories, categoryFilter]);

  useEffect(() => {
    if (!editingIncomeId && !isAddModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        if (editingIncomeId) {
          setEditingIncomeId(null);
        } else if (isAddModalOpen) {
          setIsAddModalOpen(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editingIncomeId, isAddModalOpen]);

  const handleOpenAddModal = () => {
    const nextDate = getDefaultIncomeDate(year, month, daysInMonth);
    setAmount('');
    setDate(nextDate);
    setImpactTarget('income');
    setTargetJarNumber(resolveDefaultJarNumber(nextDate));
    setHasCustomTargetJar(false);
    if (categories.length > 0 && (!category || !categories.some((c) => c.id === category))) {
      setCategory(categories.find((c) => c.id === 'extra_interest')?.id || categories[0].id);
    }
    setIsAddModalOpen(true);
  };

  const handleCloseAddModal = () => {
    const nextDate = getDefaultIncomeDate(year, month, daysInMonth);
    setIsAddModalOpen(false);
    setAmount('');
    setDate(nextDate);
    setImpactTarget('income');
    setTargetJarNumber(resolveDefaultJarNumber(nextDate));
    setHasCustomTargetJar(false);
  };

  const currencyConfig = CURRENCIES[currency] || CURRENCIES.ARS;
  const currencySymbol = currencyConfig.symbol || '$';
  const currencyDecimals = currencyConfig.decimals ?? 2;

  const handleFormattedAmountChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    previousValue: string,
    setter: (next: string) => void
  ) => {
    const inputEl = e.target;
    const raw = inputEl.value;
    const caret = inputEl.selectionStart;
    const nextFormatted = formatAmountInputValue(raw, previousValue, currencyDecimals);
    const nextCaret = computeFormattedCaretIndex(raw, caret, nextFormatted, previousValue);
    setter(nextFormatted);
    if (nextCaret !== null && typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(() => {
        if (document.activeElement === inputEl) {
          inputEl.setSelectionRange(nextCaret, nextCaret);
        }
      });
    }
  };

  const startEditIncome = (incomeItem: ExtraIncome) => {
    const itemDate = incomeItem.date || getDefaultIncomeDate(year, month, daysInMonth);
    const dateJarNum = resolveDefaultJarNumber(itemDate);
    const explicitJarNum = Number(incomeItem.targetJarNumber);
    const validExplicitJar =
      Number.isInteger(explicitJarNum) && activeJarRanges.some((j) => j.number === explicitJarNum)
        ? explicitJarNum
        : null;

    setEditingIncomeId(incomeItem.id);
    setEditAmount(
      incomeItem.amount ? formatAmountForInput(incomeItem.amount, false, currencyDecimals) : ''
    );
    setEditCategory(incomeItem.category || defaultCatId);
    setEditDate(itemDate);
    setEditImpactTarget(incomeItem.impactTarget === 'income' ? 'income' : 'jar');
    setEditTargetJarNumber(validExplicitJar ?? dateJarNum);
    setEditHasCustomTargetJar(validExplicitJar !== null && validExplicitJar !== dateJarNum);
  };

  const handleSaveEditIncome = (id: string) => {
    if (!onUpdateExtraIncome) return;
    const numAmount = parseAmountInput(editAmount);
    if (!numAmount || numAmount <= 0) return;
    const normalizedEditDate = editDate ? normalizeIsoDateToMonthBounds(editDate) : null;
    const effectiveDate = normalizedEditDate || getDefaultIncomeDate(year, month, daysInMonth);
    const effectiveJarNum = activeJarRanges.some((j) => j.number === editTargetJarNumber)
      ? editTargetJarNumber
      : resolveDefaultJarNumber(effectiveDate);

    onUpdateExtraIncome(id, {
      amount: numAmount,
      category: editCategory || defaultCatId,
      date: effectiveDate,
      impactTarget: editImpactTarget,
      targetJarNumber: editImpactTarget === 'jar' ? effectiveJarNum : undefined,
    });
    setEditingIncomeId(null);
  };

  const handleCancelEditIncome = () => {
    setEditingIncomeId(null);
    setEditAmount('');
    setEditCategory('');
    setEditDate('');
    setEditImpactTarget('income');
    setEditHasCustomTargetJar(false);
  };

  const currentCategoryInfo = getExtraIncomeCategoryInfo(category, categories, language);

  const handleAddDateChange = (nextDate: string) => {
    setDate(nextDate);
    if (!hasCustomTargetJar) {
      setTargetJarNumber(resolveDefaultJarNumber(nextDate));
    }
  };

  const handleEditDateChange = (nextDate: string) => {
    setEditDate(nextDate);
    if (!editHasCustomTargetJar) {
      setEditTargetJarNumber(resolveDefaultJarNumber(nextDate));
    }
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseAmountInput(amount);
    if (!numAmount || numAmount <= 0) {
      return;
    }

    const normalizedDate = date ? normalizeIsoDateToMonthBounds(date) : null;
    const effectiveDate = normalizedDate || getDefaultIncomeDate(year, month, daysInMonth);
    const finalCategory = category || defaultCatId;
    const effectiveJarNum = activeJarRanges.some((j) => j.number === targetJarNumber)
      ? targetJarNumber
      : resolveDefaultJarNumber(effectiveDate);

    onAddExtraIncome({
      description: '',
      amount: numAmount,
      category: finalCategory,
      date: effectiveDate,
      impactTarget,
      ...(impactTarget === 'jar' ? { targetJarNumber: effectiveJarNum } : {}),
    });

    const resetDate = getDefaultIncomeDate(year, month, daysInMonth);
    setAmount('');
    setDate(resetDate);
    setImpactTarget('income');
    setTargetJarNumber(resolveDefaultJarNumber(resetDate));
    setHasCustomTargetJar(false);
    setIsAddModalOpen(false);
  };

  const sortedCategories = [...(categories || [])].sort((a, b) => {
    const labelA = getExtraIncomeCategoryInfo(a.id, categories, language).label;
    const labelB = getExtraIncomeCategoryInfo(b.id, categories, language).label;
    return labelA.localeCompare(labelB, normalizeLanguageCode(language), { sensitivity: 'base' });
  });

  const safeIncomes = Array.isArray(extraIncomes) ? extraIncomes : [];

  const filteredIncomes = safeIncomes
    .filter((item) => {
      if (!item) return false;
      const query = searchQuery.toLowerCase().trim();
      const catLabel = getExtraIncomeCategoryInfo(item.category, categories, language).label.toLowerCase();
      const matchesSearch =
        !query ||
        String(item.description || '').toLowerCase().includes(query) ||
        catLabel.includes(query);
      const matchesCat = categoryFilter === 'all' || item.category === categoryFilter;
      return matchesSearch && matchesCat;
    })
    .sort((a, b) => String(b?.date || '').localeCompare(String(a?.date || '')));

  const totalExtra = safeIncomes.reduce((sum, item) => sum + (Number(item?.amount) || 0), 0);
  const averageExtraPerDay = daysInMonth > 0 ? totalExtra / daysInMonth : 0;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xs overflow-hidden transition-colors">
      {/* Header */}
      <div className="p-4 sm:p-6 lg:px-5 lg:py-4 pc:p-6 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row items-center md:justify-between text-center md:text-left gap-3 sm:gap-4">
        <div className="flex flex-col sm:flex-row items-center justify-center md:justify-start gap-2.5 sm:gap-3 min-w-0 w-full md:w-auto md:flex-1">
          <div className="flex items-center justify-center md:justify-start gap-2 sm:gap-2.5 min-w-0 md:flex-1">
            <div className="p-2 bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 rounded-xl shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <h2 className="text-sm sm:text-lg font-black text-slate-900 dark:text-white leading-snug min-w-0 text-center md:text-left md:flex-1">
              {t.extraIncomesTitle}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setIsCategoryModalOpen(true)}
            className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold rounded-xl transition-colors cursor-pointer shadow-2xs text-xs shrink-0 self-center"
            title={t.categoriesAndColorsBtn}
          >
            <Palette className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-teal-600 dark:text-teal-400 shrink-0" />
            <span className="leading-tight">{t.categoriesAndColorsBtn}</span>
          </button>
        </div>

        {/* Stats (Exact 2 stat boxes parity with Fixed & Daily Expenses) */}
        <div className="flex items-center justify-center md:justify-end gap-4 text-xs font-medium w-full md:w-auto pt-2 sm:pt-2.5 md:pt-0 border-t md:border-t-0 border-slate-100 dark:border-slate-800 shrink-0">
          <div className="text-center md:text-right">
            <span className="text-slate-400 dark:text-slate-500 block text-2xs uppercase tracking-wider font-semibold">
              {t.totalExtraIncome}
            </span>
            <span className="text-slate-900 dark:text-white font-black text-sm sm:text-base tabular-nums">
              {formatCurrency(totalExtra, currency)}
            </span>
          </div>

          <div className="h-8 w-px bg-slate-200 dark:bg-slate-700" />

          <div className="text-center md:text-left">
            <span className="text-slate-400 dark:text-slate-500 block text-2xs uppercase tracking-wider font-semibold">
              {t.dailyAverage}
            </span>
            <span className="font-black tabular-nums text-xs sm:text-sm text-teal-700 dark:text-teal-400">
              {formatCurrency(averageExtraPerDay, currency)}/{t.perDay}
            </span>
          </div>
        </div>
      </div>

      {/* Unified Load Action Bar (Mobile & small screens only; moved into Filter bar on web md+) */}
      <div className="px-4 sm:px-6 py-3 bg-slate-50/70 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 flex md:hidden items-center justify-between sm:justify-center gap-3">
        <button
          type="button"
          onClick={handleOpenAddModal}
          data-testid="extra-incomes-add-trigger"
          className="w-full sm:w-auto sm:min-w-[200px] min-h-[42px] inline-flex items-center justify-center bg-teal-600 hover:bg-teal-700 active:scale-[0.99] text-white text-xs sm:text-sm font-black tracking-wide py-2.5 px-5 sm:px-8 rounded-xl transition-all shadow-xs cursor-pointer whitespace-nowrap shrink-0 focus:outline-hidden focus:ring-2 focus:ring-teal-500/40"
        >
          <span>{t.addExpenseTriggerBtn}</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="px-4 sm:px-6 lg:px-5 pc:px-6 py-3 lg:py-2.5 pc:py-3 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row lg:grid lg:grid-cols-[1fr_auto_1fr] items-stretch sm:items-center justify-between gap-3 lg:gap-4 text-xs">
        {/* Category Filter */}
        <div className="flex items-center gap-2 w-full sm:w-auto shrink-0 lg:justify-self-start">
          <span className="text-slate-400 dark:text-slate-500 font-bold shrink-0">{t.filterAll}:</span>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full sm:w-auto bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl px-2.5 py-1.5 text-xs cursor-pointer outline-hidden"
          >
            <option value="all" className="dark:bg-slate-800 dark:text-white">
              {t.allCategoriesFilter}
            </option>
            {sortedCategories.map((c) => {
              const catInfo = getExtraIncomeCategoryInfo(c.id, categories, language);
              return (
                <option key={c.id} value={c.id} className="dark:bg-slate-800 dark:text-white">
                  {catInfo.label}
                </option>
              );
            })}
          </select>
        </div>

        {/* Search */}
        <div className="w-full sm:w-64 md:w-auto md:flex-1 md:flex md:justify-center lg:flex-none lg:justify-self-center">
          <div className="relative w-full md:max-w-[225px] lg:w-56 lg:max-w-none xl:w-64 pc:w-72">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder={t.searchExtraIncomesPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 md:py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-hidden focus:bg-white dark:focus:bg-slate-750"
            />
          </div>
        </div>

        {/* Web-only CARGAR + Button */}
        <button
          type="button"
          onClick={handleOpenAddModal}
          className="hidden md:inline-flex items-center justify-center bg-teal-600 hover:bg-teal-700 active:scale-[0.99] text-white text-xs sm:text-sm font-black tracking-wide py-2 px-6 md:min-w-[175px] lg:w-full lg:max-w-[215px] xl:max-w-[260px] pc:max-w-[320px] rounded-xl transition-all shadow-sm cursor-pointer whitespace-nowrap shrink-0 lg:justify-self-end focus:outline-hidden focus:ring-2 focus:ring-teal-500/40"
        >
          <span>{t.addExpenseTriggerBtn}</span>
        </button>
      </div>

      {/* Extra Incomes List */}
      <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 lg:max-h-64 xl:max-h-72 pc:max-h-80 overflow-y-auto no-scrollbar">
        {filteredIncomes.length === 0 ? (
          <div className="py-12 text-center px-4">
            <TrendingUp className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
              {t.noExtraIncomes}
            </p>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
              {t.noMatchingExtraIncomes}
            </p>
          </div>
        ) : (
          filteredIncomes.map((incomeItem) => {
            const cat = getExtraIncomeCategoryInfo(incomeItem.category, categories, language);
            const itemImpact: ExtraIncomeImpactTarget =
              incomeItem.impactTarget === 'income' ? 'income' : 'jar';
            const explicitJar =
              itemImpact === 'jar' && Number.isInteger(Number(incomeItem.targetJarNumber))
                ? activeJarRanges.find((j) => j.number === Number(incomeItem.targetJarNumber))
                : undefined;
            const itemJarHint =
              itemImpact === 'jar'
                ? explicitJar?.title ||
                  findJarRangeForDate(incomeItem.date, year, month, extraDaysPosition, {
                    extraDaysTitle: t.jarExtraDaysTitle,
                    weekPrefix: t.jarWeekPrefix,
                  })?.title
                : null;

            return (
              <div
                key={incomeItem.id}
                data-testid="extra-income-item"
                className="px-4 py-4 sm:px-5 sm:py-4.5 lg:py-3 pc:py-4.5 flex items-center justify-between gap-3 sm:gap-4 hover:bg-slate-50/80 dark:hover:bg-slate-850/60 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    {incomeItem.description && incomeItem.description.trim().length > 0 && (
                      <p
                        lang={hyphenLocale || undefined}
                        className={`text-[15px] sm:text-base font-bold text-slate-900 dark:text-white leading-snug ${hyphenLocale ? 'whitespace-normal break-words hyphens-auto' : 'whitespace-normal'}`}
                      >
                        {incomeItem.description}
                      </p>
                    )}
                    <div className="flex items-center gap-2.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                      <span
                        className="font-semibold px-2 py-0.5 rounded-md text-[11px] sm:text-xs leading-tight border inline-flex items-center gap-1.5"
                        style={{
                          backgroundColor: `${cat.color}15`,
                          color: cat.color,
                          borderColor: `${cat.color}35`,
                        }}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        {cat.label}
                      </span>
                      <span
                        data-testid="extra-income-impact-badge"
                        className={`font-semibold px-2 py-0.5 rounded-md text-[11px] sm:text-xs leading-tight border inline-flex items-center gap-1 ${
                          itemImpact === 'income'
                            ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/80'
                            : 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/80'
                        }`}
                      >
                        {itemImpact === 'income' ? (
                          <>
                            <Wallet className="w-3 h-3 shrink-0" />
                            <span>{t.extraIncomeImpactIncomeLabel}</span>
                          </>
                        ) : (
                          <>
                            <JarIcon className="w-3 h-3 shrink-0" />
                            <span>{itemJarHint || t.extraIncomeImpactJarLabel}</span>
                          </>
                        )}
                      </span>
                      <span aria-hidden="true" className="hidden sm:inline">
                        ·
                      </span>
                      <span className="flex items-center gap-1 text-slate-400 dark:text-slate-500">
                        <Clock className="w-3.5 h-3.5" />
                        {formatDateByLanguage(incomeItem.date, language)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 sm:gap-3.5 shrink-0">
                  <span className="text-[15px] sm:text-base font-black text-teal-700 dark:text-teal-400 tabular-nums">
                    +{formatCurrency(incomeItem.amount, currency)}
                  </span>

                  {onUpdateExtraIncome && (
                    <button
                      type="button"
                      onClick={() => startEditIncome(incomeItem)}
                      title={t.editExtraIncomeTooltip}
                      className="p-1.5 sm:p-2 text-slate-400 hover:text-teal-600 dark:hover:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/60 rounded-xl transition-colors cursor-pointer"
                    >
                      <Pencil className="w-4 h-4 sm:w-[17px] sm:h-[17px]" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onDeleteExtraIncome(incomeItem.id)}
                    title={t.deleteExtraIncomeTooltip}
                    className="p-1.5 sm:p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-xl transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4 sm:w-[17px] sm:h-[17px]" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Centered Add Extra Income Modal */}
      {isAddModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={handleCloseAddModal}
          role="dialog"
          aria-modal="true"
          aria-label={t.addExtraIncomeModalTitle}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleAddSubmit}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-3xl border border-teal-200 dark:border-teal-800 shadow-2xl space-y-4 transition-colors"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <span className="text-sm sm:text-base font-black text-teal-900 dark:text-teal-300 flex items-center gap-2">
                <span className="p-1.5 bg-teal-50 dark:bg-teal-950/60 rounded-xl text-teal-600 dark:text-teal-400">
                  <Plus className="w-4 h-4" />
                </span>
                {t.addExtraIncomeModalTitle}
              </span>
              <button
                type="button"
                onClick={handleCloseAddModal}
                title={t.closeModal}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
              <div className="sm:col-span-4">
                <label className="block text-3xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                  {t.amountFieldLabel.replace('{currency}', currency)}
                </label>
                <div className="flex items-center bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus-within:border-teal-500 transition-colors">
                  <span className="pl-3.5 pr-1 text-sm font-bold text-slate-400 dark:text-slate-500 select-none shrink-0">
                    {currencySymbol}
                  </span>
                  <input
                    type="text"
                    inputMode={currencyDecimals === 0 ? 'numeric' : 'decimal'}
                    value={amount}
                    onChange={(e) => handleFormattedAmountChange(e, amount, setAmount)}
                    placeholder={currencyDecimals === 0 ? '0' : '0,00'}
                    className="w-full min-w-0 bg-transparent pr-3.5 py-2.5 text-sm font-bold tabular-nums text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden"
                    autoFocus
                    required
                  />
                </div>
              </div>

              <div className="sm:col-span-4">
                <label className="block text-3xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                  {t.categoryFieldLabel}
                </label>
                <div className="flex items-center gap-1.5">
                  <div
                    className="w-3.5 h-3.5 rounded-full shrink-0 shadow-2xs border border-white dark:border-slate-700"
                    style={{ backgroundColor: currentCategoryInfo.color }}
                    title={t.colorTagTitle.replace('{label}', currentCategoryInfo.label)}
                  />
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 focus:outline-hidden focus:border-teal-500 cursor-pointer truncate"
                  >
                    {sortedCategories.map((cat) => {
                      const catInfo = getExtraIncomeCategoryInfo(cat.id, categories, language);
                      return (
                        <option key={cat.id} value={cat.id} className="dark:bg-slate-800 dark:text-white">
                          {catInfo.label}
                          {cat.isCustom && !EXTRA_INCOME_CATEGORIES[cat.id] ? ` (${t.customCategoryTag})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <div className="sm:col-span-4 relative">
                <label className="block text-3xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                  {t.dateFieldLabel}
                </label>
                <MonthCalendarInput
                  value={date}
                  onChange={handleAddDateChange}
                  month={month}
                  year={year}
                  daysInMonth={daysInMonth}
                  language={language}
                  accentColor="teal"
                  required
                />
              </div>

              {/* 4to recuadro: Destino del impacto (Todos los frascos o Un frasco en particular) */}
              <div className="sm:col-span-12 pt-1">
                <label className="block text-3xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                  {t.extraIncomeImpactFieldLabel}
                </label>
                <div
                  role="group"
                  aria-label={t.extraIncomeImpactFieldLabel}
                  data-testid="extra-income-impact-selector"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                >
                  <button
                    type="button"
                    aria-pressed={impactTarget === 'income'}
                    onClick={() => setImpactTarget('income')}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      impactTarget === 'income'
                        ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-500 dark:border-blue-500 text-blue-900 dark:text-blue-100 ring-1 ring-blue-500/30 shadow-2xs'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    <span
                      className={`p-1.5 rounded-lg shrink-0 ${
                        impactTarget === 'income'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-200/80 dark:bg-slate-700 text-blue-600 dark:text-blue-400'
                      }`}
                    >
                      <Wallet className="w-4 h-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-extrabold leading-tight">
                        {t.extraIncomeImpactIncomeLabel}
                      </span>
                      <span className="block text-[11px] font-medium opacity-75 leading-tight mt-0.5">
                        {t.extraIncomeImpactIncomeHint}
                      </span>
                    </span>
                  </button>

                  <div
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all ${
                      impactTarget === 'jar'
                        ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-500 dark:border-teal-500 text-teal-900 dark:text-teal-100 ring-1 ring-teal-500/30 shadow-2xs'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span
                      className={`p-1.5 rounded-lg shrink-0 ${
                        impactTarget === 'jar'
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-200/80 dark:bg-slate-700 text-indigo-600 dark:text-indigo-400'
                      }`}
                    >
                      <JarIcon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <label
                        htmlFor="extra-income-target-jar-select"
                        className="block text-xs font-extrabold leading-tight cursor-pointer"
                      >
                        {t.extraIncomeImpactJarLabel}
                      </label>
                      {activeJarRanges.length > 0 && (
                        <select
                          id="extra-income-target-jar-select"
                          data-testid="extra-income-target-jar-select"
                          value={
                            impactTarget === 'jar'
                              ? String(
                                  activeJarRanges.some((j) => j.number === targetJarNumber)
                                    ? targetJarNumber
                                    : activeJarRanges[0].number
                                )
                              : ''
                          }
                          onChange={(e) => {
                            const rawVal = e.target.value;
                            if (!rawVal) {
                              setImpactTarget('income');
                              setHasCustomTargetJar(false);
                              return;
                            }
                            setImpactTarget('jar');
                            setTargetJarNumber(Number(rawVal));
                            setHasCustomTargetJar(true);
                          }}
                          className={`mt-1 w-full rounded-lg px-2 py-1 text-[11px] font-bold border transition-colors focus:outline-hidden cursor-pointer ${
                            impactTarget === 'jar'
                              ? 'bg-white dark:bg-slate-900 border-teal-400 dark:border-teal-600 text-teal-900 dark:text-teal-100'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-teal-400 focus:border-teal-500'
                          }`}
                        >
                          <option value="" className="dark:bg-slate-800 dark:text-slate-300">
                            {t.extraIncomeSelectJarPlaceholder}
                          </option>
                          {activeJarRanges.map((jar) => (
                            <option key={jar.number} value={String(jar.number)} className="dark:bg-slate-800 dark:text-white">
                              {jar.title}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={handleCloseAddModal}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold transition-colors cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.submitExtraIncomeBtn}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Centered Edit Extra Income Modal */}
      {(() => {
        const editingIncome = editingIncomeId
          ? safeIncomes.find((item) => item && item.id === editingIncomeId) || null
          : null;
        if (!editingIncome) return null;

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150"
            onClick={handleCancelEditIncome}
            role="dialog"
            aria-modal="true"
            aria-label={t.editExtraIncomeModalTitle}
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                handleSaveEditIncome(editingIncome.id);
              }}
              className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-3xl border border-teal-200 dark:border-teal-800 shadow-2xl space-y-4 transition-colors"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <span className="text-sm sm:text-base font-black text-teal-900 dark:text-teal-300 flex items-center gap-2">
                  <span className="p-1.5 bg-teal-50 dark:bg-teal-950/60 rounded-xl text-teal-600 dark:text-teal-400">
                    <Pencil className="w-4 h-4" />
                  </span>
                  {t.editExtraIncomeModalTitle}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteExtraIncome(editingIncome.id);
                      setEditingIncomeId(null);
                    }}
                    title={t.deleteExtraIncomeTooltip}
                    className="text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 px-2.5 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.deleteBtnLabel}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelEditIncome}
                    title={t.closeModal}
                    className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                <div className="sm:col-span-4">
                  <label className="block text-3xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                    {t.amountFieldLabel.replace('{currency}', currency)}
                  </label>
                  <div className="flex items-center bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus-within:border-teal-500 transition-colors">
                    <span className="pl-3.5 pr-1 text-sm font-bold text-slate-400 dark:text-slate-500 select-none shrink-0">
                      {currencySymbol}
                    </span>
                    <input
                      type="text"
                      inputMode={currencyDecimals === 0 ? 'numeric' : 'decimal'}
                      value={editAmount}
                      onChange={(e) => handleFormattedAmountChange(e, editAmount, setEditAmount)}
                      placeholder={currencyDecimals === 0 ? '0' : '0,00'}
                      className="w-full min-w-0 bg-transparent pr-3.5 py-2.5 text-sm font-bold tabular-nums text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden"
                      autoFocus
                      required
                    />
                  </div>
                </div>

                <div className="sm:col-span-4">
                  <label className="block text-3xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                    {t.categoryFieldLabel}
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 focus:outline-hidden focus:border-teal-500 cursor-pointer truncate"
                  >
                    {editCategory && !sortedCategories.some((c) => c.id === editCategory) && (
                      <option value={editCategory} className="dark:bg-slate-800 dark:text-white">
                        {getExtraIncomeCategoryInfo(editCategory, categories, language).label}
                      </option>
                    )}
                    {sortedCategories.map((c) => {
                      const catInfo = getExtraIncomeCategoryInfo(c.id, categories, language);
                      return (
                        <option key={c.id} value={c.id} className="dark:bg-slate-800 dark:text-white">
                          {catInfo.label}
                          {c.isCustom && !EXTRA_INCOME_CATEGORIES[c.id] ? ` (${t.customCategoryTag})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="sm:col-span-4 relative">
                  <label className="block text-3xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                    {t.dateFieldLabel}
                  </label>
                  <MonthCalendarInput
                    value={editDate}
                    onChange={handleEditDateChange}
                    month={month}
                    year={year}
                    daysInMonth={daysInMonth}
                    language={language}
                    accentColor="teal"
                    required
                  />
                </div>

                {/* 4to recuadro en edición: Destino del impacto */}
                <div className="sm:col-span-12 pt-1">
                  <label className="block text-3xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                    {t.extraIncomeImpactFieldLabel}
                  </label>
                  <div
                    role="group"
                    aria-label={t.extraIncomeImpactFieldLabel}
                    data-testid="extra-income-edit-impact-selector"
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                  >
                    <button
                      type="button"
                      aria-pressed={editImpactTarget === 'income'}
                      onClick={() => setEditImpactTarget('income')}
                      className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        editImpactTarget === 'income'
                          ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-500 dark:border-blue-500 text-blue-900 dark:text-blue-100 ring-1 ring-blue-500/30 shadow-2xs'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                      }`}
                    >
                      <span
                        className={`p-1.5 rounded-lg shrink-0 ${
                          editImpactTarget === 'income'
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-200/80 dark:bg-slate-700 text-blue-600 dark:text-blue-400'
                        }`}
                      >
                        <Wallet className="w-4 h-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-extrabold leading-tight">
                          {t.extraIncomeImpactIncomeLabel}
                        </span>
                        <span className="block text-[11px] font-medium opacity-75 leading-tight mt-0.5">
                          {t.extraIncomeImpactIncomeHint}
                        </span>
                      </span>
                    </button>

                    <div
                      className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all ${
                        editImpactTarget === 'jar'
                          ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-500 dark:border-teal-500 text-teal-900 dark:text-teal-100 ring-1 ring-teal-500/30 shadow-2xs'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span
                        className={`p-1.5 rounded-lg shrink-0 ${
                          editImpactTarget === 'jar'
                            ? 'bg-teal-600 text-white'
                            : 'bg-slate-200/80 dark:bg-slate-700 text-indigo-600 dark:text-indigo-400'
                        }`}
                      >
                        <JarIcon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <label
                          htmlFor="extra-income-edit-target-jar-select"
                          className="block text-xs font-extrabold leading-tight cursor-pointer"
                        >
                          {t.extraIncomeImpactJarLabel}
                        </label>
                        {activeJarRanges.length > 0 && (
                          <select
                            id="extra-income-edit-target-jar-select"
                            data-testid="extra-income-edit-target-jar-select"
                            value={
                              editImpactTarget === 'jar'
                                ? String(
                                    activeJarRanges.some((j) => j.number === editTargetJarNumber)
                                      ? editTargetJarNumber
                                      : activeJarRanges[0].number
                                  )
                                : ''
                            }
                            onChange={(e) => {
                              const rawVal = e.target.value;
                              if (!rawVal) {
                                setEditImpactTarget('income');
                                setEditHasCustomTargetJar(false);
                                return;
                              }
                              setEditImpactTarget('jar');
                              setEditTargetJarNumber(Number(rawVal));
                              setEditHasCustomTargetJar(true);
                            }}
                            className={`mt-1 w-full rounded-lg px-2 py-1 text-[11px] font-bold border transition-colors focus:outline-hidden cursor-pointer ${
                              editImpactTarget === 'jar'
                                ? 'bg-white dark:bg-slate-900 border-teal-400 dark:border-teal-600 text-teal-900 dark:text-teal-100'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-teal-400 focus:border-teal-500'
                            }`}
                          >
                            <option value="" className="dark:bg-slate-800 dark:text-slate-300">
                              {t.extraIncomeSelectJarPlaceholder}
                            </option>
                            {activeJarRanges.map((jar) => (
                              <option key={jar.number} value={String(jar.number)} className="dark:bg-slate-800 dark:text-white">
                                {jar.title}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleCancelEditIncome}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold transition-colors cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-xs"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{t.saveChangesBtn}</span>
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Category Manager Modal */}
      <CategoryManagerModal
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
        categories={categories}
        onAddCategory={onAddCategory}
        onUpdateCategoryColor={onUpdateCategoryColor}
        onUpdateCategoryLabel={onUpdateCategoryLabel}
        onDeleteCategory={onDeleteCategory}
        defaultCategoriesMap={EXTRA_INCOME_CATEGORIES}
        categoryResolver={getExtraIncomeCategoryInfo}
        titleContext={t.tabExtraIncomes}
        language={language}
      />
    </div>
  );
};
