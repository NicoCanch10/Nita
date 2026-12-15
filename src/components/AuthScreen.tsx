import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  UserX,
  WifiOff,
  Lock,
  Mail,
  KeyRound,
  User as UserIcon,
  Eye,
  EyeOff,
  UserPlus,
  LogIn
} from 'lucide-react';
import {
  validateUsernameFormat,
  validatePasswordFormat,
  validateRecoveryEmailFormat,
} from '../services/authAccountService';
import { PasswordRequirementsHint } from './PasswordRequirementsHint';
import { loadSelectedLanguage, getTranslations } from '../utils/languages';
import {
  clearPasswordResetParamsFromUrl,
  parsePasswordResetLinkParams,
} from '../utils/authResetUrl';

type AuthViewMode = 'auth' | 'forgot' | 'confirm_reset';

interface AuthScreenProps {
  hasActiveSession?: boolean;
  onExitResetFlow?: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  hasActiveSession = false,
  onExitResetFlow,
}) => {
  const {
    user,
    isGuestMode,
    signInWithGoogle,
    signInWithUsername,
    registerWithUsername,
    requestPasswordReset,
    verifyResetActionCode,
    confirmResetPassword,
    continueWithoutAccount,
    authError,
    clearAuthError,
    isOnline
  } = useAuth();
  const activeLanguage = loadSelectedLanguage(isGuestMode ? undefined : user?.uid, isGuestMode);
  const t = getTranslations(activeLanguage);

  const [viewMode, setViewMode] = useState<AuthViewMode>('auth');
  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Password reset request state
  const [resetEmailInput, setResetEmailInput] = useState('');
  const [resetSuccessMessage, setResetSuccessMessage] = useState<string | null>(null);

  // Password reset confirmation (oobCode) state
  const [resetOobCode, setResetOobCode] = useState('');
  const [resetTargetEmail, setResetTargetEmail] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmNewResetPassword, setConfirmNewResetPassword] = useState('');
  const [isVerifyingCode, setIsVerifyingCode] = useState(false);
  const [resetCompleted, setResetCompleted] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localSuccess, setLocalSuccess] = useState<string | null>(null);

  const isBusy = isLoading || isGoogleLoading || isVerifyingCode;

  // Detect Firebase ?mode=resetPassword&oobCode=... redirect links if routed back to NITA
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const resetParams = parsePasswordResetLinkParams(window.location.search);
    if (!resetParams) return;

    let cancelled = false;
    setViewMode('confirm_reset');
    setResetCompleted(false);
    setResetOobCode(resetParams.oobCode);
    setIsVerifyingCode(true);
    setLocalError(null);

    verifyResetActionCode(resetParams.oobCode)
      .then((email) => {
        if (cancelled) return;
        setResetTargetEmail(email);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : t.authErrSignIn;
        setLocalError(msg);
      })
      .finally(() => {
        if (!cancelled) {
          setIsVerifyingCode(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [verifyResetActionCode, t.authErrSignIn]);

  const handleGoogleSignIn = async () => {
    setLocalError(null);
    setLocalSuccess(null);
    clearAuthError();
    try {
      setIsGoogleLoading(true);
      await signInWithGoogle();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t.authErrGoogle;
      setLocalError(msg);
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLocalSuccess(null);
    clearAuthError();

    const cleanIdentifier = username.trim();
    if (!cleanIdentifier) {
      setLocalError(t.authErrMissingIdentifier);
      return;
    }
    if (!password) {
      setLocalError(t.authErrMissingPassword);
      return;
    }

    try {
      setIsLoading(true);
      await signInWithUsername(cleanIdentifier, password);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t.authErrSignIn;
      setLocalError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLocalSuccess(null);
    clearAuthError();

    const cleanUser = username.trim();
    const userValidation = validateUsernameFormat(cleanUser, activeLanguage);
    if (!userValidation.valid) {
      setLocalError(userValidation.error || t.authErrInvalidUsername);
      return;
    }

    const cleanRecovery = recoveryEmail.trim();
    if (cleanRecovery) {
      const emailCheck = validateRecoveryEmailFormat(cleanRecovery, activeLanguage);
      if (!emailCheck.valid) {
        setLocalError(emailCheck.error || t.authErrCreateAccount);
        return;
      }
    }

    const passValidation = validatePasswordFormat(password, {
      username: cleanUser,
      email: cleanRecovery || undefined,
      language: activeLanguage,
    });
    if (!passValidation.valid) {
      setLocalError(passValidation.error || t.authErrInvalidPassword);
      return;
    }

    if (password !== confirmPassword) {
      setLocalError(t.authErrPasswordsMismatch);
      return;
    }

    try {
      setIsLoading(true);
      await registerWithUsername(cleanUser, password, cleanRecovery || undefined);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t.authErrCreateAccount;
      setLocalError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setResetSuccessMessage(null);
    clearAuthError();

    try {
      setIsLoading(true);
      const res = await requestPasswordReset(resetEmailInput);
      setResetSuccessMessage(res.neutralMessage);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t.authErrSignIn;
      setLocalError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();

    const passValidation = validatePasswordFormat(newResetPassword, {
      email: resetTargetEmail || undefined,
      language: activeLanguage,
    });
    if (!passValidation.valid) {
      setLocalError(passValidation.error || t.authErrInvalidPassword);
      return;
    }
    if (newResetPassword !== confirmNewResetPassword) {
      setLocalError(t.authErrPasswordsMismatch);
      return;
    }

    try {
      setIsLoading(true);
      await confirmResetPassword(resetOobCode, newResetPassword);
      clearPasswordResetParamsFromUrl();
      setNewResetPassword('');
      setConfirmNewResetPassword('');
      setResetOobCode('');
      if (hasActiveSession) {
        setResetCompleted(true);
        setLocalSuccess(t.authResetConfirmSuccess);
        return;
      }
      if (resetTargetEmail) {
        setUsername(resetTargetEmail);
      }
      setViewMode('auth');
      setActiveTab('login');
      setLocalSuccess(t.authResetConfirmSuccess);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t.authErrSignIn;
      setLocalError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const openForgotPasswordView = () => {
    setLocalError(null);
    setLocalSuccess(null);
    setResetSuccessMessage(null);
    clearAuthError();
    if (username.includes('@')) {
      setResetEmailInput(username.trim());
    }
    setViewMode('forgot');
  };

  const returnToLoginView = () => {
    setLocalError(null);
    setResetSuccessMessage(null);
    clearAuthError();
    clearPasswordResetParamsFromUrl();
    if (hasActiveSession && onExitResetFlow) {
      onExitResetFlow();
      return;
    }
    setViewMode('auth');
    setActiveTab('login');
  };

  const displayError = localError || authError;

  return (
    <div className="min-h-screen w-full bg-slate-50 dark:bg-slate-950 flex flex-col justify-center items-center p-4 sm:p-6 transition-colors duration-200">
      {/* Background ambient accents */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-40 -left-40 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl" />
        <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl" />
      </div>

      <div className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl shadow-xl shadow-slate-900/5 p-6 sm:p-8 flex flex-col items-center">
        {/* App Logo & Title */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="relative mb-3 group">
            <img
              src="/nita-logo.jpg"
              alt="NITA Logo"
              className="w-20 h-20 rounded-2xl object-cover shadow-lg shadow-blue-500/20 border-2 border-white dark:border-slate-800"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
          </div>
          <h1 className="text-3xl font-black tracking-tight text-slate-900 dark:text-white uppercase font-serif">
            NITA
          </h1>
          <p className="text-xs font-bold tracking-widest text-blue-600 dark:text-blue-400 uppercase mt-1">
            {t.authTagline}
          </p>
        </div>

        {/* Success Alert */}
        {localSuccess && (
          <div className="w-full mb-4 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 flex items-start gap-2.5 text-xs text-emerald-700 dark:text-emerald-300 animate-in fade-in duration-200">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
            <div className="flex-1 leading-snug">
              {localSuccess}
            </div>
            <button
              type="button"
              onClick={() => setLocalSuccess(null)}
              title={t.dismissAlert}
              aria-label={t.dismissAlert}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-3xs font-semibold cursor-pointer shrink-0"
            >
              ✕
            </button>
          </div>
        )}

        {/* Error Alert */}
        {displayError && (
          <div className="w-full mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300 animate-in fade-in duration-200">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-500 mt-0.5" />
            <div className="flex-1 leading-snug">
              {displayError}
            </div>
            <button
              type="button"
              onClick={() => {
                setLocalError(null);
                clearAuthError();
              }}
              title={t.dismissAlert}
              aria-label={t.dismissAlert}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-3xs font-semibold cursor-pointer shrink-0"
            >
              ✕
            </button>
          </div>
        )}

        {/* Offline Warning Banner */}
        {!isOnline && (
          <div className="w-full mb-4 p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200 animate-in fade-in duration-200">
            <WifiOff className="w-4 h-4 shrink-0 text-amber-500 mt-0.5" />
            <div className="text-2xs leading-snug">
              <span className="font-bold block">{t.authOfflineTitle}</span>
              {t.authOfflineDesc} <strong>&ldquo;{t.authContinueGuest}&rdquo;</strong>.
            </div>
          </div>
        )}

        {viewMode === 'forgot' ? (
          <div className="w-full space-y-4">
            <div className="p-3.5 rounded-2xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-900/60 space-y-1">
              <div className="flex items-center gap-2 text-blue-900 dark:text-blue-200 font-extrabold text-sm">
                <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>{t.authResetTitle}</span>
              </div>
              <p className="text-2xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {t.authResetDesc}
              </p>
            </div>

            {resetSuccessMessage && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 flex items-start gap-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
                <div className="leading-snug">{resetSuccessMessage}</div>
              </div>
            )}

            <form onSubmit={handleForgotPasswordSubmit} className="w-full flex flex-col gap-3.5">
              <div className="space-y-1">
                <label className="text-2xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t.authResetEmailLabel}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Mail className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    inputMode="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={resetEmailInput}
                    onChange={(e) => {
                      setResetEmailInput(e.target.value);
                      setLocalError(null);
                    }}
                    placeholder={t.authResetEmailPlaceholder}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all"
                    disabled={isLoading}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isBusy}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white font-extrabold text-sm shadow-sm transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t.authResetSendingBtn}</span>
                  </>
                ) : (
                  <>
                    <Mail className="w-4 h-4" />
                    <span>{t.authResetSendBtn}</span>
                  </>
                )}
              </button>
            </form>

            <button
              type="button"
              onClick={returnToLoginView}
              disabled={isBusy}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t.authBackToLoginBtn}</span>
            </button>
          </div>
        ) : viewMode === 'confirm_reset' ? (
          <div className="w-full space-y-4">
            <div className="p-3.5 rounded-2xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-900/60 space-y-1">
              <div className="flex items-center gap-2 text-blue-900 dark:text-blue-200 font-extrabold text-sm">
                <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>{t.authResetNewPassTitle}</span>
              </div>
              {resetTargetEmail && (
                <p className="text-2xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {t.authResetNewPassDesc.replace('{email}', resetTargetEmail)}
                </p>
              )}
            </div>

            {isVerifyingCode ? (
              <div className="py-6 flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                <span>{t.checkingBtn}</span>
              </div>
            ) : resetCompleted && hasActiveSession ? null : (
              <form onSubmit={handleConfirmResetSubmit} className="w-full flex flex-col gap-3.5">
                <div className="space-y-1">
                  <label className="text-2xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t.accountNewPasswordLabel}
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={newResetPassword}
                      onChange={(e) => {
                        setNewResetPassword(e.target.value);
                        setLocalError(null);
                      }}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all"
                      disabled={isLoading}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={t.authPasswordLabel}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <PasswordRequirementsHint
                    password={newResetPassword}
                    email={resetTargetEmail || undefined}
                    t={t}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-2xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t.authConfirmPasswordLabel}
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmNewResetPassword}
                      onChange={(e) => {
                        setConfirmNewResetPassword(e.target.value);
                        setLocalError(null);
                      }}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all"
                      disabled={isLoading}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isBusy || !resetTargetEmail}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white font-extrabold text-sm shadow-sm transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{t.accountUpdatingPasswordBtn}</span>
                    </>
                  ) : (
                    <>
                      <KeyRound className="w-4 h-4" />
                      <span>{t.authResetConfirmBtn}</span>
                    </>
                  )}
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={returnToLoginView}
              disabled={isBusy}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{hasActiveSession ? t.authBackToAppBtn : t.authBackToLoginBtn}</span>
            </button>
          </div>
        ) : (
          <>
            {/* Google Sign-In Button */}
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={isBusy}
              className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-2xl border border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600 bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-750 text-slate-800 dark:text-white font-bold text-sm transition-all shadow-xs active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none cursor-pointer mb-4"
            >
              {isGoogleLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
                  <span>{t.authConnectingGoogle}</span>
                </>
              ) : (
                <>
                  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                    />
                  </svg>
                  <span>{t.authContinueGoogle}</span>
                </>
              )}
            </button>

            {/* Divisor Google / Usuario */}
            <div className="relative mb-4 flex items-center justify-center w-full">
              <div className="w-full border-t border-slate-200 dark:border-slate-800" />
              <span className="absolute bg-white dark:bg-slate-900 px-3 text-[10px] uppercase tracking-wider font-extrabold text-slate-400 dark:text-slate-500">
                {t.authOrWithCredentials}
              </span>
            </div>

            {/* Tab Switcher: Iniciar Sesión / Crear Cuenta */}
            <div className="w-full flex rounded-2xl bg-slate-100 dark:bg-slate-800/80 p-1 mb-5 border border-slate-200 dark:border-slate-700/60">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setActiveTab('login');
                  setLocalError(null);
                  setLocalSuccess(null);
                  clearAuthError();
                }}
                className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'login'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{t.authSignInTab}</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setActiveTab('register');
                  setUsername((prev) => prev.replace(/[^a-zA-Z0-9_.-]/g, ''));
                  setLocalError(null);
                  setLocalSuccess(null);
                  clearAuthError();
                }}
                className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'register'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{t.authRegisterTab}</span>
              </button>
            </div>

            {/* Form */}
            <form
              onSubmit={activeTab === 'login' ? handleLogin : handleRegister}
              className="w-full flex flex-col gap-3.5"
            >
              {/* Username / Login Identifier Input */}
              <div className="space-y-1">
                <label className="text-2xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center justify-between">
                  <span>{activeTab === 'login' ? t.authLoginIdentifierLabel : t.authUsernameLabel}</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <UserIcon className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    autoComplete={activeTab === 'login' ? 'username' : 'username'}
                    autoCapitalize="none"
                    spellCheck={false}
                    value={username}
                    onChange={(e) => {
                      const val = e.target.value;
                      setUsername(
                        activeTab === 'register'
                          ? val.replace(/[^a-zA-Z0-9_.-]/g, '')
                          : val.replace(/\s+/g, '')
                      );
                      setLocalError(null);
                    }}
                    placeholder={
                      activeTab === 'login'
                        ? t.authLoginIdentifierPlaceholder
                        : t.authUsernamePlaceholder
                    }
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all"
                    disabled={isLoading}
                  />
                </div>
                {activeTab === 'register' && (
                  <p className="text-[10px] text-slate-400 leading-tight">
                    {t.authUsernameHint}
                  </p>
                )}
              </div>

              {/* Optional Recovery Email (Register tab only) */}
              {activeTab === 'register' && (
                <div className="space-y-1">
                  <label className="text-2xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center justify-between">
                    <span>{t.authRecoveryEmailLabel}</span>
                    <span className="text-[10px] font-semibold lowercase text-slate-400">
                      ({t.optionalSuffix})
                    </span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Mail className="w-4 h-4" />
                    </div>
                    <input
                      type="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={recoveryEmail}
                      onChange={(e) => {
                        setRecoveryEmail(e.target.value);
                        setLocalError(null);
                      }}
                      placeholder={t.authResetEmailPlaceholder}
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all"
                      disabled={isLoading}
                    />
                  </div>
                  <p className="text-[10px] text-slate-400 leading-tight">
                    {t.authRecoveryEmailOptionalHint}
                  </p>
                </div>
              )}

              {/* Password Input */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-2xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t.authPasswordLabel}
                  </label>
                  {activeTab === 'login' && (
                    <button
                      type="button"
                      onClick={openForgotPasswordView}
                      disabled={isBusy}
                      className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      {t.authForgotPasswordLink}
                    </button>
                  )}
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={activeTab === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setLocalError(null);
                    }}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all"
                    disabled={isLoading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={t.authPasswordLabel}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {activeTab === 'register' && (
                  <div className="space-y-1">
                    <p className="text-[10px] text-slate-400 leading-tight">
                      {t.authPasswordHint}
                    </p>
                    <PasswordRequirementsHint
                      password={password}
                      username={username}
                      email={recoveryEmail}
                      t={t}
                    />
                  </div>
                )}
              </div>

              {/* Confirm Password (only on Register tab) */}
              {activeTab === 'register' && (
                <div className="space-y-1">
                  <label className="text-2xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t.authConfirmPasswordLabel}
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        setLocalError(null);
                      }}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all"
                      disabled={isLoading}
                    />
                  </div>
                </div>
              )}

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isBusy}
                className="w-full mt-2 flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white font-extrabold text-sm shadow-sm transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{activeTab === 'login' ? t.authSigningInBtn : t.authCreatingAccountBtn}</span>
                  </>
                ) : (
                  <>
                    {activeTab === 'login' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                    <span>{activeTab === 'login' ? t.authSignInTab : t.authRegisterTab}</span>
                  </>
                )}
              </button>
            </form>
          </>
        )}

        {!hasActiveSession && (
          <>
            {/* Divisor */}
            <div className="relative my-4 flex items-center justify-center w-full">
              <div className="w-full border-t border-slate-200 dark:border-slate-800" />
              <span className="absolute bg-white dark:bg-slate-900 px-3 text-2xs uppercase tracking-wider font-extrabold text-slate-400 dark:text-slate-500">
                {t.authOrAlso}
              </span>
            </div>

            {/* Ingresar sin cuenta */}
            <button
              type="button"
              onClick={continueWithoutAccount}
              disabled={isBusy}
              className="w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl border border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600 bg-slate-50/90 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs transition-all shadow-xs active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
            >
              <UserX className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              <span>{t.authContinueGuest}</span>
            </button>

            {/* Nota explicativa sobre el modo con cuenta */}
            <div className="mt-4 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 text-center text-3xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs">
              <p className="font-bold text-slate-700 dark:text-slate-300 mb-0.5">
                {t.authWhySignInTitle}
              </p>
              {t.authWhySignInDesc}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
