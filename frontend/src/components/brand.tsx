import Image from 'next/image';
import clsx from 'clsx';

export function Brand({
  dark = false,
  size = 'default',
  centered = false,
  prominentMark = false,
  logoOnly = false,
}: {
  dark?: boolean;
  size?: 'default' | 'large' | 'hero';
  centered?: boolean;
  prominentMark?: boolean;
  logoOnly?: boolean;
}) {
  return (
    <div
      className={clsx(
        'flex min-w-0 items-center gap-2 sm:gap-3',
        centered && 'justify-center',
        size === 'large' && 'gap-5',
      )}
    >
      <div
        className={clsx(
          'relative grid shrink-0 place-items-center overflow-hidden',
          logoOnly
            ? 'h-20 w-44 xl:h-24 xl:w-52'
            : !prominentMark && size !== 'hero' && 'border bg-white shadow-enterprise',
          !logoOnly && prominentMark && 'h-14 w-40',
          !logoOnly && !prominentMark && size === 'default' && 'h-12 w-12 rounded-2xl border-white/15',
          !logoOnly && size === 'large' && 'h-40 w-40 rounded-2xl border-white/10',
          !logoOnly && size === 'hero' && 'h-9 w-20 sm:h-10 sm:w-28',
        )}
      >
        <Image
          src="/logo.png"
          alt="SABERO Consulting"
          fill
          className={clsx(
            'object-contain',
            logoOnly && 'p-0',
            !logoOnly && !prominentMark && size === 'default' && 'p-1.5',
            !logoOnly && size === 'hero' && 'p-0',
            !logoOnly && !prominentMark && size === 'large' && 'p-1',
          )}
          priority
        />
      </div>
      {!logoOnly && (
        <div className={clsx(centered && 'text-center')}>
          <div className={dark ? 'text-white' : 'text-sabero-ink'}>
            <p
              className={clsx(
                'font-black tracking-[0.22em]',
                prominentMark ? 'text-xl tracking-[0.16em] xl:text-2xl' : size === 'default' && 'text-sm',
                size === 'large' && 'text-2xl',
                size === 'hero' && 'whitespace-nowrap text-sm tracking-[0.16em] sm:text-lg sm:tracking-[0.22em]',
              )}
            >
              SABERO AI
            </p>
            <p
              className={clsx(
                'font-semibold uppercase tracking-[0.16em] text-sabero-electric',
                prominentMark ? 'text-xs tracking-[0.18em] xl:text-sm' : size === 'default' && 'text-xs',
                size === 'large' && 'text-base',
                size === 'hero' && 'whitespace-nowrap text-[11px] tracking-[0.1em] sm:text-sm sm:tracking-[0.16em]',
              )}
            >
              Sales Engine
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
