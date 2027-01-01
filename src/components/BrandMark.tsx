import { BITNOKOS_LOGO } from '../lib/api';

interface BrandMarkProps {
  showWordmark?: boolean;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'dark' | 'light' | 'auto';
}

export function BrandMark({
  showWordmark = true,
  size = 'md',
  tone = 'auto',
}: BrandMarkProps) {
  const iconClass =
    size === 'sm' ? 'h-8 w-8 rounded-lg' : size === 'lg' ? 'h-11 w-11 rounded-xl' : 'h-9 w-9 rounded-xl';
  const textClass =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';
  const wordmarkColor =
    tone === 'light'
      ? 'text-white'
      : tone === 'dark'
        ? 'text-[#0C0F14]'
        : 'text-[#0C0F14] dark:text-[#F5F7FA]';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <img
        src={BITNOKOS_LOGO}
        alt="BitNokos"
        className={`${iconClass} object-cover shrink-0 ring-1 ring-black/5 dark:ring-white/10`}
        referrerPolicy="no-referrer"
      />
      {showWordmark && (
        <span className={`${textClass} font-bold tracking-tight font-[var(--font-display)] ${wordmarkColor}`}>
          BitNokos
        </span>
      )}
    </span>
  );
}
