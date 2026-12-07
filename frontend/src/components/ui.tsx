import clsx from 'clsx';

export function Panel({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={clsx(
        'min-w-0 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_rgba(15,23,42,0.04)] sm:p-6',
        className,
      )}
    >
      {children}
    </section>
  );
}

export function Button({
  children,
  variant = 'primary',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'danger' | 'ghost';
}) {
  return (
    <button
      {...props}
      className={clsx(
        'inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-50',
        variant === 'primary' &&
          'border border-sabero-navy bg-sabero-navy text-white shadow-sm hover:bg-[#12294d]',
        variant === 'danger' &&
          'border border-sabero-crimson bg-sabero-crimson text-white shadow-sm hover:bg-red-700',
        variant === 'ghost' &&
          'border border-slate-200 bg-white text-sabero-navy hover:border-sabero-navy',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function StatusPill({ active, label }: { active: boolean; label?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center rounded-full border px-3 py-1 text-xs font-black uppercase tracking-[0.12em]',
        active
          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
          : 'border-slate-200 bg-slate-50 text-slate-500',
      )}
    >
      {label || (active ? 'Conectado' : 'Pendiente')}
    </span>
  );
}
