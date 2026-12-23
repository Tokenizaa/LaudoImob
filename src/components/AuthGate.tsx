import {
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  MailCheck,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  EMAIL_VERIFICATION_COOLDOWN_SECONDS,
  evaluatePassword,
  isValidEmailFormat,
  mapSupabaseAuthError,
  PASSWORD_RESET_CONFIRMATION_MESSAGE,
  validateLoginForm,
  validateRegistrationForm,
} from '../lib/authValidation';
import { acceptPlatformInvitation, createOrganization } from '../lib/dataService';
import {
  type AuthUser,
  logOutUser,
  refreshCurrentUser,
  resendVerificationEmail,
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
  updateUserPassword,
} from '../lib/supabase';
import type { Organization } from '../types/domain';
import { PWAInstallButton } from './PWAInstallButton';
import { AlertBanner, Button, Field, Input, ThemeSwitcher } from './ui/DesignSystem';

type AuthSubView = 'login' | 'register' | 'reset' | 'reset_confirm';

interface AuthGateProps {
  mode: 'login' | 'verify_email' | 'onboarding';
  initialSubView?: AuthSubView;
  pendingUser?: AuthUser | null;
  onVerified?: (user: AuthUser) => void;
  onPasswordResetComplete?: () => void;
  onOrgReady: (org: Organization) => void;
  availableOrgs?: Organization[];
  onSelectOrg?: (org: Organization) => void;
  onNavigatePublic?: (path: string) => void;
  platformInvitationToken?: string | null;
  organizationInvitationToken?: string | null;
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96Z"
      />
    </svg>
  );
}

const STRENGTH_BAR_COLORS: Record<string, string> = {
  fraca: 'bg-red-500',
  razoavel: 'bg-amber-500',
  boa: 'bg-blue-500',
  forte: 'bg-emerald-500',
};

export function AuthGate({
  mode,
  initialSubView = 'login',
  pendingUser,
  onVerified,
  onPasswordResetComplete,
  onOrgReady,
  availableOrgs = [],
  onSelectOrg,
  onNavigatePublic,
  platformInvitationToken,
  organizationInvitationToken,
}: AuthGateProps) {
  const [subView, setSubView] = useState<AuthSubView>(initialSubView);
  useEffect(() => {
    setSubView(initialSubView);
  }, [initialSubView]);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Legacy onboarding state (kept for compatibility)
  const [orgName, setOrgName] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [city, setCity] = useState('São Paulo');
  const [stateCode, setStateCode] = useState('SP');
  const [creatingOrg, setCreatingOrg] = useState(false);

  const passwordEval = useMemo(() => evaluatePassword(password), [password]);
  const hasInvitationToken = Boolean(platformInvitationToken || organizationInvitationToken);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const switchSubView = (next: AuthSubView) => {
    setError(null);
    setNotice(null);
    setShowPassword(false);
    setShowConfirmPassword(false);
    setSubView(next);
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(mapSupabaseAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const validation = validateLoginForm(email, password);
    if (!validation.valid) {
      setError(validation.message || 'Revise os dados informados.');
      return;
    }
    setSubmitting(true);
    try {
      await signInWithEmail(email, password);
    } catch (err) {
      setError(mapSupabaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const validation = validateRegistrationForm({
      fullName,
      email,
      password,
      confirmPassword,
      acceptedTerms,
    });
    if (!validation.valid) {
      setError(validation.message || 'Revise os dados do cadastro.');
      return;
    }
    setSubmitting(true);
    if (!hasInvitationToken) {
      setError('Cadastro disponível somente por convite empresarial. Solicite um link ao Super Admin.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await signUpWithEmail({ fullName, email, password });
      setPassword('');
      setConfirmPassword('');
      setResendCooldown(EMAIL_VERIFICATION_COOLDOWN_SECONDS);
      if (!result.sessionActive && result.verificationEmailSent) {
        setNotice(
          'Conta criada! Enviamos um link de confirmação para o seu e-mail. Confirme sua conta e faça login para continuar.',
        );
        setSubView('login');
      } else if (!result.verificationEmailSent && result.user && !result.user.emailVerified) {
        setNotice(
          'Conta criada. Não foi possível confirmar o envio automático agora — use "Reenviar e-mail" na próxima tela.',
        );
      }
    } catch (err) {
      setError(mapSupabaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!isValidEmailFormat(email)) {
      setError('Informe um endereço de e-mail válido.');
      return;
    }
    setSubmitting(true);
    try {
      await sendPasswordReset(email);
      setNotice(PASSWORD_RESET_CONFIRMATION_MESSAGE);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      // Avoid enumerating whether an account exists for the entered email
      if (code === 'user_not_found') {
        setNotice(PASSWORD_RESET_CONFIRMATION_MESSAGE);
      } else {
        setError(mapSupabaseAuthError(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!passwordEval.isValid) {
      setError(
        'A nova senha deve ter ao menos 8 caracteres, incluindo letra maiúscula, letra minúscula e número.',
      );
      return;
    }
    if (password !== confirmPassword) {
      setError('A confirmação da senha não coincide com a nova senha.');
      return;
    }
    setSubmitting(true);
    try {
      await updateUserPassword(password);
      setPassword('');
      setConfirmPassword('');
      setNotice('Senha redefinida com sucesso! Você já pode continuar na plataforma.');
      if (onPasswordResetComplete) {
        onPasswordResetComplete();
      } else {
        setSubView('login');
      }
    } catch (err) {
      setError(mapSupabaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckVerification = async () => {
    setError(null);
    setNotice(null);
    setCheckingVerification(true);
    try {
      const updated = await refreshCurrentUser();
      if (updated?.emailVerified) {
        onVerified?.(updated);
      } else {
        setError(
          'Seu e-mail ainda consta como não verificado. Clique no link enviado para sua caixa de entrada e tente novamente.',
        );
      }
    } catch (err) {
      setError(mapSupabaseAuthError(err));
    } finally {
      setCheckingVerification(false);
    }
  };

  const handleResendVerification = async () => {
    if (resendCooldown > 0) return;
    setError(null);
    setNotice(null);
    setResendingEmail(true);
    try {
      await resendVerificationEmail(pendingUser);
      setResendCooldown(EMAIL_VERIFICATION_COOLDOWN_SECONDS);
      setNotice('Novo e-mail de verificação enviado. Confira também sua caixa de spam ou lixo eletrônico.');
    } catch (err) {
      setError(mapSupabaseAuthError(err));
    } finally {
      setResendingEmail(false);
    }
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (orgName.trim().length < 2) {
      setError('Informe o nome da empresa ou escritório técnico.');
      return;
    }
    setError(null);
    setCreatingOrg(true);
    try {
      const org = platformInvitationToken
        ? await acceptPlatformInvitation({
            token: platformInvitationToken,
            name: orgName.trim(),
            cnpj: cnpj.trim() || undefined,
            city: city.trim() || undefined,
            state: stateCode.trim() || undefined,
          })
        : await createOrganization({
            name: orgName.trim(),
            cnpj: cnpj.trim() || undefined,
            city: city.trim() || undefined,
            state: stateCode.trim() || undefined,
          });
      onOrgReady(org);
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : 'Falha ao registrar organização. Verifique sua conexão e permissões.');
    } finally {
      setCreatingOrg(false);
    }
  };

  const isBusy = submitting || googleLoading;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] grid lg:grid-cols-12 items-stretch">
      {/* Left visual panel */}
      <div className="relative hidden lg:flex lg:col-span-7 bg-[#0B1120] overflow-hidden flex-col justify-between p-12 xl:p-14">
        <img
          src="/src/assets/images/hero_engineering_studio_1797737137403.jpg"
          alt="Escritório de engenharia de avaliações e vistorias técnicas"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#080D18]/95 via-[#0B1120]/70 to-[#0B1120]/55" />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div>
            <span className="font-display text-[22px] font-bold tracking-tight text-white block leading-none">
              Laudo Fácil
            </span>
            <span className="text-[12px] uppercase tracking-[0.14em] text-slate-300 mt-1 block">
              por BaseTécnica
            </span>
          </div>
          <span className="text-[14px] text-slate-200 font-medium">
            ABNT NBR 14653 · NBR 13752
          </span>
        </div>

        <div className="relative z-10 max-w-2xl">
          <h1 className="font-display text-[38px] xl:text-[44px] font-bold tracking-tight text-white leading-[1.14]">
            Avaliações imobiliárias, vistorias e perícias com rigor técnico.
          </h1>
          <p className="mt-5 text-[17px] text-slate-200 leading-relaxed max-w-xl">
            Ambiente profissional com modelos nativos, cálculo reproduzível, registro de campo offline e isolamento multiempresa por organização.
          </p>
          <div className="mt-10 grid grid-cols-3 gap-6 border-t border-white/20 pt-7">
            <div>
              <p className="text-[30px] font-bold tabular-nums text-white leading-none">6</p>
              <p className="text-[14px] text-slate-200 mt-2">Modelos nativos</p>
            </div>
            <div>
              <p className="text-[30px] font-bold tabular-nums text-white leading-none">4</p>
              <p className="text-[14px] text-slate-200 mt-2">Métodos NBR 14653</p>
            </div>
            <div>
              <p className="text-[30px] font-bold text-white leading-none">LGPD</p>
              <p className="text-[14px] text-slate-200 mt-2">Dados isolados</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right auth/verification/onboarding panel */}
      <div className="lg:col-span-5 flex flex-col justify-between p-6 sm:p-10 lg:p-12 xl:p-14 bg-[var(--bg-surface)] border-l border-[var(--border-subtle)]">
        <div className="flex items-center justify-between gap-3">
          <div className="lg:hidden">
            <span className="font-display text-[20px] font-bold text-[var(--text-primary)] block leading-none">
              Laudo Fácil
            </span>
            <span className="text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
              BaseTécnica
            </span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {onNavigatePublic && (
              <button
                type="button"
                onClick={() => onNavigatePublic('/')}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Início
              </button>
            )}
            <ThemeSwitcher variant="compact" />
            <PWAInstallButton />
          </div>
        </div>

        <div className="my-auto py-8 max-w-md w-full mx-auto">
          {mode === 'verify_email' ? (
            <div className="space-y-5">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary-fg)]">
                <MailCheck className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-[26px] sm:text-[28px] font-bold text-[var(--text-primary)] tracking-tight">
                  Confirme seu e-mail
                </h2>
                <p className="mt-2.5 text-[15px] text-[var(--text-secondary)] leading-relaxed">
                  Enviamos um link de confirmação para{' '}
                  <strong className="font-semibold text-[var(--text-primary)]">
                    {pendingUser?.email || 'seu endereço de e-mail'}
                  </strong>
                  . Abra a mensagem, clique no link e volte aqui para continuar a configuração da sua organização.
                </p>
              </div>

              {error && <AlertBanner tone="error">{error}</AlertBanner>}
              {notice && <AlertBanner tone="success">{notice}</AlertBanner>}

              <div className="space-y-3 pt-1">
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  disabled={checkingVerification}
                  onClick={handleCheckVerification}
                  className="w-full"
                >
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  {checkingVerification ? 'Verificando status...' : 'Já confirmei meu e-mail'}
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  disabled={resendingEmail || resendCooldown > 0}
                  onClick={handleResendVerification}
                  className="w-full"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  {resendingEmail
                    ? 'Reenviando...'
                    : resendCooldown > 0
                      ? `Reenviar e-mail em ${resendCooldown}s`
                      : 'Reenviar e-mail de verificação'}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  onClick={() => void logOutUser()}
                  className="w-full text-[var(--text-secondary)]"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Sair e usar outra conta
                </Button>
              </div>

              <p className="text-[13px] text-[var(--text-muted)] leading-relaxed">
                Não recebeu? Verifique a pasta de spam ou lixo eletrônico. A confirmação protege o acesso aos dados técnicos da sua organização.
              </p>
            </div>
          ) : mode === 'login' ? (
            <>
              {subView === 'login' && (
                <div>
                  <h2 className="font-display text-[26px] sm:text-[30px] font-bold text-[var(--text-primary)] tracking-tight">
                    Entrar na plataforma
                  </h2>
                  <p className="mt-2 text-[15px] text-[var(--text-secondary)] leading-relaxed">
                    Acesse sua organização, trabalhos técnicos, pesquisas de mercado e laudos versionados.
                  </p>

                  {error && (
                    <AlertBanner tone="error" className="mt-5">
                      {error}
                    </AlertBanner>
                  )}
                  {notice && (
                    <AlertBanner tone="success" className="mt-5">
                      {notice}
                    </AlertBanner>
                  )}

                  <form onSubmit={handleEmailLogin} className="mt-6 space-y-4" noValidate>
                    <Field label="E-mail" htmlFor="login-email" required>
                      <Input
                        id="login-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="seu.nome@escritorio.com.br"
                      />
                    </Field>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="login-password"
                          className="text-[14px] font-medium text-[var(--text-primary)]"
                        >
                          Senha <span className="text-[var(--status-error-fg)]">*</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => switchSubView('reset')}
                          className="text-[13px] font-medium text-[var(--accent-primary-fg)] hover:underline cursor-pointer"
                        >
                          Esqueci minha senha
                        </button>
                      </div>
                      <div className="relative">
                        <Input
                          id="login-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Digite sua senha"
                          className="pr-11"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    <Button
                      type="submit"
                      variant="primary"
                      size="lg"
                      disabled={isBusy}
                      className="w-full"
                    >
                      {submitting ? 'Entrando...' : 'Entrar'}
                    </Button>
                  </form>

                  <div className="my-5 flex items-center gap-3">
                    <span className="h-px flex-1 bg-[var(--border-subtle)]" />
                    <span className="text-[13px] text-[var(--text-muted)]">ou</span>
                    <span className="h-px flex-1 bg-[var(--border-subtle)]" />
                  </div>

                  <Button
                    type="button"
                    variant="secondary"
                    size="lg"
                    disabled={isBusy}
                    onClick={handleGoogleSignIn}
                    className="w-full"
                  >
                    <GoogleIcon />
                    {googleLoading ? 'Conectando ao Google...' : 'Continuar com Google'}
                  </Button>

                  {hasInvitationToken ? (
                    <p className="mt-6 text-center text-[14px] text-[var(--text-secondary)]">
                      Recebeu um convite empresarial?{' '}
                      <button
                        type="button"
                        onClick={() => switchSubView('register')}
                        className="font-semibold text-[var(--accent-primary-fg)] hover:underline cursor-pointer"
                      >
                        Criar conta pelo convite
                      </button>
                    </p>
                  ) : (
                    <p className="mt-6 text-center text-[13px] text-[var(--text-muted)]">
                      Novos acessos são liberados por convite empresarial.
                    </p>
                  )}
                </div>
              )}

              {subView === 'register' && (
                <div>
                  <h2 className="font-display text-[26px] sm:text-[28px] font-bold text-[var(--text-primary)] tracking-tight">
                    Criar sua conta
                  </h2>
                  <p className="mt-2 text-[15px] text-[var(--text-secondary)] leading-relaxed">
                    {hasInvitationToken
                      ? 'Confirme seu e-mail e conclua o acesso à empresa usando este convite.'
                      : 'O cadastro de novos administradores é feito por convite do Super Admin.'}
                  </p>

                  {!platformInvitationToken ? (
                    <AlertBanner tone="warning" className="mt-5">
                      Esta conta só pode ser criada a partir de um convite empresarial válido. Solicite ao Super Admin um link enviado para o e-mail que será usado no acesso.
                    </AlertBanner>
                  ) : (
                    <>
                  {error && (
                    <AlertBanner tone="error" className="mt-4">
                      {error}
                    </AlertBanner>
                  )}

                  <form onSubmit={handleEmailRegister} className="mt-5 space-y-3.5" noValidate>
                    <Field label="Nome completo" htmlFor="register-name" required>
                      <Input
                        id="register-name"
                        type="text"
                        autoComplete="name"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Ex.: Ana Paula Ferreira"
                      />
                    </Field>

                    <Field label="E-mail profissional" htmlFor="register-email" required>
                      <Input
                        id="register-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="ana@escritorio.com.br"
                      />
                    </Field>

                    <div>
                      <Field label="Senha" htmlFor="register-password" required>
                        <div className="relative">
                          <Input
                            id="register-password"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Crie uma senha forte"
                            className="pr-11"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            {showPassword ? (
                              <EyeOff className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Eye className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </Field>

                      {/* Password strength meter & live requirements */}
                      {password.length > 0 && (
                        <div className="mt-2.5 space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
                          <div className="flex items-center justify-between text-[12px]">
                            <span className="text-[var(--text-secondary)] font-medium">
                              Força da senha
                            </span>
                            <span className="font-semibold text-[var(--text-primary)]">
                              {passwordEval.label}
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                            {[1, 2, 3, 4].map((slot) => (
                              <span
                                key={slot}
                                className={`h-1.5 rounded-full transition-colors ${
                                  passwordEval.score >= slot
                                    ? STRENGTH_BAR_COLORS[passwordEval.level]
                                    : 'bg-[var(--border-strong)]'
                                }`}
                              />
                            ))}
                          </div>
                          <ul className="grid grid-cols-2 gap-x-2 gap-y-1 text-[12px]">
                            {[
                              { ok: passwordEval.requirements.minLength, text: '8+ caracteres' },
                              { ok: passwordEval.requirements.hasUppercase, text: 'Letra maiúscula' },
                              { ok: passwordEval.requirements.hasLowercase, text: 'Letra minúscula' },
                              { ok: passwordEval.requirements.hasNumber, text: 'Número' },
                            ].map((req) => (
                              <li
                                key={req.text}
                                className={`flex items-center gap-1.5 ${
                                  req.ok
                                    ? 'text-[var(--status-success-fg)]'
                                    : 'text-[var(--text-muted)]'
                                }`}
                              >
                                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>{req.text}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    <Field label="Confirmar senha" htmlFor="register-confirm" required>
                      <div className="relative">
                        <Input
                          id="register-confirm"
                          type={showConfirmPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          required
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Repita a senha"
                          className="pr-11"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword((prev) => !prev)}
                          aria-label={showConfirmPassword ? 'Ocultar confirmação' : 'Mostrar confirmação'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          {showConfirmPassword ? (
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </Field>

                    <label className="flex items-start gap-2.5 pt-1 text-[13px] text-[var(--text-secondary)] leading-snug cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acceptedTerms}
                        onChange={(e) => setAcceptedTerms(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent-primary)]"
                      />
                      <span>
                        Li e aceito os{' '}
                        <button
                          type="button"
                          onClick={() => setShowTermsModal(true)}
                          className="font-semibold text-[var(--accent-primary-fg)] hover:underline cursor-pointer"
                        >
                          Termos de Uso e a Política de Privacidade
                        </button>
                        .
                      </span>
                    </label>

                    <Button
                      type="submit"
                      variant="primary"
                      size="lg"
                      disabled={isBusy}
                      className="w-full"
                    >
                      {submitting ? 'Criando conta...' : 'Criar minha conta'}
                    </Button>
                  </form>

                  <div className="my-4 flex items-center gap-3">
                    <span className="h-px flex-1 bg-[var(--border-subtle)]" />
                    <span className="text-[13px] text-[var(--text-muted)]">ou</span>
                    <span className="h-px flex-1 bg-[var(--border-subtle)]" />
                  </div>

                  <Button
                    type="button"
                    variant="secondary"
                    size="lg"
                    disabled={isBusy}
                    onClick={handleGoogleSignIn}
                    className="w-full"
                  >
                    <GoogleIcon />
                    {googleLoading ? 'Conectando ao Google...' : 'Continuar com Google'}
                  </Button>

                  <p className="mt-5 text-center text-[14px] text-[var(--text-secondary)]">
                    Já tem uma conta?{' '}
                    <button
                      type="button"
                      onClick={() => switchSubView('login')}
                      className="font-semibold text-[var(--accent-primary-fg)] hover:underline cursor-pointer"
                    >
                      Voltar para o login
                    </button>
                  </p>
                    </>
                  )}
                </div>
              )}

              {subView === 'reset' && (
                <div>
                  <button
                    type="button"
                    onClick={() => switchSubView('login')}
                    className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] mb-5 cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    Voltar para o login
                  </button>

                  <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary-fg)] mb-4">
                    <KeyRound className="h-5 w-5" aria-hidden="true" />
                  </div>

                  <h2 className="font-display text-[26px] font-bold text-[var(--text-primary)] tracking-tight">
                    Recuperar senha
                  </h2>
                  <p className="mt-2 text-[15px] text-[var(--text-secondary)] leading-relaxed">
                    Informe o e-mail da sua conta para receber um link seguro de redefinição de senha.
                  </p>

                  {error && (
                    <AlertBanner tone="error" className="mt-5">
                      {error}
                    </AlertBanner>
                  )}
                  {notice && (
                    <AlertBanner tone="success" className="mt-5">
                      {notice}
                    </AlertBanner>
                  )}

                  <form onSubmit={handlePasswordReset} className="mt-6 space-y-4" noValidate>
                    <Field label="E-mail cadastrado" htmlFor="reset-email" required>
                      <Input
                        id="reset-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="seu.nome@escritorio.com.br"
                      />
                    </Field>

                    <Button
                      type="submit"
                      variant="primary"
                      size="lg"
                      disabled={submitting}
                      className="w-full"
                    >
                      {submitting ? 'Enviando...' : 'Enviar link de recuperação'}
                    </Button>
                  </form>
                </div>
              )}

              {subView === 'reset_confirm' && (
                <div>
                  <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary-fg)] mb-4">
                    <KeyRound className="h-5 w-5" aria-hidden="true" />
                  </div>

                  <h2 className="font-display text-[26px] font-bold text-[var(--text-primary)] tracking-tight">
                    Definir nova senha
                  </h2>
                  <p className="mt-2 text-[15px] text-[var(--text-secondary)] leading-relaxed">
                    Escolha uma senha forte com ao menos 8 caracteres, maiúscula, minúscula e número.
                  </p>

                  {error && (
                    <AlertBanner tone="error" className="mt-5">
                      {error}
                    </AlertBanner>
                  )}
                  {notice && (
                    <AlertBanner tone="success" className="mt-5">
                      {notice}
                    </AlertBanner>
                  )}

                  <form onSubmit={handleConfirmPasswordReset} className="mt-6 space-y-4" noValidate>
                    <Field label="Nova senha" htmlFor="reset-new-password" required>
                      <div className="relative">
                        <Input
                          id="reset-new-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Crie uma nova senha forte"
                          className="pr-11"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </Field>

                    <Field label="Confirmar nova senha" htmlFor="reset-confirm-password" required>
                      <Input
                        id="reset-confirm-password"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repita a nova senha"
                      />
                    </Field>

                    <Button
                      type="submit"
                      variant="primary"
                      size="lg"
                      disabled={submitting}
                      className="w-full"
                    >
                      {submitting ? 'Atualizando senha...' : 'Salvar nova senha'}
                    </Button>
                  </form>
                </div>
              )}

              <p className="mt-6 flex items-start gap-2 text-[13px] text-[var(--text-muted)] leading-relaxed">
                <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Isolamento rigoroso por organização (multi-tenant), registro de auditoria imutável e proteção de dados conforme LGPD.
                </span>
              </p>
            </>
          ) : (
            <>
              <h2 className="font-display text-[28px] font-bold text-[var(--text-primary)] tracking-tight">
                Configure sua organização
              </h2>
              <p className="mt-2.5 text-[16px] text-[var(--text-secondary)] leading-relaxed">
                Crie um ambiente isolado para seu escritório ou atuação autônoma. Você será registrado como administrador inicial.
              </p>

              {availableOrgs.length > 0 && onSelectOrg && (
                <div className="mt-6 space-y-2.5 border-b border-[var(--border-subtle)] pb-6">
                  <p className="text-[15px] font-medium text-[var(--text-secondary)]">
                    Organizações disponíveis
                  </p>
                  {availableOrgs.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => onSelectOrg(o)}
                      className="w-full flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-4 py-3.5 text-left hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2.5 text-[15px] font-semibold text-[var(--text-primary)]">
                        <Building2 className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                        {o.name}
                      </span>
                      <span className="text-[14px] font-medium text-[var(--accent-primary-fg)]">
                        Acessar
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <form onSubmit={handleCreateOrg} className="mt-6 space-y-4">
                <Field label="Razão social ou nome do escritório" htmlFor="org-name" required>
                  <Input
                    id="org-name"
                    type="text"
                    required
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="Ex.: Engenharia & Avaliações Silva Ltda."
                  />
                </Field>
                <Field label="CNPJ (opcional para autônomo)" htmlFor="org-cnpj">
                  <Input
                    id="org-cnpj"
                    type="text"
                    value={cnpj}
                    onChange={(e) => setCnpj(e.target.value)}
                    placeholder="00.000.000/0001-00"
                    className="font-mono tabular-nums"
                  />
                </Field>
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <Field label="Município" htmlFor="org-city">
                      <Input
                        id="org-city"
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                      />
                    </Field>
                  </div>
                  <Field label="UF" htmlFor="org-uf">
                    <Input
                      id="org-uf"
                      type="text"
                      maxLength={2}
                      value={stateCode}
                      onChange={(e) => setStateCode(e.target.value.toUpperCase())}
                      className="font-mono uppercase"
                    />
                  </Field>
                </div>

                {error && <AlertBanner tone="error">{error}</AlertBanner>}

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  disabled={creatingOrg}
                  className="w-full"
                >
                  <Plus className="h-5 w-5" aria-hidden="true" />
                  {creatingOrg ? 'Criando organização...' : 'Criar organização e entrar'}
                </Button>
              </form>
            </>
          )}
        </div>

        <p className="text-[13px] text-[var(--text-muted)]">
          Laudo Fácil · Plataforma BaseTécnica de engenharia diagnóstica e avaliações
        </p>
      </div>

      {/* Terms & Privacy inline modal */}
      {showTermsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="terms-modal-title"
        >
          <div className="max-w-lg w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h3
                id="terms-modal-title"
                className="font-display text-[20px] font-bold text-[var(--text-primary)]"
              >
                Termos de Uso e Privacidade
              </h3>
              <button
                type="button"
                onClick={() => setShowTermsModal(false)}
                aria-label="Fechar"
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-3 text-[14px] text-[var(--text-secondary)] leading-relaxed max-h-[60vh] overflow-y-auto pr-1">
              <p>
                <strong>Uso profissional:</strong> o Laudo Fácil destina-se à gestão técnica de avaliações imobiliárias, vistorias, perícias e documentos relacionados. A responsabilidade técnica pelos laudos emitidos permanece com o profissional habilitado (CREA/CAU).
              </p>
              <p>
                <strong>Segurança da conta:</strong> suas credenciais são gerenciadas exclusivamente pelo serviço de autenticação (Supabase Auth). Nenhuma senha é armazenada no banco de dados de aplicação.
              </p>
              <p>
                <strong>Privacidade e LGPD:</strong> os dados cadastrais, clientes, imóveis, evidências e laudos ficam isolados por organização. Apenas membros autorizados da sua organização têm acesso aos registros internos.
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <Button variant="secondary" onClick={() => setShowTermsModal(false)}>
                Fechar
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  setAcceptedTerms(true);
                  setShowTermsModal(false);
                }}
              >
                Li e aceito
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
