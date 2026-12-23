export interface AuthUserVerificationShape {
  emailVerified?: boolean;
  email_confirmed_at?: string | null;
  providerData?: ReadonlyArray<{ providerId?: string | null }>;
  app_metadata?: { provider?: string; providers?: string[] };
  identities?: ReadonlyArray<{ provider?: string }>;
}

export type PasswordStrengthLevel = 'fraca' | 'razoavel' | 'boa' | 'forte';

export interface PasswordRequirements {
  minLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
}

export interface PasswordEvaluation {
  requirements: PasswordRequirements;
  isValid: boolean;
  score: number; // 0..4
  level: PasswordStrengthLevel;
  label: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const PASSWORD_RESET_CONFIRMATION_MESSAGE =
  'Se houver uma conta cadastrada para este e-mail, enviaremos as instruções para redefinir sua senha. Verifique também a caixa de spam.';

export const EMAIL_VERIFICATION_COOLDOWN_SECONDS = 45;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmailFormat(email: string): boolean {
  const normalized = normalizeEmail(email);
  return normalized.length > 0 && normalized.length <= 180 && EMAIL_PATTERN.test(normalized);
}

export function evaluatePassword(password: string): PasswordEvaluation {
  const requirements: PasswordRequirements = {
    minLength: password.length >= 8,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasNumber: /\d/.test(password),
    hasSpecial: /[^A-Za-z0-9]/.test(password),
  };

  const isValid =
    requirements.minLength &&
    requirements.hasUppercase &&
    requirements.hasLowercase &&
    requirements.hasNumber;

  let points = 0;
  if (requirements.minLength) points += 1;
  if (requirements.hasUppercase && requirements.hasLowercase) points += 1;
  if (requirements.hasNumber) points += 1;
  if (requirements.hasSpecial || password.length >= 12) points += 1;

  if (password.length === 0) {
    return { requirements, isValid: false, score: 0, level: 'fraca', label: 'Muito fraca' };
  }
  if (!requirements.minLength || points <= 1) {
    return { requirements, isValid, score: 1, level: 'fraca', label: 'Fraca' };
  }
  if (points === 2) {
    return { requirements, isValid, score: 2, level: 'razoavel', label: 'Razoável' };
  }
  if (points === 3) {
    return { requirements, isValid, score: 3, level: 'boa', label: 'Boa' };
  }
  return { requirements, isValid, score: 4, level: 'forte', label: 'Forte' };
}

export interface RegistrationValidationInput {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  acceptedTerms: boolean;
}

export interface ValidationResult {
  valid: boolean;
  message?: string;
}

export function validateLoginForm(email: string, password: string): ValidationResult {
  if (!isValidEmailFormat(email)) {
    return { valid: false, message: 'Informe um endereço de e-mail válido.' };
  }
  if (!password || password.length === 0) {
    return { valid: false, message: 'Informe sua senha para entrar.' };
  }
  return { valid: true };
}

export function validateRegistrationForm(input: RegistrationValidationInput): ValidationResult {
  const cleanName = input.fullName.trim();
  if (cleanName.length < 3) {
    return { valid: false, message: 'Informe seu nome completo (mínimo de 3 caracteres).' };
  }
  if (cleanName.length > 120) {
    return { valid: false, message: 'O nome completo deve ter no máximo 120 caracteres.' };
  }
  if (!isValidEmailFormat(input.email)) {
    return { valid: false, message: 'Informe um endereço de e-mail válido.' };
  }
  const passwordEval = evaluatePassword(input.password);
  if (!passwordEval.isValid) {
    return {
      valid: false,
      message:
        'A senha deve ter ao menos 8 caracteres, incluindo letra maiúscula, letra minúscula e número.',
    };
  }
  if (input.password !== input.confirmPassword) {
    return { valid: false, message: 'A confirmação de senha não coincide com a senha informada.' };
  }
  if (!input.acceptedTerms) {
    return {
      valid: false,
      message: 'É necessário aceitar os Termos de Uso e a Política de Privacidade para continuar.',
    };
  }
  return { valid: true };
}

/**
 * Returns true when the authenticated user signed in with email/password
 * and has not verified their email address yet.
 * Google accounts already carry verified emails from the identity provider.
 */
export function isEmailVerificationPending(
  user: AuthUserVerificationShape | null | undefined,
): boolean {
  if (!user) return false;
  if (user.emailVerified || Boolean(user.email_confirmed_at)) return false;

  const providerIds = new Set<string>();
  if (Array.isArray(user.providerData)) {
    for (const p of user.providerData) {
      if (p?.providerId) providerIds.add(p.providerId.toLowerCase());
    }
  }
  if (user.app_metadata?.provider) {
    providerIds.add(user.app_metadata.provider.toLowerCase());
  }
  if (Array.isArray(user.app_metadata?.providers)) {
    for (const p of user.app_metadata.providers) {
      if (p) providerIds.add(p.toLowerCase());
    }
  }
  if (Array.isArray(user.identities)) {
    for (const i of user.identities) {
      if (i?.provider) providerIds.add(i.provider.toLowerCase());
    }
  }

  const usesPassword = providerIds.has('password') || providerIds.has('email');
  const usesGoogle = providerIds.has('google.com') || providerIds.has('google');
  return usesPassword && !usesGoogle;
}

/**
 * Maps Supabase Auth error codes/messages to clear, safe Brazilian Portuguese messages.
 * Never exposes internal error codes, stack traces, tokens, or passwords.
 */
export function mapSupabaseAuthError(error: unknown): string {
  const candidate = error as { code?: unknown; message?: unknown; status?: unknown } | null | undefined;
  const code = typeof candidate?.code === 'string' ? candidate.code.toLowerCase() : '';
  const msg = typeof candidate?.message === 'string' ? candidate.message.toLowerCase() : '';

  if (code === 'invalid_credentials' || msg.includes('invalid login credentials')) {
    return 'E-mail ou senha incorretos. Confira os dados informados ou use a opção para redefinir sua senha.';
  }
  if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) {
    return 'Seu e-mail ainda não foi confirmado. Verifique sua caixa de entrada ou solicite o reenvio da confirmação.';
  }
  if (code === 'user_already_exists' || code === 'email_exists' || msg.includes('already registered')) {
    return 'Este e-mail já possui uma conta cadastrada. Tente entrar com sua senha ou usar o acesso com Google.';
  }
  if (code === 'weak_password' || msg.includes('password should be at least')) {
    return 'A senha escolhida é muito fraca. Utilize pelo menos 8 caracteres com letras maiúsculas, minúsculas e números.';
  }
  if (code === 'validation_failed' && msg.includes('email')) {
    return 'O endereço de e-mail informado não é válido.';
  }
  if (code === 'user_banned' || msg.includes('banned')) {
    return 'Esta conta está temporariamente desativada. Entre em contato com o administrador da organização.';
  }
  if (
    code === 'over_request_rate_limit' ||
    code === 'over_email_send_rate_limit' ||
    candidate?.status === 429 ||
    msg.includes('rate limit')
  ) {
    return 'Muitas tentativas seguidas. Aguarde alguns minutos antes de tentar novamente.';
  }
  if (code === 'provider_disabled' || msg.includes('provider is not enabled')) {
    return 'Este método de autenticação ainda não está habilitado no projeto Supabase.';
  }
  if (code === 'signup_disabled' || msg.includes('signups not allowed')) {
    return 'O cadastro de novas contas está temporariamente desabilitado.';
  }
  if (code === 'same_password' || msg.includes('different from the old password')) {
    return 'A nova senha deve ser diferente da senha atual.';
  }
  if (code === 'session_expired' || code === 'refresh_token_not_found' || msg.includes('jwt expired')) {
    return 'Por segurança, sua sessão expirou. Entre novamente para continuar.';
  }
  if (msg.includes('failed to fetch') || msg.includes('network') || msg.includes('load failed')) {
    return 'Não foi possível conectar ao servidor de autenticação. Verifique sua conexão com a internet.';
  }
  if (msg.includes('supabase não configurado') || msg.includes('not configured')) {
    return 'A integração com o Supabase ainda não está configurada neste ambiente.';
  }

  return 'Não foi possível concluir a autenticação no momento. Verifique sua conexão e tente novamente.';
}
