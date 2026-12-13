import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import type { AuthUser } from '../types/research';
import { ASSET_URLS } from '../data/seedResearch';
import {
  forgotPasswordApi,
  loginUserApi,
  registerUserApi,
  resetPasswordApi,
} from '../api/client';
import { AletheiaMark } from '../components/AletheiaBrand';

type AuthMode = 'login' | 'register' | 'forgot';

export interface RecoveryContext {
  accessToken?: string;
  refreshToken?: string;
  tokenHash?: string;
  errorMessage?: string;
}

interface AuthViewProps {
  initialMode?: 'login' | 'register';
  recoveryContext?: RecoveryContext | null;
  supabaseConfigured?: boolean;
  configNotice?: string | null;
  pendingGuestSessionId?: string | null;
  onAuthenticated: (user: AuthUser) => void;
  onRecoveryConsumed?: () => void;
  onBackToHome?: () => void;
  onBackToResearch?: () => void;
}

function evaluatePasswordStrength(password: string): {
  label: string;
  percent: number;
  valid: boolean;
  toneClass: string;
} {
  if (!password) {
    return {
      label: 'At least 8 characters with letters and a number or symbol',
      percent: 0,
      valid: false,
      toneClass: 'bg-outline',
    };
  }
  const hasLen = password.length >= 8;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasDigitOrSymbol = /[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password);
  const hasUpperAndLower = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const isLong = password.length >= 12;

  const valid = hasLen && hasLetter && hasDigitOrSymbol;
  let score = 0;
  if (password.length >= 6) score += 25;
  if (hasLen) score += 25;
  if (hasLetter && hasDigitOrSymbol) score += 25;
  if (hasUpperAndLower && isLong) score += 25;

  if (!valid) {
    return {
      label: !hasLen
        ? 'Too short (minimum 8 characters)'
        : 'Include both letters and at least one number or symbol',
      percent: Math.min(score, 45),
      valid: false,
      toneClass: 'bg-error',
    };
  }
  if (score >= 90) {
    return { label: 'Strong password', percent: 100, valid: true, toneClass: 'bg-success' };
  }
  return { label: 'Good password', percent: 75, valid: true, toneClass: 'bg-secondary' };
}

export const AuthView: React.FC<AuthViewProps> = ({
  initialMode = 'login',
  recoveryContext = null,
  supabaseConfigured = true,
  configNotice = null,
  pendingGuestSessionId = null,
  onAuthenticated,
  onRecoveryConsumed,
  onBackToHome,
  onBackToResearch,
}) => {
  const hasEmailRecoveryLink = Boolean(
    (recoveryContext?.accessToken && recoveryContext?.refreshToken) || recoveryContext?.tokenHash,
  );
  const hasRecoveryError = Boolean(recoveryContext?.errorMessage);
  const [mode, setMode] = useState<AuthMode>(
    hasEmailRecoveryLink || hasRecoveryError ? 'forgot' : initialMode,
  );

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Register fields
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirm, setShowRegConfirm] = useState(false);

  // Forgot / Reset fields
  const [forgotEmail, setForgotEmail] = useState('');
  const [otpEmail, setOtpEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');
  const [resetConfirmPass, setResetConfirmPass] = useState('');
  const [showResetForm, setShowResetForm] = useState(hasEmailRecoveryLink);
  const [showResetPass, setShowResetPass] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(recoveryContext?.errorMessage || null);
  const [infoMsg, setInfoMsg] = useState<string | null>(
    hasEmailRecoveryLink ? 'Recovery link verified. Enter and confirm your new password below.' : null,
  );

  const [libImgFailed, setLibImgFailed] = useState(false);
  const [spaceImgFailed, setSpaceImgFailed] = useState(false);
  const [brainImgFailed, setBrainImgFailed] = useState(false);

  useEffect(() => {
    if (!recoveryContext) return;
    if ((recoveryContext.accessToken && recoveryContext.refreshToken) || recoveryContext.tokenHash) {
      setMode('forgot');
      setShowResetForm(true);
      setErrorMsg(null);
      setInfoMsg('Recovery link verified. Enter and confirm your new password below.');
    } else if (recoveryContext.errorMessage) {
      setMode('forgot');
      setShowResetForm(false);
      setInfoMsg(null);
      setErrorMsg(recoveryContext.errorMessage);
    }
  }, [recoveryContext]);

  const regStrength = useMemo(() => evaluatePasswordStrength(regPassword), [regPassword]);
  const resetStrength = useMemo(() => evaluatePasswordStrength(resetNewPass), [resetNewPass]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrorMsg(null);
    setInfoMsg(null);
    if (next !== 'forgot') {
      setShowResetForm(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!loginEmail.trim() || !loginPassword) {
      setErrorMsg('Please enter both your email address and password.');
      return;
    }
    setSubmitting(true);
    try {
      const user = await loginUserApi({
        email: loginEmail.trim(),
        password: loginPassword,
        rememberMe,
      });
      onAuthenticated(user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (regName.trim().length < 2) {
      setErrorMsg('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!regEmail.trim()) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (!regStrength.valid) {
      setErrorMsg(regStrength.label);
      return;
    }
    if (regPassword !== regConfirm) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await registerUserApi({
        fullName: regName.trim(),
        email: regEmail.trim(),
        password: regPassword,
        confirmPassword: regConfirm,
        rememberMe: true,
      });

      if (result.emailConfirmationRequired || !result.user) {
        setLoginEmail(regEmail.trim());
        setMode('login');
        setInfoMsg(
          result.message ||
            'Account created! Please check your email and click the confirmation link before signing in.',
        );
        return;
      }

      onAuthenticated(result.user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!forgotEmail.trim()) {
      setErrorMsg('Please enter the email address associated with your account.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await forgotPasswordApi(forgotEmail.trim());
      setInfoMsg(result.message);
      setOtpEmail(forgotEmail.trim());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process password reset request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!hasEmailRecoveryLink && (!otpEmail.trim() || !otpCode.trim())) {
      setErrorMsg('Please enter your email address and the recovery code from your email.');
      return;
    }
    if (!resetStrength.valid) {
      setErrorMsg(resetStrength.label);
      return;
    }
    if (resetNewPass !== resetConfirmPass) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const message = await resetPasswordApi({
        accessToken: recoveryContext?.accessToken,
        refreshToken: recoveryContext?.refreshToken,
        tokenHash: recoveryContext?.tokenHash,
        email: hasEmailRecoveryLink ? undefined : otpEmail.trim(),
        otpCode: hasEmailRecoveryLink ? undefined : otpCode.trim(),
        newPassword: resetNewPass,
        confirmNewPassword: resetConfirmPass,
      });
      onRecoveryConsumed?.();
      setMode('login');
      setShowResetForm(false);
      setInfoMsg(message);
      setResetNewPass('');
      setResetConfirmPass('');
      setOtpCode('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] relative flex bg-surface text-on-surface overflow-x-hidden">
      {/* Left Classical Library Panel Backdrop */}
      <div className="hidden lg:block lg:w-[28%] xl:w-[25%] relative border-r border-outline/80 bg-surface-secondary overflow-hidden shrink-0">
        {!libImgFailed ? (
          <img
            src={ASSET_URLS.sidebarLibrary}
            alt="Classical scientific library with golden armillary sphere and illuminated study"
            onError={() => setLibImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-left-bottom"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-deep-violet/80 via-surface-secondary to-surface" />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-surface/15 via-surface/35 to-surface/85" />
        <div className="absolute inset-0 bg-gradient-to-b from-surface/75 via-surface/20 to-surface/40" />

        <div className="relative z-10 p-8 flex flex-col justify-between h-full">
          <div>
            <svg className="w-24 h-8 text-secondary mb-1" viewBox="0 0 120 36" fill="none" aria-hidden="true">
              <path d="M16 30C34 10 74 6 104 20" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              <path
                d="M84 4L86.2 10.2L92.5 12.5L86.2 14.8L84 21L81.8 14.8L75.5 12.5L81.8 10.2L84 4Z"
                fill="currentColor"
              />
            </svg>
            <h1 className="font-wordmark text-[54px] leading-[1.02] tracking-[-0.5px] font-semibold text-secondary">
              Aletheia
            </h1>
            <p className="font-body text-[14px] text-on-surface/90 mt-1.5 leading-relaxed">
              Research Agent for AGI &amp; Beyond
            </p>
          </div>

          <div className="rounded-xl border border-secondary/30 bg-surface-secondary/75 backdrop-blur-md p-4">
            <p className="font-display text-[22px] text-secondary leading-tight">
              Ask. Explore. Discover.
            </p>
            <p className="font-body text-[12px] text-on-surface-muted mt-1.5 leading-relaxed">
              Independent personal research workspaces backed by real academic literature retrieval,
              verified citations, and structured synthesis.
            </p>
          </div>
        </div>
      </div>

      {/* Right Space Atmospheric Canvas + Centered Auth Card */}
      <main className="flex-1 relative flex items-start sm:items-center justify-center px-4 py-5 sm:p-8 lg:p-12 overflow-y-auto overflow-x-hidden">
        {!spaceImgFailed ? (
          <img
            src={ASSET_URLS.earthSpaceBg}
            alt=""
            aria-hidden="true"
            onError={() => setSpaceImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-right-top pointer-events-none"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_#302541_0%,_#14121F_45%,_#0C0B13_100%)] pointer-events-none"
          />
        )}

        <div className="absolute inset-0 bg-gradient-to-b from-surface/25 via-surface/50 to-surface/85 pointer-events-none" />
        <div className="absolute inset-0 bg-gradient-to-r from-surface/75 via-surface/35 to-transparent pointer-events-none" />

        {/* Subtle 3D Neural Brain Accent separated from form controls */}
        {!brainImgFailed && (
          <img
            src={ASSET_URLS.neuralBrain3d}
            alt=""
            aria-hidden="true"
            onError={() => setBrainImgFailed(true)}
            className="hidden xl:block absolute right-8 bottom-6 w-80 h-60 object-contain mix-blend-lighten opacity-65 brain-blend pointer-events-none select-none"
          />
        )}

        <div className="relative z-10 w-full max-w-md my-auto">
          {(onBackToHome || onBackToResearch) && (
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5 sm:mb-4">
              {onBackToHome && (
                <button
                  type="button"
                  onClick={onBackToHome}
                  className="inline-flex items-center gap-1.5 rounded-full border border-outline/80 bg-surface-secondary/75 backdrop-blur-md px-3.5 py-2 min-h-[38px] font-label text-[12px] text-on-surface-muted hover:text-on-surface hover:border-primary/60 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Home</span>
                </button>
              )}
              {onBackToResearch && (
                <button
                  type="button"
                  onClick={onBackToResearch}
                  className="inline-flex items-center gap-1.5 rounded-full border border-secondary/45 bg-surface-secondary/75 backdrop-blur-md px-3.5 py-2 min-h-[38px] font-label text-[12px] text-secondary hover:bg-secondary/15 transition-colors"
                >
                  <span>Continue Exploring</span>
                </button>
              )}
            </div>
          )}

          {/* Mobile / Tablet Wordmark Header */}
          <div className="lg:hidden text-center mb-4 sm:mb-5 flex flex-col items-center">
            <div className="inline-flex items-center gap-2">
              <AletheiaMark className="w-8 h-8 sm:w-9 sm:h-9" />
              <span className="font-wordmark text-[36px] sm:text-[42px] leading-none font-semibold text-secondary">
                Aletheia
              </span>
            </div>
            <span className="font-body text-[12.5px] sm:text-[13px] text-on-surface-muted block mt-1">
              Research Agent for AGI &amp; Beyond · Ask. Explore. Discover.
            </span>
          </div>

          {pendingGuestSessionId && (
            <div
              role="status"
              className="mb-4 rounded-xl border border-secondary/45 bg-deep-violet/65 backdrop-blur-md px-4 py-3 flex items-start gap-2.5 text-[12px] text-on-surface"
            >
              <CheckCircle2 className="w-4 h-4 text-secondary mt-0.5 shrink-0" />
              <span>
                Your active guest research session is ready to be saved. Sign in or create an
                account below and it will be added directly to your personal history.
              </span>
            </div>
          )}

          {(!supabaseConfigured || configNotice) && (
            <div
              role="status"
              className="mb-4 rounded-xl border border-secondary/45 bg-surface-secondary/85 backdrop-blur-md px-4 py-3 flex items-start gap-2.5 text-[12px] text-on-surface"
            >
              <AlertCircle className="w-4 h-4 text-secondary mt-0.5 shrink-0" />
              <span>
                {configNotice ||
                  'Configure SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in Settings > Secrets to enable cloud authentication.'}
              </span>
            </div>
          )}

          <section
            aria-label={
              mode === 'login'
                ? 'Sign in to Aletheia'
                : mode === 'register'
                  ? 'Create Aletheia account'
                  : 'Reset account password'
            }
            className="glass-panel rounded-2xl border border-secondary/35 bg-surface-glass/80 backdrop-blur-xl p-5 sm:p-8 shadow-2xl"
          >
            {mode === 'login' && (
              <>
                <div className="mb-5 sm:mb-6">
                  <span className="font-label text-[11px] uppercase tracking-wider text-secondary font-medium">
                    Personal Research Workspace
                  </span>
                  <h2 className="font-display text-[28px] sm:text-[32px] leading-tight font-semibold text-on-surface mt-1">
                    Welcome back
                  </h2>
                  <p className="font-body text-[13px] text-on-surface-muted mt-1">
                    Sign in to access your saved studies, reports, and autonomous research history.
                  </p>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="mb-4 rounded-lg border border-error/50 bg-error/10 px-3.5 py-2.5 flex items-start gap-2.5 text-[13px] text-on-surface"
                  >
                    <AlertCircle className="w-4 h-4 text-error mt-0.5 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {infoMsg && (
                  <div
                    role="status"
                    className="mb-4 rounded-lg border border-success/50 bg-success/10 px-3.5 py-2.5 flex items-start gap-2.5 text-[13px] text-on-surface"
                  >
                    <CheckCircle2 className="w-4 h-4 text-success mt-0.5 shrink-0" />
                    <span>{infoMsg}</span>
                  </div>
                )}

                <form onSubmit={handleLoginSubmit} className="flex flex-col gap-4" noValidate>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-[12px] font-medium text-on-surface">
                      Email Address
                    </span>
                    <input
                      type="email"
                      name="email"
                      autoComplete="email"
                      required
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="you@institution.edu"
                      className="rounded-lg border border-outline bg-surface-secondary/90 px-3.5 py-2.5 text-[16px] sm:text-[14px] text-on-surface placeholder:text-on-surface-muted/55 focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-[12px] font-medium text-on-surface">
                      Password
                    </span>
                    <div className="relative flex items-center">
                      <input
                        type={showLoginPassword ? 'text' : 'password'}
                        name="password"
                        autoComplete="current-password"
                        required
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full rounded-lg border border-outline bg-surface-secondary/90 pl-3.5 pr-11 py-2.5 text-[16px] sm:text-[14px] text-on-surface placeholder:text-on-surface-muted/55 focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword((v) => !v)}
                        aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-1.5 p-2 text-on-surface-muted hover:text-on-surface"
                      >
                        {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <label className="inline-flex items-center gap-2 cursor-pointer text-on-surface-muted hover:text-on-surface py-1">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 rounded border-outline bg-surface-secondary text-primary focus:ring-primary"
                      />
                      <span className="font-body text-[13px]">Remember me</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="font-label text-[13px] text-secondary hover:underline py-1"
                    >
                      Forgot password?
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="mt-1 inline-flex items-center justify-center gap-2 rounded-full bg-primary text-on-primary px-6 py-3 min-h-[44px] font-label text-[14px] font-semibold hover:bg-tertiary hover:text-on-tertiary disabled:opacity-50 transition-colors"
                  >
                    {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                    <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
                  </button>
                </form>

                <div className="mt-6 pt-5 border-t border-outline/70 text-center">
                  <p className="font-body text-[13px] text-on-surface-muted">
                    New to Aletheia?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('register')}
                      className="font-label font-medium text-secondary hover:underline"
                    >
                      Create account
                    </button>
                  </p>
                </div>
              </>
            )}

            {mode === 'register' && (
              <>
                <div className="mb-5">
                  <span className="font-label text-[11px] uppercase tracking-wider text-secondary font-medium">
                    Public Researcher Registration
                  </span>
                  <h2 className="font-display text-[30px] leading-tight font-semibold text-on-surface mt-1">
                    Create your account
                  </h2>
                  <p className="font-body text-[13px] text-on-surface-muted mt-1">
                    Start with an isolated private workspace for your inquiries, citations, and reports.
                  </p>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="mb-4 rounded-lg border border-error/50 bg-error/10 px-3.5 py-2.5 flex items-start gap-2.5 text-[13px] text-on-surface"
                  >
                    <AlertCircle className="w-4 h-4 text-error mt-0.5 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <form onSubmit={handleRegisterSubmit} className="flex flex-col gap-3.5" noValidate>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-[12px] font-medium text-on-surface">
                      Full Name
                    </span>
                    <input
                      type="text"
                      name="name"
                      autoComplete="name"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="e.g. Harshitha Nair"
                      className="rounded-lg border border-outline bg-surface-secondary/90 px-3.5 py-2.5 text-[16px] sm:text-[14px] text-on-surface placeholder:text-on-surface-muted/55 focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-[12px] font-medium text-on-surface">
                      Email Address
                    </span>
                    <input
                      type="email"
                      name="email"
                      autoComplete="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="researcher@example.com"
                      className="rounded-lg border border-outline bg-surface-secondary/90 px-3.5 py-2.5 text-[16px] sm:text-[14px] text-on-surface placeholder:text-on-surface-muted/55 focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-[12px] font-medium text-on-surface">
                      Password
                    </span>
                    <div className="relative flex items-center">
                      <input
                        type={showRegPassword ? 'text' : 'password'}
                        name="new-password"
                        autoComplete="new-password"
                        required
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Minimum 8 characters with letters & number"
                        className="w-full rounded-lg border border-outline bg-surface-secondary/90 pl-3.5 pr-11 py-2.5 text-[16px] sm:text-[14px] text-on-surface placeholder:text-on-surface-muted/55 focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword((v) => !v)}
                        aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-1.5 p-2 text-on-surface-muted hover:text-on-surface"
                      >
                        {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <div className="flex flex-col gap-1 mt-0.5">
                      <div className="h-1 w-full rounded-full bg-surface-secondary overflow-hidden">
                        <div
                          className={`h-full transition-all duration-200 ${regStrength.toneClass}`}
                          style={{ width: `${regStrength.percent}%` }}
                        />
                      </div>
                      <span className="font-body text-[11px] text-on-surface-muted">
                        {regStrength.label}
                      </span>
                    </div>
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-[12px] font-medium text-on-surface">
                      Confirm Password
                    </span>
                    <div className="relative flex items-center">
                      <input
                        type={showRegConfirm ? 'text' : 'password'}
                        name="confirm-password"
                        autoComplete="new-password"
                        required
                        value={regConfirm}
                        onChange={(e) => setRegConfirm(e.target.value)}
                        placeholder="Re-enter your password"
                        className="w-full rounded-lg border border-outline bg-surface-secondary/90 pl-3.5 pr-11 py-2.5 text-[16px] sm:text-[14px] text-on-surface placeholder:text-on-surface-muted/55 focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegConfirm((v) => !v)}
                        aria-label={showRegConfirm ? 'Hide confirm password' : 'Show confirm password'}
                        className="absolute right-1.5 p-2 text-on-surface-muted hover:text-on-surface"
                      >
                        {showRegConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </label>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="mt-1 inline-flex items-center justify-center gap-2 rounded-full bg-primary text-on-primary px-6 py-3 min-h-[44px] font-label text-[14px] font-semibold hover:bg-tertiary hover:text-on-tertiary disabled:opacity-50 transition-colors"
                  >
                    {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                    <span>{submitting ? 'Creating account...' : 'Create Account'}</span>
                  </button>
                </form>

                <div className="mt-5 pt-4 border-t border-outline/70 text-center">
                  <p className="font-body text-[13px] text-on-surface-muted">
                    Already registered?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="font-label font-medium text-secondary hover:underline"
                    >
                      Sign In
                    </button>
                  </p>
                </div>
              </>
            )}

            {mode === 'forgot' && (
              <>
                <div className="mb-5">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="inline-flex items-center gap-1.5 font-label text-[12px] text-on-surface-muted hover:text-on-surface mb-3"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Sign In</span>
                  </button>
                  <h2 className="font-display text-[30px] leading-tight font-semibold text-on-surface">
                    Reset Password
                  </h2>
                  <p className="font-body text-[13px] text-on-surface-muted mt-1">
                    {showResetForm
                      ? 'Choose a new password for your Aletheia research account.'
                      : 'Enter your registered email address to receive a password reset link.'}
                  </p>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="mb-4 rounded-lg border border-error/50 bg-error/10 px-3.5 py-2.5 flex items-start gap-2.5 text-[13px] text-on-surface"
                  >
                    <AlertCircle className="w-4 h-4 text-error mt-0.5 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {infoMsg && (
                  <div
                    role="status"
                    className="mb-4 rounded-lg border border-success/50 bg-success/10 px-3.5 py-2.5 flex items-start gap-2.5 text-[13px] text-on-surface"
                  >
                    <CheckCircle2 className="w-4 h-4 text-success mt-0.5 shrink-0" />
                    <span>{infoMsg}</span>
                  </div>
                )}

                {!showResetForm ? (
                  <form onSubmit={handleForgotSubmit} className="flex flex-col gap-4" noValidate>
                    <label className="flex flex-col gap-1.5">
                      <span className="font-label text-[12px] font-medium text-on-surface">
                        Registered Email Address
                      </span>
                      <input
                        type="email"
                        autoComplete="email"
                        required
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        placeholder="you@institution.edu"
                        className="rounded-lg border border-outline bg-surface-secondary/90 px-3.5 py-2.5 text-[16px] sm:text-[14px] text-on-surface focus:border-primary focus:outline-none"
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center justify-center gap-2 rounded-full bg-primary text-on-primary px-6 py-3 min-h-[44px] font-label text-[14px] font-semibold hover:bg-tertiary hover:text-on-tertiary disabled:opacity-50 transition-colors"
                    >
                      {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                      <span>{submitting ? 'Sending...' : 'Send Reset Email'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        setShowResetForm(true);
                      }}
                      className="font-label text-[12px] text-secondary hover:underline text-center py-1"
                    >
                      Have a recovery code from email?
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleResetPasswordSubmit} className="flex flex-col gap-3.5" noValidate>
                    {!hasEmailRecoveryLink && (
                      <>
                        <label className="flex flex-col gap-1.5">
                          <span className="font-label text-[12px] font-medium text-on-surface">
                            Email Address
                          </span>
                          <input
                            type="email"
                            autoComplete="email"
                            required
                            value={otpEmail}
                            onChange={(e) => setOtpEmail(e.target.value)}
                            placeholder="you@institution.edu"
                            className="rounded-lg border border-outline bg-surface-secondary/90 px-3.5 py-2.5 text-[16px] sm:text-[14px] text-on-surface focus:border-primary focus:outline-none"
                          />
                        </label>

                        <label className="flex flex-col gap-1.5">
                          <span className="font-label text-[12px] font-medium text-on-surface">
                            Recovery Code
                          </span>
                          <input
                            type="text"
                            required
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value)}
                            placeholder="Enter 6-digit recovery code"
                            className="rounded-lg border border-outline bg-surface-secondary/90 px-3.5 py-2.5 font-mono text-[16px] sm:text-[13px] text-on-surface focus:border-primary focus:outline-none"
                          />
                        </label>
                      </>
                    )}

                    <label className="flex flex-col gap-1.5">
                      <span className="font-label text-[12px] font-medium text-on-surface">
                        New Password
                      </span>
                      <div className="relative flex items-center">
                        <input
                          type={showResetPass ? 'text' : 'password'}
                          autoComplete="new-password"
                          required
                          value={resetNewPass}
                          onChange={(e) => setResetNewPass(e.target.value)}
                          placeholder="Minimum 8 characters"
                          className="w-full rounded-lg border border-outline bg-surface-secondary/90 pl-3.5 pr-11 py-2.5 text-[16px] sm:text-[14px] text-on-surface focus:border-primary focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowResetPass((v) => !v)}
                          aria-label={showResetPass ? 'Hide password' : 'Show password'}
                          className="absolute right-1.5 p-2 text-on-surface-muted hover:text-on-surface"
                        >
                          {showResetPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      <span className="font-body text-[11px] text-on-surface-muted">
                        {resetStrength.label}
                      </span>
                    </label>

                    <label className="flex flex-col gap-1.5">
                      <span className="font-label text-[12px] font-medium text-on-surface">
                        Confirm New Password
                      </span>
                      <input
                        type={showResetPass ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={resetConfirmPass}
                        onChange={(e) => setResetConfirmPass(e.target.value)}
                        className="rounded-lg border border-outline bg-surface-secondary/90 px-3.5 py-2.5 text-[16px] sm:text-[14px] text-on-surface focus:border-primary focus:outline-none"
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center justify-center gap-2 rounded-full bg-primary text-on-primary px-6 py-3 min-h-[44px] font-label text-[14px] font-semibold hover:bg-tertiary hover:text-on-tertiary disabled:opacity-50 transition-colors"
                    >
                      {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                      <span>{submitting ? 'Updating...' : 'Set New Password'}</span>
                    </button>
                  </form>
                )}
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};
