import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline' | 'accent';
type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className,
  children,
  ...props
}) => {
  const variants: Record<ButtonVariant, string> = {
    primary:
      'brand-gradient text-white font-semibold hover:brightness-110 hover:-translate-y-[1px] active:translate-y-0 shadow-[0_8px_20px_-8px_rgba(79,70,229,0.55)] border border-transparent',
    accent:
      'bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-semibold hover:brightness-110 shadow-md border border-transparent',
    secondary:
      'bg-surface text-ink border border-line-strong hover:border-indigo-300 hover:bg-indigo-50/60 dark:hover:bg-panel shadow-sm font-medium',
    outline:
      'bg-transparent text-ink border border-line-strong hover:bg-panel font-medium',
    ghost: 'bg-transparent text-ink-muted hover:text-ink hover:bg-panel font-medium',
    danger:
      'bg-rose-500/10 text-conflict border border-rose-500/25 hover:bg-rose-500/20 font-medium',
  };
  const sizes: Record<ButtonSize, string> = {
    sm: 'h-8 px-3 text-xs rounded-xl gap-1.5',
    md: 'h-9 px-4 text-[13px] rounded-xl gap-2',
    lg: 'h-11 px-6 text-sm rounded-2xl gap-2',
  };
  return (
    <button
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-indigo-400/40 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none whitespace-nowrap',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {loading && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
      {children}
    </button>
  );
};

export const Badge: React.FC<{
  children: React.ReactNode;
  tone?: 'neutral' | 'signal' | 'verified' | 'caution' | 'conflict' | 'neural';
  className?: string;
}> = ({ children, tone = 'neutral', className }) => {
  const tones: Record<string, string> = {
    neutral: 'bg-panel text-ink-muted border-line',
    signal: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border-indigo-500/20',
    verified: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
    caution: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25',
    conflict: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25',
    neural: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/25',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-semibold border rounded-full whitespace-nowrap tracking-tight',
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
};

export const Surface: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className }) => (
  <div
    className={cn(
      'bg-surface/95 backdrop-blur-sm border border-line rounded-2xl shadow-[0_2px_12px_-4px_rgba(15,23,42,0.06)] transition-shadow duration-200',
      className
    )}
  >
    {children}
  </div>
);

export const Input: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = ({
  className,
  ...props
}) => (
  <input
    className={cn(
      'w-full h-10 px-3.5 rounded-xl bg-surface border border-line-strong text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all shadow-sm',
      className
    )}
    {...props}
  />
);

export const Textarea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = ({
  className,
  ...props
}) => (
  <textarea
    className={cn(
      'w-full p-3.5 rounded-xl bg-surface border border-line-strong text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all resize-y shadow-sm',
      className
    )}
    {...props}
  />
);

export const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({
  className,
  children,
  ...props
}) => (
  <select
    className={cn(
      'w-full h-10 px-3 rounded-xl bg-surface border border-line-strong text-sm text-ink focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all shadow-sm',
      className
    )}
    {...props}
  >
    {children}
  </select>
);

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}> = ({ icon, title, description, action, className }) => (
  <div
    className={cn(
      'flex flex-col items-center justify-center text-center py-14 px-6 rounded-2xl border border-dashed border-indigo-300/60 bg-gradient-to-br from-indigo-50/50 via-surface to-sky-50/50 dark:from-indigo-950/20 dark:via-surface dark:to-sky-950/20',
      className
    )}
  >
    <div className="w-12 h-12 rounded-2xl brand-gradient text-white flex items-center justify-center shadow-lg shadow-indigo-500/25 mb-4">
      {icon}
    </div>
    <h3 className="font-display font-bold text-ink text-base mb-1">{title}</h3>
    <p className="text-xs text-ink-muted max-w-md mb-5 leading-relaxed">{description}</p>
    {action}
  </div>
);

export const StatusBanner: React.FC<{
  tone?: 'info' | 'warning' | 'error' | 'success';
  title?: string;
  children: React.ReactNode;
  className?: string;
}> = ({ tone = 'info', title, children, className }) => {
  const styles: Record<string, string> = {
    info: 'bg-indigo-50/80 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800/50 text-ink',
    warning: 'bg-amber-50/90 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/50 text-ink',
    error: 'bg-rose-50/90 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/50 text-conflict',
    success: 'bg-emerald-50/90 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/50 text-ink',
  };
  return (
    <div className={cn('rounded-xl border px-4 py-3 text-xs leading-relaxed', styles[tone], className)}>
      {title && <div className="font-semibold mb-0.5 text-ink">{title}</div>}
      <div className={tone === 'error' ? 'text-conflict' : 'text-ink-muted'}>{children}</div>
    </div>
  );
};

export const PageLoader: React.FC<{ label?: string }> = ({ label = 'Loading workspace...' }) => (
  <div className="flex flex-col items-center justify-center py-24 text-ink-muted gap-3">
    <div className="w-10 h-10 rounded-2xl brand-gradient flex items-center justify-center shadow-lg shadow-indigo-500/25">
      <Loader2 className="w-5 h-5 animate-spin text-white" />
    </div>
    <span className="text-xs font-medium">{label}</span>
  </div>
);
