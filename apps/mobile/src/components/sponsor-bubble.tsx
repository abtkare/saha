/**
 * فقاعة الراعي الدائم في التطبيق (الجلسة 24) — نفس قواعد الموقع من @saha/shared، والتفاصيل في docs/PLAN.md ← الجلسة 24.
 * • الشاشة تطلب الفقاعة (<SponsorBubble screen=… />) والمضيف الواحد <BubbleHost /> فوق كل شيء يعرضها
 *   في منتصف الشاشة — فلا تختفي تحت بطاقة مفتوحة فوقها، ولا تُحسب وهي غير مرئية.
 * • لا تظهر أثناء شاشة البداية (المضيف يُركَّب بعدها) ولا فوق إشعار منسدل، ولا والتطبيق في الخلفية؛ وتنتظر ثانيتين.
 * • كاملة 5 ثوانٍ بعد الانبثاق؛ النقر يفتح الراعي، و✕ أو النقر خارجها يخفيها.
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, Image, Linking, Pressable, View, useWindowDimensions } from 'react-native';
import {
  BUBBLE_SETTLE_MS, BUBBLE_SHOW_MS, BUBBLE_VIEWABLE_MS, bubbleDecide, bubbleReacted, bubbleShown, bubbleTouch, parseBubbleState,
  type BubbleAudience, type BubbleScreen,
} from '@saha/shared';
import { api, deviceId } from '../api';
import { useAuth } from '../auth';
import { WEB_URL } from '../config';
import { useNav } from '../nav';
import { store } from '../storage';
import { T } from '../theme';
import type { Banner } from '../types';

const POP_MS = 600;
const OUT_MS = 420;
const absolute = (u: string) => (/^https?:/.test(u) ? u : `${WEB_URL}${u}`);

export async function bannerEvent(id: number, placement: 'bubble' | 'slide', type: 'impression' | 'click' | 'dismiss', screen?: BubbleScreen) {
  try { await api(`/home/banners/${id}/events`, { method: 'POST', body: { placement, type, deviceId: await deviceId(), ...(screen ? { screen } : {}) } }); } catch { /* القياس لا يوقف التطبيق */ }
}

// ───────────── إشارات بين الشاشات والمضيف ─────────────
type Req = { token: number; screen: BubbleScreen; banners: Banner[] };
let request: Req | null = null;
let dropVisible = false;
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
/** drop-notes.tsx يخبر المضيف بوجود إشعار منسدل ظاهر */
export function setDropVisible(v: boolean) { if (dropVisible !== v) { dropVisible = v; emit(); } }

/** تطلب الشاشة الفقاعة ما دامت مفتوحة (لا ترسم شيئاً بنفسها) */
export function SponsorBubble({ banners, screen = 'home' }: { banners: Banner[] | null | undefined; screen?: BubbleScreen }) {
  const ids = (banners ?? []).map((b) => b.id).join(',');
  useEffect(() => {
    if (!banners?.length) return;
    const mine: Req = { token: ++seq, screen, banners };
    request = mine; emit();
    return () => { if (request?.token === mine.token) { request = null; emit(); } };
  }, [ids, screen]);
  return null;
}

/** المضيف: يُركَّب مرة في App.tsx بعد شاشة البداية، فوق التبويبات والبطاقات */
export function BubbleHost() {
  const { me } = useAuth();
  const { openPath } = useNav();
  const { width } = useWindowDimensions();
  const [, force] = useState(0);
  const [b, setB] = useState<{ banner: Banner; screen: BubbleScreen } | null>(null);
  const decided = useRef(new Set<number>());
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const fade = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;
  const shine = useRef(new Animated.Value(0)).current;
  const timer = useRef(new Animated.Value(1)).current;
  const closing = useRef(false);

  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    const sub = AppState.addEventListener('change', l);
    return () => { listeners.delete(l); sub.remove(); };
  }, []);

  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => () => clear(), []);

  // هل نعرض الآن؟ طلب قائم لم يُقرَّر، بلا إشعار منسدل، والتطبيق ظاهر — ثم ثانيتان من الاستقرار
  const req = request;
  const ready = !!req && !b && !dropVisible && AppState.currentState === 'active' && !decided.current.has(req.token);
  useEffect(() => {
    if (!ready || !req) return;
    const t = setTimeout(async () => {
      if (request?.token !== req.token || dropVisible || AppState.currentState !== 'active') return;
      decided.current.add(req.token);
      const audience = ((me as { bubbleAudience?: BubbleAudience } | null)?.bubbleAudience) ?? 'fan';
      const now = Date.now();
      const s = bubbleTouch(parseBubbleState(await store.get('bubble')), now);
      const d = bubbleDecide(s, now, audience, req.screen, req.banners.map((x) => x.id));
      if (!d.show) { await store.set('bubble', JSON.stringify(s)); return; }
      const banner = req.banners.find((x) => x.id === d.bannerId)!;
      await store.set('bubble', JSON.stringify(bubbleShown(s, now, banner.id)));
      show(banner, req.screen);
    }, BUBBLE_SETTLE_MS);
    return () => clearTimeout(t);
  }, [ready, req?.token]);

  function show(banner: Banner, screen: BubbleScreen) {
    closing.current = false;
    setB({ banner, screen });
    fade.setValue(0); pop.setValue(0); spin.setValue(0); shine.setValue(0); timer.setValue(1);
    Animated.timing(fade, { toValue: 1, duration: 300, useNativeDriver: true }).start();
    Animated.spring(pop, { toValue: 1, friction: 6, tension: 80, useNativeDriver: true }).start();
    Animated.loop(Animated.timing(spin, { toValue: 1, duration: 2400, easing: Easing.linear, useNativeDriver: true })).start();
    Animated.timing(shine, { toValue: 1, duration: 1400, delay: POP_MS, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start();
    Animated.timing(timer, { toValue: 0, duration: BUBBLE_SHOW_MS, delay: POP_MS, easing: Easing.linear, useNativeDriver: true }).start();
    timers.current.push(setTimeout(() => { if (AppState.currentState === 'active') void bannerEvent(banner.id, 'bubble', 'impression', screen); }, POP_MS + BUBBLE_VIEWABLE_MS));
    timers.current.push(setTimeout(hide, POP_MS + BUBBLE_SHOW_MS));
  }

  function hide() {
    if (closing.current) return;
    closing.current = true;
    clear();
    Animated.parallel([
      Animated.timing(pop, { toValue: 0, duration: OUT_MS, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
      Animated.timing(fade, { toValue: 0, duration: OUT_MS, useNativeDriver: true }),
    ]).start(() => { spin.stopAnimation(); setB(null); });
  }

  async function react(action: 'click' | 'dismiss') {
    if (!b || closing.current) return;
    void bannerEvent(b.banner.id, 'bubble', action, b.screen);
    await store.set('bubble', JSON.stringify(bubbleReacted(parseBubbleState(await store.get('bubble')), Date.now(), action)));
  }

  function visit() {
    if (!b?.banner.linkUrl) return;
    void react('click');
    const href = b.banner.linkUrl;
    hide();
    if (/^https?:/.test(href)) {
      const local = href.replace(/^https?:\/\/[^/]+/, '');
      if (href.startsWith(WEB_URL) && openPath(local)) return;
      void Linking.openURL(href);
    } else openPath(href);
  }
  function dismiss() { void react('dismiss'); hide(); }

  if (!b) return null;
  const { banner } = b;
  const name = banner.sponsor?.nameAr ?? banner.labelAr;
  const tier = banner.labelAr.includes('—') ? banner.labelAr.split('—')[0].trim() : 'راعٍ دائم';
  const cardW = Math.min(330, width - 48);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, zIndex: 900, elevation: 30, opacity: fade, alignItems: 'center', justifyContent: 'center' }}>
      <Pressable onPress={dismiss} accessibilityLabel="إخفاء" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(14,26,36,0.45)' }} />
      <Animated.View style={{ width: cardW, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }}>
        <View style={{ borderRadius: 30, overflow: 'hidden', backgroundColor: '#0E1A24', borderWidth: 1, borderColor: 'rgba(242,183,5,0.5)',
          shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 24, shadowOffset: { width: 0, height: 14 } }}>
          <Pressable onPress={visit} disabled={!banner.linkUrl} accessibilityRole={banner.linkUrl ? 'link' : 'text'} accessibilityLabel={`برعاية ${name}`}
            style={{ alignItems: 'center', gap: 10, paddingTop: 30, paddingBottom: 24, paddingHorizontal: 22 }}>
            <View style={{ width: 112, height: 112, alignItems: 'center', justifyContent: 'center' }}>
              <Animated.View style={{ position: 'absolute', width: 112, height: 112, borderRadius: 56, borderWidth: 4, borderColor: '#F2B705', borderTopColor: '#FFF1B8', borderBottomColor: '#B07F00', transform: [{ rotate }] }} />
              <View style={{ width: 98, height: 98, borderRadius: 49, overflow: 'hidden', backgroundColor: '#0E1A24' }}>
                <Image source={{ uri: absolute(banner.imageUrl) }} resizeMode="cover" style={{ width: 98, height: 98 }} />
              </View>
            </View>
            <View style={{ marginTop: 4, paddingVertical: 3, paddingHorizontal: 12, borderRadius: 999, backgroundColor: 'rgba(242,183,5,0.16)' }}>
              <T v="tiny" size={12} color="#F2B705">◆ {tier}</T>
            </View>
            <T v="tiny" size={12} color="rgba(255,255,255,0.7)">برعاية</T>
            <T v="h2" size={20} color="#FFFFFF" style={{ textAlign: 'center' }}>{name}</T>
            {!!banner.linkUrl && (
              <View style={{ marginTop: 6, paddingVertical: 11, paddingHorizontal: 22, borderRadius: 999, backgroundColor: '#F2B705' }}>
                <T v="smallB" size={15} color="#0E1A24">زيارة الراعي ←</T>
              </View>
            )}
          </Pressable>
          <Animated.View pointerEvents="none" style={{ position: 'absolute', top: -40, bottom: -40, width: 70, backgroundColor: 'rgba(255,255,255,0.14)',
            transform: [{ translateX: shine.interpolate({ inputRange: [0, 1], outputRange: [-140, cardW + 140] }) }, { rotate: '18deg' }] }} />
          <Animated.View pointerEvents="none" style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 4, backgroundColor: '#F2B705', transform: [{ scaleX: timer }] }} />
          <Pressable onPress={dismiss} accessibilityRole="button" accessibilityLabel="إخفاء" hitSlop={10}
            style={{ position: 'absolute', top: 12, end: 12, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' }}>
            <T v="smallB" size={16} color="#FFFFFF">✕</T>
          </Pressable>
        </View>
      </Animated.View>
    </Animated.View>
  );
}
