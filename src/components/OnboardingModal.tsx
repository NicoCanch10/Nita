import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  ShieldCheck,
  Lightbulb,
} from 'lucide-react';
import { getTranslations } from '../utils/languages';
import { GUIDE_UI_MAP, STEPS, STEPS_MAP } from './onboarding/onboardingData';
import { OnboardingStepPreview } from './onboarding/OnboardingStepPreview';

interface OnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  language?: string;
}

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
            <OnboardingStepPreview
              stepId={currentStep.id}
              t={t}
              uiCopy={uiCopy}
              demoSavingsRate={demoSavingsRate}
              onDemoSavingsRateChange={setDemoSavingsRate}
              demoExpensePaid={demoExpensePaid}
              onToggleDemoExpensePaid={() => setDemoExpensePaid((prev) => !prev)}
              demoExtraPos={demoExtraPos}
              onDemoExtraPosChange={setDemoExtraPos}
              demoExtraBoost={demoExtraBoost}
              onDemoExtraBoostChange={setDemoExtraBoost}
              demoExtraImpact={demoExtraImpact}
              onDemoExtraImpactChange={setDemoExtraImpact}
              orderedDemoJars={orderedDemoJars}
              formatDemoMoney={formatDemoMoney}
            />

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
