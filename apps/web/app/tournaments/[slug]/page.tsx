import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import {
  TOURNAMENT_KIND_LABELS, TOURNAMENT_STATUS_LABELS, TOURNAMENT_FORMAT_LABELS, AGE_CATEGORY_LABELS, STAGE_LABELS,
  type TournamentKind, type TournamentStatus, type TournamentFormat, type AgeCategory,
} from '@saha/shared';
import { apiGet, type Banner, type MatchItem, type Road, type Stars, type TeamRef, type TournamentPrizes } from '@/lib/api';
import { kickoffDay, shortDate } from '@/lib/format';
import { Crest, MatchCard } from '@/components/cards';
import { Bracket, Champion, RoadTables, StarsBlock } from '@/components/road';
import { Empty, Section, SubHero } from '@/components/app-ui';
import { Icon } from '@/components/icons';
import { PanelTabs } from '@/components/panel-tabs';
import { SponsorBubble } from '@/components/sponsor-banners';
import { PrizesBlock } from '@/components/prizes';

export const dynamic = 'force-dynamic';

interface TournamentDetail {
  id: number; nameAr: string; slug: string; kind: TournamentKind; status: TournamentStatus; city: string | null;
  format: TournamentFormat; ageCategory: AgeCategory; startsOn: string | null; endsOn: string | null;
  community: { nameAr: string } | null;
  entryFeeIqd?: number; feesNote?: string | null;
  registrations: { team: TeamRef & { verifiedAt: string | null } }[];
  matches: (MatchItem & { stage?: string | null })[];
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const t = await apiGet<TournamentDetail>(`/tournaments/${encodeURIComponent(slug)}`);
  return { title: t?.nameAr ?? 'البطولة' };
}

/** صفحة البطولة — نفس شاشة البطولة في التطبيق: الهيرو الأخضر، الراعي، الجوائز، وتبويبات المباريات/الترتيب/الفرق/الهدافون */
export default async function TournamentPage({ params }: Props) {
  const { slug } = await params;
  const [t, road, stars, scorers, banners, prizes] = await Promise.all([
    apiGet<TournamentDetail>(`/tournaments/${encodeURIComponent(slug)}`),
    apiGet<Road>(`/tournaments/${encodeURIComponent(slug)}/road`),
    apiGet<Stars>(`/tournaments/${encodeURIComponent(slug)}/stars`),
    apiGet<{ player: { id: number; name: string }; team: TeamRef; goals: number }[]>(`/tournaments/${encodeURIComponent(slug)}/scorers`),
    apiGet<{ banners: Banner[] }>('/home/banners'),
    apiGet<TournamentPrizes>(`/tournaments/${encodeURIComponent(slug)}/prizes`),
  ]);
  if (!t) notFound();

  const dates = [shortDate(t.startsOn), shortDate(t.endsOn)].filter(Boolean).join(' – ');
  const details = [t.city, dates, t.community ? `يستضيفها: ${t.community.nameAr}` : null].filter(Boolean).join(' · ');
  const open = t.status === 'registration' || t.status === 'running';

  // تجميع المباريات بالجولة أو الدور (كما في التطبيق)
  const groups: { title: string; items: MatchItem[] }[] = [];
  for (const m of t.matches) {
    const title = m.round ? `الجولة ${m.round}` : (m.stage && STAGE_LABELS[m.stage]) || kickoffDay(m.kickoffAt);
    const g = groups.find((x) => x.title === title);
    if (g) g.items.push(m); else groups.push({ title, items: [m] });
  }

  const matchesTab = groups.length === 0
    ? <Section><Empty icon="clock">لم تُجدول المباريات بعد.</Empty></Section>
    : groups.map((g) => <Section key={g.title} title={g.title}>{g.items.map((m) => <MatchCard key={m.id} m={m} withDay />)}</Section>);

  const tableTab = (
    <>
      <Section>
        {road?.champion && <Champion team={road.champion} />}
        {road ? <RoadTables road={road} /> : <Empty icon="trophy">الترتيب يظهر بعد القرعة.</Empty>}
      </Section>
      {road && road.bracket.length > 0 && (
        <Section title="طريق النهائي">
          {road.groupStage && !road.groupStage.finished && <p className="muted">الخانات المعلَّمة «متوقع» حسب الترتيب الحالي للمجموعات، وتُحسم بعد اعتماد نتائج دور المجموعات.</p>}
          <Bracket road={road} />
        </Section>
      )}
      {stars && (
        <Section title="أفضل اللاعبين" id="stars">
          <StarsBlock stars={stars} />
        </Section>
      )}
    </>
  );

  const teamsTab = (
    <Section>
      {t.registrations.length === 0 ? <Empty icon="team">لم تُعتمد فرق بعد.</Empty> : (
        <div className="card list-card">
          {t.registrations.map(({ team }) => (
            <a key={team.id} href={`/teams/${team.id}`} className="list-row">
              <Crest team={team} />
              <span className="lr-txt"><b>{team.nameAr}</b>{team.ownerName && <small>{team.ownerName}</small>}</span>
              {team.verifiedAt && <span className="chip gold">موثّق</span>}
              <Icon name="next" size={18} className="lr-go" />
            </a>
          ))}
        </div>
      )}
    </Section>
  );

  const scorersTab = (
    <Section>
      {(scorers ?? []).length === 0 ? <Empty icon="trophy">لا أهداف محسوبة بعد.</Empty> : (
        <div className="card list-card">
          {(scorers ?? []).map((x, i) => (
            <div key={x.player.id} className="list-row">
              <span className="num" style={{ width: 22, fontSize: 15 }}>{i + 1}</span>
              <Crest team={x.team} size="sm" />
              <span className="lr-txt"><b>{x.player.name}</b><small><a href={`/teams/${x.team.id}`} className="plain">{x.team.nameAr}</a></small></span>
              <span className={`sc-goals${i === 0 ? ' top' : ''}`}><span className="num">{x.goals}</span><Icon name="trophy" size={16} /></span>
            </div>
          ))}
        </div>
      )}
    </Section>
  );

  return (
    <>
      <SubHero title={t.nameAr} back="/tournaments">
        <div className="chip-row">
          <span className="chip glass">{TOURNAMENT_KIND_LABELS[t.kind]}</span>
          <span className={`chip ${t.status === 'registration' ? 'gold' : 'glass'}`}>{TOURNAMENT_STATUS_LABELS[t.status]}</span>
        </div>
        <h1>{t.nameAr}</h1>
        {details && <p>{details}</p>}
        <div className="chip-row">
          <span className="chip glass">{TOURNAMENT_FORMAT_LABELS[t.format]}</span>
          <span className="chip glass">الفئة: {AGE_CATEGORY_LABELS[t.ageCategory]}</span>
          <span className="chip glass">{t.registrations.length} فرق</span>
          {open && <span className={`chip ${t.entryFeeIqd ? 'gold' : 'glass'}`}>{t.entryFeeIqd ? `رسوم الاشتراك ${t.entryFeeIqd.toLocaleString('en-US')} دينار` : 'الاشتراك مجاني'}</span>}
        </div>
        {t.status === 'registration' && <a href="/my" className="btn btn-gold"><Icon name="plus" size={18} />سجّل فريقك</a>}
        {open && <a href={`/sponsor/request?tournamentId=${t.id}`} className="btn btn-light small"><Icon name="trophy" size={18} />ارعَ هذه البطولة</a>}
      </SubHero>

      <SponsorBubble banners={banners?.banners} screen="tournament" />

      {prizes && prizes.prizes.length > 0 && (
        <div className="wrap" id="prizes" style={{ paddingTop: 16 }}>
          <PrizesBlock prizes={prizes.prizes} totalIqd={prizes.totalIqd} />
        </div>
      )}

      <PanelTabs label="أقسام البطولة" tabs={[
        { key: 'matches', label: 'المباريات', body: matchesTab },
        { key: 'table', label: 'الترتيب', body: tableTab },
        { key: 'teams', label: 'الفرق', body: teamsTab },
        { key: 'scorers', label: 'الهدافون', body: scorersTab },
      ]} />
    </>
  );
}
