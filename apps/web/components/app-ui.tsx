/**
 * إطار الصفحات بشكل التطبيق نفسه (apps/mobile/src/components/layout.tsx و ui.tsx):
 * رأس التبويب (عنوان كبير)، شريط الشاشة الفرعية (رجوع + عنوان)، الهيرو الأخضر بخطوط الملعب، والقسم بعنوانه ورابطه.
 */
import { Icon } from './icons';
import { BackButton } from './back-button';

/** رأس تبويب: عنوان كبير وسطر تحته (TabHeader في التطبيق) */
export function TabHeader({ title, subtitle, children }: { title: string; subtitle?: string | null; children?: React.ReactNode }) {
  return (
    <header className="wrap tab-head">
      <div className="tab-head-txt">
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children && <div className="tab-head-act">{children}</div>}
    </header>
  );
}

/** خطوط الملعب الخفيفة خلف الأخضر (PitchLines في التطبيق): دائرة الوسط 46px، خط المنتصف، ومنطقتا الجزاء على الحافتين — بلا تمدد على الشاشات العريضة */
export function AppPitch() {
  return (
    <svg className="app-pitch" aria-hidden="true">
      <circle cx="50%" cy="50%" r="46" />
      <line x1="50%" y1="0" x2="50%" y2="100%" />
      <rect x="-2" y="26%" width="40" height="48%" />
      <svg x="100%" overflow="visible"><rect x="-38" y="26%" width="40" height="48%" /></svg>
    </svg>
  );
}

/** شاشة فرعية: شريط أخضر بزر الرجوع والعنوان ثم الهيرو (TopBar hero + HeroBlock) */
export function SubHero({ title, back, children, center }: { title: string; back: string; children?: React.ReactNode; center?: boolean }) {
  return (
    <section className="sub-hero">
      <div className="wrap sub-bar">
        <BackButton fallback={back} />
        <span className="sub-title">{title}</span>
      </div>
      {children && (
        <div className="hero-block">
          <AppPitch />
          <div className={`wrap hero-block-in${center ? ' center' : ''}`}>{children}</div>
        </div>
      )}
    </section>
  );
}

/** شاشة فرعية بلا هيرو: شريط أبيض بالرجوع والعنوان (TopBar) */
export function SubBar({ title, back }: { title: string; back: string }) {
  return (
    <div className="sub-bar-plain">
      <div className="wrap sub-bar">
        <BackButton fallback={back} />
        <span className="sub-title">{title}</span>
      </div>
    </div>
  );
}

/** قسم بعنوان ورابط «عرض الكل» (Section في التطبيق) */
export function Section({ title, action, href, children, id, flush }: {
  title?: string; action?: string; href?: string; children: React.ReactNode; id?: string; flush?: boolean;
}) {
  return (
    <section className={`app-sec${flush ? ' flush' : ''}`} id={id}>
      {title && (
        <div className="app-sec-head wrap">
          <h2>{title}</h2>
          {action && href && <a href={href}>{action}</a>}
        </div>
      )}
      <div className={flush ? 'app-sec-body' : 'wrap app-sec-body'}>{children}</div>
    </section>
  );
}

/** بطاقة فارغة بأيقونة (Empty في التطبيق) */
export function Empty({ icon, children }: { icon?: Parameters<typeof Icon>[0]['name']; children: React.ReactNode }) {
  return (
    <div className="card empty-card app-empty">
      {icon && <Icon name={icon} size={28} />}
      <span>{children}</span>
    </div>
  );
}

/** صف قائمة: أيقونة ونص وسهم (ListRow في التطبيق) */
export function ListRow({ title, subtitle, icon, href, danger, onClick, external }: {
  title: string; subtitle?: string | null; icon?: Parameters<typeof Icon>[0]['name']; href?: string; danger?: boolean; onClick?: () => void; external?: boolean;
}) {
  const body = (
    <>
      {icon && <Icon name={icon} size={22} className="lr-ic" />}
      <span className="lr-txt"><b>{title}</b>{subtitle && <small>{subtitle}</small>}</span>
      {(href || onClick) && <Icon name="next" size={18} className="lr-go" />}
    </>
  );
  const cls = `list-row${danger ? ' danger' : ''}`;
  if (href) return <a className={cls} href={href} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{body}</a>;
  if (onClick) return <button type="button" className={cls} onClick={onClick}>{body}</button>;
  return <div className={cls}>{body}</div>;
}
