import React, { useState, useEffect } from 'react';
import { FixedExpense, CurrencyCode, CategoryInfo } from '../types/budget';
import {
  CATEGORIES,
  CURRENCIES,
  formatCurrency,
  getCategoryInfo,
  parseAmountInput,
  formatAmountForInput,
  formatAmountInputValue,
  computeFormattedCaretIndex,
} from '../utils/currency';
export { parseAmountInput } from '../utils/currency';
import { getTranslations, getSyllableHyphenationLocale, normalizeLanguageCode } from '../utils/languages';
import { CategoryManagerModal } from './CategoryManagerModal';
import { MonthCalendarInput } from './MonthCalendarInput';
import { 
  Plus, 
  Trash2, 
  CheckCircle, 
  Circle, 
  Calendar, 
  Receipt, 
  Search, 
  Palette,
  Pencil,
  Check,
  X
} from 'lucide-react';

interface FixedExpensesSectionProps {
  expenses: FixedExpense[];
  categories: CategoryInfo[];
  currency: CurrencyCode;
  totalIncome: number;
  onAddExpense: (expense: Omit<FixedExpense, 'id'>) => void;
  onDeleteExpense: (id: string) => void;
  onTogglePaid: (id: string) => void;
  onUpdateExpense: (id: string, updated: Partial<FixedExpense>) => void;
  onAddCategory: (category: CategoryInfo) => void;
  onUpdateCategoryColor: (id: string, color: string) => void;
  onUpdateCategoryLabel?: (id: string, label: string) => void;
  onDeleteCategory: (id: string) => void;
  language?: string;
  month?: number;
  year?: number;
  daysInMonth?: number;
  initialAddModalOpen?: boolean;
}

export const FixedExpensesSection: React.FC<FixedExpensesSectionProps> = ({
  expenses,
  categories,
  currency,
  totalIncome,
  onAddExpense,
  onDeleteExpense,
  onTogglePaid,
  onUpdateExpense,
  onAddCategory,
  onUpdateCategoryColor,
  onUpdateCategoryLabel,
  onDeleteCategory,
  language = 'es',
  month,
  year,
  daysInMonth = 31,
  initialAddModalOpen = false,
}) => {
  const t = getTranslations(language);
  const hyphenLocale = getSyllableHyphenationLocale(language);
  const now = new Date();
  const activeMonth = month !== undefined && month !== null ? month : now.getMonth();
  const activeYear = year !== undefined && year !== null ? year : now.getFullYear();

  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<string>(() => categories[0]?.id || 'housing');
  const [dueDate, setDueDate] = useState<string>('');
  const [filterState, setFilterState] = useState<'all' | 'pending' | 'paid'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(initialAddModalOpen);

  // Sync category state when categories change or if current category is invalid
  useEffect(() => {
    if (categories.length > 0 && (!category || !categories.some(c => c.id === category))) {
      setCategory(categories[0].id);
    }
  }, [categories, category]);

  // Editing state for existing fixed expenses
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [editName, setEditName] = useState<string>('');
  const [editAmount, setEditAmount] = useState<string>('');
  const [editCategory, setEditCategory] = useState<string>('');
  const [editDueDate, setEditDueDate] = useState<string>('');

  // Close transient modals and clear draft values when switching months
  useEffect(() => {
    setIsAddModalOpen(false);
    setEditingExpenseId(null);
    setName('');
    setAmount('');
    setDueDate('');
  }, [activeYear, activeMonth]);

  useEffect(() => {
    if (!editingExpenseId && !isAddModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        if (editingExpenseId) {
          setEditingExpenseId(null);
        } else if (isAddModalOpen) {
          setIsAddModalOpen(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editingExpenseId, isAddModalOpen]);

  const handleOpenAddModal = () => {
    setName('');
    setAmount('');
    setDueDate('');
    if (categories.length > 0 && (!category || !categories.some(c => c.id === category))) {
      setCategory(categories[0].id);
    }
    setIsAddModalOpen(true);
  };

  const handleCloseAddModal = () => {
    setIsAddModalOpen(false);
    setName('');
    setAmount('');
    setDueDate('');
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

  const startEditExpense = (expense: FixedExpense) => {
    setEditingExpenseId(expense.id);
    setEditName(expense.name || '');
    setEditAmount(expense.amount ? formatAmountForInput(expense.amount, false, currencyDecimals) : '');
    setEditCategory(expense.category || categories[0]?.id || 'housing');
    if (expense.dueDate) {
      const clampedDay = Math.min(daysInMonth, Math.max(1, Number(expense.dueDate)));
      const monthPrefix = `${activeYear}-${String(activeMonth + 1).padStart(2, '0')}`;
      setEditDueDate(`${monthPrefix}-${String(clampedDay).padStart(2, '0')}`);
    } else {
      setEditDueDate('');
    }
  };

  const handleSaveEditExpense = (id: string) => {
    const finalName = editName.trim();
    if (!finalName) return;
    const numAmount = parseAmountInput(editAmount);
    if (!numAmount || numAmount <= 0) return;
    const trimmedDue = editDueDate.trim();
    let numDueDate: number | undefined;
    if (trimmedDue) {
      const isoMatch = /^\d{4}-\d{2}-(\d{2})$/.exec(trimmedDue);
      const parsedDay = isoMatch ? parseInt(isoMatch[1], 10) : parseInt(trimmedDue, 10);
      if (!isNaN(parsedDay)) {
        numDueDate = Math.min(daysInMonth, Math.max(1, parsedDay));
      }
    }
    onUpdateExpense(id, {
      name: finalName,
      amount: numAmount,
      category: editCategory || categories[0]?.id || 'housing',
      dueDate: numDueDate,
    });
    setEditingExpenseId(null);
  };

  const handleCancelEditExpense = () => {
    setEditingExpenseId(null);
    setEditName('');
    setEditAmount('');
    setEditCategory('');
    setEditDueDate('');
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = name.trim();
    const numAmount = parseAmountInput(amount);
    if (!finalName || !numAmount || numAmount <= 0) return;

    const finalCategory = category || categories[0]?.id || 'housing';
    const trimmedDue = dueDate.trim();
    let numDueDate: number | undefined;
    if (trimmedDue) {
      const isoMatch = /^\d{4}-\d{2}-(\d{2})$/.exec(trimmedDue);
      const parsedDay = isoMatch ? parseInt(isoMatch[1], 10) : parseInt(trimmedDue, 10);
      if (!isNaN(parsedDay)) {
        numDueDate = Math.min(daysInMonth, Math.max(1, parsedDay));
      }
    }

    onAddExpense({
      name: finalName,
      amount: numAmount,
      category: finalCategory,
      dueDate: numDueDate,
      isPaid: false,
    });

    setName('');
    setAmount('');
    setDueDate('');
    setIsAddModalOpen(false);
  };

  // Safe defensively-coalesced expenses
  const safeExpenses = Array.isArray(expenses) ? expenses : [];

  // Sort fixed expenses alphabetically by name
  const filteredExpenses = safeExpenses
    .filter(expense => {
      if (!expense) return false;
      const isPaid = Boolean(expense.isPaid);
      const matchesFilter =
        filterState === 'all' ||
        (filterState === 'paid' && isPaid) ||
        (filterState === 'pending' && !isPaid);

      const expName = String(expense.name || '');
      const matchesSearch = expName.toLowerCase().includes(searchQuery.toLowerCase().trim());
      return matchesFilter && matchesSearch;
    })
    .sort((a, b) => String(a?.name || '').localeCompare(String(b?.name || ''), normalizeLanguageCode(language), { sensitivity: 'base' }));

  // Sort categories alphabetically for dropdown selector
  const sortedCategories = [...(categories || [])].sort((a, b) => {
    const labelA = getCategoryInfo(a.id, categories, language).label;
    const labelB = getCategoryInfo(b.id, categories, language).label;
    return labelA.localeCompare(labelB, normalizeLanguageCode(language), { sensitivity: 'base' });
  });

  const totalFixed = safeExpenses.reduce((sum, e) => sum + (Number(e?.amount) || 0), 0);
  const paidCount = safeExpenses.filter(e => Boolean(e?.isPaid)).length;

  const currentCategoryInfo = getCategoryInfo(category, categories, language);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xs overflow-hidden relative transition-colors">
      
      {/* Section Header */}
      <div className="p-4 sm:p-6 lg:px-5 lg:py-4 pc:p-6 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row items-center md:justify-between text-center md:text-left gap-3 sm:gap-4">
        <div className="relative flex flex-col sm:flex-row items-center justify-center md:justify-start gap-2.5 sm:gap-3 min-w-0 w-full md:w-auto md:flex-1 px-11 sm:px-12 md:px-0">
          <div className="flex items-center justify-center md:justify-start gap-2 sm:gap-2.5 min-w-0 md:flex-1">
            <div className="absolute left-0 top-0 sm:top-1/2 sm:-translate-y-1/2 md:static md:translate-y-0 p-2 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 rounded-xl shrink-0">
              <Receipt className="w-5 h-5" />
            </div>
            <h2 className="text-sm sm:text-lg font-black text-slate-900 dark:text-white leading-tight sm:leading-snug min-w-0 text-center md:text-left md:flex-1">
              <span className="block sm:inline">{t.fixedExpensesTitleLine1}</span>
              <span className="hidden sm:inline"> </span>
              <span className="block sm:inline">{t.fixedExpensesTitleLine2}</span>
            </h2>
          </div>

          {/* Botón de Categorías y Colores debajo en móvil y al lado en escritorio */}
          <button
            type="button"
            onClick={() => setIsCategoryModalOpen(true)}
            className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold rounded-xl transition-colors cursor-pointer shadow-2xs text-xs shrink-0 self-center whitespace-nowrap"
            title={t.categoriesAndColorsBtn}
          >
            <Palette className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="leading-tight whitespace-nowrap">{t.categoriesAndColorsBtn}</span>
          </button>
        </div>

        {/* Summary stats */}
        <div className="flex items-center justify-center md:justify-end gap-4 text-xs font-medium w-full md:w-auto pt-2 sm:pt-2.5 md:pt-0 border-t md:border-t-0 border-slate-100 dark:border-slate-800 shrink-0">
          <div className="text-center md:text-right">
            <span className="text-slate-400 dark:text-slate-500 block text-2xs uppercase tracking-wider font-semibold">{t.fixedTotalMonthly}</span>
            <span className="text-slate-900 dark:text-white font-black text-sm sm:text-base tabular-nums">
              {formatCurrency(totalFixed, currency)}
            </span>
          </div>

          <div className="h-8 w-px bg-slate-200 dark:bg-slate-700" />

          <div className="text-center md:text-left">
            <span className="text-slate-400 dark:text-slate-500 block text-2xs uppercase tracking-wider font-semibold">{t.paidStatus}</span>
            <span className="text-emerald-700 dark:text-emerald-400 font-black text-xs sm:text-sm">
              {paidCount} / {safeExpenses.length}
            </span>
          </div>
        </div>
      </div>

      {/* Unified Load Action Bar (Mobile & small screens only; moved into Filter bar on web md+) */}
      <div className="px-4 sm:px-6 py-3 bg-slate-50/70 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 flex md:hidden items-center justify-between sm:justify-center gap-3">
        <button
          type="button"
          onClick={handleOpenAddModal}
          data-testid="fixed-expenses-add-trigger"
          className="w-full sm:w-auto sm:min-w-[200px] min-h-[42px] inline-flex items-center justify-center bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white text-xs sm:text-sm font-black tracking-wide py-2.5 px-5 sm:px-8 rounded-xl transition-all shadow-xs cursor-pointer whitespace-nowrap shrink-0 focus:outline-hidden focus:ring-2 focus:ring-blue-500/40"
        >
          <span>{t.addExpenseTriggerBtn}</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="px-4 sm:px-6 lg:px-5 pc:px-6 py-3 lg:py-2.5 pc:py-3 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row lg:grid lg:grid-cols-[1fr_auto_1fr] items-stretch sm:items-center justify-between gap-2.5 sm:gap-3 lg:gap-4 text-xs">
        
        {/* Segmented Filter */}
        <div
          data-testid="fixed-expenses-filter-tabs"
          className="flex items-center gap-0.5 sm:gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-full sm:w-auto shrink-0 lg:justify-self-start"
        >
          <button
            type="button"
            onClick={() => setFilterState('all')}
            className={`flex-auto sm:flex-initial min-w-0 px-1 min-[360px]:px-2 sm:px-2.5 md:px-3 py-1.5 rounded-lg text-[10.5px] min-[360px]:text-[11px] sm:text-xs font-bold tabular-nums transition-colors cursor-pointer whitespace-nowrap text-center ${
              filterState === 'all' 
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs font-extrabold' 
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.filterAll} ({safeExpenses.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterState('pending')}
            className={`flex-auto sm:flex-initial min-w-0 px-1 min-[360px]:px-2 sm:px-2.5 md:px-3 py-1.5 rounded-lg text-[10.5px] min-[360px]:text-[11px] sm:text-xs font-bold tabular-nums transition-colors cursor-pointer whitespace-nowrap text-center ${
              filterState === 'pending' 
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs font-extrabold' 
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.filterPending} ({safeExpenses.filter(e => !e?.isPaid).length})
          </button>
          <button
            type="button"
            onClick={() => setFilterState('paid')}
            className={`flex-auto sm:flex-initial min-w-0 px-1 min-[360px]:px-2 sm:px-2.5 md:px-3 py-1.5 rounded-lg text-[10.5px] min-[360px]:text-[11px] sm:text-xs font-bold tabular-nums transition-colors cursor-pointer whitespace-nowrap text-center ${
              filterState === 'paid' 
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs font-extrabold' 
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.filterPaid} ({paidCount})
          </button>
        </div>

        {/* Live Search: right on sm (<md), centered on web (md+) */}
        <div className="w-full sm:w-48 md:w-auto md:flex-1 md:flex md:justify-center lg:flex-none lg:justify-self-center">
          <div className="relative w-full md:max-w-[205px] lg:w-56 lg:max-w-none xl:w-64 pc:w-72">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder={t.searchFixedPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 md:py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-hidden focus:bg-white dark:focus:bg-slate-750"
            />
          </div>
        </div>

        {/* Web-only CARGAR + Button replacing the right search slot */}
        <button
          type="button"
          onClick={handleOpenAddModal}
          className="hidden md:inline-flex items-center justify-center bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white text-xs sm:text-sm font-black tracking-wide py-2 px-6 md:min-w-[175px] lg:w-full lg:max-w-[215px] xl:max-w-[260px] pc:max-w-[320px] rounded-xl transition-all shadow-sm cursor-pointer whitespace-nowrap shrink-0 lg:justify-self-end focus:outline-hidden focus:ring-2 focus:ring-blue-500/40"
        >
          <span>{t.addExpenseTriggerBtn}</span>
        </button>

      </div>

      {/* Expense List */}
      <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 lg:max-h-72 xl:max-h-80 pc:max-h-96 overflow-y-auto no-scrollbar">
        {filteredExpenses.length === 0 ? (
          <div className="py-12 text-center px-4">
            <Receipt className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">{t.noFixedExpenses}</p>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
              {t.noMatchingFixed}
            </p>
          </div>
        ) : (
          filteredExpenses.map((expense) => {
            const cat = getCategoryInfo(expense.category, categories, language);
            const pctOfIncome = totalIncome > 0 ? ((expense.amount / totalIncome) * 100).toFixed(1) : '0';

            return (
              <div
                key={expense.id}
                data-testid="fixed-expense-item"
                className={`px-4 py-4 sm:px-5 sm:py-4.5 lg:py-3 pc:py-4.5 flex items-center justify-between gap-3 sm:gap-4 hover:bg-slate-50/80 dark:hover:bg-slate-850/60 transition-colors ${
                  expense.isPaid ? 'bg-emerald-50/25 dark:bg-emerald-950/20' : ''
                }`}
              >
                {/* Checkbox & Concept */}
                <div className="flex items-center gap-3 sm:gap-3.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onTogglePaid(expense.id)}
                    title={expense.isPaid ? t.markPending : t.markPaid}
                    className="text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer shrink-0 flex items-center justify-center"
                  >
                    {expense.isPaid ? (
                      <CheckCircle className="w-5 h-5 sm:w-[22px] sm:h-[22px] text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Circle className="w-5 h-5 sm:w-[22px] sm:h-[22px] text-slate-300 dark:text-slate-600" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p
                      lang={hyphenLocale || undefined}
                      className={`text-[15px] sm:text-base font-bold text-slate-900 dark:text-white leading-snug whitespace-normal break-words${hyphenLocale ? ' hyphens-auto' : ''}`}
                    >
                      {expense.name}
                    </p>

                    <div className="flex items-center gap-x-2.5 gap-y-1 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 flex-wrap min-w-0">
                      {/* Dynamic Category Badge with custom color (never overlaps value) */}
                      <span 
                        className="inline-flex items-center justify-center gap-1.5 font-semibold px-2 py-0.5 rounded-md border text-[11px] sm:text-xs leading-tight text-center max-w-full min-w-0"
                        style={{ 
                          backgroundColor: `${cat.color}15`, 
                          color: cat.color,
                          borderColor: `${cat.color}35`
                        }}
                      >
                        <span 
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="break-words text-center">{cat.label}</span>
                      </span>

                      {expense.dueDate ? (
                        <>
                          <span aria-hidden="true" className="hidden sm:inline">·</span>
                          <span className="inline-flex items-center gap-1 whitespace-nowrap">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{t.dueDayShort} {expense.dueDate}</span>
                          </span>
                        </>
                      ) : null}
                      <span aria-hidden="true" className="hidden sm:inline">·</span>
                      <span className="hidden sm:inline whitespace-nowrap">{pctOfIncome}{t.percentOfIncome}</span>
                    </div>
                  </div>
                </div>

                {/* Amount (with PAGADO badge centered below) and actions */}
                <div className="flex items-center gap-2 sm:gap-3.5 shrink-0">
                  <div className="flex flex-col items-center justify-center text-center shrink-0">
                    <span className="text-[15px] sm:text-base font-black tabular-nums leading-tight text-slate-900 dark:text-white whitespace-nowrap">
                      {formatCurrency(expense.amount, currency)}
                    </span>
                    {expense.isPaid && (
                      <span className="mt-1 inline-flex items-center justify-center text-[11px] leading-none text-emerald-700 dark:text-emerald-300 font-extrabold uppercase tracking-wide bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200/70 dark:border-emerald-800/60 px-2 py-0.5 rounded">
                        {t.paidStatus}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditExpense(expense)}
                      title={t.editFixedTooltip}
                      className="p-1.5 sm:p-2 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-xl transition-colors cursor-pointer shrink-0"
                    >
                      <Pencil className="w-4 h-4 sm:w-[17px] sm:h-[17px]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteExpense(expense.id)}
                      title={t.deleteExpense}
                      className="p-1.5 sm:p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-xl transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4 sm:w-[17px] sm:h-[17px]" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Centered Add Fixed Expense Modal */}
      {isAddModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={handleCloseAddModal}
          role="dialog"
          aria-modal="true"
          aria-label={t.addFixedModalTitle}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleAddSubmit}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-3xl border border-blue-200 dark:border-blue-800 shadow-2xl space-y-4 transition-colors"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <span className="text-sm sm:text-base font-black text-blue-900 dark:text-blue-300 flex items-center gap-2">
                <span className="p-1.5 bg-blue-50 dark:bg-blue-950/60 rounded-xl text-blue-600 dark:text-blue-400">
                  <Plus className="w-4 h-4" />
                </span>
                {t.addFixedModalTitle}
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
              {/* Concepto / Nombre */}
              <div className="sm:col-span-12">
                <label className="block text-3xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                  {t.conceptFieldLabel}
                </label>
                <input
                  type="text"
                  maxLength={150}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t.expenseConceptPlaceholder}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:border-blue-500"
                  autoFocus
                  required
                />
              </div>

              {/* Monto */}
              <div className="sm:col-span-4">
                <label className="block text-3xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                  {t.amountFieldLabel.replace('{currency}', currency)}
                </label>
                <div className="flex items-center bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus-within:border-blue-500 transition-colors">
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
                    required
                  />
                </div>
              </div>

              {/* Categoría */}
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
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 focus:outline-hidden focus:border-blue-500 cursor-pointer truncate"
                  >
                    {sortedCategories.map((cat) => {
                      const catInfo = getCategoryInfo(cat.id, categories, language);
                      return (
                        <option key={cat.id} value={cat.id} className="dark:bg-slate-800 dark:text-white">
                          {catInfo.label}{cat.isCustom && !CATEGORIES[cat.id] ? ` (${t.customCategoryTag})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              {/* Fecha de vencimiento (solo calendario del mes en curso e idioma seleccionado en NITA) */}
              <div className="sm:col-span-4 relative">
                <label className="block text-3xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                  {t.dateFieldLabel}
                </label>
                <MonthCalendarInput
                  value={dueDate}
                  onChange={setDueDate}
                  month={activeMonth}
                  year={activeYear}
                  daysInMonth={daysInMonth}
                  language={language}
                  ariaLabel={`${t.dueDayShort} (${t.optionalSuffix})`}
                  title={`${t.dueDatePlaceholder.replace('1-31', `1-${daysInMonth}`)} (${t.optionalSuffix})`}
                  accentColor="blue"
                />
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
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.submitExpenseBtn}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Centered Edit Fixed Expense Modal */}
      {(() => {
        const editingExpense = editingExpenseId
          ? safeExpenses.find((e) => e && e.id === editingExpenseId) || null
          : null;
        if (!editingExpense) return null;

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150"
            onClick={handleCancelEditExpense}
            role="dialog"
            aria-modal="true"
            aria-label={t.editFixedModalTitle}
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                handleSaveEditExpense(editingExpense.id);
              }}
              className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-3xl border border-blue-200 dark:border-blue-800 shadow-2xl space-y-4 transition-colors"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <span className="text-sm sm:text-base font-black text-blue-900 dark:text-blue-300 flex items-center gap-2">
                  <span className="p-1.5 bg-blue-50 dark:bg-blue-950/60 rounded-xl text-blue-600 dark:text-blue-400">
                    <Pencil className="w-4 h-4" />
                  </span>
                  {t.editFixedModalTitle}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteExpense(editingExpense.id);
                      setEditingExpenseId(null);
                    }}
                    title={t.deleteExpense}
                    className="text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 px-2.5 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.deleteBtnLabel}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelEditExpense}
                    title={t.closeModal}
                    className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                {/* Concepto / Nombre */}
                <div className="sm:col-span-12">
                  <label className="block text-3xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                    {t.conceptFieldLabel}
                  </label>
                  <input
                    type="text"
                    maxLength={150}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder={t.conceptFieldLabel}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-white focus:outline-hidden focus:border-blue-500"
                    autoFocus
                    required
                  />
                </div>

                {/* Monto */}
                <div className="sm:col-span-4">
                  <label className="block text-3xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                    {t.amountFieldLabel.replace('{currency}', currency)}
                  </label>
                  <div className="flex items-center bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus-within:border-blue-500 transition-colors">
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
                      required
                    />
                  </div>
                </div>

                {/* Categoría */}
                <div className="sm:col-span-4">
                  <label className="block text-3xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                    {t.categoryFieldLabel}
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 focus:outline-hidden focus:border-blue-500 cursor-pointer truncate"
                  >
                    {editCategory && !sortedCategories.some(c => c.id === editCategory) && (
                      <option value={editCategory} className="dark:bg-slate-800 dark:text-white">
                        {getCategoryInfo(editCategory, categories, language).label}
                      </option>
                    )}
                    {sortedCategories.map((c) => {
                      const catInfo = getCategoryInfo(c.id, categories, language);
                      return (
                        <option key={c.id} value={c.id} className="dark:bg-slate-800 dark:text-white">
                          {catInfo.label}{c.isCustom && !CATEGORIES[c.id] ? ` (${t.customCategoryTag})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* Fecha de vencimiento (solo calendario del mes en curso e idioma seleccionado en NITA) */}
                <div className="sm:col-span-4 relative">
                  <label className="block text-3xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                    {t.dateFieldLabel}
                  </label>
                  <MonthCalendarInput
                    value={editDueDate}
                    onChange={setEditDueDate}
                    month={activeMonth}
                    year={activeYear}
                    daysInMonth={daysInMonth}
                    language={language}
                    ariaLabel={`${t.dueDayShort} (${t.optionalSuffix})`}
                    title={`${t.dueDatePlaceholder.replace('1-31', `1-${daysInMonth}`)} (${t.optionalSuffix})`}
                    accentColor="blue"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleCancelEditExpense}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold transition-colors cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-xs"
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
        titleContext={t.tabFixed}
        language={language}
      />

    </div>
  );
};
