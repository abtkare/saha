import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { TOURNAMENT_KIND_LABELS, TOURNAMENT_STATUS_LABELS, type TournamentKind, type TournamentStatus } from '@saha/shared';
import { apiGet, type MatchItem } from '@/lib/api';
import { Crest, MatchCard } from '@/components/cards';
import { Empty, ListRow, Section, SubHero } from '@/components/app-ui';
import { Icon } from '@/components/icons';

export const dynamic = 'force-dynamic';

interface TeamDetail {
  id: number; nameAr: string; logoUrl: string | null; ownerName: string | null; ownerPhotoUrl: string | null; city: string | null; fbPageUrl: string | null; verified: boolean;
  community: { id: number; kind: string; nameAr: string } | null;
  players: { id: number; name: string; shirtNo: number | null }[];
  tournaments: { id: number; nameAr: string; slug: string; status: TournamentStatus; kind: TournamentKind; groupLabel: string | null }[];
  matches: (MatchItem & { tournament: { id: number; nameAr: string; slug: string } })[];
}

type Props = { params: Promise<{ id: string }> };
const load = (id: string) => (/^\d+$/.test(id) ? apiGet<TeamDetail>(`/teams/${id}`) : Promise.resolve(null));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await load((await params).id);
  return { title: t?.nameAr ?? 'الفريق' };
}

/** صفحة الفريق — نفس شاشة الفريق في التطبيق: الهيرو بالشعار وصاحب الفريق، اللاعبون، البطولات، المباريات */
export default async function TeamPage({ params }: Props) {
  const t = await load((await params).id);
  if (!t) notFound();
  const ref = { id: t.id, nameAr: t.nameAr, logoUrl: t.logoUrl };
  return (
    <>
      <SubHero title={t.nameAr} back="/tournaments">
        <div className="team-hero">
          <Crest team={ref} size="xl" />
          <div className="team-hero-txt">
            <h1>{t.nameAr}</h1>
            {(t.ownerName || t.ownerPhotoUrl) && (
              <p className="team-owner">
                {t.ownerPhotoUrl ? <img src={t.ownerPhotoUrl} alt="" className="owner-photo" /> : <span className="owner-photo ph"><Icon name="user" size={16} /></span>}
                <span>{t.ownerName ?? 'صاحب الفريق'}</span>
              </p>
            )}
            <div className="chip-row">
              {t.verified && <span className="chip gold">موثّق</span>}
              {t.city && <span className="chip glass">{t.city}</span>}
              {t.community && <span className="chip glass">{t.community.nameAr}</span>}
            </div>
          </div>
        </div>
        {t.fbPageUrl && <a href={t.fbPageUrl} className="btn btn-light small" target="_blank" rel="noopener noreferrer"><Icon name="link" size={18} />صفحة الفريق على فيسبوك</a>}
      </SubHero>

      <Section title="اللاعبون">
        {t.players.length === 0 ? <Empty icon="team">لا لاعبين بعد.</Empty> : (
          <div className="card list-card">
            {t.players.map((p) => (
              <div key={p.id} className="list-row"><span className="p-num">{p.shirtNo ?? '—'}</span><span className="lr-txt"><b>{p.name}</b></span></div>
            ))}
          </div>
        )}
        <p className="muted small">اللاعبون دون 18 سنة يظهرون بالاسم الأول فقط.</p>
      </Section>

      {t.tournaments.length > 0 && (
        <Section title="البطولات">
          <div className="card list-card">
            {t.tournaments.map((x) => (
              <ListRow key={x.id} href={`/tournaments/${x.slug}`} icon="trophy" title={x.nameAr}
                subtitle={[TOURNAMENT_KIND_LABELS[x.kind], TOURNAMENT_STATUS_LABELS[x.status], x.groupLabel ? `المجموعة ${x.groupLabel}` : null].filter(Boolean).join(' · ')} />
            ))}
          </div>
        </Section>
      )}

      <Section title="المباريات">
        {t.matches.length === 0 ? <Empty icon="clock">لا مباريات بعد.</Empty> : t.matches.map((m) => <MatchCard key={m.id} m={m} withDay showTournament />)}
      </Section>
    </>
  );
}
