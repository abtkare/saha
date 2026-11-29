'use client';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from './icons';

/** التبويبات الخمسة نفسها في التطبيق: الرئيسية، البطولات، فريقي، الأخبار، حسابي */
export const TAB_ITEMS: { href: string; label: string; icon: IconName; match: (p: string) => boolean }[] = [
  { href: '/', label: 'الرئيسية', icon: 'home', match: (p) => p === '/' || p.startsWith('/draw') },
  { href: '/tournaments', label: 'البطولات', icon: 'trophy', match: (p) => p.startsWith('/tournaments') || p.startsWith('/matches') || p.startsWith('/teams') },
  { href: '/my', label: 'فريقي', icon: 'team', match: (p) => p.startsWith('/my') },
  { href: '/news', label: 'الأخبار', icon: 'news', match: (p) => p.startsWith('/news') },
  { href: '/account', label: 'حسابي', icon: 'user', match: (p) => ['/account', '/prizes', '/sponsor', '/terms', '/privacy', '/contact', '/app'].some((x) => p.startsWith(x)) },
];

/** شريط التبويبات: أسفل الشاشة على الجوال (كالتطبيق)، وداخل الرأس على الحاسوب */
export function TabNav({ variant }: { variant: 'bottom' | 'top' }) {
  const path = usePathname() ?? '/';
  return (
    <nav className={variant === 'bottom' ? 'tabbar' : 'top-tabs'} aria-label="التبويبات">
      {TAB_ITEMS.map((t) => {
        const on = t.match(path);
        return (
          <a key={t.href} href={t.href} className={on ? 'on' : undefined} aria-current={on ? 'page' : undefined}>
            <Icon name={t.icon} size={variant === 'bottom' ? 24 : 20} />
            <span>{t.label}</span>
          </a>
        );
      })}
    </nav>
  );
}
