import type { Metadata } from 'next';
import { TOURNAMENT_KINDS, TOURNAMENT_KIND_LABELS, type TournamentKind } from '@saha/shared';
import { apiGet, type TournamentSummary } from '@/lib/api';
import { TourCard } from '@/components/cards';
import { Empty, TabHeader } from '@/components/app-ui';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'البطولات' };

type Props = { searchParams: Promise<{ kind?: string }> };
const ORDER = ['running', 'registration', 'finished', 'cancelled'];

/** البطولات — نفس تبويب «البطولات» في التطبيق: عنوان كبير، اختيار النوع، وقائمة البطولات */
export default async function TournamentsPage({ searchParams }: Props) {
  const { kind: raw } = await searchParams;
  const kind = (TOURNAMENT_KINDS as readonly string[]).includes(raw ?? '') ? (raw as TournamentKind) : undefined;
  const list = await apiGet<TournamentSummary[]>(`/tournaments${kind ? `?kind=${kind}` : ''}`);
  const items = (list ?? []).filter((t) => t.status !== 'draft').sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));

  return (
    <>
      <TabHeader title="البطولات" subtitle="كل جمهور يستحق بطولته" />
      <div className="wrap">
        <nav className="picker" aria-label="نوع البطولة">
          <a href="/tournaments" aria-current={!kind ? 'page' : undefined}>الكل</a>
          {TOURNAMENT_KINDS.map((k) => <a key={k} href={`/tournaments?kind=${k}`} aria-current={kind === k ? 'page' : undefined}>{TOURNAMENT_KIND_LABELS[k]}</a>)}
        </nav>
      </div>
      <div className="wrap stack" style={{ paddingTop: 16 }}>
        {list === null ? <Empty icon="trophy">تعذّر تحميل البطولات الآن. حاول بعد قليل.</Empty>
          : items.length === 0 ? <Empty icon="trophy">لا بطولات من هذا النوع بعد.</Empty>
          : items.map((t) => <TourCard key={t.id} t={t} />)}
      </div>
    </>
  );
}
