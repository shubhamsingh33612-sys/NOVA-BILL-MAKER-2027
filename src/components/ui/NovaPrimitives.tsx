import React from 'react';
import { X, AlertCircle, CheckCircle2 } from 'lucide-react';
import type { InvoiceStatus } from '../../types/models';

export const NOVA_DEFAULT_LOGO = '/src/assets/images/nova_sample_logo_1798712892259.jpg';

export function BrandLogo({
  src,
  size = 'md',
}: {
  src?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const dim = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-12 h-12' : 'w-9 h-9';
  const [failed, setFailed] = React.useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${dim} rounded-lg bg-[#2563EB] text-white flex items-center justify-center shrink-0 select-none font-display font-bold text-sm tracking-tight`}
        aria-hidden="true"
      >
        N
      </div>
    );
  }

  return (
    <img
      src={src}
      alt="Business logo"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${dim} rounded-lg object-cover border border-[#E2E8F0] dark:border-slate-700 bg-white shrink-0`}
    />
  );
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';
  const sizes = {
    sm: 'px-3 py-1.5 text-xs min-h-[34px]',
    md: 'px-4 py-2 text-sm min-h-[40px]',
    lg: 'px-5 py-2.5 text-sm min-h-[44px]',
  };
  const variants = {
    primary: 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white',
    secondary:
      'bg-[#0B1B34] hover:bg-[#162D54] text-white dark:bg-slate-100 dark:text-[#0B1B34] dark:hover:bg-white',
    outline:
      'bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-700 text-[#0B1B34] dark:text-slate-100 hover:bg-[#F8FAFC] dark:hover:bg-slate-800',
    ghost:
      'bg-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-[#0B1B34] dark:hover:text-white',
    danger:
      'bg-red-600 hover:bg-red-700 text-white',
  };

  return (
    <button
      type={type}
      className={`${base} ${sizes[size]} ${variants[variant]} ${className}`}
      {...props}
    />
  );
}

interface FieldProps {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}

export function Field({ label, error, hint, required, children }: FieldProps) {
  return (
    <label className="block space-y-1.5">
      <span className="flex items-center gap-1 text-xs font-medium text-[#334155] dark:text-slate-300">
        {label}
        {required ? <span className="text-[#2563EB]">*</span> : null}
      </span>
      {children}
      {error ? (
        <span className="block text-xs text-red-600 dark:text-red-400">{error}</span>
      ) : hint ? (
        <span className="block text-xs text-slate-500 dark:text-slate-400">{hint}</span>
      ) : null}
    </label>
  );
}

export const inputClass =
  'w-full rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-[#0B1628] px-3 py-2 text-sm text-[#0B1B34] dark:text-slate-100 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 transition-colors min-h-[40px]';

export function StatusText({ status }: { status: InvoiceStatus }) {
  const styles: Record<InvoiceStatus, { color: string; label: string }> = {
    paid: { color: 'text-emerald-700 dark:text-emerald-400', label: 'Paid' },
    sent: { color: 'text-[#2563EB] dark:text-[#60A5FA]', label: 'Sent' },
    draft: { color: 'text-slate-600 dark:text-slate-400', label: 'Draft' },
    overdue: { color: 'text-red-700 dark:text-red-400', label: 'Overdue' },
    cancelled: { color: 'text-slate-400 dark:text-slate-500 line-through', label: 'Cancelled' },
  };
  const meta = styles[status] ?? styles.draft;
  return <span className={`text-xs font-semibold ${meta.color}`}>{meta.label}</span>;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="border border-dashed border-[#CBD5E1] dark:border-slate-700 rounded-xl p-10 text-center bg-white dark:bg-[#0F1E36]">
      <div className="w-11 h-11 rounded-lg bg-[#EFF6FF] dark:bg-blue-950/60 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center mx-auto mb-3">
        {icon}
      </div>
      <h3 className="font-display text-base font-semibold text-[#0B1B34] dark:text-white mb-1">
        {title}
      </h3>
      <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto mb-5">
        {description}
      </p>
      {action}
    </div>
  );
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-12 w-full rounded-lg bg-slate-100 dark:bg-slate-800/70 animate-pulse"
        />
      ))}
    </div>
  );
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  maxWidth = 'max-w-lg',
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1B34]/50 dark:bg-black/70 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nova-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] flex flex-col bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-700 rounded-xl overflow-hidden shadow-xl`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#E2E8F0] dark:border-slate-800 shrink-0">
          <div className="min-w-0">
            <h2
              id="nova-modal-title"
              className="font-display text-lg font-bold text-[#0B1B34] dark:text-white truncate"
            >
              {title}
            </h2>
            {subtitle ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-500 hover:text-[#0B1B34] hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function ToastBanner({
  toast,
  onDismiss,
}: {
  toast: { type: 'success' | 'error'; message: string } | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;
  const isErr = toast.type === 'error';
  return (
    <div
      className={`fixed bottom-20 lg:bottom-6 right-4 lg:right-6 z-50 max-w-sm flex items-start gap-3 px-4 py-3 rounded-lg border shadow-lg text-sm ${
        isErr
          ? 'bg-red-50 dark:bg-red-950 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
          : 'bg-[#0B1B34] dark:bg-slate-100 border-[#0B1B34] dark:border-slate-200 text-white dark:text-[#0B1B34]'
      }`}
      role="status"
    >
      {isErr ? (
        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
      ) : (
        <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-[#60A5FA] dark:text-[#2563EB]" />
      )}
      <span className="flex-1 leading-snug">{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss message"
        className="opacity-70 hover:opacity-100 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = true,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} title={title} maxWidth="max-w-md" onClose={onCancel}>
      <div className="space-y-5">
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {description}
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant={destructive ? 'danger' : 'primary'}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Working...' : confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
