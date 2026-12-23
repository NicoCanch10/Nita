import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import { getDeleteAccountCopy } from '../services/accountDeletionService';

interface DeleteAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirmDelete: (password?: string) => Promise<void>;
  requiresPassword: boolean;
  isOnline: boolean;
  isSessionActive: boolean;
  language: string;
}

export const DeleteAccountModal: React.FC<DeleteAccountModalProps> = ({
  isOpen,
  onClose,
  onConfirmDelete,
  requiresPassword,
  isOnline,
  isSessionActive,
  language,
}) => {
  const copy = getDeleteAccountCopy(language);
  const [confirmText, setConfirmText] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setConfirmText('');
      setPassword('');
      setShowPassword(false);
      setIsDeleting(false);
      setErrorMsg(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeleting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isDeleting, onClose]);

  if (!isOpen) return null;

  const isKeywordMatch = confirmText.trim().toUpperCase() === copy.confirmKeyword.toUpperCase();
  const canSubmit =
    !isDeleting &&
    isOnline &&
    isSessionActive &&
    isKeywordMatch &&
    (!requiresPassword || password.length > 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!isOnline || !isSessionActive) {
      setErrorMsg(copy.errorOffline);
      return;
    }
    if (!isKeywordMatch) {
      setErrorMsg(copy.errorKeywordMismatch.replace('{keyword}', copy.confirmKeyword));
      return;
    }
    if (requiresPassword && !password) {
      setErrorMsg(copy.errorPasswordRequired);
      return;
    }

    setIsDeleting(true);
    try {
      await onConfirmDelete(requiresPassword ? password : undefined);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error && err.message ? err.message : copy.errorGeneric);
      setIsDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nita-delete-account-title"
      data-testid="delete-account-modal"
      onClick={() => {
        if (!isDeleting) onClose();
      }}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/70 rounded-3xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-rose-100 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h3
              id="nita-delete-account-title"
              className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-snug"
            >
              {copy.modalTitle}
            </h3>
          </div>
          <button
            type="button"
            disabled={isDeleting}
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            aria-label={copy.cancelBtn}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
          <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
            <p className="font-bold text-rose-700 dark:text-rose-300 leading-relaxed">
              {copy.warningLead}
            </p>
            <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-300 leading-snug">
              {copy.itemsList.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>

          {(!isOnline || !isSessionActive) && (
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 font-medium">
              {copy.offlineWarning}
            </div>
          )}

          {errorMsg && (
            <div
              data-testid="delete-account-error"
              className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300"
            >
              {errorMsg}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="delete-account-keyword"
              className="text-xs font-bold text-slate-700 dark:text-slate-200 block"
            >
              {copy.confirmKeywordLabel.replace('{keyword}', copy.confirmKeyword)}
            </label>
            <input
              id="delete-account-keyword"
              data-testid="delete-account-keyword-input"
              type="text"
              autoComplete="off"
              value={confirmText}
              onChange={(e) => {
                setConfirmText(e.target.value);
                setErrorMsg(null);
              }}
              disabled={isDeleting}
              placeholder={copy.confirmKeywordPlaceholder}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs font-bold tracking-wider uppercase focus:outline-hidden focus:border-rose-500"
            />
          </div>

          {requiresPassword ? (
            <div className="space-y-1.5">
              <label
                htmlFor="delete-account-password"
                className="text-xs font-bold text-slate-700 dark:text-slate-200 block"
              >
                {copy.passwordLabel}
              </label>
              <div className="relative">
                <input
                  id="delete-account-password"
                  data-testid="delete-account-password-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setErrorMsg(null);
                  }}
                  disabled={isDeleting}
                  placeholder={copy.passwordPlaceholder}
                  className="w-full px-3 py-2 pr-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs font-semibold focus:outline-hidden focus:border-rose-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label={copy.passwordLabel}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5">
              {copy.googleReauthNote}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isDeleting}
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-50"
            >
              {copy.cancelBtn}
            </button>
            <button
              type="submit"
              data-testid="confirm-delete-account-btn"
              disabled={!canSubmit}
              className="px-4 py-2 rounded-xl text-xs font-black text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{copy.deletingBtn}</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{copy.confirmBtn}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
