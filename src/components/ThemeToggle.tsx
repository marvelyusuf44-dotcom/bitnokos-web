import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../lib/theme';

interface ThemeToggleProps {
  variant?: 'icon' | 'segmented';
  lang?: 'id' | 'en';
  className?: string;
}

export function ThemeToggle({ variant = 'icon', lang = 'id', className = '' }: ThemeToggleProps) {
  const { theme, setTheme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  if (variant === 'segmented') {
    return (
      <div
        role="group"
        aria-label={lang === 'en' ? 'Display theme' : 'Tema tampilan'}
        className={`inline-flex items-center gap-0.5 rounded-lg border border-[#E2E6EE] bg-[#F4F6F9] p-0.5 dark:border-[#232A38] dark:bg-[#0D1017] ${className}`}
      >
        <button
          type="button"
          onClick={() => setTheme('light')}
          aria-pressed={!isDark}
          className={`btn-press inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
            !isDark
              ? 'bg-[#FFFFFF] text-[#0C0F14] shadow-xs dark:bg-[#1A202C] dark:text-white'
              : 'text-[#525B6B] hover:text-[#0C0F14] dark:text-[#8F99AC] dark:hover:text-white'
          }`}
        >
          <Sun className="h-3.5 w-3.5 text-[#F7931A]" />
          <span>{lang === 'en' ? 'Light' : 'Terang'}</span>
        </button>
        <button
          type="button"
          onClick={() => setTheme('dark')}
          aria-pressed={isDark}
          className={`btn-press inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
            isDark
              ? 'bg-[#171C26] text-white shadow-xs ring-1 ring-[#F7931A]/35'
              : 'text-[#525B6B] hover:text-[#0C0F14] dark:text-[#8F99AC] dark:hover:text-white'
          }`}
        >
          <Moon className="h-3.5 w-3.5 text-[#F7931A]" />
          <span>{lang === 'en' ? 'Dark' : 'Gelap'}</span>
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={
        isDark
          ? lang === 'en'
            ? 'Switch to light mode'
            : 'Beralih ke mode terang'
          : lang === 'en'
            ? 'Switch to dark mode'
            : 'Beralih ke mode gelap'
      }
      title={
        isDark
          ? lang === 'en'
            ? 'Light mode'
            : 'Mode terang'
          : lang === 'en'
            ? 'Dark mode'
            : 'Mode gelap'
      }
      className={`btn-press inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E2E6EE] bg-[#FFFFFF] text-[#525B6B] hover:border-[#F7931A]/60 hover:text-[#0C0F14] dark:border-[#232A38] dark:bg-[#11151E] dark:text-[#CBD2DF] dark:hover:border-[#F7931A]/60 dark:hover:text-[#F7931A] cursor-pointer ${className}`}
    >
      {isDark ? <Sun className="h-4 w-4 text-[#F7931A]" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}
