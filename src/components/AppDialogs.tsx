import React from 'react';
import {
  Info,
  Sparkles,
  X,
  Loader2,
  AlertTriangle,
  Cloud,
  Smartphone,
  RotateCcw,
  RefreshCw,
} from 'lucide-react';
import { CurrencyCode, MonthData } from '../types/budget';
import { computeTotalMonthlyIncome } from '../utils/calendar';
import { formatCurrency } from '../utils/currency';
import { Translations } from '../utils/translations/types';
import { MonthConflictInfo } from '../services/budgetSyncService';

export interface ConfirmDialogState {
  type: 'copy' | 'resetMonth' | 'info';
  title: string;
  message: string;
  confirmLabel?: string;
}

interface ConfirmDialogModalProps {
  dialog: ConfirmDialogState;
  onClose: () => void;
  onConfirm: () => void;
  t: Translations;
}

export const ConfirmDialogModal: React.FC<ConfirmDialogModalProps> = ({
  dialog,
  onClose,
  onConfirm,
  t,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nita-confirm-dialog-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-5 sm:p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`p-2 rounded-xl shrink-0 ${
                dialog.type === 'resetMonth'
                  ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                  : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400'
              }`}
            >
              {dialog.type === 'resetMonth' ? (
                <RotateCcw className="w-5 h-5" />
              ) : (
                <Info className="w-5 h-5" />
              )}
            </div>
            <h3
              id="nita-confirm-dialog-title"
              className="text-base font-black text-slate-900 dark:text-white"
            >
              {dialog.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label={t.closeModal}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {dialog.message}
        </p>

        <div className="flex items-center justify-end gap-2 pt-2">
          {dialog.type !== 'info' && (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              {t.cancel}
            </button>
          )}
          <button
            type="button"
            data-testid={dialog.type === 'resetMonth' ? 'confirm-reset-month-btn' : undefined}
            onClick={onConfirm}
            className={`px-4 py-2 rounded-xl text-xs font-black text-white transition-colors cursor-pointer shadow-xs ${
              dialog.type === 'resetMonth'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-indigo-600 hover:bg-indigo-700'
            }`}
          >
            {dialog.type === 'info' ? t.understood : dialog.confirmLabel || t.understood}
          </button>
        </div>
      </div>
    </div>
  );
};

interface SyncConflictBannerProps {
  conflictCount: number;
  onOpenModal: () => void;
  t: Translations;
}

export const SyncConflictBanner: React.FC<SyncConflictBannerProps> = ({
  conflictCount,
  onOpenModal,
  t,
}) => {
  return (
    <div
      data-testid="sync-conflict-banner"
      className="bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 shrink-0">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <h3 className="text-xs sm:text-sm font-black text-amber-900 dark:text-amber-100">
            {t.conflictBannerTitle.replace('{count}', String(conflictCount))}
          </h3>
          <p className="text-xs text-amber-800 dark:text-amber-200/90 mt-0.5 leading-snug">
            {t.conflictBannerDesc}
          </p>
        </div>
      </div>
      <button
        type="button"
        data-testid="open-conflict-modal-btn"
        onClick={onOpenModal}
        className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black transition-colors cursor-pointer shrink-0 self-start sm:self-auto shadow-xs whitespace-nowrap"
      >
        {t.conflictResolveBtn}
      </button>
    </div>
  );
};

interface SyncConflictModalProps {
  activeConflicts: Record<string, MonthConflictInfo>;
  latestMonthsData: Record<string, MonthData>;
  monthNames: string[];
  currency: CurrencyCode;
  resolvingConflictMonthKey: string | null;
  conflictResolveError: string | null;
  onClose: () => void;
  onKeepLocal: (monthKey: string) => void;
  onUseRemote: (monthKey: string) => void;
  t: Translations;
}

export const SyncConflictModal: React.FC<SyncConflictModalProps> = ({
  activeConflicts,
  latestMonthsData,
  monthNames,
  currency,
  resolvingConflictMonthKey,
  conflictResolveError,
  onClose,
  onKeepLocal,
  onUseRemote,
  t,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nita-conflict-modal-title"
      data-testid="sync-conflict-modal"
      onClick={() => {
        if (!resolvingConflictMonthKey) {
          onClose();
        }
      }}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden transition-colors"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="nita-conflict-modal-title"
                className="text-sm sm:text-base font-black text-slate-900 dark:text-white"
              >
                {t.conflictModalTitle}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                {t.conflictModalSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={Boolean(resolvingConflictMonthKey)}
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 disabled:opacity-50"
            aria-label={t.closeModal}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 no-scrollbar flex-1">
          {conflictResolveError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {conflictResolveError}
            </div>
          )}

          {Object.entries(activeConflicts).map(([cKey, conflict]) => {
            const [yStr, mStr] = cKey.split('-');
            const parsedY = parseInt(yStr, 10);
            const parsedM = parseInt(mStr, 10) - 1;
            const monthTitle =
              !isNaN(parsedY) && !isNaN(parsedM) && monthNames[parsedM]
                ? `${monthNames[parsedM]} ${parsedY}`
                : cKey;

            const localData = latestMonthsData[cKey] || conflict.local;
            const remoteData = conflict.remote;
            const localFixedTotal = (localData?.fixedExpenses || []).reduce(
              (s, f) => s + (Number(f?.amount) || 0),
              0
            );
            const localVarTotal = (localData?.variableExpenses || []).reduce(
              (s, v) => s + (Number(v?.amount) || 0),
              0
            );
            const localExtraTotal = (localData?.extraIncomes || []).reduce(
              (s, ei) => s + (Number(ei?.amount) || 0),
              0
            );
            const remoteFixedTotal = (remoteData?.fixedExpenses || []).reduce(
              (s, f) => s + (Number(f?.amount) || 0),
              0
            );
            const remoteVarTotal = (remoteData?.variableExpenses || []).reduce(
              (s, v) => s + (Number(v?.amount) || 0),
              0
            );
            const remoteExtraTotal = (remoteData?.extraIncomes || []).reduce(
              (s, ei) => s + (Number(ei?.amount) || 0),
              0
            );
            const isResolving = resolvingConflictMonthKey === cKey;

            return (
              <div
                key={cKey}
                data-testid={`conflict-item-${cKey}`}
                className="border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 space-y-3 bg-slate-50/60 dark:bg-slate-950/40"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-black text-slate-900 dark:text-white">
                    {monthTitle}
                  </span>
                  {conflict.detectedAt && (
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {t.conflictDetectedAtLabel}{' '}
                      {new Date(conflict.detectedAt).toLocaleString()}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Local Snapshot */}
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900/70 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-black text-blue-700 dark:text-blue-400">
                      <Smartphone className="w-4 h-4 shrink-0" />
                      <span>{t.conflictLocalVersion}</span>
                    </div>
                    <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      <div className="flex justify-between gap-2">
                        <span>{t.conflictIncomeLabel}:</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {formatCurrency(
                            computeTotalMonthlyIncome(
                              Number(localData?.income) || 0,
                              localData?.extraIncomes || []
                            ),
                            currency
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>{t.conflictSavingsLabel}:</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {Number(localData?.savingsRate) || 0}%
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>{t.conflictFixedLabel}:</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {t.conflictItemsCount.replace(
                            '{count}',
                            String(localData?.fixedExpenses?.length || 0)
                          )}{' '}
                          · {formatCurrency(localFixedTotal, currency)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>{t.conflictVariableLabel}:</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {t.conflictItemsCount.replace(
                            '{count}',
                            String(localData?.variableExpenses?.length || 0)
                          )}{' '}
                          · {formatCurrency(localVarTotal, currency)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>{t.conflictExtraIncomesLabel}:</span>
                        <span className="font-bold text-teal-700 dark:text-teal-400">
                          {t.conflictItemsCount.replace(
                            '{count}',
                            String(localData?.extraIncomes?.length || 0)
                          )}{' '}
                          · +{formatCurrency(localExtraTotal, currency)}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(resolvingConflictMonthKey)}
                      data-testid={`conflict-keep-local-${cKey}`}
                      onClick={() => onKeepLocal(cKey)}
                      className="w-full mt-2 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-black transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      {isResolving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{isResolving ? t.conflictResolvingBtn : t.conflictKeepLocalBtn}</span>
                    </button>
                  </div>

                  {/* Cloud Snapshot */}
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-900/70 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-black text-indigo-700 dark:text-indigo-400">
                      <Cloud className="w-4 h-4 shrink-0" />
                      <span>{t.conflictRemoteVersion}</span>
                    </div>
                    <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      <div className="flex justify-between gap-2">
                        <span>{t.conflictIncomeLabel}:</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {formatCurrency(
                            computeTotalMonthlyIncome(
                              Number(remoteData?.income) || 0,
                              remoteData?.extraIncomes || []
                            ),
                            currency
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>{t.conflictSavingsLabel}:</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {Number(remoteData?.savingsRate) || 0}%
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>{t.conflictFixedLabel}:</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {t.conflictItemsCount.replace(
                            '{count}',
                            String(remoteData?.fixedExpenses?.length || 0)
                          )}{' '}
                          · {formatCurrency(remoteFixedTotal, currency)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>{t.conflictVariableLabel}:</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {t.conflictItemsCount.replace(
                            '{count}',
                            String(remoteData?.variableExpenses?.length || 0)
                          )}{' '}
                          · {formatCurrency(remoteVarTotal, currency)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>{t.conflictExtraIncomesLabel}:</span>
                        <span className="font-bold text-teal-700 dark:text-teal-400">
                          {t.conflictItemsCount.replace(
                            '{count}',
                            String(remoteData?.extraIncomes?.length || 0)
                          )}{' '}
                          · +{formatCurrency(remoteExtraTotal, currency)}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(resolvingConflictMonthKey)}
                      data-testid={`conflict-use-remote-${cKey}`}
                      onClick={() => onUseRemote(cKey)}
                      className="w-full mt-2 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-black transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      {isResolving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{isResolving ? t.conflictResolvingBtn : t.conflictUseRemoteBtn}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface UpdateToastsProps {
  updateAvailable: boolean;
  dismissedUpdatePrompt: boolean;
  showUpdateNotice: boolean;
  isUpdating: boolean;
  onApplyUpdate: () => void;
  onDismissPrompt: () => void;
  onDismissNotice: () => void;
  t: Translations;
}

export const UpdateToasts: React.FC<UpdateToastsProps> = ({
  updateAvailable,
  dismissedUpdatePrompt,
  showUpdateNotice,
  isUpdating,
  onApplyUpdate,
  onDismissPrompt,
  onDismissNotice,
  t,
}) => {
  return (
    <>
      {updateAvailable && !dismissedUpdatePrompt && !showUpdateNotice && (
        <div
          data-testid="pwa-update-prompt"
          className="fixed bottom-24 sm:bottom-5 left-4 right-4 sm:left-auto sm:right-5 z-50 bg-slate-900 dark:bg-slate-800 text-white border border-slate-700/80 px-4 py-3 rounded-2xl shadow-xl flex items-center gap-3 animate-in fade-in slide-in-from-bottom duration-300 sm:max-w-md"
        >
          <RefreshCw
            className={`w-5 h-5 text-blue-400 shrink-0 ${isUpdating ? 'animate-spin' : ''}`}
          />
          <div className="flex-1 min-w-0 text-xs sm:text-sm font-bold leading-snug">
            {isUpdating ? t.updatingNita : t.newVersionAvailable}
          </div>
          <button
            type="button"
            disabled={isUpdating}
            onClick={onApplyUpdate}
            className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-black transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            {t.updateNowBtn}
          </button>
          <button
            type="button"
            disabled={isUpdating}
            onClick={onDismissPrompt}
            className="p-1 hover:bg-slate-700 rounded-lg text-slate-300 cursor-pointer shrink-0 disabled:opacity-50"
            title={t.closeModal}
            aria-label={t.closeModal}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {showUpdateNotice && (
        <div className="fixed bottom-24 sm:bottom-5 right-5 z-50 bg-emerald-600 text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-3 animate-in fade-in slide-in-from-bottom duration-300 max-w-sm">
          <Sparkles className="w-5 h-5 text-emerald-200 shrink-0" />
          <div className="flex-1 text-xs sm:text-sm font-bold">{t.appAutoUpdatedToast}</div>
          <button
            type="button"
            onClick={onDismissNotice}
            className="p-1 hover:bg-emerald-700 rounded-lg text-emerald-100 cursor-pointer"
            title={t.closeModal}
            aria-label={t.closeModal}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </>
  );
};
