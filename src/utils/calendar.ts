import { 
  WeekBreakdown, 
  VariableExpense, 
  ExtraIncome,
  MonthCalculationDetails, 
  Frasco, 
  FiveJarsCalculation,
  ExtraDaysPosition 
} from '../types/budget';

export const MONTH_NAMES_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

export const DAY_NAMES_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

/**
 * Returns exact days count in a given month (0-indexed month) and year
 */
export function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

/**
 * Normalizes an ISO YYYY-MM-DD date string to valid calendar bounds for that year/month
 * (e.g. '2026-02-30' -> '2026-02-28'). Returns null if the format or year/month is invalid.
 */
export function normalizeIsoDateToMonthBounds(dateStr: string): string | null {
  if (typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim().split('T')[0].split(' ')[0];
  const match = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(trimmed);
  if (!match) return null;
  const year = parseInt(match[1], 10);
  const monthIndex = parseInt(match[2], 10) - 1;
  const rawDay = parseInt(match[3], 10);
  if (year < 1970 || year > 2200) return null;
  const maxDay = getDaysInMonth(year, monthIndex);
  const clampedDay = Math.min(maxDay, Math.max(1, rawDay));
  return `${String(year).padStart(4, '0')}-${match[2]}-${String(clampedDay).padStart(2, '0')}`;
}

/**
 * Calculates exact weeks as a float
 */
export function getExactWeeksInMonth(year: number, month: number): number {
  const days = getDaysInMonth(year, month);
  return days / 7;
}

export const FIXED_EXPENSE_JAR_OFFSET_KEY_BASE = 100;

export interface MonthJarRange {
  number: number;
  title: string;
  startDay: number;
  endDay: number;
  daysCount: number;
  isExtraDaysJar: boolean;
}

export function getMonthJarRanges(
  year: number,
  month: number,
  extraDaysPosition: ExtraDaysPosition = 'end',
  labels?: {
    extraDaysTitle?: string;
    weekPrefix?: string;
  }
): MonthJarRange[] {
  const daysInMonth = getDaysInMonth(year, month);
  const extraDays = Math.max(0, daysInMonth - 28);
  const extraDaysTitle = labels?.extraDaysTitle || 'Días Extras';
  const weekPrefix = labels?.weekPrefix || 'Semana';

  if (extraDays === 0) {
    return [
      { number: 2, title: `${weekPrefix} 1`, startDay: 1, endDay: 7, daysCount: 7, isExtraDaysJar: false },
      { number: 3, title: `${weekPrefix} 2`, startDay: 8, endDay: 14, daysCount: 7, isExtraDaysJar: false },
      { number: 4, title: `${weekPrefix} 3`, startDay: 15, endDay: 21, daysCount: 7, isExtraDaysJar: false },
      { number: 5, title: `${weekPrefix} 4`, startDay: 22, endDay: 28, daysCount: 7, isExtraDaysJar: false },
    ];
  }

  const jar1Start = extraDaysPosition === 'start' ? 1 : 29;
  const jar1End = extraDaysPosition === 'start' ? extraDays : daysInMonth;

  const extraDaysRange: MonthJarRange = {
    number: 1,
    title: extraDaysTitle,
    startDay: jar1Start,
    endDay: jar1End,
    daysCount: extraDays,
    isExtraDaysJar: true,
  };

  if (extraDaysPosition === 'start') {
    const offset = extraDays;
    return [
      extraDaysRange,
      { number: 2, title: `${weekPrefix} 1`, startDay: offset + 1, endDay: offset + 7, daysCount: 7, isExtraDaysJar: false },
      { number: 3, title: `${weekPrefix} 2`, startDay: offset + 8, endDay: offset + 14, daysCount: 7, isExtraDaysJar: false },
      { number: 4, title: `${weekPrefix} 3`, startDay: offset + 15, endDay: offset + 21, daysCount: 7, isExtraDaysJar: false },
      { number: 5, title: `${weekPrefix} 4`, startDay: offset + 22, endDay: daysInMonth, daysCount: 7, isExtraDaysJar: false },
    ];
  }

  return [
    { number: 2, title: `${weekPrefix} 1`, startDay: 1, endDay: 7, daysCount: 7, isExtraDaysJar: false },
    { number: 3, title: `${weekPrefix} 2`, startDay: 8, endDay: 14, daysCount: 7, isExtraDaysJar: false },
    { number: 4, title: `${weekPrefix} 3`, startDay: 15, endDay: 21, daysCount: 7, isExtraDaysJar: false },
    { number: 5, title: `${weekPrefix} 4`, startDay: 22, endDay: 28, daysCount: 7, isExtraDaysJar: false },
    extraDaysRange,
  ];
}

export function findJarRangeForDate(
  dateStr: string,
  fallbackYear: number,
  fallbackMonth: number,
  extraDaysPosition: ExtraDaysPosition = 'end',
  labels?: {
    extraDaysTitle?: string;
    weekPrefix?: string;
  }
): MonthJarRange | null {
  const normalized = normalizeIsoDateToMonthBounds(dateStr);
  if (!normalized) return null;
  const [y, m, d] = normalized.split('-').map(Number);
  const targetYear = Number.isFinite(y) ? y : fallbackYear;
  const targetMonth = Number.isFinite(m) ? m - 1 : fallbackMonth;
  const ranges = getMonthJarRanges(targetYear, targetMonth, extraDaysPosition, labels);
  return (
    ranges.find(r => r.daysCount > 0 && r.startDay > 0 && d >= r.startDay && d <= r.endDay) || null
  );
}

export function hasOverbudgetJarAdjustments(jarAdjustments?: Record<number, number>): boolean {
  if (!jarAdjustments) return false;
  return [1, 2, 3, 4, 5].some(num => Math.abs(Number(jarAdjustments[num]) || 0) > 0.005);
}

export function clearOverbudgetJarAdjustments(
  jarAdjustments?: Record<number, number>
): Record<number, number> | undefined {
  if (!jarAdjustments) return undefined;
  const next: Record<number, number> = {};
  for (const [rawKey, val] of Object.entries(jarAdjustments)) {
    const numKey = Number(rawKey);
    if (numKey >= 1 && numKey <= 5) continue;
    if (typeof val === 'number' && !isNaN(val) && Math.abs(val) >= 1e-6) {
      next[numKey] = val;
    }
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

export function revertCrossMonthOverbudgetTransfer(
  nextMonthYear: number,
  nextMonthIndex: number,
  diff: number,
  nextJarAdjustments?: Record<number, number>
): Record<number, number> | undefined {
  if (!nextJarAdjustments) return undefined;
  if (!Number.isFinite(diff) || diff <= 0) return nextJarAdjustments;
  if (
    !Number.isFinite(nextMonthYear) ||
    !Number.isFinite(nextMonthIndex) ||
    nextMonthIndex < 0 ||
    nextMonthIndex > 11
  ) {
    return clearOverbudgetJarAdjustments(nextJarAdjustments);
  }

  const nextDaysInMonth = getDaysInMonth(nextMonthYear, nextMonthIndex);
  const nextExtraDays = Math.max(0, nextDaysInMonth - 28);
  const nextActiveJars = nextExtraDays > 0 ? [1, 2, 3, 4, 5] : [2, 3, 4, 5];
  const refundPerJar = diff / nextActiveJars.length;

  const next: Record<number, number> = { ...nextJarAdjustments };
  for (const jarNum of nextActiveJars) {
    if (next[jarNum] === undefined) continue;
    const restored = (Number(next[jarNum]) || 0) + refundPerJar;
    if (Math.abs(restored) < 1e-6) {
      delete next[jarNum];
    } else {
      next[jarNum] = restored;
    }
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

export interface JarAdjustmentLog {
  date: string;
  exceededJarTitle: string;
  diff: number;
  transferredToNextMonth?: boolean;
  nextMonthKey?: string;
}

export function resolveOverbudgetJarAdjustmentLog(params: {
  prevLog?: JarAdjustmentLog;
  date: string;
  exceededJarTitle: string;
  diff: number;
  transferredToNextMonth: boolean;
  nextMonthKey?: string;
}): JarAdjustmentLog {
  const { prevLog, date, exceededJarTitle, diff, transferredToNextMonth, nextMonthKey } = params;

  if (transferredToNextMonth && nextMonthKey) {
    const accumulatedDiff =
      prevLog?.transferredToNextMonth && prevLog.nextMonthKey === nextMonthKey
        ? (Number(prevLog.diff) || 0) + diff
        : diff;
    return {
      date,
      exceededJarTitle,
      diff: accumulatedDiff,
      transferredToNextMonth: true,
      nextMonthKey,
    };
  }

  // Preservar los metadatos de traspaso al mes siguiente si ya hubo un traspaso previo
  // en el mismo mes, manteniendo estrictamente las 5 claves permitidas por firestore.rules.
  if (prevLog?.transferredToNextMonth && prevLog.nextMonthKey) {
    return {
      date,
      exceededJarTitle,
      diff: Number(prevLog.diff) || 0,
      transferredToNextMonth: true,
      nextMonthKey: prevLog.nextMonthKey,
    };
  }

  return {
    date,
    exceededJarTitle,
    diff,
    transferredToNextMonth: false,
  };
}

/**
 * Cuando un gasto fijo se modifica dentro del mes en curso (ej. día 12),
 * congela la asignación de los frascos ya finalizados (endDay < referenceDay)
 * y traslada la totalidad de la variación neta hacia los frascos presentes y futuros
 * en proporción a sus días.
 */
export function calculateMidMonthFixedExpenseJarAdjustments(
  year: number,
  month: number,
  previousRemaining: number,
  nextRemaining: number,
  extraDaysPosition: ExtraDaysPosition = 'end',
  currentJarAdjustments?: Record<number, number>,
  referenceDay?: number | null
): Record<number, number> | undefined {
  const netRemainingDelta = nextRemaining - previousRemaining;
  if (Math.abs(netRemainingDelta) < 1e-9) {
    return currentJarAdjustments;
  }

  const effectiveDay = referenceDay !== undefined ? referenceDay : getCurrentDayIfActive(year, month);
  if (effectiveDay === null || effectiveDay <= 0) {
    return currentJarAdjustments;
  }

  const daysInMonth = getDaysInMonth(year, month);
  if (daysInMonth <= 0) {
    return currentJarAdjustments;
  }

  const activeJars = getMonthJarRanges(year, month, extraDaysPosition).filter(j => j.daysCount > 0);
  const pastJars = activeJars.filter(j => j.endDay < effectiveDay);
  const presentAndFutureJars = activeJars.filter(j => j.endDay >= effectiveDay);

  if (pastJars.length === 0 || presentAndFutureJars.length === 0) {
    return currentJarAdjustments;
  }

  const totalPastDays = pastJars.reduce((sum, j) => sum + j.daysCount, 0);
  const totalFutureDays = presentAndFutureJars.reduce((sum, j) => sum + j.daysCount, 0);
  if (totalPastDays <= 0 || totalFutureDays <= 0) {
    return currentJarAdjustments;
  }

  const compensationFromPast = netRemainingDelta * (totalPastDays / daysInMonth);
  const nextAdjustments: Record<number, number> = { ...(currentJarAdjustments || {}) };

  for (const p of pastJars) {
    const autoShiftPast = netRemainingDelta * (p.daysCount / daysInMonth);
    const key = FIXED_EXPENSE_JAR_OFFSET_KEY_BASE + p.number;
    const updatedVal = (nextAdjustments[key] || 0) - autoShiftPast;
    if (Math.abs(updatedVal) < 1e-6) {
      delete nextAdjustments[key];
    } else {
      nextAdjustments[key] = updatedVal;
    }
  }

  for (const f of presentAndFutureJars) {
    const shareOfCompensation = compensationFromPast * (f.daysCount / totalFutureDays);
    const key = FIXED_EXPENSE_JAR_OFFSET_KEY_BASE + f.number;
    const updatedVal = (nextAdjustments[key] || 0) + shareOfCompensation;
    if (Math.abs(updatedVal) < 1e-6) {
      delete nextAdjustments[key];
    } else {
      nextAdjustments[key] = updatedVal;
    }
  }

  return Object.keys(nextAdjustments).length > 0 ? nextAdjustments : undefined;
}

export function recalculateMonthFixedExpensesWithJarProtection(params: {
  year: number;
  month: number;
  income: number;
  savingsRate: number;
  previousFixedExpenses: Array<{ amount?: number }>;
  nextFixedExpenses: Array<{ amount?: number }>;
  extraDaysPosition?: ExtraDaysPosition;
  currentJarAdjustments?: Record<number, number>;
  referenceDay?: number | null;
}): Record<number, number> | undefined {
  const monthIncome = Number(params.income) || 0;
  const monthSavings = (monthIncome * (Number(params.savingsRate) || 0)) / 100;
  const prevTotalFixed = (params.previousFixedExpenses || []).reduce(
    (sum, item) => sum + (Number(item?.amount) || 0),
    0
  );
  const nextTotalFixed = (params.nextFixedExpenses || []).reduce(
    (sum, item) => sum + (Number(item?.amount) || 0),
    0
  );
  const prevRemaining = Math.max(0, monthIncome - prevTotalFixed - monthSavings);
  const nextRemaining = Math.max(0, monthIncome - nextTotalFixed - monthSavings);

  return calculateMidMonthFixedExpenseJarAdjustments(
    params.year,
    params.month,
    prevRemaining,
    nextRemaining,
    params.extraDaysPosition || 'end',
    params.currentJarAdjustments,
    params.referenceDay
  );
}

export function recalculateMonthIncomeChangeWithJarProtection(params: {
  year: number;
  month: number;
  previousIncome: number;
  nextIncome: number;
  savingsRate: number;
  fixedExpenses: Array<{ amount?: number }>;
  extraDaysPosition?: ExtraDaysPosition;
  currentJarAdjustments?: Record<number, number>;
  referenceDay?: number | null;
}): Record<number, number> | undefined {
  const safeSavingsRate = Number(params.savingsRate) || 0;
  const prevIncome = Math.max(0, Number(params.previousIncome) || 0);
  const nextIncome = Math.max(0, Number(params.nextIncome) || 0);
  const totalFixed = (params.fixedExpenses || []).reduce(
    (sum, item) => sum + (Number(item?.amount) || 0),
    0
  );
  const prevSavings = (prevIncome * safeSavingsRate) / 100;
  const nextSavings = (nextIncome * safeSavingsRate) / 100;
  const prevRemaining = Math.max(0, prevIncome - totalFixed - prevSavings);
  const nextRemaining = Math.max(0, nextIncome - totalFixed - nextSavings);

  return calculateMidMonthFixedExpenseJarAdjustments(
    params.year,
    params.month,
    prevRemaining,
    nextRemaining,
    params.extraDaysPosition || 'end',
    params.currentJarAdjustments,
    params.referenceDay
  );
}

export function computeTotalMonthlyIncome(
  distributableIncome: number,
  extraIncomes: ExtraIncome[] = []
): number {
  const safeDistributable = Math.max(0, Number(distributableIncome) || 0);
  const jarSpecificTotal = Array.isArray(extraIncomes)
    ? extraIncomes
        .filter(ei => ei && (ei.impactTarget ?? 'jar') === 'jar')
        .reduce((sum, ei) => {
          const amt = Number(ei.amount);
          return sum + (Number.isFinite(amt) && amt >= 0 ? amt : 0);
        }, 0)
    : 0;
  return safeDistributable + jarSpecificTotal;
}

/**
 * Calculates the exact 5-jar distribution requested by the user:
 * - El mes se divide en 5 frascos:
 *   - Frasco Nº 1: Días extras (díasDelMes - 28), aplicables al INICIO o al FINAL del mes.
 *   - Frascos Nº 2, 3, 4 y 5: Las 4 semanas de 7 días completas.
 */
export function calculateFiveJars(
  year: number,
  month: number,
  baseAmount: number,
  calculationBaseType: 'income' | 'remaining',
  variableExpenses: VariableExpense[],
  extraDaysPosition: ExtraDaysPosition = 'end',
  labels?: {
    extraDaysTitle?: string;
    weekPrefix?: string;
    noExtraDaysSubtitle?: string;
    daysCountSingular?: string;
    daysCountPlural?: string;
    daysRangeTemplate?: string;
    extraDaysFormula?: string;
    weeklyJarFormula?: string;
    noExtraDaysFormula?: string;
  },
  jarAdjustments?: Record<number, number>,
  extraIncomes: ExtraIncome[] = [],
  savingsRate: number = 0
): FiveJarsCalculation {
  const daysInMonth = getDaysInMonth(year, month);
  const extraDays = Math.max(0, daysInMonth - 28);
  const dailyValue = daysInMonth > 0 ? baseAmount / daysInMonth : 0;
  const jar1Amount = dailyValue * extraDays;
  const restAmount = baseAmount - jar1Amount;
  const weeklyJarAmount = restAmount / 4;

  const noExtraDaysSubtitle = labels?.noExtraDaysSubtitle || 'Sin días extras (mes exacto de 28 días)';
  const daysRangeTemplate = labels?.daysRangeTemplate || 'Días {start} al {end}';
  const extraDaysFormulaTemplate = labels?.extraDaysFormula || '(Gastos Variables / {daysInMonth}) × {extraDays}';
  const weeklyJarFormulaText = labels?.weeklyJarFormula || '(Gastos Variables - Días Extras) / 4';
  const noExtraDaysFormulaText = labels?.noExtraDaysFormula || '0 (28 días)';

  const formatDaysRange = (start: number, end: number) =>
    daysRangeTemplate.replace('{start}', String(start)).replace('{end}', String(end));

  const helperFilterAmount = (
    items: Array<{ date?: string; amount?: number }>,
    startDay: number,
    endDay: number
  ) => {
    if (startDay <= 0 || endDay <= 0 || !Array.isArray(items)) return 0;
    return items
      .filter(item => {
        if (!item?.date) return false;
        const normalizedDate = normalizeIsoDateToMonthBounds(item.date);
        if (normalizedDate) {
          const [expYear, expMonth, expDay] = normalizedDate.split('-').map(Number);
          return expYear === year && (expMonth - 1) === month && expDay >= startDay && expDay <= endDay;
        }
        const [expYear, expMonth, rawDay] = item.date.split('-').map(Number);
        if (!Number.isFinite(expYear) || !Number.isFinite(expMonth) || !Number.isFinite(rawDay)) return false;
        const expDay = Math.min(daysInMonth, Math.max(1, rawDay));
        return expYear === year && (expMonth - 1) === month && expDay >= startDay && expDay <= endDay;
      })
      .reduce((sum, item) => {
        const amt = Number(item.amount);
        return sum + (Number.isFinite(amt) && amt >= 0 ? amt : 0);
      }, 0);
  };

  const jarExtraIncomes = Array.isArray(extraIncomes)
    ? extraIncomes.filter(ei => ei && (ei.impactTarget ?? 'jar') === 'jar')
    : [];
  const safeSavingsRate = Number.isFinite(Number(savingsRate))
    ? Math.min(100, Math.max(0, Number(savingsRate)))
    : 0;
  const jarExtraNetFactor = Math.max(0, 1 - safeSavingsRate / 100);

  const ranges = getMonthJarRanges(year, month, extraDaysPosition, labels);
  const activeJarNumbers = new Set(
    ranges.filter(r => r.daysCount > 0).map(r => r.number)
  );

  const helperFilterExtraIncomeForJar = (targetRange: MonthJarRange) => {
    if (targetRange.daysCount <= 0 || targetRange.startDay <= 0 || targetRange.endDay <= 0) {
      return 0;
    }
    return jarExtraIncomes
      .filter(ei => {
        const explicitJar = Number(ei.targetJarNumber);
        if (Number.isInteger(explicitJar) && activeJarNumbers.has(explicitJar)) {
          return explicitJar === targetRange.number;
        }
        if (!ei?.date) return false;
        const normalizedDate = normalizeIsoDateToMonthBounds(ei.date);
        if (normalizedDate) {
          const [expYear, expMonth, expDay] = normalizedDate.split('-').map(Number);
          return (
            expYear === year &&
            expMonth - 1 === month &&
            expDay >= targetRange.startDay &&
            expDay <= targetRange.endDay
          );
        }
        const [expYear, expMonth, rawDay] = ei.date.split('-').map(Number);
        if (!Number.isFinite(expYear) || !Number.isFinite(expMonth) || !Number.isFinite(rawDay)) {
          return false;
        }
        const expDay = Math.min(daysInMonth, Math.max(1, rawDay));
        return (
          expYear === year &&
          expMonth - 1 === month &&
          expDay >= targetRange.startDay &&
          expDay <= targetRange.endDay
        );
      })
      .reduce((sum, ei) => {
        const amt = Number(ei.amount);
        return sum + (Number.isFinite(amt) && amt >= 0 ? amt * jarExtraNetFactor : 0);
      }, 0);
  };

  const rawEntries = ranges.map(range => {
    const spent = helperFilterAmount(variableExpenses, range.startDay, range.endDay);
    const extraIncome = helperFilterExtraIncomeForJar(range);
    const overbudgetAdj = (jarAdjustments && jarAdjustments[range.number]) || 0;
    const fixedExpenseAdj =
      (jarAdjustments && jarAdjustments[FIXED_EXPENSE_JAR_OFFSET_KEY_BASE + range.number]) || 0;
    const jarBaseAmount = range.isExtraDaysJar ? jar1Amount : weeklyJarAmount;
    const totalAdj = fixedExpenseAdj + overbudgetAdj;
    const rawAssigned = jarBaseAmount + totalAdj;
    return {
      range,
      spent,
      extraIncome,
      overbudgetAdj,
      fixedExpenseAdj,
      jarBaseAmount,
      totalAdj,
      workingAssigned: rawAssigned,
      absorbedExtraDeficit: 0,
    };
  });

  // Water-filling cascade: if deductions push an active jar below 0, clamp it to 0
  // and transfer the uncovered deficit to other active non-protected jars (totalAdj <= 0)
  // that still have positive budget capacity, preserving monthly total conservation.
  let pendingDeficit = 0;
  for (const entry of rawEntries) {
    if (entry.range.daysCount > 0 && entry.workingAssigned < 0) {
      pendingDeficit += -entry.workingAssigned;
      entry.workingAssigned = 0;
    } else if (entry.range.daysCount <= 0) {
      entry.workingAssigned = Math.max(0, entry.workingAssigned);
    }
  }

  while (pendingDeficit > 1e-6) {
    const absorbers = rawEntries.filter(
      e => e.range.daysCount > 0 && e.workingAssigned > 1e-6 && e.totalAdj <= 1e-9
    );
    if (absorbers.length === 0) break;

    const totalCapacity = absorbers.reduce((sum, e) => sum + e.workingAssigned, 0);
    if (totalCapacity <= 1e-6) break;

    const toDistribute = Math.min(pendingDeficit, totalCapacity);
    let distributedThisPass = 0;

    // Split evenly up to each jar's remaining capacity to mirror equal-split redistribution
    const equalShare = toDistribute / absorbers.length;
    let excessOverCap = 0;

    for (const absorber of absorbers) {
      if (absorber.workingAssigned >= equalShare) {
        absorber.workingAssigned -= equalShare;
        absorber.absorbedExtraDeficit += equalShare;
        distributedThisPass += equalShare;
      } else {
        const cap = absorber.workingAssigned;
        absorber.workingAssigned = 0;
        absorber.absorbedExtraDeficit += cap;
        distributedThisPass += cap;
        excessOverCap += equalShare - cap;
      }
    }

    pendingDeficit = Math.max(0, pendingDeficit - distributedThisPass);
    if (distributedThisPass <= 1e-9 && excessOverCap <= 1e-9) break;
  }

  const unabsorbedDeficit = pendingDeficit > 0.005 ? pendingDeficit : 0;

  const jars: Frasco[] = rawEntries.map(entry => {
    const { range, spent, extraIncome, overbudgetAdj, jarBaseAmount } = entry;
    const assignedAmount = Math.max(0, entry.workingAssigned);
    const availableWithExtra = assignedAmount + extraIncome;
    const effectiveAdjustment =
      overbudgetAdj < 0 || entry.absorbedExtraDeficit > 0
        ? assignedAmount - jarBaseAmount - entry.fixedExpenseAdj
        : overbudgetAdj;

    return {
      number: range.number,
      title: range.title,
      subtitle: range.isExtraDaysJar
        ? (extraDays > 0 ? formatDaysRange(range.startDay, range.endDay) : noExtraDaysSubtitle)
        : formatDaysRange(range.startDay, range.endDay),
      startDay: range.startDay,
      endDay: range.endDay,
      daysCount: range.daysCount,
      formulaDescription: range.isExtraDaysJar
        ? (extraDays > 0
            ? extraDaysFormulaTemplate
                .replace('{daysInMonth}', String(daysInMonth))
                .replace('{extraDays}', String(extraDays))
            : noExtraDaysFormulaText)
        : weeklyJarFormulaText,
      amount: assignedAmount,
      spent,
      extraIncome,
      remaining: availableWithExtra - spent,
      isExtraDaysJar: range.isExtraDaysJar,
      adjustment: Math.abs(effectiveAdjustment) > 1e-6 ? effectiveAdjustment : 0,
      baseAmount: jarBaseAmount,
    };
  });

  const totalExtraIncome = jars.reduce((sum, j) => sum + (j.extraIncome || 0), 0);

  return {
    calculationBaseType,
    baseAmount,
    daysInMonth,
    extraDays,
    extraDaysPosition,
    dailyValue,
    jar1Amount,
    restAmount,
    weeklyJarAmount,
    totalExtraIncome,
    ...(unabsorbedDeficit > 0 ? { unabsorbedDeficit } : {}),
    jars,
  };
}

/**
 * Calculates the exact 4-week distribution breakdown
 */
export function calculateMonthDistribution(
  daysInMonth: number,
  monthlyRemaining: number
): MonthCalculationDetails {
  const coreDays = 28; // 4 semanas completas x 7 días
  const extraDays = Math.max(0, daysInMonth - coreDays);

  const dailyBaseBudget = daysInMonth > 0 ? monthlyRemaining / daysInMonth : 0;
  const extraDaysAmount = dailyBaseBudget * extraDays;
  const extraPerWeek = extraDaysAmount / 4;
  const baseWeekBudget = dailyBaseBudget * 7;
  const totalWeeklyBudget = baseWeekBudget + extraPerWeek;

  return {
    daysInMonth,
    coreDays,
    extraDays,
    dailyBaseBudget,
    extraDaysAmount,
    extraPerWeek,
    baseWeekBudget,
    totalWeeklyBudget,
  };
}

/**
 * Checks if selected month and year match current real-world date
 */
export function isCurrentMonth(year: number, month: number): boolean {
  const now = new Date();
  return now.getFullYear() === year && now.getMonth() === month;
}

/**
 * Returns current day of the month if selected month is current
 */
export function getCurrentDayIfActive(year: number, month: number): number | null {
  const now = new Date();
  if (now.getFullYear() === year && now.getMonth() === month) {
    return now.getDate();
  }
  return null;
}
