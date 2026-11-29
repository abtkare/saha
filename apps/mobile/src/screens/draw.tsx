/** قرعة المشجعين (الجلسة 20): الزر العائم في الرئيسية، والشاشة بالجوائز العشر وعرض السحب المتحرك */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Image, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Path, Polygon } from 'react-native-svg';
import { formatIqd } from '@saha/shared';
import { api } from '../api';
import { useAuth } from '../auth';
import { Icon } from '../components/icons';
import { PATCHES } from '../components/splash';
import { Button, ErrorBox, Loading, mediaUri } from '../components/ui';
import { dateTime } from '../format';
import { errMsg, useInterval, useLoad } from '../hooks';
import { useNav } from '../nav';
import { store } from '../storage';
import { brand, isRTL, row, T } from '../theme';
import type { DrawPrize, DrawView, MyDrawStatus } from '../types';

const NIGHT = '#0E1A24';
const TIER = { grand: '#F2B705', silver: '#C9D1D8', bronze: '#D08A4A', regular: 'rgba(255,255,255,0.14)' } as const;
const STEP_MS = { regular: 750, bronze: 1500, silver: 1600, grand: 2800 } as const;
const MUTED = '#9FB0BA';

let clipSeq = 0;
/** كرة القدم نفسها من شاشة البداية */
export function Football({ size = 56, spin = false }: { size?: number; spin?: boolean }) {
  const id = useRef(`drb${++clipSeq}`).current;
  const r = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!spin) return;
    const a = Animated.loop(Animated.timing(r, { toValue: 1, duration: 1100, easing: Easing.linear, useNativeDriver: true }));
    a.start();
    return () => a.stop();
  }, [spin, r]);
  const rotate = r.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <Animated.View style={{ width: size, height: size, transform: [{ rotate }] }}>
      <Svg width={size} height={size} viewBox="-10.5 -10.5 21 21">
        <Defs><ClipPath id={id}><Circle cx={0} cy={0} r={10} /></ClipPath></Defs>
        <Circle r={10} fill="#FFFFFF" />
        <G clipPath={`url(#${id})`} fill={NIGHT}>{PATCHES.map((p) => <Polygon key={p} points={p} />)}</G>
        <Path d="M0 -3.7 V-6 M3.52 -1.14 L5.71 -1.85 M2.17 2.99 L3.53 4.85 M-2.17 2.99 L-3.53 4.85 M-3.52 -1.14 L-5.71 -1.85" fill="none" stroke={NIGHT} strokeWidth={0.8} strokeLinecap="round" />
        <Circle r={10} fill="none" stroke={NIGHT} strokeWidth={0.9} />
        <Ellipse cx={-3.5} cy={-5} rx={3.2} ry={1.8} fill="#FFFFFF" opacity={0.35} />
      </Svg>
    </Animated.View>
  );
}

/** الحافة اليسرى الفعلية (left/right تنقلبان في الأجهزة بلغة RTL) */
const LEFT_EDGE = isRTL ? { right: 14 } : { left: 14 };

/** الزر العائم: كرة تتمايل وتحتها «قرعة المشجعين» — يظهر إن وُجدت قرعة جارية أو مسحوبة حديثاً */
export function DrawFab({ live }: { live: boolean }) {
  const { push } = useNav();
  const bob = useRef(new Animated.Value(0)).current;
  const ping = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([
      Animated.timing(bob, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(bob, { toValue: 0, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    const p = Animated.loop(Animated.timing(ping, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    a.start(); if (live) p.start();
    return () => { a.stop(); p.stop(); };
  }, [bob, ping, live]);
  const y = bob.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });
  return (
    <Pressable onPress={() => push({ name: 'draw' })} accessibilityRole="button" accessibilityLabel="قرعة المشجعين — افتح شاشة القرعة"
      style={{ position: 'absolute', bottom: 14, ...LEFT_EDGE, alignItems: 'center', gap: 4 }}>
      <Animated.View style={{ transform: [{ translateY: y }] }}>
        {live && <Animated.View style={{ position: 'absolute', top: -3, left: -3, width: 70, height: 70, borderRadius: 35, borderWidth: 3, borderColor: brand.gold, opacity: ping.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }), transform: [{ scale: ping.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] }) }] }} />}
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: brand.green, borderWidth: 3, borderColor: brand.gold, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 8 }}>
          <Football size={50} />
        </View>
      </Animated.View>
      <View style={{ backgroundColor: NIGHT, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
        <T v="tiny" color={brand.gold} center>قرعة المشجعين</T>
      </View>
    </Pressable>
  );
}

/** دخول بحركة نابضة (الجائزة التي كُشفت للتو) */
function Pop({ children, on }: { children: ReactNode; on: boolean }) {
  const s = useRef(new Animated.Value(on ? 0.9 : 1)).current;
  useEffect(() => { if (on) { s.setValue(0.9); Animated.spring(s, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }).start(); } }, [on, s]);
  return <Animated.View style={{ transform: [{ scale: s }] }}>{children}</Animated.View>;
}

function Dots() {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => { const l = Animated.loop(Animated.timing(a, { toValue: 1, duration: 900, useNativeDriver: true })); l.start(); return () => l.stop(); }, [a]);
  return (
    <View style={{ flexDirection: row, gap: 6, justifyContent: 'center', paddingVertical: 8 }} accessibilityLabel="يُكشف الآن">
      {[0, 1, 2].map((i) => <Animated.View key={i} style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: brand.gold, opacity: a.interpolate({ inputRange: [0, 0.33 * i + 0.01, 0.33 * i + 0.34, 1].map((x) => Math.min(1, x)), outputRange: [0.25, 0.25, 1, 0.25] }) }} />)}
    </View>
  );
}

function Countdown({ at }: { at: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((new Date(at).getTime() - now) / 1000));
  const parts: [number, string][] = [[Math.floor(s / 86400), 'يوم'], [Math.floor((s % 86400) / 3600), 'ساعة'], [Math.floor((s % 3600) / 60), 'دقيقة'], [s % 60, 'ثانية']];
  return (
    <View style={{ flexDirection: row, gap: 8, justifyContent: 'center' }} accessibilityLabel="الوقت المتبقي للسحب">
      {parts.map(([v, l]) => (
        <View key={l} style={{ minWidth: 64, paddingVertical: 8, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', alignItems: 'center' }}>
          <T v="num" size={24} color={brand.gold} center>{String(v).padStart(2, '0')}</T>
          <T v="tiny" color={MUTED} center>{l}</T>
        </View>
      ))}
    </View>
  );
}

function SponsorLine({ p }: { p: DrawPrize }) {
  if (!p.sponsor) return null;
  return (
    <View style={{ flexDirection: row, alignItems: 'center', gap: 6, justifyContent: 'center' }}>
      {p.sponsor.logoUrl && <Image source={{ uri: mediaUri(p.sponsor.logoUrl) }} style={{ width: 22, height: 22, borderRadius: 5, backgroundColor: '#fff' }} />}
      <T v="small" color="#C9D3D9" center>{`مقدّمة من ${p.sponsor.nameAr}`}</T>
    </View>
  );
}

function WinnerLine({ p, hidden, mine, big }: { p: DrawPrize; hidden: boolean; mine: boolean; big?: boolean }) {
  if (hidden) return <Dots />;
  if (!p.winner) return <T v="small" color="#7F919C" center>الفائز يُعلن عند السحب</T>;
  return (
    <View style={{ alignItems: 'center' }}>
      <T v="h2" size={big ? 24 : 16} color={big ? brand.gold : '#6FE0B4'} center>{p.winner.name}</T>
      {!!p.winner.phone && <T v="small" color={MUTED} center>{p.winner.phone}</T>}
      {mine && <T v="smallB" color={brand.gold} center>أنت الفائز! 🎉</T>}
    </View>
  );
}

export function DrawScreen() {
  const inset = useSafeAreaInsets();
  const { pop, push } = useNav();
  const { me } = useAuth();
  const list = useLoad(() => api<{ draws: DrawView[] }>('/draws').then((r) => r.draws));
  const [sel, setSel] = useState<number | null>(null);
  const draws = list.data ?? [];
  const d = draws.find((x) => x.id === sel) ?? draws[0];
  const my = useLoad(() => (me && d ? api<MyDrawStatus>(`/me/draws/${d.id}`).catch(() => null) : Promise.resolve(null)), [me?.id, d?.id, d?.status]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [reveal, setReveal] = useState<{ id: number; shown: number; phase: 'shuffle' | 'show' | 'done' } | null>(null);
  const prev = useRef(new Map<number, string>());

  // التحديث: كل 15 ثانية، وكل 4 ثوانٍ قرب الموعد أو عند انتظار الأهداف؛ الانتقال إلى «سُحبت» يشغّل العرض
  const near = !!d && d.status === 'open' && (d.state === 'waiting_goals' || new Date(d.drawAt).getTime() - Date.now() < 3 * 60_000);
  useInterval(() => void list.reload(), near ? 4000 : 15000);
  useEffect(() => {
    for (const x of draws) {
      const was = prev.current.get(x.id);
      if (was && was !== 'drawn' && x.status === 'drawn') { setSel(x.id); setReveal({ id: x.id, shown: 0, phase: 'shuffle' }); }
      prev.current.set(x.id, x.status);
    }
  }, [draws]);
  // أول مشاهدة لقرعة مسحوبة على هذا الجهاز
  useEffect(() => {
    if (!d || d.status !== 'drawn' || reveal || !d.prizes.some((p) => p.winner)) return;
    void store.get(`draw_seen_${d.id}`).then((v) => { if (v !== '1') setReveal({ id: d.id, shown: 0, phase: 'shuffle' }); });
  }, [d?.id, d?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const order = useMemo(() => (d ? d.prizes.filter((p) => p.winner).sort((a, b) => b.rank - a.rank) : []), [d]);
  useEffect(() => {
    if (!reveal || !d || reveal.id !== d.id) return;
    if (reveal.phase === 'shuffle') { const t = setTimeout(() => setReveal({ ...reveal, phase: 'show' }), 1800); return () => clearTimeout(t); }
    if (reveal.phase === 'show') {
      if (reveal.shown >= order.length) { void store.set(`draw_seen_${d.id}`, '1'); const t = setTimeout(() => setReveal({ ...reveal, phase: 'done' }), 400); return () => clearTimeout(t); }
      const t = setTimeout(() => setReveal({ ...reveal, shown: reveal.shown + 1 }), STEP_MS[order[reveal.shown].tier]);
      return () => clearTimeout(t);
    }
  }, [reveal, d, order]);

  const header = (
    <View style={{ paddingTop: inset.top + 6, paddingHorizontal: 8, paddingBottom: 6, flexDirection: row, alignItems: 'center', gap: 4 }}>
      <Pressable onPress={pop} accessibilityRole="button" accessibilityLabel="رجوع" hitSlop={8} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="back" size={26} color="#FFFFFF" />
      </Pressable>
      <View style={{ flex: 1, flexDirection: row, alignItems: 'center', gap: 8 }}>
        <Football size={22} />
        <T v="h3" size={17} color={brand.gold} accessibilityRole="header">قرعة المشجعين</T>
      </View>
    </View>
  );

  if (list.loading && !list.data) return <View style={{ flex: 1, backgroundColor: NIGHT }}>{header}<Loading /></View>;
  if (list.error && !list.data) return <View style={{ flex: 1, backgroundColor: NIGHT, padding: 16 }}>{header}<ErrorBox message={list.error} onRetry={list.refresh} /></View>;
  if (!d) {
    return (
      <View style={{ flex: 1, backgroundColor: NIGHT }}>
        {header}
        <View style={{ alignItems: 'center', gap: 12, padding: 40 }}>
          <Football size={88} spin />
          <T v="body" color="#C9D3D9" center>لا قرعة جارية الآن. تابعنا — القرعة القادمة تُعلن هنا.</T>
        </View>
      </View>
    );
  }

  const animating = !!reveal && reveal.id === d.id && reveal.phase !== 'done';
  const shownRanks = new Set(animating && reveal!.phase === 'show' ? order.slice(0, reveal!.shown).map((p) => p.rank) : animating ? [] : order.map((p) => p.rank));
  const current = animating && reveal!.phase === 'show' && reveal!.shown < order.length ? order[reveal!.shown] : null;
  const just = animating && reveal!.phase === 'show' && reveal!.shown > 0 ? order[reveal!.shown - 1].rank : null;
  const hidden = (p: DrawPrize) => animating && !!p.winner && !shownRanks.has(p.rank);
  const mine = (p: DrawPrize) => my.data?.won?.rank === p.rank;
  const grand = d.prizes.find((p) => p.rank === 1);
  const podium = d.prizes.filter((p) => p.rank === 2 || p.rank === 3);
  const rest = d.prizes.filter((p) => p.rank > 3);
  const glow = (p: DrawPrize) => (current?.rank === p.rank ? { borderColor: brand.gold, shadowColor: brand.gold, shadowOpacity: 0.6, shadowRadius: 16 } : mine(p) ? { borderColor: '#6FE0B4' } : null);

  const enter = async () => {
    if (!me) { push({ name: 'login' }); return; }
    setBusy(true); setNote(null);
    try {
      const r = await api<{ already: boolean }>(`/me/draws/${d.id}/enter`, { method: 'POST' });
      setNote({ ok: true, text: r.already ? 'أنت مشترك في هذه القرعة من قبل.' : 'تم اشتراكك في القرعة. بالتوفيق! 🍀' });
      await Promise.all([my.reload(), list.reload()]);
    } catch (e) { setNote({ ok: false, text: errMsg(e) }); } finally { setBusy(false); }
  };

  const chip = (text: string, tone: 'plain' | 'ok' | 'warn' | 'gold' | 'info' = 'plain') => {
    const t = { plain: ['rgba(255,255,255,0.08)', '#DCE5EA'], ok: ['rgba(47,163,122,0.22)', '#6FE0B4'], warn: ['rgba(242,183,5,0.15)', '#FFD75E'], gold: [brand.gold, NIGHT], info: ['rgba(92,157,255,0.18)', '#A9CBFF'] }[tone];
    return <View key={text} style={{ backgroundColor: t[0], borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 }}><T v="tiny" color={t[1]}>{text}</T></View>;
  };
  const stateTone = d.state === 'open' ? 'ok' : d.state === 'drawn' ? 'gold' : 'warn';

  return (
    <View style={{ flex: 1, backgroundColor: NIGHT }}>
      {header}
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 16 }}>
        <View style={{ alignItems: 'center', gap: 8 }}>
          {draws.length > 1 && (
            <View style={{ flexDirection: row, flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
              {draws.map((x) => (
                <Pressable key={x.id} onPress={() => { setSel(x.id); setNote(null); }} accessibilityRole="tab" accessibilityState={{ selected: x.id === d.id }}
                  style={{ borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', paddingHorizontal: 12, paddingVertical: 6, backgroundColor: x.id === d.id ? '#FFFFFF' : 'transparent' }}>
                  <T v="tiny" color={x.id === d.id ? NIGHT : '#DCE5EA'}>{x.titleAr}</T>
                </Pressable>
              ))}
            </View>
          )}
          <T v="h1" color="#FFFFFF" center>{d.titleAr}</T>
          {!!d.descriptionAr && <T v="body" color="#C9D3D9" center>{d.descriptionAr}</T>}
          <View style={{ flexDirection: row, flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
            {chip(d.stateLabel, stateTone)}
            {chip(`${d.entriesCount} مشترك`)}
            {d.totalIqd > 0 && chip(`مجموع الجوائز ${formatIqd(d.totalIqd)}`)}
            {!!d.operatorsText && chip(`📶 ${d.operatorsText}`, 'info')}
          </View>
        </View>

        {d.status === 'open' && d.state === 'open' && (
          <View style={{ gap: 8 }}>
            <T v="small" color="#C9D3D9" center>{`السحب ${dateTime(d.drawAt)} بتوقيت بغداد`}</T>
            <Countdown at={d.drawAt} />
          </View>
        )}
        {d.state === 'waiting_goals' && <Banner>حلّ موعد السحب. تُجرى القرعة تلقائياً فور تحقيق أهداف الرعاة.</Banner>}
        {d.state === 'paused' && <Banner>القرعة متوقفة مؤقتاً من الإدارة.</Banner>}
        {d.status === 'drawn' && !animating && <Banner ok>{`سُحبت القرعة بين ${d.entriesCount} مشترك. مبروك للفائزين!`}</Banner>}
        {animating && reveal!.phase === 'shuffle' && (
          <View style={{ alignItems: 'center', gap: 8 }}><Football size={90} spin /><T v="h3" color={brand.gold} center>جارٍ خلط أسماء المشتركين…</T></View>
        )}
        {animating && current?.rank === 1 && <T v="h2" color={brand.gold} center>والجائزة الكبرى تذهب إلى…</T>}

        {grand && (
          <Pop on={just === 1}>
            <View style={[{ borderRadius: 22, borderWidth: 3, borderColor: TIER.grand, backgroundColor: '#13251F', paddingTop: 28, paddingBottom: 20, paddingHorizontal: 16, alignItems: 'center', gap: 8, shadowColor: brand.gold, shadowOpacity: 0.35, shadowRadius: 20, elevation: 6 }, glow(grand)]}>
              <View style={{ position: 'absolute', top: -14, alignSelf: 'center', backgroundColor: brand.gold, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 5 }}>
                <T v="smallB" color={NIGHT} center>{`🏆 ${grand.label}`}</T>
              </View>
              <View style={{ width: 88, height: 88, borderRadius: 44, borderWidth: 2, borderColor: 'rgba(242,183,5,0.5)', backgroundColor: 'rgba(242,183,5,0.12)', alignItems: 'center', justifyContent: 'center' }}>
                <Football size={60} spin={animating && current?.rank === 1} />
              </View>
              <T v="h1" size={26} color="#FFFFFF" center>{grand.titleAr}</T>
              {grand.amountIqd > 0 && <T v="num" size={24} color={brand.gold} center>{formatIqd(grand.amountIqd)}</T>}
              <SponsorLine p={grand} />
              <View style={{ alignSelf: 'stretch', marginTop: 6, paddingVertical: 10, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: grand.winner ? 'rgba(242,183,5,0.5)' : 'rgba(255,255,255,0.18)', backgroundColor: grand.winner ? 'rgba(242,183,5,0.1)' : 'rgba(255,255,255,0.04)' }}>
                <WinnerLine p={grand} hidden={hidden(grand)} mine={mine(grand)} big />
              </View>
            </View>
          </Pop>
        )}

        {podium.length > 0 && (
          <View style={{ flexDirection: row, gap: 10 }}>
            {podium.map((p) => (
              <View key={p.id} style={{ flex: 1 }}>
                <Pop on={just === p.rank}>
                  <View style={[{ borderRadius: 18, borderWidth: 2, borderColor: TIER[p.tier], backgroundColor: 'rgba(255,255,255,0.06)', paddingTop: 24, paddingBottom: 12, paddingHorizontal: 10, alignItems: 'center', gap: 4, minHeight: 190 }, glow(p)]}>
                    <View style={{ position: 'absolute', top: -16, alignSelf: 'center', width: 34, height: 34, borderRadius: 17, backgroundColor: TIER[p.tier], alignItems: 'center', justifyContent: 'center' }}>
                      <T v="num" size={16} color={p.tier === 'silver' ? NIGHT : '#FFFFFF'} center>{String(p.rank)}</T>
                    </View>
                    <T v="tiny" color={TIER[p.tier]} center>{p.label}</T>
                    <T v="h3" color="#FFFFFF" center>{p.titleAr}</T>
                    {p.amountIqd > 0 && <T v="num" color={TIER[p.tier]} center>{formatIqd(p.amountIqd)}</T>}
                    <SponsorLine p={p} />
                    <WinnerLine p={p} hidden={hidden(p)} mine={mine(p)} />
                  </View>
                </Pop>
              </View>
            ))}
          </View>
        )}

        {rest.length > 0 && (
          <View style={{ gap: 8 }}>
            {rest.map((p) => (
              <Pop key={p.id} on={just === p.rank}>
                <View style={[{ flexDirection: row, alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, backgroundColor: just === p.rank ? 'rgba(242,183,5,0.12)' : 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)' }, glow(p)]}>
                  <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' }}>
                    <T v="num" size={15} color="#FFFFFF" center>{String(p.rank)}</T>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={{ flexDirection: row, justifyContent: 'space-between', gap: 8 }}>
                      <T v="bodyB" color="#FFFFFF" style={{ flex: 1 }}>{p.titleAr}</T>
                      {p.amountIqd > 0 && <T v="num" size={14} color={brand.gold}>{formatIqd(p.amountIqd)}</T>}
                    </View>
                    {p.sponsor && <T v="tiny" color={MUTED}>{`من ${p.sponsor.nameAr}`}</T>}
                    {hidden(p) ? <Dots /> : p.winner ? <T v="smallB" color="#6FE0B4">{`${p.winner.name}${p.winner.phone ? ` · ${p.winner.phone}` : ''}${mine(p) ? ' — أنت الفائز! 🎉' : ''}`}</T> : null}
                  </View>
                </View>
              </Pop>
            ))}
          </View>
        )}

        {d.goals.length > 0 && d.status !== 'drawn' && (
          <View style={{ padding: 16, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', gap: 10 }}>
            <T v="h3" color="#FFFFFF">{`أهداف الرعاة${d.goalsMet ? ' ✓ تحققت' : ''}`}</T>
            <T v="small" color={MUTED}>تُجرى القرعة في موعدها بشرط تحقيق أهداف الرعاة الذين قدّموا الجوائز.</T>
            {d.goals.map((g) => (
              <View key={g.id} style={{ gap: 6 }}>
                <View style={{ flexDirection: row, justifyContent: 'space-between', gap: 8 }}>
                  <T v="small" color="#DCE5EA" style={{ flex: 1 }}>{`${g.label}${g.sponsor ? ` — ${g.sponsor.nameAr}` : ''}`}</T>
                  <T v="num" size={13} color="#DCE5EA">{`${g.progress} / ${g.target}`}</T>
                </View>
                <View style={{ height: 10, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.1)', overflow: 'hidden', flexDirection: row }}>
                  <View style={{ width: `${g.pct}%`, backgroundColor: g.met ? '#2FA37A' : brand.gold }} />
                </View>
              </View>
            ))}
          </View>
        )}

        {(d.status === 'open' || d.status === 'paused') && (
          <View style={{ gap: 10, alignItems: 'stretch' }}>
            {my.data?.entered ? <T v="bodyB" color="#6FE0B4" center>✓ أنت مشترك في هذه القرعة. سنرسل لك إشعاراً إن فزت.</T>
              : my.data && !my.data.eligible ? <T v="body" color="#FFB4BE" center>{my.data.reason ?? ''}</T>
              : <Button title={me ? 'اشترك في القرعة' : 'سجّل برقمك واشترك'} kind="gold" icon="check" busy={busy} disabled={d.status !== 'open'} onPress={enter} />}
            {note && <T v="small" color={note.ok ? '#6FE0B4' : '#FFB4BE'} center>{note.text}</T>}
            <T v="tiny" color={MUTED} center>{`الاشتراك مجاني ومرة واحدة لكل رقم هاتف${d.operatorsText ? ` · ${d.operatorsText}` : ''}.`}</T>
          </View>
        )}

        {d.status === 'drawn' && (
          <View style={{ gap: 10 }}>
            {my.data?.won && <T v="h3" color={brand.gold} center>{`🎉 مبروك! فزت بـ${my.data.won.label}: ${my.data.won.titleAr}. سنتواصل معك على رقمك.`}</T>}
            {!animating && order.length > 0 && <Button title="شاهد السحب مرة أخرى" kind="ghost" onPress={() => setReveal({ id: d.id, shown: 0, phase: 'shuffle' })} />}
            {d.proof && <T v="tiny" color={MUTED} center>{`نزاهة السحب: بذرة عشوائية لحظة السحب وبصمة ${d.proof.entriesCount} مشترك — التحقق في صفحة القرعة على الموقع.`}</T>}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function Banner({ children, ok }: { children: string; ok?: boolean }) {
  return (
    <View style={{ padding: 12, borderRadius: 12, borderWidth: 1, borderColor: ok ? 'rgba(111,224,180,0.3)' : 'rgba(242,183,5,0.3)', backgroundColor: ok ? 'rgba(47,163,122,0.14)' : 'rgba(242,183,5,0.1)' }}>
      <T v="small" color={ok ? '#BFF2DC' : '#FFE08A'} center>{children}</T>
    </View>
  );
}
