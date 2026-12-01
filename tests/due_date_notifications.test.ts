import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Mock localStorage for Node test runner
class MockLocalStorage {
  private store: Map<string, string> = new Map();

  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }

  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  get length(): number {
    return this.store.size;
  }

  key(index: number): string | null {
    return Array.from(this.store.keys())[index] || null;
  }
}

if (typeof (globalThis as any).localStorage === 'undefined') {
  (globalThis as any).localStorage = new MockLocalStorage();
}

if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = globalThis;
}

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { 
  getExpenseNotifications, 
  DueDateAlertSettings, 
  DEFAULT_ALERT_SETTINGS,
  isPushPromptDismissed,
  dismissPushPrompt
} from '../src/utils/notifications';
import { NotificationCenter } from '../src/components/NotificationCenter';
import { FixedExpense } from '../src/types/budget';

describe('NITA — Notificaciones de vencimientos entre meses (Octubre vs Noviembre)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const settings: DueDateAlertSettings = {
    enabled: true,
    daysInAdvance: 3,
  };

  test('1. Cuando hoy es 28 de Octubre y el vencimiento es el 28 de Noviembre, no debe marcarse como "Vence hoy" sino a 31 días', () => {
    // Hoy en la realidad: 28 de Octubre de 2026 (mes 9 en 0-indexed)
    const mockToday = new Date(2026, 9, 28, 10, 0, 0);

    // Gasto configurado para el mes de Noviembre (mes 10 en 0-indexed) con vencimiento el día 28
    const expenses: FixedExpense[] = [
      {
        id: 'f_nov_28',
        name: 'Alquiler Noviembre',
        amount: 50000,
        category: 'housing',
        dueDate: 28,
        isPaid: false,
      },
    ];

    const notifications = getExpenseNotifications(
      expenses,
      null,
      settings,
      'es',
      2026,
      10, // Noviembre
      mockToday
    );

    // Con días de anticipación = 3, un vencimiento a 31 días NO debe disparar notificación preventiva ni falsa alarma de "vence hoy"
    assert.equal(notifications.length, 0, 'No debe disparar notificación 31 días antes');

    // Con anticipación máxima permitida (30 días), un vencimiento el 25 de Noviembre (a 28 días):
    const maxSettings: DueDateAlertSettings = { enabled: true, daysInAdvance: 30 };
    const maxNotifs = getExpenseNotifications(
      [
        {
          id: 'f_nov_25',
          name: 'Alquiler Noviembre',
          amount: 50000,
          category: 'housing',
          dueDate: 25,
          isPaid: false,
        },
      ],
      null,
      maxSettings,
      'es',
      2026,
      10,
      mockToday
    );

    assert.equal(maxNotifs.length, 1);
    assert.equal(maxNotifs[0].daysLeft, 28, 'Debe calcular exactamente 28 días de diferencia entre 28 de Octubre y 25 de Noviembre');
    assert.equal(maxNotifs[0].type, 'upcoming');
  });

  test('2. Cuando hoy es 28 de Octubre y el gasto vence el 5 de Noviembre, faltan 8 días (no debe marcarse como vencido hace 23 días)', () => {
    const mockToday = new Date(2026, 9, 28, 12, 0, 0);

    const expenses: FixedExpense[] = [
      {
        id: 'f_nov_5',
        name: 'Internet Noviembre',
        amount: 8000,
        category: 'services',
        dueDate: 5,
        isPaid: false,
      },
    ];

    const notifications = getExpenseNotifications(
      expenses,
      null,
      settings,
      'es',
      2026,
      10, // Noviembre
      mockToday
    );

    // 28 de Octubre a 5 de Noviembre = 3 días restantes de octubre (29, 30, 31) + 5 días de noviembre = 8 días
    // Con daysInAdvance = 3, no debe sonar aún
    assert.equal(notifications.length, 0, 'No debe notificar 8 días antes con ventana de 3 días');

    // Con anticipación = 10 días:
    const advance10Settings: DueDateAlertSettings = { enabled: true, daysInAdvance: 10 };
    const notifs10 = getExpenseNotifications(
      expenses,
      null,
      advance10Settings,
      'es',
      2026,
      10,
      mockToday
    );
    assert.equal(notifs10.length, 1);
    assert.equal(notifs10[0].daysLeft, 8, 'Debe indicar exactamente 8 días restantes');
    assert.equal(notifs10[0].type, 'upcoming');
    assert.equal(notifs10[0].message, 'Vence en 8 días');
  });

  test('3. Evolución en el tiempo: el gasto del 5 de Noviembre notifica en los días correspondientes de Noviembre', () => {
    const expenses: FixedExpense[] = [
      {
        id: 'f_nov_5',
        name: 'Gimnasio Noviembre',
        amount: 6000,
        category: 'health',
        dueDate: 5,
        isPaid: false,
      },
    ];

    // Escenario A: 2 de Noviembre (faltan 3 días) -> Notificación 'in_3_days'
    const todayNov2 = new Date(2026, 10, 2, 9, 0, 0);
    const notifsNov2 = getExpenseNotifications(expenses, null, settings, 'es', 2026, 10, todayNov2);
    assert.equal(notifsNov2.length, 1);
    assert.equal(notifsNov2[0].daysLeft, 3);
    assert.equal(notifsNov2[0].type, 'in_3_days');
    assert.equal(notifsNov2[0].message, 'Vence en 3 días');

    // Escenario B: 4 de Noviembre (falta 1 día) -> 'Vence mañana'
    const todayNov4 = new Date(2026, 10, 4, 9, 0, 0);
    const notifsNov4 = getExpenseNotifications(expenses, null, settings, 'es', 2026, 10, todayNov4);
    assert.equal(notifsNov4.length, 1);
    assert.equal(notifsNov4[0].daysLeft, 1);
    assert.equal(notifsNov4[0].message, 'Vence mañana');

    // Escenario C: 5 de Noviembre -> '¡Vence hoy!'
    const todayNov5 = new Date(2026, 10, 5, 9, 0, 0);
    const notifsNov5 = getExpenseNotifications(expenses, null, settings, 'es', 2026, 10, todayNov5);
    assert.equal(notifsNov5.length, 1);
    assert.equal(notifsNov5[0].daysLeft, 0);
    assert.equal(notifsNov5[0].type, 'today');
    assert.equal(notifsNov5[0].message, '¡Vence hoy!');

    // Escenario D: 6 de Noviembre -> 'overdue'
    const todayNov6 = new Date(2026, 10, 6, 9, 0, 0);
    const notifsNov6 = getExpenseNotifications(expenses, null, settings, 'es', 2026, 10, todayNov6);
    assert.equal(notifsNov6.length, 1);
    assert.equal(notifsNov6[0].daysLeft, -1);
    assert.equal(notifsNov6[0].type, 'overdue');
    assert.equal(notifsNov6[0].message, 'Vencido hace 1 día(s)');
  });

  test('4. Vencimiento el 1 de Noviembre estando en 28 de Octubre: faltan exactamente 4 días', () => {
    const mockToday = new Date(2026, 9, 28, 8, 0, 0);

    const expenses: FixedExpense[] = [
      {
        id: 'f_nov_1',
        name: 'Seguro Auto',
        amount: 15000,
        category: 'transport',
        dueDate: 1,
        isPaid: false,
      },
    ];

    // Con ventana de 5 días:
    const settings5: DueDateAlertSettings = { enabled: true, daysInAdvance: 5 };
    const notifs = getExpenseNotifications(expenses, null, settings5, 'es', 2026, 10, mockToday);

    assert.equal(notifs.length, 1);
    assert.equal(notifs[0].daysLeft, 4, 'Desde 28 de Octubre al 1 de Noviembre hay 4 días (29, 30, 31, 1)');
    assert.equal(notifs[0].message, 'Vence en 4 días');
  });

  test('5. Compatibilidad retroactiva: si no se provee year ni month, utiliza el mes en curso', () => {
    const expenses: FixedExpense[] = [
      {
        id: 'f_legacy',
        name: 'Gasto Legacy',
        amount: 2000,
        category: 'other',
        dueDate: 15,
        isPaid: false,
      },
    ];

    // Si se pasa referenceDay = 15:
    const notifs = getExpenseNotifications(expenses, 15, settings, 'es');
    assert.equal(notifs.length, 1);
    assert.equal(notifs[0].daysLeft, 0);
    assert.equal(notifs[0].type, 'today');
  });

  test('6. Caso de usuario: En Octubre con vencimiento de gasto fijo en Noviembre, la alerta figura en Octubre si coincide con la anticipación configurada', () => {
    // Usuario se encuentra en 30 de Octubre de 2026
    const todayOct30 = new Date(2026, 9, 30, 10, 0, 0);

    // Gastos fijos de Octubre
    const octExpenses: FixedExpense[] = [];

    // Gasto fijo cargado en Noviembre con vencimiento el 2 de Noviembre
    const novExpenses: FixedExpense[] = [
      {
        id: 'f_nov_internet',
        name: 'Internet Fibra',
        amount: 28000,
        category: 'services',
        dueDate: 2, // 2 de Noviembre
        isPaid: false,
      },
    ];

    // Escenario A: Usuario configuró alerta para 3 días antes
    const settings3: DueDateAlertSettings = { enabled: true, daysInAdvance: 3 };
    const notifsOct = getExpenseNotifications(
      octExpenses,
      30,
      settings3,
      'es',
      2026,
      9, // Octubre
      todayOct30,
      novExpenses,
      2026,
      10 // Noviembre
    );

    // Debe figurar la alerta en Octubre porque faltan exactamente 3 días (31 Oct, 1 Nov, 2 Nov)
    assert.equal(notifsOct.length, 1, 'La alerta de Noviembre debe figurar en Octubre');
    assert.equal(notifsOct[0].expenseId, 'f_nov_internet');
    assert.equal(notifsOct[0].daysLeft, 3, 'Faltan exactamente 3 días');
    assert.equal(notifsOct[0].type, 'in_3_days');
    assert.equal(notifsOct[0].message, 'Vence en 3 días');
    assert.equal(notifsOct[0].isNextMonth, true);
    assert.equal(notifsOct[0].monthName, 'Noviembre');

    // Escenario B: Si el usuario configuró alerta para solo 1 día antes, el 30 de Octubre aún no debe alertar (faltan 3)
    const settings1: DueDateAlertSettings = { enabled: true, daysInAdvance: 1 };
    const notifsOctNoAlert = getExpenseNotifications(
      octExpenses,
      30,
      settings1,
      'es',
      2026,
      9,
      todayOct30,
      novExpenses,
      2026,
      10
    );
    assert.equal(notifsOctNoAlert.length, 0, 'No debe alertar si la anticipación configurada es menor a los días restantes');

    // Escenario C: Cuando llega el 1 de Noviembre (falta 1 día para el 2 de Noviembre), con anticipación de 1 día, alerta
    const todayNov1 = new Date(2026, 10, 1, 10, 0, 0);
    const notifsNov1 = getExpenseNotifications(
      novExpenses,
      1,
      settings1,
      'es',
      2026,
      10,
      todayNov1
    );
    assert.equal(notifsNov1.length, 1);
    assert.equal(notifsNov1[0].daysLeft, 1);
    assert.equal(notifsNov1[0].message, 'Vence mañana');
  });

  test('7. Convivencia de vencimientos de Octubre y Noviembre simultáneamente en Octubre', () => {
    const todayOct30 = new Date(2026, 9, 30, 10, 0, 0);

    const octExpenses: FixedExpense[] = [
      {
        id: 'f_oct_expensas',
        name: 'Expensas Octubre',
        amount: 50000,
        category: 'housing',
        dueDate: 31, // Vence el 31 de Octubre (mañana, 1 día)
        isPaid: false,
      },
    ];

    const novExpenses: FixedExpense[] = [
      {
        id: 'f_nov_seguro',
        name: 'Seguro Auto Noviembre',
        amount: 35000,
        category: 'transport',
        dueDate: 2, // Vence el 2 de Noviembre (en 3 días)
        isPaid: false,
      },
    ];

    const settings4: DueDateAlertSettings = { enabled: true, daysInAdvance: 4 };
    const notifs = getExpenseNotifications(
      octExpenses,
      30,
      settings4,
      'es',
      2026,
      9,
      todayOct30,
      novExpenses,
      2026,
      10
    );

    assert.equal(notifs.length, 2, 'Deben figurar ambas alertas en Octubre');
    // El más próximo primero: Octubre 31 (1 día) antes que Noviembre 2 (3 días)
    assert.equal(notifs[0].expenseId, 'f_oct_expensas');
    assert.equal(notifs[0].daysLeft, 1);
    assert.equal(notifs[0].isNextMonth, false);

    assert.equal(notifs[1].expenseId, 'f_nov_seguro');
    assert.equal(notifs[1].daysLeft, 3);
    assert.equal(notifs[1].isNextMonth, true);
    assert.equal(notifs[1].monthName, 'Noviembre');
  });

  test('8. Banner de activar notificaciones tiene botón X en esquina superior derecha y persiste su cierre por usuario', () => {
    const uid = 'uid_notif_banner_test';
    assert.equal(isPushPromptDismissed(uid, false), false);

    const htmlOpen = renderToStaticMarkup(
      React.createElement(NotificationCenter, {
        expenses: [],
        categories: [],
        currency: 'ARS',
        currentDay: 15,
        onTogglePaid: () => {},
        language: 'es',
        userId: uid,
        isGuestMode: false,
        initialOpen: true,
      })
    );

    assert.equal(htmlOpen.includes('data-testid="dismiss-push-prompt-btn"'), true, 'Debe renderizar el botón X para cerrar el cuadro');
    assert.equal(htmlOpen.includes('top-1.5 right-1.5'), true, 'El botón X debe ubicarse en la esquina superior derecha');
    assert.equal(htmlOpen.includes('Activa las notificaciones del navegador'), true, 'Debe mostrar el cuadro antes de cerrarlo');

    dismissPushPrompt(uid, false);
    assert.equal(isPushPromptDismissed(uid, false), true, 'Debe persistir el cierre del cuadro para el usuario');
    assert.equal(isPushPromptDismissed('otro_uid', false), false, 'El cierre no debe afectar a otro usuario');
    assert.equal(isPushPromptDismissed(undefined, true), false, 'El cierre no debe afectar al modo invitado');

    const htmlDismissed = renderToStaticMarkup(
      React.createElement(NotificationCenter, {
        expenses: [],
        categories: [],
        currency: 'ARS',
        currentDay: 15,
        onTogglePaid: () => {},
        language: 'es',
        userId: uid,
        isGuestMode: false,
        initialOpen: true,
      })
    );

    assert.equal(htmlDismissed.includes('data-testid="dismiss-push-prompt-btn"'), false, 'Tras cerrar el cuadro no debe volver a mostrarse');
    assert.equal(htmlDismissed.includes('Activa las notificaciones del navegador'), false, 'El cuadro de activar notificaciones debe permanecer cerrado');
  });

  test('9. Disposición de cada aviso en NotificationCenter: fila superior (vencimiento + Marcar Pagado) y fila inferior (nombre, categoría, importe, día)', () => {
    const now = new Date();
    const todayDay = now.getDate();

    const html = renderToStaticMarkup(
      React.createElement(NotificationCenter, {
        expenses: [
          {
            id: 'exp_layout_1',
            name: 'Servicio Internet',
            amount: 32500,
            category: 'services',
            dueDate: todayDay,
            isPaid: false,
          },
        ],
        categories: [{ id: 'services', label: 'Servicios', color: '#0284c7' }],
        currency: 'ARS',
        currentDay: todayDay,
        onTogglePaid: () => {},
        language: 'es',
        year: now.getFullYear(),
        month: now.getMonth(),
        initialOpen: true,
      })
    );

    const cardStart = html.indexOf('data-testid="notification-center-item"');
    assert.notEqual(cardStart, -1, 'Debe renderizar el aviso');
    const cardHtml = html.slice(cardStart);

    const dueBadgeIdx = cardHtml.indexOf('¡Vence hoy!');
    const markPaidIdx = cardHtml.indexOf('Marcar Pagado');
    const nameIdx = cardHtml.indexOf('Servicio Internet');
    const catIdx = cardHtml.indexOf('Servicios');
    const amountIdx = cardHtml.indexOf('32.500');
    const dueDayIdx = cardHtml.indexOf(`Vence día: ${todayDay}`);

    assert.ok(dueBadgeIdx !== -1 && markPaidIdx !== -1 && nameIdx !== -1 && catIdx !== -1 && amountIdx !== -1 && dueDayIdx !== -1);
    assert.ok(dueBadgeIdx < markPaidIdx, 'El cartel de vencimiento debe ir arriba a la izquierda y Marcar Pagado arriba a la derecha');
    assert.ok(markPaidIdx < nameIdx, 'El nombre debe ir debajo de la fila superior');
    assert.ok(nameIdx < catIdx, 'La categoría debe ir a la derecha del nombre');
    assert.ok(catIdx < amountIdx, 'El importe debe ir a la derecha de la categoría');
    assert.ok(amountIdx < dueDayIdx, 'El día de vencimiento debe ir a la derecha del importe');
    assert.equal(cardHtml.includes('text-sm'), true, 'Debe conservar el tamaño de letra de 14px (text-sm)');
  });

  test('10. Subtítulo del encabezado de NotificationCenter muestra "<N> días antes y el mismo día"', () => {
    const html = renderToStaticMarkup(
      React.createElement(NotificationCenter, {
        expenses: [],
        categories: [],
        currency: 'ARS',
        currentDay: 15,
        onTogglePaid: () => {},
        alertSettings: { enabled: true, daysInAdvance: 7 },
        language: 'es',
        initialOpen: true,
      })
    );

    assert.equal(html.includes('>7 días antes y el mismo día<'), true);
    assert.equal(html.includes('Alertas 7 días antes'), false);
  });
});
