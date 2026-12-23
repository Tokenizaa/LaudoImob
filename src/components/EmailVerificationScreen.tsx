import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Mail, RefreshCw } from 'lucide-react';
import { mapSupabaseAuthError } from '../lib/authValidation';
import {
  refreshVerifiedUser,
  resendVerificationEmail,
  signUpWithEmail,
} from '../lib/supabase';
import { AlertBanner, Button, Field, Input, ThemeSwitcher } from './ui/DesignSystem';

interface EmailVerificationScreenProps {
  onVerified: () => void;
  onBackToLogin: () => void;
  email?: string;
  password?: string;
  displayName?: string;
}

export function EmailVerificationScreen({
  onVerified,
  onBackToLogin,
  email,
  password,
  displayName,
}: EmailVerificationScreenProps) {
  const [status, setStatus] = useState<'idle' | 'sending' | 'checking' | 'verified' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [isVerified, setIsVerified] = useState(false);

  const checkVerification = useCallback(async () => {
    setStatus('checking');
    setMessage(null);
    try {
      const user = await refreshVerifiedUser();
      if (user?.emailVerified) {
        setIsVerified(true);
        setStatus('verified');
        onVerified();
      } else {
        setStatus('idle');
        setMessage('E-mail ainda não verificado. Verifique sua caixa de entrada (incluindo spam).');
      }
    } catch {
      setStatus('error');
      setMessage('Não foi possível verificar o status. Tente novamente.');
    }
  }, [onVerified]);

  useEffect(() => {
    checkVerification();
  }, [checkVerification]);

  const handleResend = async () => {
    setStatus('sending');
    setMessage(null);
    const result = await resendVerificationEmail();
    if (result.status === 'already-verified') {
      setIsVerified(true);
      setStatus('verified');
      onVerified();
    } else if (result.status === 'sent') {
      setStatus('idle');
      setMessage('E-mail de verificação reenviado. Verifique sua caixa de entrada.');
    } else {
      setStatus('error');
      setMessage(result.message);
    }
  };

  if (isVerified || status === 'verified') {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[var(--bg-surface)] rounded-xl border border-[var(--border-subtle)] p-8 text-center">
          <div className="inline-flex items-center justify-center h-16 w-16 rounded-full bg-green-100 text-green-600 mb-6">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h2 className="font-display text-[24px] font-bold text-[var(--text-primary)] mb-2">
            E-mail confirmado
          </h2>
          <p className="text-[var(--text-secondary)] mb-8">
            Sua conta foi verificada com sucesso. Redirecionando para a configuração da sua organização...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-[var(--bg-surface)] rounded-xl border border-[var(--border-subtle)] p-8">
        <div className="flex items-center justify-between gap-3 mb-8">
          <span className="font-display text-[20px] font-bold text-[var(--text-primary)]">
            Verificar e-mail
          </span>
          <div className="ml-auto flex items-center gap-2">
            <ThemeSwitcher variant="compact" />
          </div>
        </div>

        <p className="text-[var(--text-secondary)] mb-6">
          Enviamos um e-mail de confirmação para{' '}
          <span className="font-medium text-[var(--text-primary)]">{email || 'seu e-mail'}</span>.
          Abra a mensagem e clique no link para confirmar sua conta antes de continuar.
        </p>

        {status === 'sending' && (
          <div className="mb-6 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 flex items-start gap-3">
            <RefreshCw className="h-4 w-4 animate-spin text-[var(--text-muted)] shrink-0 mt-0.5" />
            <span className="text-sm text-[var(--text-secondary)]">Reenviando e-mail de verificação...</span>
          </div>
        )}

        {status === 'checking' && (
          <div className="mb-6 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 flex items-start gap-3">
            <RefreshCw className="h-4 w-4 animate-spin text-[var(--text-muted)] shrink-0 mt-0.5" />
            <span className="text-sm text-[var(--text-secondary)]">Verificando status da conta...</span>
          </div>
        )}

        {status === 'error' && message && (
          <AlertBanner tone="error" className="mb-6">{message}</AlertBanner>
        )}

        {message && status !== 'sending' && status !== 'checking' && status !== 'error' && (
          <div className="mb-6 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 flex items-start gap-3">
            <Mail className="h-4 w-4 text-[var(--text-muted)] shrink-0 mt-0.5" />
            <span className="text-sm text-[var(--text-secondary)]">{message}</span>
          </div>
        )}

        <div className="space-y-3">
          <Button
            variant="ghost"
            onClick={handleResend}
            disabled={status === 'sending' || status === 'checking'}
            className="w-full"
          >
            {status === 'sending' ? 'Reenviando...' : status === 'checking' ? 'Verificando...' : 'Reenviar e-mail de verificação'}
          </Button>

          <Button variant="secondary" onClick={checkVerification} className="w-full">
            <RefreshCw className="h-4 w-4 mr-2" />
            Atualizar status
          </Button>

          <Button
            variant="ghost"
            onClick={onBackToLogin}
            className="w-full text-[var(--text-muted)]"
          >
            Voltar para o login
          </Button>
        </div>

        <p className="mt-8 text-[12px] text-[var(--text-muted)] text-center">
          Não recebeu o e-mail? Verifique a pasta de spam ou solicite um novo abaixo.
        </p>
      </div>
    </div>
  );
}

interface EmailRegistrationFormProps {
  onRegistered: (email: string) => void;
}

export function EmailRegistrationForm({ onRegistered }: EmailRegistrationFormProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [registering, setRegistering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim()) {
      setError('Informe o e-mail.');
      return;
    }
    if (!password || password.length < 6) {
      setError('A senha deve ter ao menos 6 caracteres.');
      return;
    }
    setRegistering(true);
    try {
      const result = await signUpWithEmail({
        email,
        password,
        fullName: displayName?.trim() || email.split('@')[0],
      });
      if (result.user?.email || result.verificationEmailSent) {
        onRegistered(result.user?.email || email);
      } else {
        setError('Não foi possível criar a conta. Tente novamente.');
      }
    } catch (err) {
      setError(mapSupabaseAuthError(err));
    } finally {
      setRegistering(false);
    }
  };

  return (
    <form onSubmit={handleRegister} className="space-y-4">
      <Field label="E-mail" htmlFor="reg-email" required>
        <Input
          id="reg-email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="seu@email.com"
        />
      </Field>
      <Field label="Senha" htmlFor="reg-password" required>
        <Input
          id="reg-password"
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
        />
      </Field>
      <Field label="Nome de exibição (opcional)" htmlFor="reg-display-name">
        <Input
          id="reg-display-name"
          type="text"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="Seu nome"
        />
      </Field>
      {error && <AlertBanner tone="error">{error}</AlertBanner>}
      <Button type="submit" variant="primary" disabled={registering} className="w-full" size="lg">
        {registering ? 'Criando conta...' : 'Criar conta'}
      </Button>
    </form>
  );
}
