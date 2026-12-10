import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Wallet,
  Receipt,
  ShoppingBag,
  Settings,
  ChevronRight,
  ChevronLeft,
  Check,
  CheckCircle2,
  Circle,
  Bell,
  Calendar,
  ShieldCheck,
  Sun,
  Moon,
  Globe,
  Coins,
  Smartphone,
  RefreshCw,
  AlertTriangle,
  ArrowRight,
  ArrowDown,
  Lightbulb,
  PiggyBank,
  TrendingUp,
} from 'lucide-react';
import { JarIcon } from './JarIcon';
import { getTranslations } from '../utils/languages';

interface OnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  language?: string;
}

interface HighlightItem {
  title: string;
  desc: string;
  icon: React.ElementType;
}

interface StepInfo {
  id: number;
  tabLabel: string;
  icon: React.ElementType;
  title: string;
  description: string;
  highlights: HighlightItem[];
  tip?: string;
}

interface GuideUiCopy {
  headerTitle: string;
  step1Disclaimer: string;
  step1ReadOnlyHint: string;
  step1DemoAmount: string;
  step1DemoVariableAmount: string;
  step2DemoSalaryExample: string;
  step2DemoExtraExample: string;
  step4DemoConcept: string;
  step4DemoAmount: string;
  step4DemoDueLabel: string;
  step4DemoToggleHint: string;
  step4AlertRangeNote: string;
  step5DemoExtraDaysCount: string;
  step5DemoWeekDaysCount: string;
  step5ToggleHint: string;
  step6ExampleText: string;
  step6DemoMerchant: string;
  step6DemoCategory: string;
  step6DemoAmount: string;
  step6DemoBefore: string;
  step6DemoAfter: string;
  step6OverbudgetNote: string;
  step7ClosingMessage: string;
  step7Items: { title: string; desc: string }[];
}

const GUIDE_UI_MAP: Record<string, GuideUiCopy> = {
  es: {
    headerTitle: 'Guía de Uso de NITA',
    step1Disclaimer:
      'NITA es una herramienta de organización. No administra tu dinero ni realiza operaciones financieras por vos. Vos ingresás tus datos y decidís cómo utilizar tu dinero.',
    step1ReadOnlyHint: 'Se actualiza desde Ingresos · Ingreso Mensual',
    step1DemoAmount: '$ 1.000.000',
    step1DemoVariableAmount: '$ 550.000',
    step2DemoSalaryExample: 'Sueldo',
    step2DemoExtraExample: 'Venta / Intereses',
    step4DemoConcept: 'Internet / Servicios',
    step4DemoAmount: '$ 45.000',
    step4DemoDueLabel: 'Vence día 10',
    step4DemoToggleHint: 'Tocá el círculo para probar',
    step4AlertRangeNote: 'Configurable de 1 a 30 días antes + el día del vencimiento',
    step5DemoExtraDaysCount: '3 días',
    step5DemoWeekDaysCount: '7 días',
    step5ToggleHint: 'Probá mover Días Extras:',
    step6ExampleText:
      'Compraste en el supermercado por $15.000. Registrás el importe y la categoría correspondiente. NITA actualiza el saldo del frasco al que pertenece ese movimiento.',
    step6DemoMerchant: 'Supermercado',
    step6DemoCategory: 'Alimentación',
    step6DemoAmount: '-$ 15.000',
    step6DemoBefore: '$ 60.000',
    step6DemoAfter: '$ 45.000',
    step6OverbudgetNote: 'Si superás el saldo, el frasco se marca en rojo para avisarte.',
    step7ClosingMessage:
      '¡Ya conocés las funciones principales de NITA! Ahora podés comenzar a organizar tus ingresos, gastos y ahorros. Recordá que NITA te ayuda a organizar tu información: las decisiones siempre son tuyas.',
    step7Items: [
      { title: 'Modo Blanco y Oscuro', desc: 'Cambiá el tema visual en cualquier momento.' },
      { title: 'Idioma y Moneda', desc: 'Elegí entre 7 idiomas y tu formato de moneda.' },
      { title: 'Avisos de vencimiento', desc: 'Activá alertas y definí cuántos días antes avisar.' },
      { title: 'Instalar y actualizar', desc: 'Instalá en dispositivos compatibles y buscá mejoras.' },
    ],
  },
  en: {
    headerTitle: 'NITA User Guide',
    step1Disclaimer:
      'NITA is an organization tool. It does not manage your money or execute financial transactions for you. You enter your own data and decide how to use your money.',
    step1ReadOnlyHint: 'Updates from Income · Monthly Income',
    step1DemoAmount: '$ 1,000,000',
    step1DemoVariableAmount: '$ 550,000',
    step2DemoSalaryExample: 'Salary',
    step2DemoExtraExample: 'Sale / Interest',
    step4DemoConcept: 'Internet / Utilities',
    step4DemoAmount: '$ 45,000',
    step4DemoDueLabel: 'Due day 10',
    step4DemoToggleHint: 'Tap the circle to test',
    step4AlertRangeNote: 'Configurable from 1 to 30 days before + due day',
    step5DemoExtraDaysCount: '3 days',
    step5DemoWeekDaysCount: '7 days',
    step5ToggleHint: 'Try moving Extra Days:',
    step6ExampleText:
      'You spent $15,000 at the supermarket. You record the amount and its category. NITA updates the balance of the jar that movement belongs to.',
    step6DemoMerchant: 'Supermarket',
    step6DemoCategory: 'Groceries & Food',
    step6DemoAmount: '-$ 15,000',
    step6DemoBefore: '$ 60,000',
    step6DemoAfter: '$ 45,000',
    step6OverbudgetNote: 'If you exceed a jar budget, it highlights in red to alert you.',
    step7ClosingMessage:
      'You now know NITA’s core features! You can start organizing your income, expenses, and savings. Remember that NITA helps you organize your information: every decision is always yours.',
    step7Items: [
      { title: 'Light & Dark Mode', desc: 'Switch the visual theme anytime.' },
      { title: 'Language & Currency', desc: 'Choose from 7 languages and currency formats.' },
      { title: 'Due date alerts', desc: 'Toggle alerts and set how many days ahead to notify.' },
      { title: 'Install & updates', desc: 'Install on supported devices and check for updates.' },
    ],
  },
  ca: {
    headerTitle: 'Guia d’Ús de NITA',
    step1Disclaimer:
      'NITA és una eina d’organització. No administra els teus diners ni realitza operacions financeres per tu. Tu introdueixes les teves dades i decideixes com utilitzar els teus diners.',
    step1ReadOnlyHint: 'S’actualitza des d’Ingressos · Ingrés Mensual',
    step1DemoAmount: '$ 1.000.000',
    step1DemoVariableAmount: '$ 550.000',
    step2DemoSalaryExample: 'Sou',
    step2DemoExtraExample: 'Venda / Interessos',
    step4DemoConcept: 'Internet / Serveis',
    step4DemoAmount: '$ 45.000',
    step4DemoDueLabel: 'Venç dia 10',
    step4DemoToggleHint: 'Toca el cercle per provar',
    step4AlertRangeNote: 'Configurable d’1 a 30 dies abans + el dia del venciment',
    step5DemoExtraDaysCount: '3 dies',
    step5DemoWeekDaysCount: '7 dies',
    step5ToggleHint: 'Prova de moure Dies Extres:',
    step6ExampleText:
      'Vas comprar al supermercat per $15.000. Registres l’import i la categoria corresponent. NITA actualitza el saldo del pot al qual pertany aquest moviment.',
    step6DemoMerchant: 'Supermercat',
    step6DemoCategory: 'Alimentació',
    step6DemoAmount: '-$ 15.000',
    step6DemoBefore: '$ 60.000',
    step6DemoAfter: '$ 45.000',
    step6OverbudgetNote: 'Si superes el saldo, el pot es marca en vermell per avisar-te.',
    step7ClosingMessage:
      'Ja coneixes les funcions principals de NITA! Ara pots començar a organitzar els teus ingressos, despeses i estalvis. Recorda que NITA t’ajuda a organitzar la teva informació: les decisions sempre són teves.',
    step7Items: [
      { title: 'Mode Blanc i Fosc', desc: 'Canvia el tema visual en qualsevol moment.' },
      { title: 'Idioma i Moneda', desc: 'Tria entre 7 idiomes i el teu format de moneda.' },
      { title: 'Avisos de venciment', desc: 'Activa alertes i tria quants dies abans avisar.' },
      { title: 'Instal·lar i actualitzar', desc: 'Instal·la en dispositius compatibles i cerca millores.' },
    ],
  },
  pt: {
    headerTitle: 'Guia de Uso do NITA',
    step1Disclaimer:
      'O NITA é uma ferramenta de organização. Ele não administra seu dinheiro nem realiza operações financeiras por você. Você insere seus dados e decide como utilizar seu dinheiro.',
    step1ReadOnlyHint: 'Atualizado via Rendas · Renda Mensal',
    step1DemoAmount: '$ 1.000.000',
    step1DemoVariableAmount: '$ 550.000',
    step2DemoSalaryExample: 'Salário',
    step2DemoExtraExample: 'Venda / Juros',
    step4DemoConcept: 'Internet / Serviços',
    step4DemoAmount: '$ 45.000',
    step4DemoDueLabel: 'Vence dia 10',
    step4DemoToggleHint: 'Toque no círculo para testar',
    step4AlertRangeNote: 'Configurável de 1 a 30 dias antes + no dia do vencimento',
    step5DemoExtraDaysCount: '3 dias',
    step5DemoWeekDaysCount: '7 dias',
    step5ToggleHint: 'Teste mover Dias Extras:',
    step6ExampleText:
      'Você comprou no supermercado por $15.000. Registra o valor e a categoria correspondente. O NITA atualiza o saldo do pote ao qual esse movimento pertence.',
    step6DemoMerchant: 'Supermercado',
    step6DemoCategory: 'Alimentação',
    step6DemoAmount: '-$ 15.000',
    step6DemoBefore: '$ 60.000',
    step6DemoAfter: '$ 45.000',
    step6OverbudgetNote: 'Se ultrapassar o limite, o pote é destacado em vermelho para alertar você.',
    step7ClosingMessage:
      'Você já conhece as principais funções do NITA! Agora pode começar a organizar sua renda, seus gastos e sua poupança. Lembre-se de que o NITA ajuda a organizar suas informações: as decisões são sempre suas.',
    step7Items: [
      { title: 'Modo Claro e Escuro', desc: 'Alterne o tema visual quando quiser.' },
      { title: 'Idioma e Moeda', desc: 'Escolha entre 7 idiomas e o formato de moeda.' },
      { title: 'Avisos de vencimento', desc: 'Ative alertas e defina quantos dias antes avisar.' },
      { title: 'Instalar e atualizar', desc: 'Instale em dispositivos compatíveis e busque atualizações.' },
    ],
  },
  fr: {
    headerTitle: 'Guide d’Utilisation de NITA',
    step1Disclaimer:
      'NITA est un outil d’organisation. Il ne gère pas votre argent et n’effectue aucune opération financière à votre place. Vous saisissez vos données et décidez comment utiliser votre argent.',
    step1ReadOnlyHint: 'Mis à jour depuis Revenus · Revenu Mensuel',
    step1DemoAmount: '$ 1 000 000',
    step1DemoVariableAmount: '$ 550 000',
    step2DemoSalaryExample: 'Salaire',
    step2DemoExtraExample: 'Vente / Intérêts',
    step4DemoConcept: 'Internet / Services',
    step4DemoAmount: '$ 45 000',
    step4DemoDueLabel: 'Échéance le 10',
    step4DemoToggleHint: 'Touchez le cercle pour tester',
    step4AlertRangeNote: 'Configurable de 1 à 30 jours avant + le jour même',
    step5DemoExtraDaysCount: '3 jours',
    step5DemoWeekDaysCount: '7 jours',
    step5ToggleHint: 'Testez la position des Jours Supplémentaires :',
    step6ExampleText:
      'Vous avez fait des courses au supermarché pour 15 000 $. Vous saisissez le montant et la catégorie correspondante. NITA met à jour le solde du bocal concerné.',
    step6DemoMerchant: 'Supermarché',
    step6DemoCategory: 'Alimentation',
    step6DemoAmount: '-$ 15 000',
    step6DemoBefore: '$ 60 000',
    step6DemoAfter: '$ 45 000',
    step6OverbudgetNote: 'En cas de dépassement, le bocal s’affiche en rouge pour vous prévenir.',
    step7ClosingMessage:
      'Vous connaissez maintenant les principales fonctions de NITA ! Vous pouvez organiser vos revenus, vos dépenses et votre épargne. NITA vous aide à structurer vos informations : les décisions restent toujours les vôtres.',
    step7Items: [
      { title: 'Mode Clair et Sombre', desc: 'Changez le thème visuel à tout moment.' },
      { title: 'Langue et Devise', desc: 'Choisissez parmi 7 langues et formats de devise.' },
      { title: 'Alertes d’échéance', desc: 'Activez les rappels et définissez le délai d’avance.' },
      { title: 'Installer et mettre à jour', desc: 'Installez sur appareil compatible et vérifiez les mises à jour.' },
    ],
  },
  it: {
    headerTitle: 'Guida all’Uso di NITA',
    step1Disclaimer:
      'NITA è uno strumento di organizzazione. Non gestisce il tuo denaro né esegue operazioni finanziarie per te. Sei tu a inserire i dati e decidere come utilizzare il tuo denaro.',
    step1ReadOnlyHint: 'Si aggiorna da Entrate · Reddito Mensile',
    step1DemoAmount: '$ 1.000.000',
    step1DemoVariableAmount: '$ 550.000',
    step2DemoSalaryExample: 'Stipendio',
    step2DemoExtraExample: 'Vendita / Interessi',
    step4DemoConcept: 'Internet / Utenze',
    step4DemoAmount: '$ 45.000',
    step4DemoDueLabel: 'Scadenza giorno 10',
    step4DemoToggleHint: 'Tocca il cerchio per provare',
    step4AlertRangeNote: 'Configurabile da 1 a 30 giorni prima + il giorno della scadenza',
    step5DemoExtraDaysCount: '3 giorni',
    step5DemoWeekDaysCount: '7 giorni',
    step5ToggleHint: 'Prova a spostare i Giorni Extra:',
    step6ExampleText:
      'Hai fatto la spesa al supermercato per $15.000. Registri l’importo e la categoria corrispondente. NITA aggiorna il saldo del barattolo a cui appartiene quel movimento.',
    step6DemoMerchant: 'Supermercato',
    step6DemoCategory: 'Alimentari',
    step6DemoAmount: '-$ 15.000',
    step6DemoBefore: '$ 60.000',
    step6DemoAfter: '$ 45.000',
    step6OverbudgetNote: 'Se superi il saldo, il barattolo si evidenzia in rosso per avvisarti.',
    step7ClosingMessage:
      'Ora conosci le funzioni principali di NITA! Puoi iniziare a organizzare entrate, spese e risparmi. Ricorda che NITA ti aiuta a organizzare le tue informazioni: le decisioni sono sempre tue.',
    step7Items: [
      { title: 'Tema Chiaro e Scuro', desc: 'Cambia il tema visivo in qualsiasi momento.' },
      { title: 'Lingua e Valuta', desc: 'Scegli tra 7 lingue e il formato valuta preferito.' },
      { title: 'Avvisi di scadenza', desc: 'Attiva gli avvisi e imposta i giorni di anticipo.' },
      { title: 'Installa e aggiorna', desc: 'Installa sui dispositivi compatibili e cerca aggiornamenti.' },
    ],
  },
  de: {
    headerTitle: 'NITA-Benutzerhandbuch',
    step1Disclaimer:
      'NITA ist ein reines Organisationstool. Es verwaltet kein Geld und führt keine Finanztransaktionen für Sie aus. Sie erfassen Ihre Daten und entscheiden selbst über Ihr Geld.',
    step1ReadOnlyHint: 'Aktualisiert über Einnahmen · Monatseinkommen',
    step1DemoAmount: '$ 1.000.000',
    step1DemoVariableAmount: '$ 550.000',
    step2DemoSalaryExample: 'Gehalt',
    step2DemoExtraExample: 'Verkauf / Zinsen',
    step4DemoConcept: 'Internet / Verträge',
    step4DemoAmount: '$ 45.000',
    step4DemoDueLabel: 'Fällig am 10.',
    step4DemoToggleHint: 'Kreis zum Testen antippen',
    step4AlertRangeNote: 'Konfigurierbar von 1 bis 30 Tage vorher + am Fälligkeitstag',
    step5DemoExtraDaysCount: '3 Tage',
    step5DemoWeekDaysCount: '7 Tage',
    step5ToggleHint: 'Zusatztage verschieben testen:',
    step6ExampleText:
      'Sie haben im Supermarkt für $15.000 eingekauft. Sie tragen Betrag und passende Kategorie ein. NITA aktualisiert das Guthaben des zugehörigen Glases.',
    step6DemoMerchant: 'Supermarkt',
    step6DemoCategory: 'Lebensmittel',
    step6DemoAmount: '-$ 15.000',
    step6DemoBefore: '$ 60.000',
    step6DemoAfter: '$ 45.000',
    step6OverbudgetNote: 'Bei Überschreitung wird das Glas rot markiert, um Sie hinzuweisen.',
    step7ClosingMessage:
      'Sie kennen jetzt die wichtigsten Funktionen von NITA! Starten Sie mit der Organisation Ihrer Einnahmen, Ausgaben und Ersparnisse. NITA hilft beim Strukturieren Ihrer Daten: Alle Entscheidungen liegen bei Ihnen.',
    step7Items: [
      { title: 'Hell- und Dunkelmodus', desc: 'Design jederzeit mit einem Tipp wechseln.' },
      { title: 'Sprache und Währung', desc: 'Aus 7 Sprachen und Währungsformaten wählen.' },
      { title: 'Fälligkeitshinweise', desc: 'Erinnerungen aktivieren und Vorlaufzeit festlegen.' },
      { title: 'Installieren & Updates', desc: 'Auf kompatiblen Geräten installieren und Updates prüfen.' },
    ],
  },
};

const STEPS: StepInfo[] = [
  {
    id: 1,
    tabLabel: '1. Ingreso Neto',
    icon: Wallet,
    title: 'Tu punto de partida: Ingreso Neto Mensual',
    description: 'La tarjeta azul superior muestra el total disponible del mes para organizar tus ahorros, gastos fijos y variables.',
    highlights: [
      {
        title: '¿Qué muestra esta tarjeta?',
        desc: 'Reúne el dinero disponible en el mes. Es de solo lectura y se actualiza automáticamente según lo que cargues en Ingresos.',
        icon: Wallet,
      },
      {
        title: '¿Cómo se carga el ingreso del mes?',
        desc: 'Desde la sección «Ingresos» tocá «CARGAR +» y elegí «Ingreso Mensual» en Impacta en (por ejemplo, para tu Sueldo).',
        icon: TrendingUp,
      },
      {
        title: 'Cálculo automático de Gastos Variables',
        desc: 'A partir de este total, NITA descuenta tu Ahorro y tus Gastos Fijos y Obligaciones para calcular el saldo de los 5 frascos.',
        icon: Check,
      },
    ],
  },
  {
    id: 2,
    tabLabel: '2. Ingresos',
    icon: TrendingUp,
    title: 'Cargá tu sueldo y otros ingresos',
    description: 'La sección Ingresos —ubicada antes de Los 5 Frascos— te permite sumar dinero al Ingreso Mensual o directo al Frasco de la semana.',
    highlights: [
      {
        title: 'Elegí importe, categoría, fecha y destino',
        desc: 'Tocá «CARGAR +» en Ingresos. Seleccioná una categoría como Sueldo, Intereses, Venta o Regalo (o creá las tuyas) y elegí el día.',
        icon: TrendingUp,
      },
      {
        title: 'Dos destinos en «Impacta en»',
        desc: '«Ingreso Mensual» suma al Ingreso Neto Mensual y recalcula todo el presupuesto. «Frasco de la semana» suma directo al frasco de esa fecha.',
        icon: ArrowRight,
      },
      {
        title: 'Búsqueda, filtros y categorías propias',
        desc: 'Filtrá por categoría o buscá en la lista mensual, y personalizá colores y categorías cuando quieras.',
        icon: Calendar,
      },
    ],
    tip: 'En cualquier importe que cargues en la app, el punto (.) funciona automáticamente como coma (,) para los decimales en todos los dispositivos.',
  },
  {
    id: 3,
    tabLabel: '3. Ahorro',
    icon: PiggyBank,
    title: 'Separá primero tu ahorro mensual',
    description: 'Separá un porcentaje de ahorro antes de dividir los gastos variables. Introducí el monto deseado o utilizá alguno de los atajos.',
    highlights: [
      {
        title: 'Tres formas de definir tu ahorro',
        desc: 'Deslizá la barra verde (0% a 100%), tocá alguno de los atajos rápidos o hacé clic en «Monto ahorrado» para escribir el importe exacto.',
        icon: PiggyBank,
      },
      {
        title: 'Límite del 100% según tu ingreso',
        desc: 'El máximo (100%) corresponde al ingreso neto mensual del mes activo, por lo que el ahorro nunca puede superar ese valor.',
        icon: ShieldCheck,
      },
      {
        title: 'Impacto en tus Gastos Variables',
        desc: 'El monto que apartes se descuenta automáticamente antes de repartir el presupuesto restante entre los 5 frascos.',
        icon: Check,
      },
    ],
  },
  {
    id: 4,
    tabLabel: '4. Vencimientos',
    icon: Receipt,
    title: 'Organizá tus compromisos mensuales',
    description: 'Registrá tus pagos recurrentes en Gastos Fijos y Obligaciones para descontarlos y controlar cada vencimiento.',
    highlights: [
      {
        title: 'Cargar gasto fijo y vencimiento',
        desc: 'Tocá «CARGAR +» en Gastos Fijos y Obligaciones e ingresá concepto, importe, categoría y el día de vencimiento en el calendario.',
        icon: Calendar,
      },
      {
        title: 'Impacto en tu presupuesto',
        desc: 'Cada gasto fijo se resta automáticamente de tu ingreso neto para calcular el presupuesto restante disponible.',
        icon: Receipt,
      },
      {
        title: 'Marcar como pagado y avisos',
        desc: 'Tocá el círculo para alternar entre Por Pagar y Pagado, y configurá en Ajustes con cuántos días de anticipación querés ver avisos.',
        icon: Bell,
      },
    ],
    tip: 'Si tus compromisos se repiten mes a mes, podés usar «Copiar del mes anterior» al pie de la pantalla.',
  },
  {
    id: 5,
    tabLabel: '5. Los 5 Frascos',
    icon: JarIcon,
    title: 'Conocé cómo NITA organiza tu presupuesto',
    description: 'El presupuesto disponible para gastos variables se divide en 5 frascos según el calendario real del mes.',
    highlights: [
      {
        title: 'Días Extras al inicio o al final',
        desc: 'Cubre los días excedentes a 28 (en meses de 29 a 31 días). Elegí si ubicarlos en «Primeros días» o «Últimos días».',
        icon: Calendar,
      },
      {
        title: 'Semanas 1, 2, 3 y 4',
        desc: 'Las 4 semanas completas de 7 días reciben presupuestos iguales para ordenar tus consumos cotidianos.',
        icon: JarIcon,
      },
      {
        title: 'Disponible, gastado y progreso',
        desc: 'Cada frasco muestra su Monto Asignado, lo Gastado, su barra de avance y cuánto sigue Disponible.',
        icon: CheckCircle2,
      },
      {
        title: 'Frasco en curso',
        desc: 'El período actual se resalta en celeste con la etiqueta «En Curso» para que ubiques tu saldo de hoy al instante.',
        icon: ShieldCheck,
      },
    ],
  },
  {
    id: 6,
    tabLabel: '6. Gastos Diarios',
    icon: ShoppingBag,
    title: 'Registrá tus consumos cotidianos',
    description: 'Anotá tus compras en Gastos Diarios y Variables para descontarlas del frasco de su semana y seguir tu saldo.',
    highlights: [
      {
        title: 'Agregar fecha, importe y categoría',
        desc: 'Tocá «CARGAR +» en Gastos Diarios y Variables, completá descripción, monto (el punto actúa como coma decimal), categoría y fecha.',
        icon: ShoppingBag,
      },
      {
        title: 'Consultar movimientos y descuento',
        desc: 'Buscá o filtrá tus gastos del mes en la lista. Cada consumo se descuenta del frasco que corresponde a su fecha.',
        icon: Check,
      },
      {
        title: 'Alertas visuales si te excedés',
        desc: 'Si un frasco supera su presupuesto asignado, NITA lo resalta en rojo y te permite redistribuir la diferencia si lo elegís.',
        icon: AlertTriangle,
      },
    ],
    tip: 'Podés cargar consumos de días anteriores eligiendo su fecha exacta para mantener tus frascos al día.',
  },
  {
    id: 7,
    tabLabel: '7. Ajustes y App',
    icon: Settings,
    title: 'Personalizá NITA a tu manera',
    description: 'Desde la rueda de configuraciones (⚙️) adaptás la apariencia, alertas y preferencias de la aplicación.',
    highlights: [],
  },
];

const STEPS_EN: StepInfo[] = [
  {
    id: 1,
    tabLabel: '1. Net Income',
    icon: Wallet,
    title: 'Your starting point: Net Monthly Income',
    description: 'The blue top card shows the total monthly money available to organize your savings, fixed bills, and variable budget.',
    highlights: [
      {
        title: 'What does this card display?',
        desc: 'It displays your total available monthly income. It is read-only and updates automatically from entries loaded in Income.',
        icon: Wallet,
      },
      {
        title: 'How to populate your monthly income',
        desc: 'Go to the “Income” section, tap “ADD +”, and choose “Monthly Income” under Applies to (for example, your Salary).',
        icon: TrendingUp,
      },
      {
        title: 'Automatic Variable Expenses layout',
        desc: 'From this total, NITA subtracts your Savings and Fixed Expenses & Obligations to calculate the budget for the 5 jars.',
        icon: Check,
      },
    ],
  },
  {
    id: 2,
    tabLabel: '2. Income',
    icon: TrendingUp,
    title: 'Record your salary and extra income',
    description: 'The Income section —placed right before The 5 Jars— lets you add to Monthly Income or directly to a Weekly Jar.',
    highlights: [
      {
        title: 'Pick amount, category, date, and target',
        desc: 'Tap “ADD +” in Income. Choose a category such as Salary, Interest, Sale, or Gift (or create your own) and pick the calendar day.',
        icon: TrendingUp,
      },
      {
        title: 'Two choices under “Applies to”',
        desc: '“Monthly Income” adds to Net Monthly Income and recalculates your full budget. “Weekly Jar” boosts only the jar for that date.',
        icon: ArrowRight,
      },
      {
        title: 'Search, filter, and custom categories',
        desc: 'Filter by category or search your monthly list, and customize category names and colors anytime.',
        icon: Calendar,
      },
    ],
    tip: 'In every price or amount field across the app, typing a dot (.) automatically acts as a decimal comma (,) on all devices.',
  },
  {
    id: 3,
    tabLabel: '3. Savings',
    icon: PiggyBank,
    title: 'Set aside your monthly savings first',
    description: 'Set aside a savings percentage before dividing variable expenses. Enter your desired amount or use any of the shortcuts.',
    highlights: [
      {
        title: 'Three ways to set your savings',
        desc: 'Drag the green bar (0% to 100%), tap any quick shortcut, or tap “Saved amount” to type an exact figure.',
        icon: PiggyBank,
      },
      {
        title: '100% ceiling based on your income',
        desc: 'The 100% maximum equals your active month’s net income, so savings can never exceed that amount.',
        icon: ShieldCheck,
      },
      {
        title: 'Impact on Variable Expenses',
        desc: 'The amount you set aside is deducted automatically before splitting the remaining budget across the 5 jars.',
        icon: Check,
      },
    ],
  },
  {
    id: 4,
    tabLabel: '4. Due Dates',
    icon: Receipt,
    title: 'Organize your monthly commitments',
    description: 'Record recurring bills in Fixed Expenses & Obligations so they are deducted and tracked by due date.',
    highlights: [
      {
        title: 'Add fixed expense and due date',
        desc: 'Tap “ADD +” in Fixed Expenses & Obligations and enter concept, amount, category, and due date in the monthly calendar.',
        icon: Calendar,
      },
      {
        title: 'Budget impact',
        desc: 'Fixed expenses are subtracted from your net income to calculate the remaining budget available.',
        icon: Receipt,
      },
      {
        title: 'Mark as paid and alerts',
        desc: 'Tap the circle to switch between Pending and Paid, and configure in Settings how many days ahead to show alerts.',
        icon: Bell,
      },
    ],
    tip: 'If your commitments repeat each month, use “Copy from previous month” at the bottom to preload them quickly.',
  },
  {
    id: 5,
    tabLabel: '5. The 5 Jars',
    icon: JarIcon,
    title: 'See how NITA organizes your budget',
    description: 'Your remaining variable budget is divided into 5 jars tailored to the real calendar of the month.',
    highlights: [
      {
        title: 'Extra Days at start or end',
        desc: 'Covers days beyond 28 (in 29–31 day months). Place them under “First days” or “Last days”.',
        icon: Calendar,
      },
      {
        title: 'Weeks 1, 2, 3 and 4',
        desc: 'The 4 full 7-day weeks each receive an equal budget for your everyday spending.',
        icon: JarIcon,
      },
      {
        title: 'Available, spent, and progress',
        desc: 'Each jar displays its Assigned Amount, Spent total, progress bar, and remaining Available balance.',
        icon: CheckCircle2,
      },
      {
        title: 'Active period jar',
        desc: 'The current period highlights in sky blue with the “In Progress” label so you see today’s balance at a glance.',
        icon: ShieldCheck,
      },
    ],
  },
  {
    id: 6,
    tabLabel: '6. Daily Expenses',
    icon: ShoppingBag,
    title: 'Record your everyday purchases',
    description: 'Log purchases in Daily & Variable Expenses so they deduct from the matching weekly jar and keep your balance current.',
    highlights: [
      {
        title: 'Add date, amount, and category',
        desc: 'Tap “ADD +” in Daily & Variable Expenses, enter description, amount (dot works as decimal comma), category, and date.',
        icon: ShoppingBag,
      },
      {
        title: 'Review entries and deductions',
        desc: 'Search or filter entries in the monthly list. Each expense deducts from the jar covering that date.',
        icon: Check,
      },
      {
        title: 'Visual alerts when exceeded',
        desc: 'If a jar goes over budget, NITA highlights it in red and lets you redistribute the excess across upcoming jars if desired.',
        icon: AlertTriangle,
      },
    ],
    tip: 'You can log purchases from earlier days by picking their exact date so every jar stays accurate.',
  },
  {
    id: 7,
    tabLabel: '7. Settings & App',
    icon: Settings,
    title: 'Customize NITA your way',
    description: 'From the settings wheel (⚙️), tailor appearance, alerts, language, and app preferences.',
    highlights: [],
  },
];

const STEPS_CA: StepInfo[] = [
  {
    id: 1,
    tabLabel: '1. Ingrés Net',
    icon: Wallet,
    title: 'El teu punt de partida: Ingrés Net Mensual',
    description: 'La targeta blava superior mostra el total disponible del mes per organitzar estalvis, despeses fixes i variables.',
    highlights: [
      {
        title: 'Què mostra aquesta targeta?',
        desc: 'Mostra els diners totals disponibles al mes. És només de lectura i s’actualitza automàticament des d’Ingressos.',
        icon: Wallet,
      },
      {
        title: 'Com es carrega l’ingrés del mes?',
        desc: 'A la secció «Ingressos», toca «AFEGIR +» i tria «Ingrés Mensual» a Impacta a (per exemple, per al teu Sou).',
        icon: TrendingUp,
      },
      {
        title: 'Càlcul automàtic de Despeses Variables',
        desc: 'A partir d’aquest total, NITA resta el teu Estalvi i les Despeses Fixes i Obligacions per calcular els 5 pots.',
        icon: Check,
      },
    ],
  },
  {
    id: 2,
    tabLabel: '2. Ingressos',
    icon: TrendingUp,
    title: 'Afegeix el teu sou i altres ingressos',
    description: 'La secció Ingressos —situada abans dels 5 Pots— permet sumar diners a l’Ingrés Mensual o directament al Pot de la setmana.',
    highlights: [
      {
        title: 'Tria import, categoria, data i destí',
        desc: 'Toca «AFEGIR +» a Ingressos. Selecciona Sou, Interessos, Venda o Regal (o crea categories pròpies) i tria el dia al calendari.',
        icon: TrendingUp,
      },
      {
        title: 'Dues opcions a «Impacta a»',
        desc: '«Ingrés Mensual» suma a l’Ingrés Net Mensual i recalcula el pressupost. «Pot de la setmana» suma directe al pot d’aquella data.',
        icon: ArrowRight,
      },
      {
        title: 'Cerca, filtres i categories pròpies',
        desc: 'Filtra per categoria o cerca al llistat del mes i personalitza colors i categories quan vulguis.',
        icon: Calendar,
      },
    ],
    tip: 'En qualsevol import que introdueixis a l’app, el punt (.) funciona automàticament com a coma (,) per als decimals a tots els dispositius.',
  },
  {
    id: 3,
    tabLabel: '3. Estalvi',
    icon: PiggyBank,
    title: 'Separa primer el teu estalvi mensual',
    description: 'Separa un percentatge d’estalvi abans de dividir les despeses variables. Introdueix l’import desitjat o utilitza alguna de les dreceres.',
    highlights: [
      {
        title: 'Tres maneres de definir el teu estalvi',
        desc: 'Llisca la barra verda (0% a 100%), toca alguna de les dreceres ràpides o fes clic a «Import estalviat» per escriure l’import exacte.',
        icon: PiggyBank,
      },
      {
        title: 'Límit del 100% segons el teu ingrés',
        desc: 'El màxim (100%) correspon a l’ingrés net mensual del mes actiu, de manera que l’estalvi mai no pot superar aquest valor.',
        icon: ShieldCheck,
      },
      {
        title: 'Impacte en les Despeses Variables',
        desc: 'L’import que apartis es descompta automàticament abans de repartir el pressupost restant entre els 5 pots.',
        icon: Check,
      },
    ],
  },
  {
    id: 4,
    tabLabel: '4. Venciments',
    icon: Receipt,
    title: 'Organitza els teus compromisos mensuals',
    description: 'Registra pagaments recurrents a Despeses Fixes i Obligacions per descomptar-los i controlar cada venciment.',
    highlights: [
      {
        title: 'Afegir despesa fixa i venciment',
        desc: 'Toca «AFEGIR +» a Despeses Fixes i Obligacions i introdueix concepte, import, categoria i data al calendari del mes.',
        icon: Calendar,
      },
      {
        title: 'Impacte al pressupost',
        desc: 'Cada despesa fixa es resta automàticament del teu ingrés net per mostrar el pressupost restant disponible.',
        icon: Receipt,
      },
      {
        title: 'Marcar com a pagat i avisos',
        desc: 'Toca el cercle per alternar entre Per Pagar i Pagat, i configura a Ajustos quants dies abans vols rebre avisos.',
        icon: Bell,
      },
    ],
    tip: 'Si els compromisos es repeteixen cada mes, pots usar «Copiar del mes anterior» al peu de la pantalla.',
  },
  {
    id: 5,
    tabLabel: '5. Els 5 Pots',
    icon: JarIcon,
    title: 'Coneix com NITA organitza el teu pressupost',
    description: 'El pressupost disponible per a despeses variables es divideix en 5 pots segons el calendari real del mes.',
    highlights: [
      {
        title: 'Dies Extres a l’inici o al final',
        desc: 'Cobreix els dies excedents de 28 (en mesos de 29 a 31 dies). Tria ubicar-los a «Primers dies» o «Últims dies».',
        icon: Calendar,
      },
      {
        title: 'Setmanes 1, 2, 3 i 4',
        desc: 'Les 4 setmanes completes de 7 dies reben pressupostos iguals per ordenar els consums quotidians.',
        icon: JarIcon,
      },
      {
        title: 'Disponible, gastat i progrés',
        desc: 'Cada pot mostra el seu Import Assignat, el Gastat, la barra d’avenç i quant segueix Disponible.',
        icon: CheckCircle2,
      },
      {
        title: 'Pot en curs',
        desc: 'El període actual es ressalta en blau cel amb l’etiqueta «En Curs» per identificar el teu saldo d’avui.',
        icon: ShieldCheck,
      },
    ],
  },
  {
    id: 6,
    tabLabel: '6. Despeses Diàries',
    icon: ShoppingBag,
    title: 'Registra els teus consums quotidians',
    description: 'Apunta les compres a Despeses Diàries i Variables per descomptar-les del pot de la seva setmana i seguir el saldo.',
    highlights: [
      {
        title: 'Afegir data, import i categoria',
        desc: 'Toca «AFEGIR +» a Despeses Diàries i Variables, completa descripció, import (el punt actua com a coma decimal), categoria i data.',
        icon: ShoppingBag,
      },
      {
        title: 'Consultar moviments i descompte',
        desc: 'Cerca o filtra les despeses del mes al llistat. Cada consum es descompta del pot corresponent a la seva data.',
        icon: Check,
      },
      {
        title: 'Alertes visuals si t’excedeixes',
        desc: 'Si un pot supera el pressupost, NITA el marca en vermell i et permet redistribuir la diferència si ho decideixes.',
        icon: AlertTriangle,
      },
    ],
    tip: 'Pots registrar compres de dies anteriors triant la data exacta per mantenir els pots al dia.',
  },
  {
    id: 7,
    tabLabel: '7. Ajustos i App',
    icon: Settings,
    title: 'Personalitza NITA a la teva manera',
    description: 'Des de la roda de configuracions (⚙️) adaptes l’aparença, alertes i preferències de l’aplicació.',
    highlights: [],
  },
];

const STEPS_PT: StepInfo[] = [
  {
    id: 1,
    tabLabel: '1. Renda Líquida',
    icon: Wallet,
    title: 'Seu ponto de partida: Renda Líquida Mensal',
    description: 'O cartão azul superior mostra o total disponível no mês para organizar sua poupança, despesas fixas e variáveis.',
    highlights: [
      {
        title: 'O que este cartão exibe?',
        desc: 'Mostra o dinheiro total disponível no mês. Ele é somente leitura e é atualizado automaticamente a partir de Rendas.',
        icon: Wallet,
      },
      {
        title: 'Como informar a renda do mês?',
        desc: 'Na seção «Rendas», toque em «ADICIONAR +» e escolha «Renda Mensal» em Impacta em (por exemplo, seu Salário).',
        icon: TrendingUp,
      },
      {
        title: 'Cálculo automático de Despesas Variáveis',
        desc: 'A partir desse total, o NITA desconta sua Poupança e as Despesas Fixas e Obrigações para calcular os 5 potes.',
        icon: Check,
      },
    ],
  },
  {
    id: 2,
    tabLabel: '2. Rendas',
    icon: TrendingUp,
    title: 'Registre seu salário e outras rendas',
    description: 'A seção Rendas —posicionada antes de Os 5 Potes— permite somar na Renda Mensal ou direto no Frasco da semana.',
    highlights: [
      {
        title: 'Informe valor, categoria, data e destino',
        desc: 'Toque em «ADICIONAR +» em Rendas. Escolha Salário, Juros, Venda ou Presente (ou crie categorias) e selecione o dia.',
        icon: TrendingUp,
      },
      {
        title: 'Duas opções em «Impacta em»',
        desc: '«Renda Mensal» soma na Renda Líquida Mensal e recalcula o orçamento. «Frasco da semana» soma direto no pote daquela data.',
        icon: ArrowRight,
      },
      {
        title: 'Busca, filtros e categorias próprias',
        desc: 'Filtre por categoria ou pesquise na lista do mês e personalize cores e categorias quando quiser.',
        icon: Calendar,
      },
    ],
    tip: 'Ao digitar qualquer valor no app, o ponto (.) funciona automaticamente como vírgula (,) para os decimais em todos os dispositivos.',
  },
  {
    id: 3,
    tabLabel: '3. Poupança',
    icon: PiggyBank,
    title: 'Separe primeiro sua poupança mensal',
    description: 'Reserve uma porcentagem de poupança antes de dividir as despesas variáveis. Digite o valor desejado ou utilize algum dos atalhos.',
    highlights: [
      {
        title: 'Três formas de definir sua poupança',
        desc: 'Deslize a barra verde (0% a 100%), toque em um dos atalhos rápidos ou clique em «Valor poupado» para digitar o valor exato.',
        icon: PiggyBank,
      },
      {
        title: 'Limite de 100% conforme sua renda',
        desc: 'O máximo (100%) corresponde à renda líquida mensal do mês ativo, garantindo que a poupança nunca ultrapasse esse valor.',
        icon: ShieldCheck,
      },
      {
        title: 'Impacto nos Gastos Variáveis',
        desc: 'O valor reservado é descontado automaticamente antes de dividir o orçamento restante entre os 5 potes.',
        icon: Check,
      },
    ],
  },
  {
    id: 4,
    tabLabel: '4. Vencimentos',
    icon: Receipt,
    title: 'Organize seus compromissos mensais',
    description: 'Registre pagamentos recorrentes em Despesas Fixas e Obrigações para descontá-los e acompanhar cada vencimento.',
    highlights: [
      {
        title: 'Adicionar gasto fixo e vencimento',
        desc: 'Toque em «ADICIONAR +» em Despesas Fixas e Obrigações e informe descrição, valor, categoria e data no calendário.',
        icon: Calendar,
      },
      {
        title: 'Impacto no orçamento',
        desc: 'Cada gasto fixo é subtraído automaticamente da sua renda líquida para calcular o saldo restante.',
        icon: Receipt,
      },
      {
        title: 'Marcar como pago e alertas',
        desc: 'Toque no círculo para alternar entre A Pagar e Pago, e defina em Configurações quantos dias antes deseja receber avisos.',
        icon: Bell,
      },
    ],
    tip: 'Se os compromissos se repetem todo mês, use «Copiar do mês anterior» no rodapé da tela.',
  },
  {
    id: 5,
    tabLabel: '5. Os 5 Potes',
    icon: JarIcon,
    title: 'Conheça como o NITA organiza seu orçamento',
    description: 'O orçamento disponível para gastos variáveis é dividido em 5 potes conforme o calendário real do mês.',
    highlights: [
      {
        title: 'Dias Extras no início ou no fim',
        desc: 'Cobre os dias excedentes a 28 (em meses de 29 a 31 dias). Escolha posicioná-los em «Primeiros dias» ou «Últimos dias».',
        icon: Calendar,
      },
      {
        title: 'Semanas 1, 2, 3 e 4',
        desc: 'As 4 semanas completas de 7 dias recebem orçamentos iguais para organizar seus consumos diários.',
        icon: JarIcon,
      },
      {
        title: 'Disponível, gasto e progresso',
        desc: 'Cada pote exibe seu Valor Atribuído, o Gasto acumulado, a barra de progresso e o saldo Disponível.',
        icon: CheckCircle2,
      },
      {
        title: 'Pote em andamento',
        desc: 'O período atual aparece destacado em azul-celeste com a etiqueta «Em Curso» para identificar seu saldo de hoje.',
        icon: ShieldCheck,
      },
    ],
  },
  {
    id: 6,
    tabLabel: '6. Gastos Diários',
    icon: ShoppingBag,
    title: 'Registre seus consumos do dia a dia',
    description: 'Anote suas compras em Gastos Diários e Variáveis para descontar do pote da semana correspondente e acompanhar seu saldo.',
    highlights: [
      {
        title: 'Informar data, valor e categoria',
        desc: 'Toque em «ADICIONAR +» em Gastos Diários e Variáveis, preencha descrição, valor (o ponto funciona como vírgula decimal), categoria e data.',
        icon: ShoppingBag,
      },
      {
        title: 'Consultar movimentos e desconto',
        desc: 'Pesquise ou filtre seus gastos do mês na lista. Cada lançamento é descontado do pote da data escolhida.',
        icon: Check,
      },
      {
        title: 'Alertas visuais ao ultrapassar',
        desc: 'Se um pote exceder o orçamento, o NITA destaca em vermelho e permite redistribuir a diferença se você desejar.',
        icon: AlertTriangle,
      },
    ],
    tip: 'Você pode registrar compras de dias anteriores escolhendo a data exata para manter seus potes atualizados.',
  },
  {
    id: 7,
    tabLabel: '7. Ajustes e App',
    icon: Settings,
    title: 'Personalize o NITA do seu jeito',
    description: 'Pela roda de configurações (⚙️) você ajusta visual, idioma, moeda, alertas e opções do aplicativo.',
    highlights: [],
  },
];

const STEPS_FR: StepInfo[] = [
  {
    id: 1,
    tabLabel: '1. Revenu Net',
    icon: Wallet,
    title: 'Votre point de départ : Revenu Net Mensuel',
    description: 'La carte bleue supérieure indique le montant total disponible ce mois-ci pour organiser épargne, charges fixes et variables.',
    highlights: [
      {
        title: 'Que montre cette carte ?',
        desc: 'Elle affiche le revenu mensuel total disponible. Elle est en lecture seule et se met à jour automatiquement depuis Revenus.',
        icon: Wallet,
      },
      {
        title: 'Comment alimenter le revenu du mois ?',
        desc: 'Dans la section « Revenus », touchez « AJOUTER + » et sélectionnez « Revenu Mensuel » dans Impacte sur (ex. : votre Salaire).',
        icon: TrendingUp,
      },
      {
        title: 'Calcul automatique des Dépenses Variables',
        desc: 'À partir de ce total, NITA déduit votre Épargne et vos Dépenses Fixes et Obligations pour répartir le reste dans les 5 bocaux.',
        icon: Check,
      },
    ],
  },
  {
    id: 2,
    tabLabel: '2. Revenus',
    icon: TrendingUp,
    title: 'Saisissez votre salaire et autres revenus',
    description: 'La section Revenus —placée avant Les 5 Bocaux— permet d’ajouter au Revenu Mensuel ou directement au Bocal de la semaine.',
    highlights: [
      {
        title: 'Montant, catégorie, date et impact',
        desc: 'Touchez « AJOUTER + » dans Revenus. Choisissez Salaire, Intérêts, Vente ou Cadeau (ou créez vos catégories) et le jour.',
        icon: TrendingUp,
      },
      {
        title: 'Deux options dans « Impacte sur »',
        desc: '« Revenu Mensuel » augmente le Revenu Net Mensuel et recalcule tout le budget. « Bocal de la semaine » crédite uniquement ce bocal.',
        icon: ArrowRight,
      },
      {
        title: 'Recherche, filtres et catégories',
        desc: 'Filtrez par catégorie ou recherchez dans votre liste mensuelle et gérez vos catégories personnalisées.',
        icon: Calendar,
      },
    ],
    tip: 'Pour tout montant saisi dans l’application, le point (.) fonctionne automatiquement comme une virgule décimale (,) sur tous les appareils.',
  },
  {
    id: 3,
    tabLabel: '3. Épargne',
    icon: PiggyBank,
    title: 'Mettez d’abord votre épargne de côté',
    description: 'Mettez de côté un pourcentage d’épargne avant de répartir les dépenses variables. Saisissez le montant souhaité ou utilisez l’un des raccourcis.',
    highlights: [
      {
        title: 'Trois façons de définir votre épargne',
        desc: 'Faites glisser la barre verte (0 % à 100 %), touchez l’un des raccourcis rapides ou cliquez sur « Montant épargné » pour saisir un montant exact.',
        icon: PiggyBank,
      },
      {
        title: 'Plafond à 100 % selon votre revenu',
        desc: 'Le maximum (100 %) correspond au revenu net mensuel du mois en cours ; l’épargne ne peut donc jamais le dépasser.',
        icon: ShieldCheck,
      },
      {
        title: 'Impact sur les Dépenses Variables',
        desc: 'Le montant réservé est automatiquement déduit avant de répartir le budget restant entre les 5 bocaux.',
        icon: Check,
      },
    ],
  },
  {
    id: 4,
    tabLabel: '4. Échéances',
    icon: Receipt,
    title: 'Organisez vos engagements mensuels',
    description: 'Enregistrez vos paiements récurrents dans Dépenses Fixes et Obligations pour les déduire et suivre chaque échéance.',
    highlights: [
      {
        title: 'Ajouter dépense fixe et échéance',
        desc: 'Touchez « AJOUTER + » dans Dépenses Fixes et Obligations et saisissez libellé, montant, catégorie et date dans le calendrier.',
        icon: Calendar,
      },
      {
        title: 'Impact sur le budget',
        desc: 'Chaque dépense fixe est déduite automatiquement de votre revenu net pour calculer le budget restant.',
        icon: Receipt,
      },
      {
        title: 'Marquer comme payée et alertes',
        desc: 'Touchez le cercle pour passer d’À Payer à Payée, et réglez dans Paramètres le délai des alertes avant échéance.',
        icon: Bell,
      },
    ],
    tip: 'Si vos charges se répètent chaque mois, utilisez « Copier du mois précédent » en bas de l’écran.',
  },
  {
    id: 5,
    tabLabel: '5. Les 5 Bocaux',
    icon: JarIcon,
    title: 'Découvrez comment NITA organise votre budget',
    description: 'Votre budget disponible pour les dépenses variables est réparti en 5 bocaux selon le calendrier réel du mois.',
    highlights: [
      {
        title: 'Jours Supplémentaires au début ou à la fin',
        desc: 'Couvre les jours au-delà de 28 (mois de 29 à 31 jours). Placez-les sur « Premiers jours » ou « Derniers jours ».',
        icon: Calendar,
      },
      {
        title: 'Semaines 1, 2, 3 et 4',
        desc: 'Les 4 semaines complètes de 7 jours reçoivent un budget égal pour vos dépenses quotidiennes.',
        icon: JarIcon,
      },
      {
        title: 'Disponible, dépensé et progression',
        desc: 'Chaque bocal affiche son Montant Alloué, ce qui est Dépensé, la barre de progression et le solde Disponible.',
        icon: CheckCircle2,
      },
      {
        title: 'Bocal en cours',
        desc: 'La période active est mise en avant en bleu ciel avec le libellé « En Cours » pour repérer votre solde du jour.',
        icon: ShieldCheck,
      },
    ],
  },
  {
    id: 6,
    tabLabel: '6. Dépenses Quotidiennes',
    icon: ShoppingBag,
    title: 'Enregistrez vos achats quotidiens',
    description: 'Notez vos achats dans Dépenses Quotidiennes et Variables pour les déduire du bocal de la semaine correspondante.',
    highlights: [
      {
        title: 'Saisir date, montant et catégorie',
        desc: 'Touchez « AJOUTER + » dans Dépenses Quotidiennes et Variables, saisissez libellé, montant (le point agit comme virgule décimale), catégorie et date.',
        icon: ShoppingBag,
      },
      {
        title: 'Consulter et filtrer les opérations',
        desc: 'Recherchez ou filtrez vos achats du mois dans la liste. Chaque dépense est imputée au bocal de sa date.',
        icon: Check,
      },
      {
        title: 'Alertes visuelles en cas de dépassement',
        desc: 'Si un bocal dépasse son budget, NITA l’affiche en rouge et vous permet de redistribuer l’écart si vous le souhaitez.',
        icon: AlertTriangle,
      },
    ],
    tip: 'Vous pouvez saisir un achat passé en choisissant sa date exacte afin de garder vos bocaux à jour.',
  },
  {
    id: 7,
    tabLabel: '7. Paramètres & App',
    icon: Settings,
    title: 'Personnalisez NITA à votre façon',
    description: 'Depuis la roue des paramètres (⚙️), adaptez l’apparence, les alertes, la langue et l’application.',
    highlights: [],
  },
];

const STEPS_IT: StepInfo[] = [
  {
    id: 1,
    tabLabel: '1. Reddito Netto',
    icon: Wallet,
    title: 'Il tuo punto di partenza: Reddito Netto Mensile',
    description: 'La scheda blu in alto mostra il totale disponibile del mese per organizzare risparmi, spese fisse e variabili.',
    highlights: [
      {
        title: 'Cosa mostra questa scheda?',
        desc: 'Indica il denaro reale totale disponibile nel mese. È di sola lettura e si aggiorna automaticamente dalla sezione Entrate.',
        icon: Wallet,
      },
      {
        title: 'Come caricare il reddito del mese?',
        desc: 'Nella sezione «Entrate», tocca «AGGIUNGI +» e scegli «Reddito Mensile» in Impatta su (ad esempio per il tuo Stipendio).',
        icon: TrendingUp,
      },
      {
        title: 'Calcolo automatico delle Spese Variabili',
        desc: 'Da questo totale, NITA sottrae Risparmio e Spese Fisse e Obblighi per suddividere il resto nei 5 barattoli.',
        icon: Check,
      },
    ],
  },
  {
    id: 2,
    tabLabel: '2. Entrate',
    icon: TrendingUp,
    title: 'Registra stipendio e altre entrate',
    description: 'La sezione Entrate —posizionata prima dei 5 Barattoli— permette di aggiungere al Reddito Mensile o al Barattolo della settimana.',
    highlights: [
      {
        title: 'Importo, categoria, data e destinazione',
        desc: 'Tocca «AGGIUNGI +» in Entrate. Scegli tra Stipendio, Interessi, Vendita o Regalo (o creane di nuove) e indica il giorno.',
        icon: TrendingUp,
      },
      {
        title: 'Due scelte in «Impatta su»',
        desc: '«Reddito Mensile» somma al Reddito Netto Mensile e ricalcola il budget. «Barattolo della settimana» somma direttamente a quella data.',
        icon: ArrowRight,
      },
      {
        title: 'Cerca, filtra e categorie personalizzate',
        desc: 'Filtra per categoria o cerca nell’elenco del mese e gestisci le categorie e i colori personalizzati.',
        icon: Calendar,
      },
    ],
    tip: 'In qualsiasi importo inserito nell’app, il punto (.) funziona automaticamente come virgola (,) per i decimali su tutti i dispositivi.',
  },
  {
    id: 3,
    tabLabel: '3. Risparmio',
    icon: PiggyBank,
    title: 'Accantona prima il tuo risparmio mensile',
    description: 'Accantona una percentuale di risparmio prima di suddividere le spese variabili. Inserisci l’importo desiderato o utilizza una delle scorciatoie.',
    highlights: [
      {
        title: 'Tre modi per definire il risparmio',
        desc: 'Scorri la barra verde (0% a 100%), tocca una delle scorciatoie rapide o clicca su «Importo risparmiato» per scrivere la cifra esatta.',
        icon: PiggyBank,
      },
      {
        title: 'Limite del 100% in base al reddito',
        desc: 'Il massimo (100%) corrisponde al reddito netto mensile del mese attivo, quindi il risparmio non può mai superarlo.',
        icon: ShieldCheck,
      },
      {
        title: 'Impatto sulle Spese Variabili',
        desc: 'L’importo accantonato viene detratto automaticamente prima di dividere il budget residuo nei 5 barattoli.',
        icon: Check,
      },
    ],
  },
  {
    id: 4,
    tabLabel: '4. Scadenze',
    icon: Receipt,
    title: 'Organizza i tuoi impegni mensili',
    description: 'Registra pagamenti ricorrenti in Spese Fisse e Obblighi per detrarli e tenere sotto controllo ogni scadenza.',
    highlights: [
      {
        title: 'Aggiungi spesa fissa e scadenza',
        desc: 'Tocca «AGGIUNGI +» in Spese Fisse e Obblighi e inserisci descrizione, importo, categoria e data nel calendario del mese.',
        icon: Calendar,
      },
      {
        title: 'Impatto sul budget',
        desc: 'Ogni spesa fissa viene sottratta automaticamente dal reddito netto per mostrare il budget residuo.',
        icon: Receipt,
      },
      {
        title: 'Segna come pagata e avvisi',
        desc: 'Tocca il cerchio per passare da Da Pagare a Pagata e scegli nelle Impostazioni quanti giorni prima ricevere avvisi.',
        icon: Bell,
      },
    ],
    tip: 'Se gli impegni si ripetono ogni mese, usa «Copia dal mese precedente» in fondo alla pagina.',
  },
  {
    id: 5,
    tabLabel: '5. I 5 Barattoli',
    icon: JarIcon,
    title: 'Scopri come NITA organizza il tuo budget',
    description: 'Il budget disponibile per le spese variabili viene suddiviso in 5 barattoli secondo il calendario reale del mese.',
    highlights: [
      {
        title: 'Giorni Extra all’inizio o alla fine',
        desc: 'Copre i giorni oltre i 28 (nei mesi di 29–31 giorni). Scegli se posizionarli in «Primi giorni» o «Ultimi giorni».',
        icon: Calendar,
      },
      {
        title: 'Settimane 1, 2, 3 e 4',
        desc: 'Le 4 settimane complete di 7 giorni ricevono un budget uguale per organizzare i consumi quotidiani.',
        icon: JarIcon,
      },
      {
        title: 'Disponibile, speso e progresso',
        desc: 'Ogni barattolo mostra Importo Assegnato, totale Speso, barra di avanzamento e saldo Disponibile.',
        icon: CheckCircle2,
      },
      {
        title: 'Barattolo in corso',
        desc: 'Il periodo attuale è evidenziato in azzurro con l’etichetta «In Corso» per individuare subito il saldo di oggi.',
        icon: ShieldCheck,
      },
    ],
  },
  {
    id: 6,
    tabLabel: '6. Spese Giornaliere',
    icon: ShoppingBag,
    title: 'Registra i tuoi consumi quotidiani',
    description: 'Annota gli acquisti in Spese Giornaliere e Variabili per scalarli dal barattolo della rispettiva settimana.',
    highlights: [
      {
        title: 'Inserisci data, importo e categoria',
        desc: 'Tocca «AGGIUNGI +» in Spese Giornaliere e Variabili, inserisci descrizione, importo (il punto funge da virgola decimale), categoria e data.',
        icon: ShoppingBag,
      },
      {
        title: 'Consulta movimenti e detrazioni',
        desc: 'Cerca o filtra i movimenti del mese nell’elenco. Ogni spesa viene scalata dal barattolo di quella data.',
        icon: Check,
      },
      {
        title: 'Avvisi visivi in caso di eccesso',
        desc: 'Se un barattolo supera il budget, NITA lo evidenzia in rosso e consente di ridistribuire la differenza se lo desideri.',
        icon: AlertTriangle,
      },
    ],
    tip: 'Puoi registrare acquisti di giorni precedenti selezionando la data esatta per mantenere i barattoli aggiornati.',
  },
  {
    id: 7,
    tabLabel: '7. Impostazioni & App',
    icon: Settings,
    title: 'Personalizza NITA a modo tuo',
    description: 'Dalla rotella delle impostazioni (⚙️) adatti aspetto, lingua, avvisi e opzioni dell’app.',
    highlights: [],
  },
];

const STEPS_DE: StepInfo[] = [
  {
    id: 1,
    tabLabel: '1. Nettoeinkommen',
    icon: Wallet,
    title: 'Ihr Startpunkt: Monatliches Nettoeinkommen',
    description: 'Die blaue Karte oben zeigt Ihren verfügbaren Monatsbetrag zur Planung von Ersparnissen, Fixkosten und variablen Ausgaben.',
    highlights: [
      {
        title: 'Was zeigt diese Karte an?',
        desc: 'Sie zeigt Ihr gesamtes verfügbares Monatseinkommen. Sie ist schreibgeschützt und aktualisiert sich automatisch über Einnahmen.',
        icon: Wallet,
      },
      {
        title: 'Wie wird das Monatseinkommen erfasst?',
        desc: 'Tippen Sie unter „Einnahmen“ auf „HINZUFÜGEN +“ und wählen Sie bei Wirkt sich aus auf „Monatseinkommen“ (z. B. für Ihr Gehalt).',
        icon: TrendingUp,
      },
      {
        title: 'Automatische Berechnung der variablen Ausgaben',
        desc: 'Von diesem Betrag zieht NITA Ersparnis und Fixkosten & Pflichten ab, um die 5 Gläser zu berechnen.',
        icon: Check,
      },
    ],
  },
  {
    id: 2,
    tabLabel: '2. Einnahmen',
    icon: TrendingUp,
    title: 'Gehalt und weitere Einnahmen erfassen',
    description: 'Der Bereich Einnahmen —vor Die 5 Gläser platziert— addiert wahlweise zum Monatseinkommen oder direkt zum Wochentopf.',
    highlights: [
      {
        title: 'Betrag, Kategorie, Datum und Ziel wählen',
        desc: 'Tippen Sie bei Einnahmen auf „HINZUFÜGEN +“, wählen Sie Gehalt, Zinsen, Verkauf oder Geschenk (oder eigene Kategorien) und den Tag.',
        icon: TrendingUp,
      },
      {
        title: 'Zwei Optionen bei „Wirkt sich aus auf“',
        desc: '„Monatseinkommen“ erhöht Ihr Nettoeinkommen und berechnet alles neu. „Wochentopf“ bucht direkt in das Glas dieses Datums.',
        icon: ArrowRight,
      },
      {
        title: 'Suchen, filtern & Kategorien verwalten',
        desc: 'Filtern Sie nach Kategorie, durchsuchen Sie die Monatsliste und passen Sie Farben und eigene Kategorien an.',
        icon: Calendar,
      },
    ],
    tip: 'Bei jedem Betragsfeld in der App funktioniert der Punkt (.) automatisch als Dezimalkomma (,) auf allen Geräten.',
  },
  {
    id: 3,
    tabLabel: '3. Sparen',
    icon: PiggyBank,
    title: 'Legen Sie zuerst Ihre monatliche Ersparnis fest',
    description: 'Lege eine Sparquote zurück, bevor du variable Ausgaben aufteilst. Gib den gewünschten Betrag ein oder nutze eine der Verknüpfungen.',
    highlights: [
      {
        title: 'Drei Wege für Ihre Sparquote',
        desc: 'Ziehen Sie den grünen Balken (0 % bis 100 %), nutzen Sie die Schnell-Buttons oder tippen Sie auf „Gesparter Betrag“ für einen genauen Wert.',
        icon: PiggyBank,
      },
      {
        title: '100-%-Obergrenze nach Nettoeinkommen',
        desc: 'Das Maximum (100 %) entspricht dem Nettoeinkommen des jeweiligen Monats – die Ersparnis kann diesen Wert nie überschreiten.',
        icon: ShieldCheck,
      },
      {
        title: 'Auswirkung auf variable Ausgaben',
        desc: 'Der zurückgelegte Betrag wird automatisch abgezogen, bevor das Restbudget auf die 5 Gläser verteilt wird.',
        icon: Check,
      },
    ],
  },
  {
    id: 4,
    tabLabel: '4. Fälligkeiten',
    icon: Receipt,
    title: 'Organisieren Sie Ihre monatlichen Fixkosten',
    description: 'Erfassen Sie wiederkehrende Zahlungen unter Fixkosten & Pflichten, um sie abzuziehen und Termine im Blick zu behalten.',
    highlights: [
      {
        title: 'Fixkosten und Fälligkeit erfassen',
        desc: 'Tippen Sie auf „HINZUFÜGEN +“ bei Fixkosten & Pflichten und geben Sie Zweck, Betrag, Kategorie und Datum im Kalender ein.',
        icon: Calendar,
      },
      {
        title: 'Auswirkung auf das Budget',
        desc: 'Fixkosten werden automatisch vom Nettoeinkommen abgezogen, um das verbleibende Budget zu berechnen.',
        icon: Receipt,
      },
      {
        title: 'Als bezahlt markieren & Hinweise',
        desc: 'Tippen Sie auf den Kreis zum Umschalten auf Bezahlt und legen Sie in den Einstellungen die Vorlaufzeit für Hinweise fest.',
        icon: Bell,
      },
    ],
    tip: 'Wiederkehrende Ausgaben lassen sich unten auf der Seite mit „Vom Vormonat kopieren“ schnell übernehmen.',
  },
  {
    id: 5,
    tabLabel: '5. Die 5 Gläser',
    icon: JarIcon,
    title: 'So strukturiert NITA Ihr Budget',
    description: 'Das Budget für variable Ausgaben wird anhand des echten Monatskalenders auf 5 Gläser verteilt.',
    highlights: [
      {
        title: 'Zusatztage am Anfang oder Ende',
        desc: 'Deckt Tage über 28 hinaus ab (in Monaten mit 29–31 Tagen). Platzierbar unter „Erste Tage“ oder „Letzte Tage“.',
        icon: Calendar,
      },
      {
        title: 'Woche 1, 2, 3 und 4',
        desc: 'Die 4 vollen 7-Tage-Wochen erhalten jeweils ein gleiches Budget für Ihre täglichen Ausgaben.',
        icon: JarIcon,
      },
      {
        title: 'Verfügbar, Ausgaben und Fortschritt',
        desc: 'Jedes Glas zeigt den zugewiesenen Betrag, bisherige Ausgaben, den Fortschrittsbalken und das verfügbare Guthaben.',
        icon: CheckCircle2,
      },
      {
        title: 'Aktuelles Zeitfenster',
        desc: 'Das Glas des laufenden Zeitraums wird hellblau mit „Laufend“ hervorgehoben, damit Sie sofort Ihren aktuellen Stand sehen.',
        icon: ShieldCheck,
      },
    ],
  },
  {
    id: 6,
    tabLabel: '6. Tägliche Ausgaben',
    icon: ShoppingBag,
    title: 'Erfassen Sie Ihre täglichen Ausgaben',
    description: 'Notieren Sie Einkäufe unter Tägliche & Variable Ausgaben, damit sie automatisch vom passenden Wochenglas abgezogen werden.',
    highlights: [
      {
        title: 'Datum, Betrag und Kategorie wählen',
        desc: 'Tippen Sie bei Tägliche & Variable Ausgaben auf „HINZUFÜGEN +“ und tragen Beschreibung, Betrag (Punkt wirkt als Komma), Kategorie und Datum ein.',
        icon: ShoppingBag,
      },
      {
        title: 'Einträge prüfen und filtern',
        desc: 'Durchsuchen oder filtern Sie Ihre Monatsliste. Jede Ausgabe wird vom Glas des gewählten Datums abgezogen.',
        icon: Check,
      },
      {
        title: 'Warnhinweise bei Überschreitung',
        desc: 'Übersteigt eine Ausgabe das Glasbudget, markiert NITA es rot und ermöglicht auf Wunsch eine Anpassung der Folgegläser.',
        icon: AlertTriangle,
      },
    ],
    tip: 'Auch frühere Einkäufe lassen sich mit ihrem genauen Datum erfassen, damit jedes Glas aktuell bleibt.',
  },
  {
    id: 7,
    tabLabel: '7. Einstellungen & App',
    icon: Settings,
    title: 'Passen Sie NITA nach Ihren Wünschen an',
    description: 'Über das Einstellungsrad (⚙️) passen Sie Darstellung, Sprache, Hinweise und App-Funktionen an.',
    highlights: [],
  },
];

const STEPS_MAP: Record<string, StepInfo[]> = {
  es: STEPS,
  en: STEPS_EN,
  ca: STEPS_CA,
  pt: STEPS_PT,
  fr: STEPS_FR,
  it: STEPS_IT,
  de: STEPS_DE,
};

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  isOpen,
  onClose,
  language = 'es',
}) => {
  const [activeStepIndex, setActiveStepIndex] = useState(0);

  // Interactive micro-preview states local to the guide (never touch real user data)
  const [demoSavingsRate, setDemoSavingsRate] = useState<number>(20);
  const [demoExpensePaid, setDemoExpensePaid] = useState(false);
  const [demoExtraPos, setDemoExtraPos] = useState<'start' | 'end'>('start');
  const [demoExtraBoost, setDemoExtraBoost] = useState<number>(20000);
  const [demoExtraImpact, setDemoExtraImpact] = useState<'income' | 'jar'>('income');

  // Transición suave compatible con Tailwind estándar al cambiar de paso
  const prevStepRef = useRef(0);
  const [isStepEntering, setIsStepEntering] = useState(false);

  const tabsContainerRef = useRef<HTMLDivElement>(null);
  const tabButtonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const contentScrollRef = useRef<HTMLDivElement>(null);

  // Cada vez que se vuelve a abrir la guía, inicia en el paso 1 (índice 0)
  useEffect(() => {
    if (isOpen) {
      prevStepRef.current = 0;
      setIsStepEntering(false);
      setActiveStepIndex(0);
      setDemoSavingsRate(20);
      setDemoExpensePaid(false);
      setDemoExtraPos('start');
      setDemoExtraBoost(20000);
      setDemoExtraImpact('income');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      prevStepRef.current = 0;
      setIsStepEntering(false);
      return;
    }
    if (prevStepRef.current !== activeStepIndex) {
      prevStepRef.current = activeStepIndex;
      setIsStepEntering(true);
      const raf = requestAnimationFrame(() => {
        setIsStepEntering(false);
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [isOpen, activeStepIndex]);

  // Mantener visible en móvil la pestaña activa y ubicar siempre el contenido al inicio al cambiar de paso
  useEffect(() => {
    if (!isOpen) return;
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTop = 0;
    }
    const activeTabEl = tabButtonRefs.current[activeStepIndex];
    if (activeTabEl && typeof activeTabEl.scrollIntoView === 'function') {
      activeTabEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [isOpen, activeStepIndex]);

  const t = getTranslations(language);
  const steps = STEPS_MAP[language] || STEPS;
  const uiCopy = GUIDE_UI_MAP[language] || GUIDE_UI_MAP.es;

  const isFirst = activeStepIndex === 0;
  const isLast = activeStepIndex === steps.length - 1;

  const handleNext = () => {
    if (isLast) {
      setActiveStepIndex(0);
      onClose();
    } else {
      setActiveStepIndex((prev) => prev + 1);
    }
  };

  const handlePrev = () => {
    if (!isFirst) {
      setActiveStepIndex((prev) => prev - 1);
    }
  };

  const handleClose = () => {
    setActiveStepIndex(0);
    onClose();
  };

  // Touch gesture support: deslizar horizontalmente en celulares
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      touchStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        time: Date.now(),
      };
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const touchEnd = e.changedTouches[0];
    const deltaX = touchEnd.clientX - touchStartRef.current.x;
    const deltaY = touchEnd.clientY - touchStartRef.current.y;
    const elapsedTime = Date.now() - touchStartRef.current.time;
    touchStartRef.current = null;

    const minSwipeDistance = 40;
    if (
      elapsedTime < 800 &&
      Math.abs(deltaX) >= minSwipeDistance &&
      Math.abs(deltaX) > Math.abs(deltaY) * 1.2
    ) {
      if (deltaX < 0) {
        if (activeStepIndex < steps.length - 1) {
          setActiveStepIndex((prev) => prev + 1);
        }
      } else {
        if (activeStepIndex > 0) {
          setActiveStepIndex((prev) => prev - 1);
        }
      }
    }
  };

  // Atajos con flechas del teclado y cierre con Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      const isEditingInput = targetTag === 'INPUT' || targetTag === 'TEXTAREA';

      if (e.key === 'ArrowRight' && !isEditingInput) {
        if (activeStepIndex < steps.length - 1) {
          setActiveStepIndex((prev) => prev + 1);
        }
      } else if (e.key === 'ArrowLeft' && !isEditingInput) {
        if (activeStepIndex > 0) {
          setActiveStepIndex((prev) => prev - 1);
        }
      } else if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, activeStepIndex, steps.length]);

  if (!isOpen) return null;

  const currentStep = steps[activeStepIndex] || steps[0];
  const StepHeroIcon = currentStep.icon;

  // Formato coherente con la moneda de demostración según idioma (solo ilustrativo)
  const formatDemoMoney = (amount: number): string => {
    const sep = language === 'en' ? ',' : language === 'fr' ? ' ' : '.';
    const formatted = Math.round(amount)
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, sep);
    return `$ ${formatted}`;
  };

  // Representación visual interactiva de los 5 Frascos (Paso 5)
  const demoWeeklyJars = [
    {
      id: 1,
      title: `${t.jarWeekPrefix} 1`,
      assigned: formatDemoMoney(120000),
      spent: formatDemoMoney(120000),
      available: formatDemoMoney(0),
      pct: 100,
      isCurrent: false,
    },
    {
      id: 2,
      title: `${t.jarWeekPrefix} 2`,
      assigned: formatDemoMoney(120000),
      spent: formatDemoMoney(75000),
      available: formatDemoMoney(45000),
      pct: 62,
      isCurrent: true,
    },
    {
      id: 3,
      title: `${t.jarWeekPrefix} 3`,
      assigned: formatDemoMoney(120000),
      spent: formatDemoMoney(0),
      available: formatDemoMoney(120000),
      pct: 0,
      isCurrent: false,
    },
    {
      id: 4,
      title: `${t.jarWeekPrefix} 4`,
      assigned: formatDemoMoney(120000),
      spent: formatDemoMoney(0),
      available: formatDemoMoney(120000),
      pct: 0,
      isCurrent: false,
    },
  ];
  const demoExtraJar = {
    id: 0,
    title: t.jarExtraDaysTitle,
    assigned: formatDemoMoney(70000),
    spent: formatDemoMoney(0),
    available: formatDemoMoney(70000),
    pct: 0,
    isExtra: true,
  };
  const orderedDemoJars =
    demoExtraPos === 'start' ? [demoExtraJar, ...demoWeeklyJars] : [...demoWeeklyJars, demoExtraJar];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/65 backdrop-blur-xs transition-opacity duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nita-guide-modal-title"
      onClick={handleClose}
    >
      <div
        className="bg-white dark:bg-[#020617] rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92vh] transition-colors"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Encabezado */}
        <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white shrink-0 shadow-xs flex items-center justify-center p-0.5">
              <img
                src="/nita-logo.jpg"
                alt="NITA"
                className="w-full h-full object-cover rounded-xl"
              />
            </div>
            <div className="min-w-0">
              <h3
                id="nita-guide-modal-title"
                className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate"
              >
                {uiCopy.headerTitle}
              </h3>
              <p className="text-[11px] sm:text-xs font-semibold text-sky-700 dark:text-sky-400 tabular-nums">
                {t.stepOf
                  .replace('{current}', String(activeStepIndex + 1))
                  .replace('{total}', String(steps.length))}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer shrink-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500"
            aria-label={t.closeModal}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navegación por 7 pestañas */}
        <div
          ref={tabsContainerRef}
          role="tablist"
          aria-label={uiCopy.headerTitle}
          className="px-3 py-2 sm:px-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0"
        >
          {steps.map((step, idx) => {
            const Icon = step.icon;
            const isActive = idx === activeStepIndex;
            return (
              <button
                key={step.id}
                ref={(el) => {
                  tabButtonRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveStepIndex(idx)}
                className={`min-h-[40px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-xs font-extrabold'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isActive ? 'text-sky-200' : 'text-sky-600 dark:text-sky-400'
                  }`}
                />
                <span>{step.tabLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Contenido principal con barra de scroll oculta y deslizamiento táctil */}
        <div
          ref={contentScrollRef}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="p-4 sm:p-6 overflow-y-auto no-scrollbar space-y-4 sm:space-y-5 flex-1 touch-pan-y bg-white dark:bg-[#020617]"
        >
          <div
            className={`space-y-4 sm:space-y-5 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none motion-reduce:transform-none ${
              isStepEntering ? 'opacity-0 translate-y-1' : 'opacity-100 translate-y-0'
            }`}
          >
            {/* Cabecera del paso */}
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-2xl bg-blue-50 dark:bg-slate-800 border border-blue-100 dark:border-slate-700 text-blue-600 dark:text-sky-400 shrink-0 mt-0.5">
                <StepHeroIcon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h4 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white leading-snug text-balance">
                  {currentStep.title}
                </h4>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                  {currentStep.description}
                </p>
              </div>
            </div>

            {/* Ilustración / Vista previa interactiva acorde al código real de cada paso */}
            {currentStep.id === 1 && (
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

            {currentStep.id === 2 && (() => {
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
                          onClick={() => setDemoExtraBoost(val)}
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

                  {/* Selector interactivo de Impacta en: Ingreso Mensual vs Frasco de la semana */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDemoExtraImpact('income')}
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
                      onClick={() => setDemoExtraImpact('jar')}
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
                          {isIncomeTarget ? t.extraIncomeImpactIncomeLabel : t.extraIncomeImpactJarLabel}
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

                    {isIncomeTarget ? (
                      <div className="flex-1 rounded-xl bg-blue-50/80 dark:bg-blue-950/35 border border-blue-300 dark:border-blue-700 px-3 py-2 space-y-1">
                        <div className="flex items-center justify-between gap-1 text-[11px]">
                          <span className="font-black text-blue-800 dark:text-blue-300 truncate">
                            {t.netIncome}
                          </span>
                          {demoExtraBoost > 0 && (
                            <span className="text-slate-500 dark:text-slate-400 line-through tabular-nums">
                              {formatDemoMoney(baseIncome)}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            {t.extraIncomeImpactIncomeLabel}
                          </span>
                          <span className="text-sm font-black text-blue-700 dark:text-blue-300 tabular-nums">
                            {formatDemoMoney(updatedIncome)}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex-1 rounded-xl bg-teal-50/70 dark:bg-teal-950/35 border border-teal-300 dark:border-teal-700 px-3 py-2 space-y-1">
                        <div className="flex items-center justify-between gap-1 text-[11px]">
                          <span className="font-black text-teal-800 dark:text-teal-300">
                            {t.jarWeekPrefix} 2 · {t.inProgress}
                          </span>
                          {demoExtraBoost > 0 && (
                            <span className="text-slate-500 dark:text-slate-400 line-through tabular-nums">
                              {formatDemoMoney(baseJarAvailable)}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            {t.available}
                          </span>
                          <span className="text-sm font-black text-teal-700 dark:text-teal-300 tabular-nums">
                            {formatDemoMoney(updatedJarAvailable)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {currentStep.id === 3 && (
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
                      onClick={() => setDemoSavingsRate(rate)}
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

            {currentStep.id === 4 && (
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setDemoExpensePaid((prev) => !prev)}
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

            {currentStep.id === 5 && (
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3">
                {/* Selector interactivo real de ubicación de Días Extras */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {uiCopy.step5ToggleHint}
                  </span>
                  <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setDemoExtraPos('start')}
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
                      onClick={() => setDemoExtraPos('end')}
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

            {currentStep.id === 6 && (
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

            {currentStep.id === 7 && (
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

            {/* Tarjetas explicativas concisas (2 a 4 puntos por paso) */}
            {currentStep.highlights.length > 0 && (
              <div className="space-y-2.5">
                {currentStep.highlights.map((h, i) => {
                  const HIcon = h.icon;
                  return (
                    <div
                      key={i}
                      className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 flex items-start gap-3"
                    >
                      <div className="p-2 rounded-xl bg-blue-100/70 dark:bg-slate-800 text-blue-700 dark:text-sky-400 shrink-0 mt-0.5">
                        <HIcon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white block">
                          {h.title}
                        </span>
                        <span className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 block leading-relaxed">
                          {h.desc}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Aclaración destacada obligatoria en Paso 1 */}
            {currentStep.id === 1 && (
              <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-slate-900 border border-sky-200 dark:border-sky-800/80 text-xs text-slate-800 dark:text-slate-200 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <span className="font-semibold leading-relaxed">{uiCopy.step1Disclaimer}</span>
              </div>
            )}

            {/* Consejo práctico en pasos que correspondan */}
            {currentStep.tip && (
              <div className="p-3.5 rounded-2xl bg-sky-50/70 dark:bg-slate-900 border border-sky-200/80 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2.5">
                <Lightbulb className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{currentStep.tip}</span>
              </div>
            )}

            {/* Mensaje final obligatorio en Paso 7 */}
            {currentStep.id === 7 && (
              <div className="p-4 rounded-2xl bg-blue-50 dark:bg-slate-900 border border-blue-200 dark:border-blue-800/80 text-xs sm:text-sm text-slate-800 dark:text-slate-100 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-blue-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <span className="font-bold leading-relaxed">{uiCopy.step7ClosingMessage}</span>
              </div>
            )}
          </div>
        </div>

        {/* Pie de navegación adaptado a pantallas desde 320px y traducciones extensas */}
        <div className="px-3 py-3 sm:px-6 sm:py-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3">
          {/* Indicadores de progreso seleccionables (fila superior centrada en móvil <640px, centro en sm+) */}
          <div
            className="w-full sm:w-auto order-first sm:order-2 flex items-center justify-center gap-1.5"
            aria-label={uiCopy.headerTitle}
          >
            {steps.map((step, idx) => (
              <button
                key={step.id}
                type="button"
                onClick={() => setActiveStepIndex(idx)}
                className="p-1.5 cursor-pointer flex items-center justify-center rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500"
                aria-label={t.stepOf
                  .replace('{current}', String(idx + 1))
                  .replace('{total}', String(steps.length))}
              >
                <span
                  className={`h-2 rounded-full transition-all block ${
                    idx === activeStepIndex
                      ? 'w-6 bg-blue-600 dark:bg-sky-400'
                      : 'w-2 bg-slate-300 dark:bg-slate-700 hover:bg-slate-400 dark:hover:bg-slate-600'
                  }`}
                />
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handlePrev}
            disabled={isFirst}
            className={`order-1 sm:order-1 flex-1 sm:flex-initial min-w-0 min-h-[44px] flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 ${
              isFirst
                ? 'opacity-40 cursor-not-allowed text-slate-400 dark:text-slate-600'
                : 'cursor-pointer text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <ChevronLeft className="w-4 h-4 shrink-0" />
            <span className="truncate">{t.stepPrev}</span>
          </button>

          <button
            type="button"
            onClick={handleNext}
            className="order-2 sm:order-3 flex-1 sm:flex-initial min-w-0 min-h-[44px] flex items-center justify-center gap-1 sm:gap-1.5 px-3 sm:px-4 py-2 bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white rounded-xl text-[11px] sm:text-xs font-extrabold transition-all shadow-xs cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <span className="truncate">{isLast ? t.stepFinish : t.stepNext}</span>
            <ChevronRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </div>
    </div>
  );
};
