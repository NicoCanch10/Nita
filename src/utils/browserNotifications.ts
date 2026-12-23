import { FixedExpense } from '../types/budget';
import { normalizeLanguageCode } from './languages';
import {
  DueDateAlertSettings,
  ExpenseNotification,
  getExpenseNotifications,
} from './notifications';

const BROWSER_NOTIF_ENABLED_KEY = 'nita_browser_notif_enabled_v1';
const BROWSER_NOTIF_SENT_KEY = 'nita_browser_notif_sent_v1';
const SUMMARY_THRESHOLD = 3;
const MAX_SENT_HISTORY_DAYS = 14;

export type BrowserNotificationPermissionState = NotificationPermission | 'unsupported';

export interface BrowserNotificationCopy {
  title: string;
  subtitle: string;
  permissionDenied: string;
  unsupported: string;
  activeLabel: string;
  testBtn: string;
  testSentNotice: string;
  testErrorNotice: string;
  testTitle: string;
  testBody: string;
  singleTitlePrefix: string;
  summaryTitle: string;
  summaryBody: string;
  dueDateNote: string;
  scopeNote: string;
}

const BROWSER_NOTIFICATION_COPY: Record<string, BrowserNotificationCopy> = {
  es: {
    title: 'Recordatorios del navegador',
    subtitle: 'Muestra notificaciones del sistema para vencimientos próximos aunque estés en otra pestaña.',
    permissionDenied: 'Permiso bloqueado en el navegador. Actívalo en la configuración del sitio para recibir avisos.',
    unsupported: 'Este navegador no admite notificaciones locales.',
    activeLabel: 'Activas en este dispositivo',
    testBtn: 'Probar notificación',
    testSentNotice: 'Notificación de prueba enviada.',
    testErrorNotice: 'No se pudo mostrar la notificación.',
    testTitle: 'NITA · Recordatorio de prueba',
    testBody: 'Las notificaciones de vencimientos están activas en este dispositivo.',
    singleTitlePrefix: 'NITA · Vencimiento',
    summaryTitle: 'NITA · {count} vencimientos próximos',
    summaryBody: 'Tienes {count} gastos fijos por revisar: {names}.',
    dueDateNote: 'Vence el día {day}',
    scopeNote: 'Nota: las alertas locales se muestran mientras NITA está abierta o en segundo plano.',
  },
  ca: {
    title: 'Recordatoris del navegador',
    subtitle: 'Mostra notificacions del sistema per a venciments pròxims encara que siguis en una altra pestanya.',
    permissionDenied: 'Permís bloquejat al navegador. Activa’l a la configuració del lloc per rebre avisos.',
    unsupported: 'Aquest navegador no admet notificacions locals.',
    activeLabel: 'Actives en aquest dispositiu',
    testBtn: 'Provar notificació',
    testSentNotice: 'Notificació de prova enviada.',
    testErrorNotice: 'No s’ha pogut mostrar la notificació.',
    testTitle: 'NITA · Recordatori de prova',
    testBody: 'Les notificacions de venciments estan actives en aquest dispositiu.',
    singleTitlePrefix: 'NITA · Venciment',
    summaryTitle: 'NITA · {count} venciments pròxims',
    summaryBody: 'Tens {count} despeses fixes per revisar: {names}.',
    dueDateNote: 'Venç el dia {day}',
    scopeNote: 'Nota: les alertes locals es mostren mentre NITA és oberta o en segon pla.',
  },
  en: {
    title: 'Browser reminders',
    subtitle: 'Shows system notifications for upcoming due dates even when you are in another tab.',
    permissionDenied: 'Permission blocked in browser. Enable it in site settings to receive reminders.',
    unsupported: 'This browser does not support local notifications.',
    activeLabel: 'Active on this device',
    testBtn: 'Send test',
    testSentNotice: 'Test notification sent.',
    testErrorNotice: 'Could not display notification.',
    testTitle: 'NITA · Test reminder',
    testBody: 'Due date notifications are active on this device.',
    singleTitlePrefix: 'NITA · Due date',
    summaryTitle: 'NITA · {count} upcoming due dates',
    summaryBody: 'You have {count} fixed expenses to review: {names}.',
    dueDateNote: 'Due on day {day}',
    scopeNote: 'Note: local reminders appear while NITA is open or running in the background.',
  },
  pt: {
    title: 'Lembretes do navegador',
    subtitle: 'Exibe notificações do sistema para vencimentos próximos mesmo em outra aba.',
    permissionDenied: 'Permissão bloqueada no navegador. Ative nas configurações do site para receber avisos.',
    unsupported: 'Este navegador não suporta notificações locais.',
    activeLabel: 'Ativas neste dispositivo',
    testBtn: 'Testar notificação',
    testSentNotice: 'Notificação de teste enviada.',
    testErrorNotice: 'Não foi possível exibir a notificação.',
    testTitle: 'NITA · Lembrete de teste',
    testBody: 'As notificações de vencimento estão ativas neste dispositivo.',
    singleTitlePrefix: 'NITA · Vencimento',
    summaryTitle: 'NITA · {count} vencimentos próximos',
    summaryBody: 'Você tem {count} despesas fixas para revisar: {names}.',
    dueDateNote: 'Vence no dia {day}',
    scopeNote: 'Nota: os lembretes locais aparecem enquanto a NITA está aberta ou em segundo plano.',
  },
  fr: {
    title: 'Rappels du navigateur',
    subtitle: 'Affiche des notifications système pour les échéances à venir même dans un autre onglet.',
    permissionDenied: 'Autorisation bloquée dans le navigateur. Activez-la dans les paramètres du site.',
    unsupported: 'Ce navigateur ne prend pas en charge les notifications locales.',
    activeLabel: 'Actifs sur cet appareil',
    testBtn: 'Tester',
    testSentNotice: 'Notification de test envoyée.',
    testErrorNotice: 'Impossible d’afficher la notification.',
    testTitle: 'NITA · Rappel de test',
    testBody: 'Les notifications d’échéance sont actives sur cet appareil.',
    singleTitlePrefix: 'NITA · Échéance',
    summaryTitle: 'NITA · {count} échéances proches',
    summaryBody: 'Vous avez {count} charges fixes à vérifier : {names}.',
    dueDateNote: 'Échéance le jour {day}',
    scopeNote: 'Note : les rappels locaux s’affichent tant que NITA est ouverte ou en arrière-plan.',
  },
  it: {
    title: 'Promemoria del browser',
    subtitle: 'Mostra notifiche di sistema per le scadenze imminenti anche in un’altra scheda.',
    permissionDenied: 'Permesso bloccato nel browser. Attivalo nelle impostazioni del sito.',
    unsupported: 'Questo browser non supporta le notifiche locali.',
    activeLabel: 'Attivi su questo dispositivo',
    testBtn: 'Prova notifica',
    testSentNotice: 'Notifica di prova inviata.',
    testErrorNotice: 'Impossibile mostrare la notifica.',
    testTitle: 'NITA · Promemoria di prova',
    testBody: 'Le notifiche di scadenza sono attive su questo dispositivo.',
    singleTitlePrefix: 'NITA · Scadenza',
    summaryTitle: 'NITA · {count} scadenze imminenti',
    summaryBody: 'Hai {count} spese fisse da controllare: {names}.',
    dueDateNote: 'Scade il giorno {day}',
    scopeNote: 'Nota: i promemoria locali compaiono mentre NITA è aperta o in background.',
  },
  de: {
    title: 'Browser-Erinnerungen',
    subtitle: 'Zeigt Systembenachrichtigungen für anstehende Fälligkeiten auch in einem anderen Tab.',
    permissionDenied: 'Berechtigung im Browser blockiert. Bitte in den Website-Einstellungen aktivieren.',
    unsupported: 'Dieser Browser unterstützt keine lokalen Benachrichtigungen.',
    activeLabel: 'Auf diesem Gerät aktiv',
    testBtn: 'Test senden',
    testSentNotice: 'Testbenachrichtigung gesendet.',
    testErrorNotice: 'Benachrichtigung konnte nicht angezeigt werden.',
    testTitle: 'NITA · Test-Erinnerung',
    testBody: 'Fälligkeits-Benachrichtigungen sind auf diesem Gerät aktiv.',
    singleTitlePrefix: 'NITA · Fälligkeit',
    summaryTitle: 'NITA · {count} anstehende Fälligkeiten',
    summaryBody: 'Du hast {count} Fixkosten zu prüfen: {names}.',
    dueDateNote: 'Fällig am Tag {day}',
    scopeNote: 'Hinweis: Lokale Erinnerungen erscheinen, solange NITA geöffnet oder im Hintergrund aktiv ist.',
  },
};

export function getBrowserNotificationCopy(language: string = 'es'): BrowserNotificationCopy {
  const lang = normalizeLanguageCode(language);
  return BROWSER_NOTIFICATION_COPY[lang] || BROWSER_NOTIFICATION_COPY.es;
}

function resolveScopedKey(baseKey: string, userId?: string | null, isGuest?: boolean): string {
  if (userId && typeof userId === 'string' && userId.trim().length > 0) {
    return `${baseKey}_user_${userId.trim()}`;
  }
  if (isGuest) {
    return `${baseKey}_guest`;
  }
  return baseKey;
}

export function isBrowserNotificationSupported(): boolean {
  return typeof window !== 'undefined' && typeof Notification !== 'undefined';
}

export function getBrowserNotificationPermission(): BrowserNotificationPermissionState {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermissionState> {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  if (Notification.permission === 'granted' || Notification.permission === 'denied') {
    return Notification.permission;
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return getBrowserNotificationPermission();
  }
}

export function loadBrowserNotificationsEnabled(
  userId?: string | null,
  isGuest?: boolean
): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    const key = resolveScopedKey(BROWSER_NOTIF_ENABLED_KEY, userId, isGuest);
    return localStorage.getItem(key) === 'true';
  } catch {
    return false;
  }
}

export function saveBrowserNotificationsEnabled(
  enabled: boolean,
  userId?: string | null,
  isGuest?: boolean
): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const key = resolveScopedKey(BROWSER_NOTIF_ENABLED_KEY, userId, isGuest);
    localStorage.setItem(key, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota/access errors
  }
}

export function formatLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function loadSentMap(userId?: string | null, isGuest?: boolean): Record<string, string[]> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const key = resolveScopedKey(BROWSER_NOTIF_SENT_KEY, userId, isGuest);
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, string[]>;
  } catch {
    return {};
  }
}

function saveSentMap(
  map: Record<string, string[]>,
  userId?: string | null,
  isGuest?: boolean
): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const keys = Object.keys(map).sort();
    const trimmed: Record<string, string[]> = {};
    const keepKeys = keys.slice(-MAX_SENT_HISTORY_DAYS);
    for (const k of keepKeys) {
      if (Array.isArray(map[k]) && map[k].length > 0) {
        trimmed[k] = map[k];
      }
    }
    const storageKey = resolveScopedKey(BROWSER_NOTIF_SENT_KEY, userId, isGuest);
    localStorage.setItem(storageKey, JSON.stringify(trimmed));
  } catch {
    // Ignore storage errors
  }
}

export function getReminderNotificationId(notification: ExpenseNotification): string {
  const monthPart = notification.monthKey || 'current';
  return `${monthPart}:${notification.expenseId}:${notification.type}`;
}

export interface LocalNotificationPayload {
  title: string;
  body: string;
  tag: string;
  url?: string;
}

export async function showLocalNotification(payload: LocalNotificationPayload): Promise<boolean> {
  if (!isBrowserNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }

  const options: NotificationOptions = {
    body: payload.body,
    tag: payload.tag,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    data: { url: payload.url || '/' },
  };

  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration && typeof registration.showNotification === 'function') {
        await registration.showNotification(payload.title, options);
        return true;
      }
    }
  } catch {
    // Fall back to direct Notification constructor below
  }

  try {
    const notif = new Notification(payload.title, options);
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore focus error
      }
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

export async function sendTestBrowserNotification(language: string = 'es'): Promise<boolean> {
  const copy = getBrowserNotificationCopy(language);
  return showLocalNotification({
    title: copy.testTitle,
    body: copy.testBody,
    tag: 'nita-test-reminder',
    url: '/',
  });
}

export interface DispatchDueRemindersParams {
  expenses: FixedExpense[];
  nextMonthExpenses?: FixedExpense[] | null;
  alertSettings: DueDateAlertSettings;
  language?: string;
  year: number;
  month: number;
  nextMonthYear?: number;
  nextMonth?: number;
  referenceDay?: number | null;
  referenceDate?: Date;
  userId?: string | null;
  isGuest?: boolean;
  permissionOverride?: BrowserNotificationPermissionState;
  enabledOverride?: boolean;
  sender?: (payload: LocalNotificationPayload) => Promise<boolean>;
}

export interface DispatchDueRemindersResult {
  sentCount: number;
  skippedCount: number;
  usedSummary: boolean;
}

/**
 * Evaluates pending fixed-expense due alerts and shows deduplicated local browser
 * notifications (at most once per calendar day per expense/type).
 * Groups 3 or more new alerts into a single summary notification to avoid spam.
 */
export async function dispatchDueExpenseBrowserNotifications(
  params: DispatchDueRemindersParams
): Promise<DispatchDueRemindersResult> {
  const {
    expenses,
    nextMonthExpenses,
    alertSettings,
    language = 'es',
    year,
    month,
    nextMonthYear,
    nextMonth,
    referenceDay,
    referenceDate,
    userId,
    isGuest,
    permissionOverride,
    enabledOverride,
    sender = showLocalNotification,
  } = params;

  if (!alertSettings.enabled) {
    return { sentCount: 0, skippedCount: 0, usedSummary: false };
  }

  const isEnabled = enabledOverride ?? loadBrowserNotificationsEnabled(userId, isGuest);
  if (!isEnabled) {
    return { sentCount: 0, skippedCount: 0, usedSummary: false };
  }

  const permission = permissionOverride ?? getBrowserNotificationPermission();
  if (permission !== 'granted') {
    return { sentCount: 0, skippedCount: 0, usedSummary: false };
  }

  const now = referenceDate ?? new Date();
  const todayKey = formatLocalDateKey(now);
  const allNotifications = getExpenseNotifications(
    expenses,
    referenceDay,
    alertSettings,
    language,
    year,
    month,
    now,
    nextMonthExpenses,
    nextMonthYear,
    nextMonth
  );

  if (allNotifications.length === 0) {
    return { sentCount: 0, skippedCount: 0, usedSummary: false };
  }

  const sentMap = loadSentMap(userId, isGuest);
  const alreadySentToday = new Set(sentMap[todayKey] || []);
  const pending = allNotifications.filter((n) => !alreadySentToday.has(getReminderNotificationId(n)));
  const skippedCount = allNotifications.length - pending.length;

  if (pending.length === 0) {
    return { sentCount: 0, skippedCount, usedSummary: false };
  }

  const copy = getBrowserNotificationCopy(language);
  let sentCount = 0;
  let usedSummary = false;

  if (pending.length >= SUMMARY_THRESHOLD) {
    const namesPreview = pending
      .slice(0, 3)
      .map((item) => item.name)
      .join(', ');
    const moreSuffix = pending.length > 3 ? ` (+${pending.length - 3})` : '';
    const ok = await sender({
      title: copy.summaryTitle.replace('{count}', String(pending.length)),
      body: copy.summaryBody
        .replace('{count}', String(pending.length))
        .replace('{names}', `${namesPreview}${moreSuffix}`),
      tag: `nita-due-summary-${todayKey}`,
      url: '/',
    });
    if (ok) {
      usedSummary = true;
      sentCount = 1;
      for (const item of pending) {
        alreadySentToday.add(getReminderNotificationId(item));
      }
    }
  } else {
    for (const item of pending) {
      const ok = await sender({
        title: `${copy.singleTitlePrefix}: ${item.name}`,
        body: `${item.message} (${copy.dueDateNote.replace('{day}', String(item.dueDate))})`,
        tag: `nita-due-${todayKey}-${getReminderNotificationId(item)}`,
        url: '/',
      });
      if (ok) {
        sentCount += 1;
        alreadySentToday.add(getReminderNotificationId(item));
      }
    }
  }

  if (sentCount > 0) {
    sentMap[todayKey] = Array.from(alreadySentToday);
    saveSentMap(sentMap, userId, isGuest);
  }

  return { sentCount, skippedCount, usedSummary };
}
