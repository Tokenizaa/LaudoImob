import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Monitor,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import {
  forwardRef,
  type ButtonHTMLAttributes,
  type MouseEventHandler,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { useTheme, type ThemePreference } from '../../lib/theme';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-9 px-3 py-1.5 text-[14px]',
  md: 'min-h-10 px-4 py-2 text-[15px]',
  lg: 'min-h-11 px-5 py-2.5 text-[16px]',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', className = '', type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={`bt-btn bt-btn-${variant} ${SIZE_CLASSES[size]} ${className}`.trim()}
      {...props}
    />
  );
});

export function Card({
  children,
  className = '',
  subtle = false,
  onClick,
}: {
  children: ReactNode;
  className?: string;
  subtle?: boolean;
  onClick?: MouseEventHandler<HTMLDivElement>;
}) {
  return (
    <div onClick={onClick} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined} className={`${subtle ? 'bt-card-subtle' : 'bt-card'} ${className}`.trim()}>
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  meta,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <header className="bt-page-header lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0 max-w-3xl">
        <h1 className="font-display text-[30px] sm:text-[32px] font-bold leading-tight tracking-tight text-[var(--text-primary)]">
          {title}
        </h1>
        {description && (
          <p className="mt-2 text-[16px] leading-relaxed text-[var(--text-secondary)]">
            {description}
          </p>
        )}
        {meta && (
          <div className="mt-2 text-[14px] text-[var(--text-muted)]">{meta}</div>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>
      )}
    </header>
  );
}

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'error';

const STATUS_ICONS: Record<StatusTone, typeof Info> = {
  neutral: Info,
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: AlertCircle,
};

export function StatusBadge({
  tone = 'neutral',
  children,
  showIcon = true,
  className = '',
}: {
  tone?: StatusTone;
  children: ReactNode;
  showIcon?: boolean;
  className?: string;
}) {
  const Icon = STATUS_ICONS[tone];
  return (
    <span className={`bt-badge bt-badge-${tone} ${className}`.trim()}>
      {showIcon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      <span>{children}</span>
    </span>
  );
}

export function AlertBanner({
  tone = 'info',
  title,
  children,
  onClose,
  className = '',
}: {
  tone?: Exclude<StatusTone, 'neutral'>;
  title?: string;
  children: ReactNode;
  onClose?: () => void;
  className?: string;
}) {
  const Icon = STATUS_ICONS[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`bt-alert bt-alert-${tone} ${className}`.trim()}
    >
      <Icon className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="flex-1 min-w-0">
        {title && <p className="font-semibold mb-0.5">{title}</p>}
        <div>{children}</div>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar aviso"
          className="p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={htmlFor}
        className="block text-[15px] font-medium text-[var(--text-secondary)]"
      >
        {label}
        {required && <span className="ml-1 text-[var(--status-error-fg)]" aria-hidden="true">*</span>}
      </label>
      {children}
      {hint && !error && (
        <p className="text-[14px] text-[var(--text-muted)]">{hint}</p>
      )}
      {error && (
        <p role="alert" className="text-[14px] font-medium text-[var(--status-error-fg)]">
          {error}
        </p>
      )}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className = '', ...props }, ref) {
    return <input ref={ref} className={`bt-input ${className}`.trim()} {...props} />;
  },
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className = '', ...props }, ref) {
    return <select ref={ref} className={`bt-input ${className}`.trim()} {...props} />;
  },
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className = '', ...props }, ref) {
    return (
      <textarea
        ref={ref}
        className={`bt-input min-h-[6rem] ${className}`.trim()}
        {...props}
      />
    );
  },
);

export function EmptyState({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="bt-card p-8 sm:p-10 text-center flex flex-col items-center justify-center gap-3">
      {icon && (
        <div className="h-12 w-12 rounded-xl bg-[var(--bg-surface-subtle)] text-[var(--text-muted)] flex items-center justify-center">
          {icon}
        </div>
      )}
      <h3 className="text-[19px] font-semibold text-[var(--text-primary)]">{title}</h3>
      <p className="max-w-lg text-[15px] leading-relaxed text-[var(--text-secondary)]">
        {description}
      </p>
      {action && <div className="mt-2 flex flex-wrap justify-center gap-2.5">{action}</div>}
    </div>
  );
}

export function SkeletonBlock({ className = 'h-5 w-full' }: { className?: string }) {
  return <div aria-hidden="true" className={`bt-skeleton ${className}`.trim()} />;
}

export function ProgressBar({
  value,
  max = 100,
  label,
  tone = 'primary',
}: {
  value: number;
  max?: number;
  label?: string;
  tone?: 'primary' | 'success' | 'warning';
}) {
  const pct = Math.max(0, Math.min(100, max > 0 ? (value / max) * 100 : 0));
  const fill =
    tone === 'success'
      ? 'bg-[var(--status-success-fg)]'
      : tone === 'warning'
        ? 'bg-[var(--status-warning-fg)]'
        : 'bg-[var(--accent-primary)]';
  return (
    <div className="space-y-1.5">
      {label && (
        <div className="flex items-center justify-between text-[14px] text-[var(--text-secondary)]">
          <span>{label}</span>
          <span className="font-mono tabular-nums font-medium">{Math.round(pct)}%</span>
        </div>
      )}
      <div
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-subtle)] border border-[var(--border-subtle)]"
      >
        <div
          className={`h-full rounded-full transition-all duration-200 ${fill}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function ModalShell({
  title,
  description,
  onClose,
  children,
  footer,
  maxWidth = 'max-w-2xl',
}: {
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  maxWidth?: string;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--bg-overlay)] backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] flex flex-col rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-elevated)] overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[var(--border-subtle)]">
          <div>
            <h2 className="text-[20px] font-semibold text-[var(--text-primary)]">{title}</h2>
            {description && (
              <p className="mt-1 text-[15px] text-[var(--text-secondary)]">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="p-2 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2.5 px-6 py-4 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

const THEME_OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  icon: typeof Sun;
}> = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Escuro', icon: Moon },
  { value: 'system', label: 'Automático', icon: Monitor },
];

export function ThemeSwitcher({
  variant = 'segmented',
  className = '',
}: {
  variant?: 'segmented' | 'compact' | 'sidebar';
  className?: string;
}) {
  const { preference, resolvedTheme, setPreference, cycleTheme } = useTheme();
  const currentOption = THEME_OPTIONS.find((opt) => opt.value === preference) ?? THEME_OPTIONS[2];
  const CurrentIcon = currentOption.icon;

  if (variant === 'compact') {
    return (
      <button
        type="button"
        onClick={cycleTheme}
        title={`Tema atual: ${currentOption.label} (${resolvedTheme === 'dark' ? 'escuro' : 'claro'}). Clique para alternar.`}
        aria-label={`Alternar tema. Atual: ${currentOption.label}`}
        className={`inline-flex items-center justify-center gap-1.5 min-h-10 min-w-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[14px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer ${className}`.trim()}
      >
        <CurrentIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">{currentOption.label}</span>
      </button>
    );
  }

  if (variant === 'sidebar') {
    return (
      <button
        type="button"
        onClick={cycleTheme}
        title={`Tema: ${currentOption.label}. Clique para alternar entre Claro, Escuro e Automático.`}
        aria-label={`Alternar tema. Atual: ${currentOption.label}`}
        className={`inline-flex items-center justify-center gap-2 min-h-9 rounded-lg border border-[var(--border-sidebar)] bg-white/5 px-3 py-1.5 text-[14px] font-medium text-[var(--text-sidebar)] hover:bg-[var(--bg-sidebar-hover)] transition-colors cursor-pointer whitespace-nowrap ${className}`.trim()}
      >
        <CurrentIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{currentOption.label}</span>
      </button>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label="Selecionar tema da interface"
      className={`inline-flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-1 ${className}`.trim()}
    >
      {THEME_OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const active = preference === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setPreference(opt.value)}
            className={`inline-flex items-center gap-2 min-h-10 rounded-lg px-3.5 py-2 text-[15px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              active
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Tooltip({
  content,
  children,
}: {
  content: string;
  children: ReactNode;
}) {
  return (
    <span className="group relative inline-flex items-center">
      {children}
      <span
        role="tooltip"
        className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50 w-max max-w-xs rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-[13px] font-normal text-[var(--text-primary)] shadow-[var(--shadow-elevated)]"
      >
        {content}
      </span>
    </span>
  );
}
