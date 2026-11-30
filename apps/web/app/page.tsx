import { apiGet, type Banner, type DrawView, type Hero, type MatchItem, type NewsItem, type Standings, type TournamentSummary } from '@/lib/api';
import { baghdadDate, pickFeatured } from '@/lib/format';
import { NewsCard, StandingsTable, TourCard } from '@/components/cards';
import { Empty, Section } from '@/components/app-ui';
import { HeroSlider } from '@/components/hero-slider';
import { MatchTabs } from '@/components/match-tabs';
import { SponsorBubble } from '@/components/sponsor-banners';
import { DrawFab } from '@/components/draw/fab';

export const dynamic = 'force-dynamic';

/** الرئيسية — نفس شاشة «الرئيسية» في التطبيق: الهيرو سلايدر (والراعي الدائم شريحة فيه + فقاعة 3 ثوانٍ)، المباريات (أمس/اليوم/غداً)، البطولات الجارية، الترتيب، آخر الأخبار */
export default async function Home() {
  const [yesterday, today, tomorrow, tournaments, news, hero, banners, draws] = await Promise.all([
    apiGet<MatchItem[]>(`/matches?date=${baghdadDate(-1)}`),
    apiGet<MatchItem[]>(`/matches?date=${baghdadDate(0)}`),
    apiGet<MatchItem[]>(`/matches?date=${baghdadDate(1)}`),
    apiGet<TournamentSummary[]>('/tournaments'),
    apiGet<NewsItem[]>('/news?limit=3'),
    apiGet<Hero>('/home/hero'),
    apiGet<{ banners: Banner[] }>('/home/banners'),
    apiGet<{ draws: DrawView[] }>('/draws'),
  ]);
  const days = [yesterday ?? [], today ?? [], tomorrow ?? []];
  const featured = pickFeatured(days[0], days[1], days[2]);
  // كما في التطبيق: الجارية ثم المفتوحة للتسجيل ثم المنتهية
  const ORDER = ['running', 'registration', 'finished'];
  const active = (tournaments ?? [])
    .filter((t) => ORDER.includes(t.status))
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || String(a.startsOn).localeCompare(String(b.startsOn)));
  const leading = active.find((t) => t.status === 'running');
  const standings = leading ? await apiGet<Standings>(`/tournaments/${leading.slug}/standings`) : null;

  return (
    <>
      <div className="wrap home-hero">
        <HeroSlider initialHero={hero} fallback={featured} banners={banners?.banners} />
      </div>

      <MatchTabs days={days} failed={today === null} />

      <Section title="البطولات الجارية" action="عرض الكل" href="/tournaments" id="tournaments" flush>
        {tournaments === null ? <div className="wrap"><Empty icon="trophy">تعذّر تحميل البطولات الآن. حاول بعد قليل.</Empty></div>
          : active.length === 0 ? <div className="wrap"><Empty icon="trophy">لا بطولات منشورة بعد.</Empty></div>
          : <div className="tour-strip">{active.slice(0, 8).map((t) => <TourCard key={t.id} t={t} />)}</div>}
      </Section>

      {standings && (
        <Section title="الترتيب" action="الجدول الكامل" href={`/tournaments/${standings.tournament.slug}#table`}>
          <StandingsTable rows={standings.rows.slice(0, 4)} />
        </Section>
      )}

      <Section title="آخر الأخبار" action="كل الأخبار" href="/news" id="news">
        {!news || news.length === 0 ? <Empty icon="news">لا أخبار بعد.</Empty> : news.map((n) => <NewsCard key={n.id} n={n} />)}
      </Section>

      <DrawFab draws={draws?.draws ?? []} />
      <SponsorBubble banners={banners?.banners} />
    </>
  );
}
