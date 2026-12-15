import { CurrencyCode, CurrencyConfig, ExpenseCategory, CategoryInfo } from '../types/budget';

export const CURRENCIES: Record<CurrencyCode, CurrencyConfig> = {
  ARS: { code: 'ARS', label: 'ARS ($ Argentino)', symbol: '$', locale: 'es-AR', decimals: 2 },
  BOB: { code: 'BOB', label: 'BOB (Bs Boliviano)', symbol: 'Bs', locale: 'es-BO', decimals: 2 },
  BRL: { code: 'BRL', label: 'BRL (R$ Real Brasileño)', symbol: 'R$', locale: 'pt-BR', decimals: 2 },
  CLP: { code: 'CLP', label: 'CLP ($ Chileno)', symbol: '$', locale: 'es-CL', decimals: 2 },
  COP: { code: 'COP', label: 'COP ($ Colombiano)', symbol: '$', locale: 'es-CO', decimals: 2 },
  CRC: { code: 'CRC', label: 'CRC (₡ Colón Costarricense)', symbol: '₡', locale: 'es-CR', decimals: 2 },
  CUP: { code: 'CUP', label: 'CUP ($ Peso Cubano)', symbol: '$', locale: 'es-CU', decimals: 2 },
  DOP: { code: 'DOP', label: 'DOP (RD$ Peso Dominicano)', symbol: 'RD$', locale: 'es-DO', decimals: 2 },
  EUR: { code: 'EUR', label: 'EUR (€ Euro)', symbol: '€', locale: 'es-ES', decimals: 2 },
  GTQ: { code: 'GTQ', label: 'GTQ (Q Quetzal Guatemalteco)', symbol: 'Q', locale: 'es-GT', decimals: 2 },
  HNL: { code: 'HNL', label: 'HNL (L Lempira Hondureña)', symbol: 'L', locale: 'es-HN', decimals: 2 },
  HTG: { code: 'HTG', label: 'HTG (G Gourde Haitiano)', symbol: 'G', locale: 'fr-HT', decimals: 2 },
  MXN: { code: 'MXN', label: 'MXN ($ Mexicano)', symbol: '$', locale: 'es-MX', decimals: 2 },
  NIO: { code: 'NIO', label: 'NIO (C$ Córdoba Nicaragüense)', symbol: 'C$', locale: 'es-NI', decimals: 2 },
  PAB: { code: 'PAB', label: 'PAB (B/. Balboa Panameño)', symbol: 'B/.', locale: 'es-PA', decimals: 2 },
  PEN: { code: 'PEN', label: 'PEN (S/ Peruano)', symbol: 'S/', locale: 'es-PE', decimals: 2 },
  PYG: { code: 'PYG', label: 'PYG (₲ Guaraní Paraguayo)', symbol: '₲', locale: 'es-PY', decimals: 0 },
  USD: { code: 'USD', label: 'USD ($ Dólar)', symbol: '$', locale: 'en-US', decimals: 2 },
  UYU: { code: 'UYU', label: 'UYU ($ Peso Uruguayo)', symbol: '$', locale: 'es-UY', decimals: 2 },
  VES: { code: 'VES', label: 'VES (Bs. Bolívar Venezolano)', symbol: 'Bs.', locale: 'es-VE', decimals: 2 },
  BZD: { code: 'BZD', label: 'BZD (BZ$ Dólar Beliceño)', symbol: 'BZ$', locale: 'en-BZ', decimals: 2 },
  GYD: { code: 'GYD', label: 'GYD (G$ Dólar Guyanés)', symbol: 'G$', locale: 'en-GY', decimals: 2 },
  SRD: { code: 'SRD', label: 'SRD ($ Dólar Surinamés)', symbol: '$', locale: 'nl-SR', decimals: 2 },
};

export const DEFAULT_CATEGORIES: CategoryInfo[] = [
  { id: 'housing', label: 'Vivienda y Alquiler', color: '#4f46e5' },
  { id: 'services', label: 'Servicios', color: '#0284c7' },
  { id: 'debt', label: 'Tarjetas y Deudas', color: '#e11d48' },
  { id: 'food', label: 'Alimentación y Supermercado', color: '#16a34a' },
  { id: 'transport', label: 'Transporte y Combustible', color: '#d97706' },
  { id: 'health', label: 'Salud y Farmacia', color: '#0d9488' },
  { id: 'subscriptions', label: 'Suscripciones y Conectividad', color: '#7c3aed' },
  { id: 'leisure', label: 'Ocio, Salidas y Gustos', color: '#db2777' },
  { id: 'education', label: 'Educación y Cursos', color: '#2563eb' },
  { id: 'savings', label: 'Ahorro e Inversión', color: '#059669' },
  { id: 'other', label: 'Otros Gastos', color: '#64748b' },
];

export const CATEGORIES: Record<string, CategoryInfo> = DEFAULT_CATEGORIES.reduce((acc, cat) => {
  acc[cat.id] = cat;
  return acc;
}, {} as Record<string, CategoryInfo>);

export const DEFAULT_CATEGORY_TRANSLATIONS: Record<string, Record<string, string>> = {
  ca: {
    housing: 'Habitatge i Lloguer',
    services: 'Serveis (Llum, Gas, Aigua)',
    debt: 'Targetes i Deutes',
    food: 'Alimentació i Supermercat',
    transport: 'Transport i Combustible',
    health: 'Salut i Farmàcia',
    subscriptions: 'Subscripcions i Connexió',
    leisure: 'Oci, Sortides i Desitjos',
    education: 'Educació i Cursos',
    savings: 'Estalvi i Inversió',
    other: 'Altres Despeses',
  },
  en: {
    housing: 'Housing & Rent',
    services: 'Utilities (Electricity, Gas, Water)',
    debt: 'Cards & Debts',
    food: 'Food & Supermarket',
    transport: 'Transport & Fuel',
    health: 'Health & Pharmacy',
    subscriptions: 'Subscriptions & Connectivity',
    leisure: 'Leisure, Outings & Wants',
    education: 'Education & Courses',
    savings: 'Savings & Investment',
    other: 'Other Expenses',
  },
  pt: {
    housing: 'Moradia e Aluguel',
    services: 'Serviços (Luz, Gás, Água)',
    debt: 'Cartões e Dívidas',
    food: 'Alimentação e Mercado',
    transport: 'Transporte e Combustível',
    health: 'Saúde e Farmácia',
    subscriptions: 'Assinaturas e Internet',
    leisure: 'Lazer e Passeios',
    education: 'Educação e Cursos',
    savings: 'Poupança e Investimento',
    other: 'Outras Despesas',
  },
  fr: {
    housing: 'Logement & Loyer',
    services: 'Services (Électricité, Gaz, Eau)',
    debt: 'Cartes & Dettes',
    food: 'Alimentation & Supermarché',
    transport: 'Transports & Carburant',
    health: 'Santé & Pharmacie',
    subscriptions: 'Abonnements & Internet',
    leisure: 'Loisirs & Sorties',
    education: 'Éducation & Cours',
    savings: 'Épargne & Investissement',
    other: 'Autres Dépenses',
  },
  it: {
    housing: 'Casa e Affitto',
    services: 'Utenze (Luce, Gas, Acqua)',
    debt: 'Carte e Debiti',
    food: 'Alimentari e Spesa',
    transport: 'Trasporti e Carburante',
    health: 'Salute e Farmacia',
    subscriptions: 'Abbonamenti e Connessione',
    leisure: 'Svago e Uscite',
    education: 'Istruzione e Corsi',
    savings: 'Risparmio e Investimento',
    other: 'Altre Spese',
  },
  de: {
    housing: 'Wohnen & Miete',
    services: 'Nebenkosten (Strom, Gas, Wasser)',
    debt: 'Karten & Schulden',
    food: 'Lebensmittel & Supermarkt',
    transport: 'Transport & Kraftstoff',
    health: 'Gesundheit & Apotheke',
    subscriptions: 'Abonnements & Internet',
    leisure: 'Freizeit & Ausgehen',
    education: 'Bildung & Kurse',
    savings: 'Sparen & Investieren',
    other: 'Sonstige Ausgaben',
  },
};

const LEGACY_DEFAULT_CATEGORY_LABELS: Record<string, { legacy: string[]; next: string }> = {
  services: {
    legacy: ['Servicios (Luz, Gas, Agua)'],
    next: 'Servicios',
  },
};

export function normalizeDefaultCategoryLabel(cat: CategoryInfo): CategoryInfo {
  if (cat.isCustom) {
    return cat;
  }
  const mapping = LEGACY_DEFAULT_CATEGORY_LABELS[cat.id];
  if (mapping && mapping.legacy.includes(String(cat.label || '').trim())) {
    return { ...cat, label: mapping.next };
  }
  return cat;
}

export function normalizeDefaultCategories(categories: CategoryInfo[]): CategoryInfo[] {
  return categories.map(normalizeDefaultCategoryLabel);
}

export function getCategoryInfo(
  id: string, 
  customCategories?: CategoryInfo[], 
  language?: string
): CategoryInfo {
  let base: CategoryInfo;
  let isOrphanFallback = false;
  if (customCategories) {
    const found = customCategories.find(c => c.id === id);
    if (found) {
      base = found;
    } else if (CATEGORIES[id]) {
      base = CATEGORIES[id];
    } else {
      const otherCat = customCategories.find(c => c.id === 'other') || CATEGORIES.other;
      base = { ...otherCat, id };
      isOrphanFallback = true;
    }
  } else if (CATEGORIES[id]) {
    base = CATEGORIES[id];
  } else {
    base = { ...CATEGORIES.other, id };
    isOrphanFallback = true;
  }

  base = normalizeDefaultCategoryLabel(base);

  // If not custom/renamed and a translation is available for the given language, translate label
  const defaultSpanishLabel = CATEGORIES[id]?.label;
  const isUneditedDefaultLabel = !defaultSpanishLabel || base.label.trim() === defaultSpanishLabel;
  const translationKey = isOrphanFallback ? 'other' : id;
  const normalizedLang = language ? String(language).trim().toLowerCase().split(/[-_]/)[0] : '';
  if (!base.isCustom && isUneditedDefaultLabel && normalizedLang && normalizedLang !== 'es') {
    const langDict = DEFAULT_CATEGORY_TRANSLATIONS[normalizedLang] || DEFAULT_CATEGORY_TRANSLATIONS.en;
    if (langDict && langDict[translationKey]) {
      return { ...base, label: langDict[translationKey] };
    }
  }

  return base;
}

export const DEFAULT_EXTRA_INCOME_CATEGORIES: CategoryInfo[] = [
  { id: 'extra_interest', label: 'Intereses', color: '#0d9488' },
  { id: 'extra_sale', label: 'Venta', color: '#0284c7' },
  { id: 'extra_gift', label: 'Regalo', color: '#7c3aed' },
  { id: 'extra_salary', label: 'Sueldo', color: '#16a34a' },
];

export const EXTRA_INCOME_CATEGORIES: Record<string, CategoryInfo> =
  DEFAULT_EXTRA_INCOME_CATEGORIES.reduce((acc, cat) => {
    acc[cat.id] = cat;
    return acc;
  }, {} as Record<string, CategoryInfo>);

export const DEFAULT_EXTRA_INCOME_CATEGORY_TRANSLATIONS: Record<string, Record<string, string>> = {
  ca: {
    extra_interest: 'Interessos',
    extra_sale: 'Venda',
    extra_gift: 'Regal',
    extra_salary: 'Sou',
  },
  en: {
    extra_interest: 'Interest',
    extra_sale: 'Sale',
    extra_gift: 'Gift',
    extra_salary: 'Salary',
  },
  pt: {
    extra_interest: 'Juros',
    extra_sale: 'Venda',
    extra_gift: 'Presente',
    extra_salary: 'Salário',
  },
  fr: {
    extra_interest: 'Intérêts',
    extra_sale: 'Vente',
    extra_gift: 'Cadeau',
    extra_salary: 'Salaire',
  },
  it: {
    extra_interest: 'Interessi',
    extra_sale: 'Vendita',
    extra_gift: 'Regalo',
    extra_salary: 'Stipendio',
  },
  de: {
    extra_interest: 'Zinsen',
    extra_sale: 'Verkauf',
    extra_gift: 'Geschenk',
    extra_salary: 'Gehalt',
  },
};

export function normalizeDefaultExtraIncomeCategoryLabel(cat: CategoryInfo): CategoryInfo {
  return cat;
}

export function normalizeDefaultExtraIncomeCategories(categories: CategoryInfo[]): CategoryInfo[] {
  const normalized = (categories || []).map(normalizeDefaultExtraIncomeCategoryLabel);
  const existingIds = new Set(normalized.map((c) => c.id));
  const missingDefaults = DEFAULT_EXTRA_INCOME_CATEGORIES
    .filter((def) => !existingIds.has(def.id))
    .map((def) => ({ ...def }));
  return [...normalized, ...missingDefaults];
}

export function getExtraIncomeCategoryInfo(
  id: string,
  customCategories?: CategoryInfo[],
  language?: string
): CategoryInfo {
  const fallbackPool =
    customCategories && customCategories.length > 0
      ? customCategories
      : DEFAULT_EXTRA_INCOME_CATEGORIES;
  const fallbackCat =
    fallbackPool.find((c) => c.id === 'extra_interest') ||
    fallbackPool[0] ||
    EXTRA_INCOME_CATEGORIES.extra_interest;

  let base: CategoryInfo;
  let resolvedId = id;
  if (customCategories) {
    const found = customCategories.find((c) => c.id === id);
    if (found) {
      base = found;
    } else if (EXTRA_INCOME_CATEGORIES[id]) {
      base = EXTRA_INCOME_CATEGORIES[id];
    } else {
      base = { ...fallbackCat, id };
      resolvedId = fallbackCat.id;
    }
  } else if (EXTRA_INCOME_CATEGORIES[id]) {
    base = EXTRA_INCOME_CATEGORIES[id];
  } else {
    base = { ...EXTRA_INCOME_CATEGORIES.extra_interest, id };
    resolvedId = EXTRA_INCOME_CATEGORIES.extra_interest.id;
  }

  base = normalizeDefaultExtraIncomeCategoryLabel(base);

  const defaultSpanishLabel = EXTRA_INCOME_CATEGORIES[resolvedId]?.label;
  const isUneditedDefaultLabel =
    Boolean(defaultSpanishLabel) && base.label.trim() === defaultSpanishLabel;
  const normalizedLang = language ? String(language).trim().toLowerCase().split(/[-_]/)[0] : '';
  if (!base.isCustom && isUneditedDefaultLabel && normalizedLang && normalizedLang !== 'es') {
    const langDict =
      DEFAULT_EXTRA_INCOME_CATEGORY_TRANSLATIONS[normalizedLang] ||
      DEFAULT_EXTRA_INCOME_CATEGORY_TRANSLATIONS.en;
    if (langDict && langDict[resolvedId]) {
      return { ...base, label: langDict[resolvedId] };
    }
  }

  return base;
}

export function formatCurrency(amount: number, currencyCode: CurrencyCode = 'ARS'): string {
  const config = CURRENCIES[currencyCode] || CURRENCIES.ARS;
  const safeAmount = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat(config.locale, {
      style: 'currency',
      currency: config.code,
      minimumFractionDigits: config.decimals,
      maximumFractionDigits: config.decimals,
    }).format(safeAmount);
  } catch {
    return `${config.symbol} ${safeAmount.toFixed(config.decimals)}`;
  }
}

export function formatCompactCurrency(amount: number, currencyCode: CurrencyCode = 'ARS'): string {
  const config = CURRENCIES[currencyCode] || CURRENCIES.ARS;
  const safeAmount = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat(config.locale, {
      notation: 'compact',
      compactDisplay: 'short',
      style: 'currency',
      currency: config.code,
      maximumFractionDigits: config.decimals === 0 ? 0 : 1,
    }).format(safeAmount);
  } catch {
    return `${config.symbol} ${safeAmount}`;
  }
}

export function formatSavingsPercent(rate: number): string {
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) return '0';
  const clamped = Math.min(100, rate);
  if (clamped < 0.01) return '<0.01';
  if (clamped > 99.99 && clamped < 100) return '99.99';
  const rounded = Math.round(clamped * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toString();
}

function groupThousandsDots(intDigits: string): string {
  const clean = intDigits.replace(/^0+(?=\d)/, '');
  if (!clean) return '0';
  return clean.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function parseAmountInput(val: string | number): number {
  if (typeof val === 'number') return Number.isFinite(val) && val > 0 ? val : 0;
  if (!val) return 0;
  let clean = String(val).replace(/[^0-9.,-]/g, '').trim();
  if (!clean || clean.startsWith('-')) return 0;

  if (clean.includes('.') && clean.includes(',')) {
    if (clean.lastIndexOf('.') < clean.lastIndexOf(',')) {
      clean = clean.replace(/\./g, '').replace(',', '.');
    } else {
      clean = clean.replace(/,/g, '');
    }
  } else if (clean.includes(',')) {
    const parts = clean.split(',');
    if (parts.length > 2) {
      clean = clean.replace(/,/g, '');
    } else {
      clean = clean.replace(',', '.');
    }
  } else if (clean.includes('.')) {
    const parts = clean.split('.');
    if (parts.length > 2) {
      clean = clean.replace(/\./g, '');
    } else if (parts[1].length === 3 && parts[0].length >= 1) {
      clean = clean.replace('.', '');
    }
  }
  const parsed = parseFloat(clean);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function formatAmountForInput(amount: number, allowZero = false, maxDecimals = 2): string {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) return '';
  if (amount === 0) return allowZero ? '0' : '';

  const safeDecimals = Math.max(0, Math.min(2, Math.floor(maxDecimals)));
  if (safeDecimals === 0) {
    return groupThousandsDots(String(Math.round(amount)));
  }

  const factor = Math.pow(10, safeDecimals);
  const rounded = Math.round(amount * factor) / factor;
  const isInteger = Math.abs(rounded - Math.round(rounded)) < 1e-9;
  if (isInteger) {
    return groupThousandsDots(String(Math.round(rounded)));
  }
  const [intPart, decPart] = rounded.toFixed(safeDecimals).split('.');
  return `${groupThousandsDots(intPart)},${decPart}`;
}

function normalizeAmountInputDots(sanitized: string, previousFormatted = ''): string {
  if (!sanitized || sanitized.includes(',') || !sanitized.includes('.')) {
    return sanitized;
  }

  const prev = previousFormatted.replace(/[^0-9.,]/g, '');

  if (prev === '') {
    const dotParts = sanitized.split('.');
    if (dotParts.length === 2 && dotParts[1].length <= 2) {
      return `${dotParts[0]},${dotParts[1]}`;
    }
    return sanitized;
  }

  let pLen = 0;
  while (pLen < prev.length && pLen < sanitized.length && prev[pLen] === sanitized[pLen]) {
    pLen++;
  }
  let sLen = 0;
  while (
    sLen < prev.length - pLen &&
    sLen < sanitized.length - pLen &&
    prev[prev.length - 1 - sLen] === sanitized[sanitized.length - 1 - sLen]
  ) {
    sLen++;
  }

  const inserted = sanitized.slice(pLen, sanitized.length - sLen);
  if (!inserted.includes('.')) {
    return sanitized;
  }

  // User typed '.' (single character inserted or replacing selection): always treat as decimal ','
  if (inserted === '.') {
    return `${sanitized.slice(0, pLen)},${sanitized.slice(sanitized.length - sLen)}`;
  }

  // Multi-character insert/paste containing '.' (e.g. IME '.5' or pasted '10325.24')
  const firstDotInInserted = inserted.indexOf('.');
  const lastDotInInserted = inserted.lastIndexOf('.');
  if (firstDotInInserted === lastDotInInserted) {
    const absDotIndex = pLen + firstDotInInserted;
    const afterDot = sanitized.slice(absDotIndex + 1);
    if (/^\d{0,2}$/.test(afterDot)) {
      return `${sanitized.slice(0, absDotIndex)},${afterDot}`;
    }
  }

  return sanitized;
}

export function formatAmountInputValue(
  rawValue: string,
  previousFormatted = '',
  maxDecimals = 2
): string {
  if (!rawValue) return '';

  const safeDecimals = Math.max(0, Math.min(2, Math.floor(maxDecimals)));

  // Keep only digits, dots and commas
  const sanitized = rawValue.replace(/[^0-9.,]/g, '');
  if (!sanitized) return '';

  const normalized = normalizeAmountInputDots(sanitized, previousFormatted);

  const commaIndex = normalized.indexOf(',');
  if (commaIndex !== -1) {
    const rawInt = normalized.slice(0, commaIndex).replace(/\D/g, '');
    if (safeDecimals === 0) {
      return rawInt ? groupThousandsDots(rawInt) : '';
    }
    const rawDec = normalized.slice(commaIndex + 1).replace(/\D/g, '').slice(0, safeDecimals);
    const formattedInt = rawInt ? groupThousandsDots(rawInt) : '0';
    return `${formattedInt},${rawDec}`;
  }

  const digitsOnly = normalized.replace(/\D/g, '');
  if (!digitsOnly) return '';
  return groupThousandsDots(digitsOnly);
}

export function computeFormattedCaretIndex(
  rawValue: string,
  rawCaret: number | null,
  formattedValue: string,
  previousFormatted = ''
): number | null {
  if (rawCaret === null) return null;

  const rawBeforeCaret = rawValue.slice(0, rawCaret);
  const sanitizedFull = rawValue.replace(/[^0-9.,]/g, '');
  const normalizedFull = normalizeAmountInputDots(sanitizedFull, previousFormatted);

  const sanitizedCaret = rawBeforeCaret.replace(/[^0-9.,]/g, '').length;
  let normalizedBeforeCaret = normalizedFull.slice(0, sanitizedCaret);

  if (
    formattedValue.includes(',') &&
    !rawBeforeCaret.includes(',') &&
    !normalizedBeforeCaret.includes(',') &&
    rawCaret > 0 &&
    rawValue[rawCaret - 1] === '.' &&
    normalizedFull.slice(sanitizedCaret).startsWith(',')
  ) {
    normalizedBeforeCaret = `${normalizedBeforeCaret},`;
  }

  const formattedCommaIndex = formattedValue.indexOf(',');
  if (formattedCommaIndex !== -1) {
    const normCommaIndex = normalizedBeforeCaret.indexOf(',');
    if (normCommaIndex !== -1) {
      const decDigitsBefore = (normalizedBeforeCaret.slice(normCommaIndex + 1).match(/[0-9]/g) || []).length;
      return Math.min(formattedValue.length, formattedCommaIndex + 1 + decDigitsBefore);
    }

    const intDigitsBefore = (normalizedBeforeCaret.match(/[0-9]/g) || []).length;
    if (intDigitsBefore === 0) return 0;

    let seen = 0;
    for (let i = 0; i < formattedCommaIndex; i++) {
      if (/[0-9]/.test(formattedValue[i])) {
        seen++;
        if (seen === intDigitsBefore) {
          return i + 1;
        }
      }
    }
    return formattedCommaIndex;
  }

  const significantCount = (normalizedBeforeCaret.match(/[0-9]/g) || []).length;
  if (significantCount === 0) return 0;

  let seen = 0;
  for (let i = 0; i < formattedValue.length; i++) {
    if (/[0-9]/.test(formattedValue[i])) {
      seen++;
      if (seen === significantCount) {
        return i + 1;
      }
    }
  }
  return formattedValue.length;
}

