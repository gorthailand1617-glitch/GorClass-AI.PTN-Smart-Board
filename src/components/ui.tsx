import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'coral' | 'sun' | 'mint' | 'ghost' | 'outline';
type ButtonSize = 'md' | 'lg' | 'student';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-ink text-paper hover:bg-ink/90 border border-ink',
  coral: 'bg-coral text-ink hover:bg-coral/90 border border-coral font-bold',
  sun: 'bg-sun text-ink hover:bg-sun/90 border border-sun font-bold',
  mint: 'bg-mint text-ink hover:bg-mint/90 border border-mint font-bold',
  ghost: 'bg-transparent text-ink hover:bg-line/50 border border-transparent',
  outline: 'bg-white/90 text-ink hover:bg-line/40 border border-line',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  md: 'min-h-[44px] px-3.5 py-2 text-sm rounded-xl',
  lg: 'min-h-[48px] px-4 py-2.5 text-base rounded-2xl',
  student: 'min-h-[56px] px-5 py-3 text-base rounded-2xl',
};

export interface AppButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

export function AppButton({
  variant = 'outline',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...rest
}: AppButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 font-semibold transition active:scale-[0.99] disabled:opacity-40 disabled:pointer-events-none ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface AppCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  tone?: 'paper' | 'white' | 'ink';
}

export function AppCard({ children, tone = 'white', className = '', ...rest }: AppCardProps) {
  const toneCls =
    tone === 'ink'
      ? 'bg-ink text-paper border-ink'
      : tone === 'paper'
        ? 'bg-paper text-ink border-line'
        : 'bg-white/95 text-ink border-line';
  return (
    <div className={`rounded-2xl border shadow-sm ${toneCls} ${className}`} {...rest}>
      {children}
    </div>
  );
}

export type StatusTone = 'mint' | 'sun' | 'coral' | 'neutral';

const STATUS_TONE_CLASSES: Record<StatusTone, string> = {
  mint: 'bg-mint-soft text-ink border-mint/60',
  sun: 'bg-sun-soft text-ink border-sun/70',
  coral: 'bg-coral-soft text-ink border-coral/60',
  neutral: 'bg-paper text-ink border-line',
};

export function StatusPill({
  tone = 'neutral',
  children,
  className = '',
}: {
  tone?: StatusTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${STATUS_TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function SectionLabel({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`text-[11px] font-bold tracking-wide text-muted ${className}`}>{children}</div>
  );
}
