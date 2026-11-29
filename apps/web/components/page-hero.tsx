import { SubBar } from './app-ui';

/** رأس الصفحات الداخلية — كشاشة فرعية في التطبيق: شريط الرجوع والعنوان، ثم عنوان كبير ونص وشارات */
export function PageHero({ title, text, chips, crumbs, children, back }: {
  title: string; text?: string | null; chips?: (string | null | false | undefined)[]; crumbs?: { href: string; label: string }[]; children?: React.ReactNode; back?: string;
}) {
  const shown = (chips ?? []).filter(Boolean) as string[];
  const parent = back ?? crumbs?.[crumbs.length - 1]?.href ?? '/account';
  return (
    <>
      <SubBar title={title} back={parent} />
      <header className="wrap tab-head page-head">
        <div className="tab-head-txt">
          <h1>{title}</h1>
          {text && <p>{text}</p>}
          {shown.length > 0 && <div className="chip-row">{shown.map((c) => <span key={c} className="chip">{c}</span>)}</div>}
          {children}
        </div>
      </header>
    </>
  );
}

/** نص عادي (بلا HTML) مقسّم إلى فقرات — كما يحفظه الخادم */
export function Paragraphs({ text }: { text: string }) {
  return <>{text.split(/\n{2,}|\r\n\r\n/).map((p, i) => <p key={i}>{p.split('\n').map((l, j) => (j ? [<br key={j} />, l] : l))}</p>)}</>;
}
