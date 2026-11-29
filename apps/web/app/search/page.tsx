import type { Metadata } from 'next';
import { TOURNAMENT_KIND_LABELS } from '@saha/shared';
import { apiGet, type TournamentSummary } from '@/lib/api';
import { TourCard } from '@/components/cards';
import { Empty, SubBar } from '@/components/app-ui';
import { Icon } from '@/components/icons';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'بحث' };

type Props = { searchParams: Promise<{ q?: string }> };

/** البحث في البطولات — نفس شاشة «بحث» في التطبيق (بالاسم والمدينة والنوع والمجموعة) */
export default async function SearchPage({ searchParams }: Props) {
  const q = ((await searchParams).q ?? '').trim().slice(0, 80);
  const list = q ? await apiGet<TournamentSummary[]>('/tournaments') : null;
  const found = (list ?? []).filter((t) => t.status !== 'draft' && [t.nameAr, t.city ?? '', TOURNAMENT_KIND_LABELS[t.kind], t.community?.nameAr ?? ''].some((x) => x.includes(q)));
  return (
    <>
      <SubBar title="بحث" back="/" />
      <form className="wrap field" action="/search" style={{ paddingTop: 16 }}>
        <label htmlFor="q">ابحث عن بطولة</label>
        <input id="q" name="q" type="search" defaultValue={q} autoFocus placeholder="اسم البطولة أو المدينة أو المجموعة" enterKeyHint="search" />
      </form>
      <div className="wrap stack" style={{ paddingTop: 16 }}>
        {!q ? <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 24, color: 'var(--color-muted)' }}><Icon name="search" size={40} /></div>
          : found.length === 0 ? <Empty icon="search">لا نتائج.</Empty>
          : found.map((t) => <TourCard key={t.id} t={t} />)}
      </div>
    </>
  );
}
