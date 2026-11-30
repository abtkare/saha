import type { Metadata, Viewport } from 'next';
import { brand } from '@saha/ui';
import { BrandSymbols, Mark } from '@/components/mark';
import { Splash } from '@/components/splash';
import { THEME_SCRIPT } from '@/components/theme-toggle';
import { Icon } from '@/components/icons';
import { TabNav } from '@/components/tab-bar';
import './saha.css';
import './saha-pages.css';
import './saha-draw.css';
import './saha-app.css';
import './saha-reports.css';

export const metadata: Metadata = {
  title: { default: `${brand.name} — ${brand.tagline}`, template: `%s · ${brand.name}` },
  description: 'منصة بطولات كرة القدم للفرق الشعبية ومتابعي المؤثرين وأعضاء مجموعات فيسبوك.',
  icons: { icon: '/saha-app-icon.svg' },
  robots: process.env.NOINDEX === 'false' ? undefined : { index: false, follow: false },
};

// الافتراضي فاتح؛ الداكن يُفعَّل بزر في الرأس ويُحفظ (لا تحويل تلقائي مع وضع الآيفون)
export const viewport: Viewport = { themeColor: '#F6F3EC', viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cairo:wght@700;800&family=IBM+Plex+Sans+Arabic:wght@400;500;600&display=swap"
        />
      </head>
      <body suppressHydrationWarning>
        <BrandSymbols />
        <Splash />

        <header className="top">
          <div className="wrap top-in">
            <a href="/" className="brand" aria-label={`${brand.name} — الرئيسية`}>
              <Mark size={40} />
              <span>{brand.name}</span>
            </a>
            <TabNav variant="top" />
            <div className="top-act">
              <a href="/search" className="icon-btn" aria-label="بحث"><Icon name="search" size={20} /></a>
              <a href="/notifications" className="icon-btn" aria-label="الإشعارات"><Icon name="bell" size={20} /></a>
            </div>
          </div>
        </header>

        <main className="app-main">{children}</main>

        <TabNav variant="bottom" />
      </body>
    </html>
  );
}
