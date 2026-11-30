/** بطاقات «ساحة» في التطبيق — نفس تصميم «رئيسية التطبيق»: المباراة، البطولة، الترتيب، الخبر، والهيرو سلايدر */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, Linking, PanResponder, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RESULT_STATUS_LABELS, TOURNAMENT_FORMAT_LABELS, TOURNAMENT_KIND_LABELS, TOURNAMENT_STATUS_LABELS, kickoffCountdown, matchDayWord, matchRoundLabel, matchWinner } from '@saha/shared';
import { api, deviceId } from '../api';
import { WEB_URL } from '../config';
import { useInterval } from '../hooks';
import { useNav } from '../nav';
import { radius, row, T, useTheme } from '../theme';
import { kickoffDay, kickoffTime, relativeTime, scoreText, shortDate, signed } from '../format';
import type { Banner, Hero, HeroSlide, MatchItem, NewsItem, StandingRow, TeamRef, TournamentSummary, Zone } from '../types';
import { Icon, PitchLines } from './icons';
import { Avatar, Card, Chip, Crest, Progress, StatusBadge } from './ui';

/**
 * بطاقة المباراة (الجلسة 23) — نفس بطاقة الموقع بشكلين:
 * • المجدولة «تذكرة المباراة»: اليوم والساعة بخط كبير بين الشعارين، عدّ تنازلي (ذهبي قبل ساعة، «مباشر» أحمر نابض)،
 *   والملعب في كعب التذكرة بعد خط مثقّب.
 * • المنتهية «لوحة النتيجة»: النتيجة في لوحة ليلية بأرقام منفصلة، الفائز بارز بشارة ذهبية والخاسر باهت، وركلات الترجيح.
 */
export function MatchCard({ m, showTournament, withDay }: { m: MatchItem; showTournament?: boolean; withDay?: boolean }) {
  const { c } = useTheme();
  const { push } = useNav();
  const round = matchRoundLabel(m);
  const played = m.resultStatus !== 'scheduled' && m.homeScore !== null && m.awayScore !== null;
  const top = showTournament ? m.tournament?.nameAr : undefined;
  const label = `${m.homeTeam.nameAr} ${scoreText(m)} ${m.awayTeam.nameAr}، ${RESULT_STATUS_LABELS[m.resultStatus]}`;
  const head = (top || round) ? (
    <View style={{ flexDirection: row, justifyContent: top ? 'space-between' : 'center', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingTop: 10 }}>
      {top ? <T v="small" size={12} muted numberOfLines={1} style={{ flex: 1, fontWeight: '600' }}>{top}</T> : null}
      {round ? <View style={{ backgroundColor: c.tint, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 2 }}><T v="tiny" size={11} color={c.primary}>{round}</T></View> : null}
    </View>
  ) : null;

  if (played) {
    const win = matchWinner(m);
    const pens = m.homePens != null && m.awayPens != null;
    return (
      <Card onPress={() => push({ name: 'match', id: m.id })} flush style={{ padding: 0 }}>
        <View accessible accessibilityLabel={label}>
          {head}
          <View style={{ flexDirection: row, alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingTop: 14, paddingBottom: 12 }}>
            <ResultTeam team={m.homeTeam} state={win === 'home' ? 'win' : win && win !== 'draw' ? 'lose' : null} />
            <View style={{ minWidth: 112, alignItems: 'center', gap: 4 }}>
              <View style={{ flexDirection: row, alignItems: 'center', gap: 4, backgroundColor: '#0E1A24', borderRadius: 12, paddingVertical: 6, paddingHorizontal: 8,
                borderBottomWidth: 2, borderBottomColor: m.resultStatus === 'disputed' ? '#D7263D' : m.resultStatus === 'provisional' ? '#2D7FF9' : 'rgba(242,183,5,0.6)' }}>
                {/* بنفس ترتيب الفريقين: رقم المضيف بجانبه */}
                <ScoreDigit n={m.homeScore!} hi={win === 'home'} />
                <T v="num" size={20} color="#8FA1AD">:</T>
                <ScoreDigit n={m.awayScore!} hi={win === 'away'} />
              </View>
              {pens ? <T v="tiny" size={11} muted>{`ترجيح ${m.homePens} – ${m.awayPens}`}</T> : win === 'draw' ? <T v="tiny" size={11} muted>تعادل</T> : null}
            </View>
            <ResultTeam team={m.awayTeam} state={win === 'away' ? 'win' : win && win !== 'draw' ? 'lose' : null} />
          </View>
          <View style={{ flexDirection: row, alignItems: 'center', justifyContent: 'space-between', gap: 10, borderTopWidth: 1, borderTopColor: c.line, paddingHorizontal: 14, paddingVertical: 10 }}>
            <StatusBadge status={m.resultStatus} small label={m.resultStatus === 'final' ? 'انتهت · نهائية' : undefined} />
            <View style={{ flexDirection: row, alignItems: 'center', gap: 10, flexShrink: 1 }}>
              <T v="small" size={12} muted numberOfLines={1}>{withDay || !showTournament ? kickoffDay(m.kickoffAt) : (matchDayWord(m.kickoffAt) ?? kickoffDay(m.kickoffAt))}</T>
              {m.venue ? <View style={{ flexDirection: row, alignItems: 'center', gap: 3, flexShrink: 1 }}><Icon name="pin" size={13} color={c.muted} /><T v="small" size={12} muted numberOfLines={1}>{m.venue}</T></View> : null}
            </View>
          </View>
        </View>
      </Card>
    );
  }

  const live = !!m.liveText;
  const cd = kickoffCountdown(m.kickoffAt);
  const soon = !live && !!cd?.soon;
  const dayWord = matchDayWord(m.kickoffAt);
  const accent = live ? '#D7263D' : soon ? '#F2B705' : c.primary;
  return (
    <Card onPress={() => push({ name: 'match', id: m.id })} flush style={{ padding: 0 }}>
      <View accessible accessibilityLabel={`${label}${cd && !live ? `، ${cd.label}` : ''}`}>
        <View style={[{ position: 'absolute', top: 0, bottom: 0, width: 4, backgroundColor: accent }, row === 'row' ? { left: 0 } : { right: 0 }]} />
        {head}
        <View style={{ flexDirection: row, alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingTop: 14, paddingBottom: 12 }}>
          <FixtureTeam team={m.homeTeam} />
          <View style={{ minWidth: 112, alignItems: 'center', gap: 3 }}>
            <T v="smallB" size={12} color={soon ? (c.dark ? '#F2C94C' : '#B07F00') : c.primary}>{m.kickoffAt ? (dayWord ?? kickoffDay(m.kickoffAt)) : 'الموعد لاحقاً'}</T>
            <T v="num" size={30} center style={{ lineHeight: 34 }}>{kickoffTime(m.kickoffAt)}</T>
            {live ? <LivePill /> : cd ? (
              <View style={{ flexDirection: row, alignItems: 'center', gap: 4, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 2, borderWidth: 1,
                backgroundColor: soon ? (c.dark ? 'rgba(242,183,5,0.14)' : '#FFF4CC') : c.head, borderColor: soon ? (c.dark ? 'rgba(242,183,5,0.35)' : '#F2D675') : c.line }}>
                <Icon name="clock" size={12} color={soon ? (c.dark ? '#F2C94C' : '#7A5A00') : c.muted} />
                <T v="tiny" size={11} color={soon ? (c.dark ? '#F2C94C' : '#7A5A00') : c.muted}>{cd.started ? 'بانتظار النتيجة' : cd.label}</T>
              </View>
            ) : null}
          </View>
          <FixtureTeam team={m.awayTeam} />
        </View>
        {/* كعب التذكرة: خط مثقّب وثقبان على الطرفين */}
        <View style={{ backgroundColor: c.head }}>
          <View style={{ borderTopWidth: 2, borderTopColor: c.line, borderStyle: 'dashed' }} />
          <View style={{ position: 'absolute', top: -9, left: -9, width: 16, height: 16, borderRadius: 8, backgroundColor: c.bg, borderWidth: 1, borderColor: c.border }} />
          <View style={{ position: 'absolute', top: -9, right: -9, width: 16, height: 16, borderRadius: 8, backgroundColor: c.bg, borderWidth: 1, borderColor: c.border }} />
          <View style={{ flexDirection: row, alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 14, paddingVertical: 10 }}>
            {live ? <T v="smallB" size={12} color="#B51F33" numberOfLines={1} style={{ flex: 1 }}>{m.liveText}</T> : (
              <View style={{ flexDirection: row, alignItems: 'center', gap: 10, flex: 1 }}>
                {withDay && dayWord ? <T v="small" size={12} muted>{kickoffDay(m.kickoffAt)}</T> : null}
                <View style={{ flexDirection: row, alignItems: 'center', gap: 3, flexShrink: 1 }}>
                  <Icon name="pin" size={13} color={c.muted} />
                  <T v="small" size={12} muted numberOfLines={1}>{m.venue ?? 'الملعب يُعلن لاحقاً'}</T>
                </View>
              </View>
            )}
            <T v="smallB" size={12} color={c.primary}>التفاصيل ‹</T>
          </View>
        </View>
      </View>
    </Card>
  );
}

function FixtureTeam({ team }: { team: TeamRef }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 6 }}>
      <Crest name={team.nameAr} uri={team.logoUrl} size={44} />
      <T v="smallB" center numberOfLines={2}>{team.nameAr}</T>
    </View>
  );
}

function ResultTeam({ team, state }: { team: TeamRef; state: 'win' | 'lose' | null }) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 6, opacity: state === 'lose' ? 0.55 : 1 }}>
      <View>
        <Crest name={team.nameAr} uri={team.logoUrl} size={44} />
        {state === 'win' ? (
          <View style={[{ position: 'absolute', top: -5, width: 20, height: 20, borderRadius: 10, backgroundColor: '#F2B705', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: c.surface },
            row === 'row' ? { right: -5 } : { left: -5 }]}>
            <Icon name="trophy" size={11} color="#0E1A24" />
          </View>
        ) : null}
      </View>
      <T v="smallB" center numberOfLines={2} color={state === 'win' ? (c.dark ? '#5FD3A6' : c.primary) : undefined} style={state === 'win' ? { fontWeight: '800' } : undefined}>{team.nameAr}</T>
      {state === 'win' ? (
        <View style={{ backgroundColor: c.dark ? 'rgba(242,183,5,0.16)' : '#FFF4CC', borderRadius: radius.pill, paddingHorizontal: 8, marginTop: -2 }}>
          <T v="tiny" size={10} color={c.dark ? '#F2C94C' : '#7A5A00'}>الفائز</T>
        </View>
      ) : null}
    </View>
  );
}

function ScoreDigit({ n, hi }: { n: number; hi: boolean }) {
  return (
    <View style={{ minWidth: 34, height: 40, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.07)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
      <T v="num" size={26} color={hi ? '#F2B705' : '#FFFFFF'} style={{ lineHeight: 32 }}>{n}</T>
    </View>
  );
}

function LivePill() {
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.3, duration: 600, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 600, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <View style={{ flexDirection: row, alignItems: 'center', gap: 6, backgroundColor: '#D7263D', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
      <Animated.View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#FFFFFF', opacity: pulse }} />
      <T v="tiny" size={11} color="#FFFFFF">مباشر</T>
    </View>
  );
}

function TeamCol({ name, onHero, logo }: { name: string; onHero?: boolean; logo?: string | null }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 4 }}>
      <Crest name={name} uri={logo} size={onHero ? 44 : 36} onHero={onHero} />
      <T v="smallB" center numberOfLines={2} color={onHero ? '#FFFFFF' : undefined}>{name}</T>
    </View>
  );
}

/** بطاقة البطولة (240px في الشريط الأفقي) */
export function TourCard({ t, width }: { t: TournamentSummary; width?: number }) {
  const { c } = useTheme();
  const { push } = useNav();
  const { pct, label } = tournamentProgress(t);
  const teams = t.status === 'registration' && t.maxTeams ? t.maxTeams : t._count.registrations;
  return (
    <Card onPress={() => push({ name: 'tournament', slug: t.slug })} style={{ padding: 16, gap: 10, width }}>
      <View style={{ flexDirection: row, justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ width: 40, height: 40, borderRadius: radius.lg, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="trophy" size={22} color="#F2B705" />
        </View>
        <Chip>{TOURNAMENT_FORMAT_LABELS[t.format]}</Chip>
      </View>
      <View>
        <T v="h3" numberOfLines={2}>{t.nameAr}</T>
        <T v="small" muted numberOfLines={1}>{[t.city, `${teams} فرق`, TOURNAMENT_KIND_LABELS[t.kind]].filter(Boolean).join(' · ')}</T>
      </View>
      <View style={{ gap: 6 }}>
        <Progress pct={pct} />
        <T v="small" size={12} muted>{label}</T>
      </View>
    </Card>
  );
}

/** شريط التقدّم ونصّه (منقول من apps/web/lib/format.ts) */
export function tournamentProgress(t: TournamentSummary): { pct: number; label: string } {
  const p = t.progress;
  if (t.status === 'registration') {
    const max = t.maxTeams ?? 0;
    const pct = max ? Math.round((t._count.registrations / max) * 100) : 0;
    const starts = t.startsOn ? ` · تبدأ ${shortDate(t.startsOn)}` : '';
    return { pct, label: `${TOURNAMENT_STATUS_LABELS.registration}${starts}` };
  }
  if (t.status === 'finished') return { pct: 100, label: TOURNAMENT_STATUS_LABELS.finished };
  const pct = p.total ? Math.round((p.played / p.total) * 100) : 0;
  if (p.rounds > 0) return { pct, label: `الجولة ${Math.max(p.currentRound, 1)} من ${p.rounds}` };
  return { pct, label: TOURNAMENT_STATUS_LABELS[t.status] };
}

/** جدول الترتيب: الأول بحد ذهبي. full = فاز/تعادل/خسر أيضاً */
/** لون شريط منطقة الجدول: المتأهلون أخضر، والمتصدر ذهبي */
export const ZONE_COLOR: Record<Exclude<Zone, null>, string> = { qualify: '#0B6E4F', leader: '#F2B705' };

/** الفريق في صف الجدول: الشعار وعليه صورة صاحب الفريق/المؤثر صغيرة بحد ذهبي، ثم الاسم واسم صاحبه */
export function TeamCell({ team, size = 28 }: { team: TeamRef; size?: number }) {
  const badge = Math.round(size * 0.62);
  return (
    <View style={{ flex: 1, flexDirection: row, alignItems: 'center', gap: 8 }}>
      <View style={{ width: size + badge * 0.35, height: size + badge * 0.3 }}>
        <Crest name={team.nameAr} uri={team.logoUrl} size={size} />
        {team.ownerPhotoUrl ? (
          <View style={[{ position: 'absolute', bottom: 0 }, row === 'row' ? { right: 0 } : { left: 0 }]}>
            <Avatar uri={team.ownerPhotoUrl} size={badge} name={team.ownerName} />
          </View>
        ) : null}
      </View>
      <View style={{ flex: 1 }}>
        <T v="bodyB" size={14} numberOfLines={1}>{team.nameAr}</T>
        {team.ownerName ? <T v="tiny" muted numberOfLines={1}>{team.ownerName}</T> : null}
      </View>
    </View>
  );
}

export function StandingsTable({ rows, full }: { rows: (StandingRow & { zone?: Zone })[]; full?: boolean }) {
  const { c } = useTheme();
  const { push } = useNav();
  const cols = full ? ['لعب', 'فاز', 'تعادل', 'خسر', 'الفارق', 'النقاط'] : ['لعب', 'الفارق', 'النقاط'];
  const w = full ? 30 : 44;
  return (
    <Card flush>
      <View style={{ flexDirection: row, paddingVertical: 10, paddingHorizontal: 14, backgroundColor: c.head, gap: 4 }}>
        <T v="tiny" muted style={{ width: 20 }}>#</T>
        <T v="tiny" muted style={{ flex: 1 }}>الفريق</T>
        {cols.map((h) => <T key={h} v="tiny" muted center style={{ width: w }}>{h}</T>)}
      </View>
      {rows.length === 0 && <T muted center style={{ padding: 16 }}>لم تُعتمد فرق بعد.</T>}
      {rows.map((r, i) => {
        const zone = r.zone !== undefined ? r.zone : i === 0 && r.points > 0 ? 'leader' : null;
        const vals = full ? [r.played, r.won, r.drawn, r.lost, signed(r.goalDiff)] : [r.played, signed(r.goalDiff)];
        return (
          <Pressable key={r.team.id} onPress={() => push({ name: 'team', id: r.team.id })} accessibilityRole="button"
            accessibilityLabel={`${r.position}، ${r.team.nameAr}، ${r.points} نقطة${zone === 'qualify' ? '، في منطقة التأهل' : ''}`}
            style={{ flexDirection: row, paddingVertical: 10, paddingHorizontal: 14, alignItems: 'center', gap: 4, borderTopWidth: 1, borderTopColor: c.line,
              backgroundColor: zone === 'qualify' ? (c.dark ? 'rgba(47,163,122,0.08)' : 'rgba(11,110,79,0.04)') : undefined }}>
            {zone && <View style={[{ position: 'absolute', top: 0, bottom: 0, width: 3, backgroundColor: ZONE_COLOR[zone] }, row === 'row' ? { left: 0 } : { right: 0 }]} />}
            <T v="num" size={15} style={{ width: 20 }}>{r.position}</T>
            <TeamCell team={r.team} />
            {vals.map((v, k) => <T key={k} v="num" size={13} center style={{ width: w }}>{String(v)}</T>)}
            <T v="num" size={16} center color={c.primary} style={{ width: w }}>{r.points}</T>
          </Pressable>
        );
      })}
    </Card>
  );
}

/** الخبر: صورة 84×84 والعنوان والوقت */
export function NewsRow({ n }: { n: NewsItem }) {
  const { c } = useTheme();
  const { push } = useNav();
  return (
    <Card onPress={() => push({ name: 'post', slug: n.slug })} style={{ padding: 12, flexDirection: row, gap: 12, alignItems: 'center' }}>
      <View style={{ width: 84, height: 84, borderRadius: radius.lg, backgroundColor: c.thumb, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {n.coverUrl ? <Image source={{ uri: absolute(n.coverUrl) }} style={{ width: 84, height: 84 }} /> : <Icon name="news" size={28} color={c.primary} />}
      </View>
      <View style={{ flex: 1, gap: 6 }}>
        <T v="bodyB" numberOfLines={3}>{n.titleAr}</T>
        <T v="small" size={12} muted>{relativeTime(n.publishedAt)}</T>
      </View>
    </Card>
  );
}

/** روابط الصور من الخادم (/api/v1/media/5) تُكمَّل بعنوانه */
export const absolute = (u: string) => (/^https?:/.test(u) ? u : `${WEB_URL}${u.startsWith('/') ? '' : '/'}${u}`);

const AUTO_MS = 6000;

/**
 * الهيرو سلايدر: بطاقة خضراء 16:9 تقريباً بخطوط الملعب. شريحة المباراة بالنتيجة وحالتها،
 * وشريحة الصورة بتدرّج داكن، وشريحة الراعي بخلفية ليلية وشارة «برعاية» ذهبية. يتحدث كل 30 ثانية ويقيس الظهور والنقر.
 */
export function HeroSlider({ hero, onRefresh, banners, fallback }: { hero: Hero | null; onRefresh: () => void; banners?: Banner[] | null; fallback?: MatchItem }) {
  const { width } = useWindowDimensions();
  const w = width - 32;
  const h = Math.round(w * 0.5625);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const fade = useRef(new Animated.Value(1)).current;
  const seen = useRef(new Set<number>());
  // الراعي الدائم شريحة ثابتة (الجلسة 23)؛ وبلا شرائح من اللوحة: «مباراة اليوم» البديلة ثم الراعي
  const slides = useMemo(() => {
    const own = hero?.slides ?? [];
    return withBannerSlides(own.length || !fallback || !banners?.length ? own : [fallbackSlide(fallback)], banners);
  }, [hero, banners, fallback]);
  const n = slides.length;
  const cur = n ? Math.min(i, n - 1) : 0;

  const go = (d: number) => {
    if (n < 2) return;
    fade.setValue(0.25);
    setI((x) => (Math.min(x, n - 1) + d + n) % n);
    Animated.timing(fade, { toValue: 1, duration: 450, useNativeDriver: true }).start();
  };
  const goRef = useRef(go);
  goRef.current = go;

  useInterval(onRefresh, (hero?.refreshSeconds ?? 30) * 1000);
  useInterval(() => { if (!paused) goRef.current(1); }, n > 1 ? AUTO_MS : null);

  useEffect(() => {
    const s = slides[cur];
    if (!s || seen.current.has(s.id)) return;
    seen.current.add(s.id);
    void track(s.id, 'impression');
  }, [cur, slides]);

  // السحب: لليمين ← التالية (الاتجاه العربي كما في الموقع)
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderRelease: (_, g) => { setPaused(true); if (Math.abs(g.dx) > 40) goRef.current(g.dx > 0 ? 1 : -1); },
  }), []);

  if (!n) return null;
  const s = slides[cur];
  return (
    <View style={{ height: h, borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#0B6E4F' }} {...pan.panHandlers}
      accessibilityRole="adjustable" accessibilityLabel={`الشريحة ${cur + 1} من ${n}: ${s.titleAr}`}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => go(e.nativeEvent.actionName === 'increment' ? 1 : -1)}>
      <Animated.View style={{ flex: 1, opacity: fade }}>
        <Slide s={s} w={w} h={h} />
      </Animated.View>
      {n > 1 && (
        <View style={{ position: 'absolute', bottom: 6, left: 0, right: 0, flexDirection: row, justifyContent: 'center', gap: 2 }} pointerEvents="box-none">
          {slides.map((x, k) => (
            <Pressable key={x.id} accessibilityRole="button" accessibilityLabel={`الشريحة ${k + 1}: ${x.titleAr}`} hitSlop={4}
              onPress={() => { setPaused(true); go(k - cur); }}
              style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}>
              <View style={k === cur ? { width: 18, height: 6, borderRadius: 3, backgroundColor: '#F2B705' } : { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.55)' }} />
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

async function track(id: number, type: 'impression' | 'click') {
  if (id < 0) return; // الراعي الدائم و«مباراة اليوم» البديلة ليست في جدول الشرائح
  try { await api(`/hero/${id}/events`, { method: 'POST', auth: false, body: { type, deviceId: await deviceId() } }); } catch { /* القياس لا يوقف التطبيق */ }
}

function Slide({ s, w, h }: { s: HeroSlide; w: number; h: number }) {
  const { openPath, push } = useNav();
  const open = () => {
    void track(s.id, 'click');
    const href = s.linkUrl ?? (s.type === 'match' && s.match ? `/matches/${s.match.id}` : s.tournament ? `/tournaments/${s.tournament.slug}` : s.sponsor?.website ?? null);
    if (!href) return;
    if (/^https?:/.test(href)) {
      const local = href.replace(/^https?:\/\/[^/]+/, '');
      if (href.startsWith(WEB_URL) && openPath(local)) return;
      void Linking.openURL(href);
    } else if (!openPath(href) && s.match) push({ name: 'match', id: s.match.id });
  };
  return (
    <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={s.titleAr} style={{ width: w, height: h }}>
      {s.id <= -1000 ? <BannerSlide s={s} w={w} h={h} /> : s.type === 'match' && s.match ? <MatchSlide s={s} w={w} h={h} /> : s.type === 'sponsor' && !s.imageUrl ? <SponsorSlide s={s} /> : <ImageSlide s={s} w={w} h={h} />}
    </Pressable>
  );
}

function MatchSlide({ s, w, h }: { s: HeroSlide; w: number; h: number }) {
  const m = s.match!;
  const live = m.resultStatus === 'scheduled' && !!m.liveText;
  const label = m.round ? `مباراة اليوم · الجولة ${m.round}` : 'مباراة اليوم';
  const st = m.resultStatus === 'scheduled' ? (live ? 'جارية الآن' : RESULT_STATUS_LABELS.scheduled) : `نتيجة ${RESULT_STATUS_LABELS[m.resultStatus]}`;
  const stColor = { scheduled: '#4E5A63', provisional: '#1F5FC4', confirmed: '#0B6E4F', disputed: '#B51F33', final: '#0E1A24' }[m.resultStatus];
  return (
    <View style={{ flex: 1, backgroundColor: '#0B6E4F' }}>
      <PitchLines width={w} height={h} />
      <View style={{ flex: 1, padding: 16, justifyContent: 'space-between', paddingBottom: 30 }}>
        <View style={{ flexDirection: row, justifyContent: 'space-between', alignItems: 'center' }}>
          <Chip tone="glass">{label}</Chip>
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}><T v="tiny" color={stColor}>{st}</T></View>
        </View>
        <View style={{ flexDirection: row, alignItems: 'center' }}>
          <TeamCol name={m.homeTeam.nameAr} logo={m.homeTeam.logoUrl} onHero />
          <T v="num" size={40} color="#FFFFFF" center style={{ flex: 1, lineHeight: 46 }}>{scoreText(m)}</T>
          <TeamCol name={m.awayTeam.nameAr} logo={m.awayTeam.logoUrl} onHero />
        </View>
        <T v="small" size={12} color="#D6EAE2" center numberOfLines={1}>
          {live ? m.liveText : m.homePens !== null && m.awayPens !== null ? `ركلات الترجيح ${m.homePens} – ${m.awayPens}` : [m.venue, kickoffTime(m.kickoffAt)].filter(Boolean).join(' · ')}
        </T>
      </View>
    </View>
  );
}

function ImageSlide({ s, w, h }: { s: HeroSlide; w: number; h: number }) {
  // كما في التصميم الأصلي: أرضية الملعب ترسم دائماً، والصورة (إن وُجدت وحُمّلت) فوقها
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [s.imageUrl]);
  return (
    <View style={{ flex: 1, backgroundColor: '#0B6E4F' }}>
      <PitchLines width={w} height={h} />
      {s.imageUrl && !failed ? (
        <Image source={{ uri: absolute(s.imageUrl) }} style={{ position: 'absolute', width: w, height: h }} resizeMode="cover" onError={() => setFailed(true)} />
      ) : null}
      {/* تدرّج داكن أسفل الصورة للنص (طبقات بدل مكتبة تدرّج) */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: h * 0.7 }}>
        {[0.04, 0.1, 0.18, 0.28, 0.4, 0.52, 0.62, 0.7].map((o, k) => (
          <View key={k} style={{ flex: 1, backgroundColor: `rgba(14,26,36,${o})` }} />
        ))}
      </View>
      <View style={{ flex: 1, padding: 18, paddingBottom: 30, justifyContent: 'flex-end', gap: 8 }}>
        {s.sponsored ? <Chip tone="gold">{`برعاية${s.sponsor ? ` ${s.sponsor.nameAr}` : ''}`}</Chip>
          : s.type === 'tournament' ? <Chip tone="gold">البطولات</Chip> : s.type === 'news' ? <Chip tone="glass">خبر</Chip> : null}
        <T v="h2" size={22} color="#FFFFFF" numberOfLines={2}>{s.titleAr}</T>
        {s.subtitleAr ? <T v="small" color="#E4ECEF" numberOfLines={2}>{s.subtitleAr}</T> : null}
      </View>
    </View>
  );
}

/** شريحة الراعي الدائم: الصورة كاملة على خلفية ليلية وشارة ذهبية «الراعي الماسي» */
function BannerSlide({ s, w, h }: { s: HeroSlide; w: number; h: number }) {
  return (
    <View style={{ flex: 1, backgroundColor: '#0E1A24' }}>
      {s.imageUrl ? <Image source={{ uri: absolute(s.imageUrl) }} resizeMode="contain" style={{ width: w, height: h }} accessibilityIgnoresInvertColors /> : null}
      <View style={[{ position: 'absolute', top: 12 }, row === 'row' ? { left: 12 } : { right: 12 }]}>
        <View style={{ backgroundColor: '#F2B705', borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 4, shadowColor: '#F2B705', shadowOpacity: 0.5, shadowRadius: 8, elevation: 4 }}>
          <T v="tiny" size={12} color="#0E1A24" style={{ fontWeight: '800' }}>{`◆ ${s.subtitleAr ?? 'راعٍ دائم'}`}</T>
        </View>
      </View>
    </View>
  );
}

function fallbackSlide(m: MatchItem): HeroSlide {
  return {
    id: -1, type: 'match', titleAr: `${m.homeTeam.nameAr} × ${m.awayTeam.nameAr}`, subtitleAr: null, imageUrl: null, linkUrl: `/matches/${m.id}`, sponsored: false, sponsor: null, tournament: null,
    match: { ...m, homePens: m.homePens ?? null, awayPens: m.awayPens ?? null, liveTextAt: null },
  };
}

function SponsorSlide({ s }: { s: HeroSlide }) {
  return (
    <View style={{ flex: 1, backgroundColor: '#0E1A24', padding: 18, paddingBottom: 30, justifyContent: 'flex-end', gap: 8 }}>
      <View style={{ position: 'absolute', top: 14, left: 14 }}><Chip tone="gold">برعاية</Chip></View>
      <T v="h2" size={24} color="#FFFFFF" numberOfLines={2}>{s.sponsor?.nameAr ?? s.titleAr}</T>
      <T v="small" size={14} color="#C9D3D9" numberOfLines={2}>{s.subtitleAr ?? s.titleAr}</T>
    </View>
  );
}

/** بطاقة «مباراة اليوم» البديلة إن لم توجد شرائح */
export function FeaturedFallback({ m }: { m: MatchItem }) {
  const s: HeroSlide = {
    id: -m.id, type: 'match', titleAr: '', subtitleAr: null, imageUrl: null, linkUrl: `/matches/${m.id}`, sponsored: false, sponsor: null, tournament: null,
    match: { ...m, homePens: m.homePens ?? null, awayPens: m.awayPens ?? null, liveTextAt: null },
  };
  const { width } = useWindowDimensions();
  const w = width - 32;
  const h = Math.round(w * 0.5625);
  const { push } = useNav();
  return (
    <Pressable onPress={() => push({ name: 'match', id: m.id })} style={{ height: h, borderRadius: radius.md, overflow: 'hidden' }} accessibilityRole="button">
      <MatchSlide s={s} w={w} h={h} />
    </Pressable>
  );
}


/**
 * الراعي الدائم (الجلسة 23): لم يعد لوحة ثابتة تحت السلايدر.
 * • فقاعة منبثقة أسفل الشاشة 3 ثوانٍ: صورة الراعي داخل حلقة ذهبية دوّارة، «برعاية» واسمه، ولمعة تمر عليها،
 *   تنبثق بارتداد ثم تنكمش وتختفي — مرة عند فتح الشاشة. النقر يفتح موقع الراعي.
 * • ودائماً شريحة ثابتة في الهيرو سلايدر (withBannerSlides).
 */
export const BUBBLE_MS = 3000;
let bubbleTurn = 0;

export function SponsorBubble({ banners, safeBottom }: { banners: Banner[] | null | undefined; safeBottom?: boolean }) {
  const { openPath } = useNav();
  const inset = useSafeAreaInsets();
  const [b, setB] = useState<Banner | null>(null);
  const pop = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;
  const shine = useRef(new Animated.Value(0)).current;
  const timer = useRef(new Animated.Value(1)).current;
  const ids = (banners ?? []).map((x) => x.id).join(',');

  useEffect(() => {
    const list = banners ?? [];
    if (!list.length) return;
    const pick = list[bubbleTurn++ % list.length];
    const t1 = setTimeout(() => {
      setB(pick);
      pop.setValue(0); spin.setValue(0); shine.setValue(0); timer.setValue(1);
      Animated.spring(pop, { toValue: 1, friction: 5, tension: 90, useNativeDriver: true }).start();
      Animated.loop(Animated.timing(spin, { toValue: 1, duration: 2400, easing: Easing.linear, useNativeDriver: true })).start();
      Animated.timing(shine, { toValue: 1, duration: 1300, delay: 500, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start();
      Animated.timing(timer, { toValue: 0, duration: BUBBLE_MS, easing: Easing.linear, useNativeDriver: true }).start();
    }, 1400);
    const t2 = setTimeout(() => {
      Animated.timing(pop, { toValue: 0, duration: 420, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => { spin.stopAnimation(); setB(null); });
    }, 1400 + BUBBLE_MS - 420);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [ids]);

  if (!b) return null;
  const name = b.sponsor?.nameAr ?? b.labelAr;
  const open = () => {
    const href = b.linkUrl;
    if (!href) return;
    if (/^https?:/.test(href)) {
      const local = href.replace(/^https?:\/\/[^/]+/, '');
      if (href.startsWith(WEB_URL) && openPath(local)) return;
      void Linking.openURL(href);
    } else openPath(href);
  };
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 18 + (safeBottom ? inset.bottom : 0), alignItems: 'center', zIndex: 50 }}>
      <Animated.View style={{ opacity: pop, transform: [{ translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }, { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }] }}>
        <Pressable onPress={open} disabled={!b.linkUrl} accessibilityRole={b.linkUrl ? 'link' : 'text'} accessibilityLabel={`برعاية ${name}`}
          style={{ flexDirection: row, alignItems: 'center', gap: 12, maxWidth: 340, paddingVertical: 8, paddingHorizontal: 8, ...(row === 'row' ? { paddingEnd: 20 } : { paddingStart: 20 }), borderRadius: 999, overflow: 'hidden',
            backgroundColor: '#0E1A24', borderWidth: 1, borderColor: 'rgba(242,183,5,0.5)', shadowColor: '#0E1A24', shadowOpacity: 0.5, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 10 }}>
          <View style={{ width: 58, height: 58, alignItems: 'center', justifyContent: 'center' }}>
            <Animated.View style={{ position: 'absolute', width: 58, height: 58, borderRadius: 29, borderWidth: 3, borderColor: '#F2B705', borderTopColor: '#FFF1B8', borderBottomColor: '#B07F00', transform: [{ rotate }] }} />
            <View style={{ width: 48, height: 48, borderRadius: 24, overflow: 'hidden', backgroundColor: '#0E1A24' }}>
              <Image source={{ uri: absolute(b.imageUrl) }} resizeMode="cover" style={{ width: 48, height: 48 }} />
            </View>
          </View>
          <View style={{ flexShrink: 1 }}>
            <T v="tiny" size={11} color="#F2B705">برعاية</T>
            <T v="h3" size={15} color="#FFFFFF" numberOfLines={1}>{name}</T>
          </View>
          <Animated.View pointerEvents="none" style={{ position: 'absolute', top: -20, bottom: -20, width: 60, backgroundColor: 'rgba(255,255,255,0.18)',
            transform: [{ translateX: shine.interpolate({ inputRange: [0, 1], outputRange: [-120, 380] }) }, { rotate: '18deg' }] }} />
          <Animated.View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 3, backgroundColor: '#F2B705', transform: [{ scaleX: timer }] }} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

/** الراعي الدائم شريحةً ثابتة في السلايدر: قبل أول شريحة راعٍ، أو بعد الشريحة الأولى. معرّفها سالب (لا تُقاس) */
export function withBannerSlides(slides: HeroSlide[], banners: Banner[] | null | undefined): HeroSlide[] {
  if (!banners?.length) return slides;
  const extra: HeroSlide[] = banners.map((b) => ({
    id: -1000 - b.id, type: 'sponsor', titleAr: b.labelAr, subtitleAr: b.labelAr.includes('—') ? b.labelAr.split('—')[0].trim() : 'راعٍ دائم',
    imageUrl: b.imageUrl, linkUrl: b.linkUrl, sponsored: true,
    sponsor: b.sponsor ? { id: b.sponsor.id, nameAr: b.sponsor.nameAr, logoUrl: null, website: null } : null,
    tournament: null, match: null,
  }));
  const at = slides.findIndex((s) => s.sponsored || s.type === 'sponsor');
  const pos = at >= 0 ? at : Math.min(1, slides.length);
  return [...slides.slice(0, pos), ...extra, ...slides.slice(pos)];
}
