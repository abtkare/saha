/**
 * الإشعارات المنسدلة داخل التطبيق (الجلسة 23): كل إشعار جديد ينزل فوراً من أعلى الشاشة بشكل إشعارات الآيفون
 * (أيقونة ساحة، العنوان، النص، «الآن») ويختفي بعد 6 ثوانٍ. يُغلق بالسحب للأعلى، والضغط يفتح وجهته ويعلّمه مقروءاً.
 * مصدران معاً: إشعار الهاتف لحظة وصوله والتطبيق مفتوح (Expo Push)، وسؤال خفيف للخادم كل 5 ثوانٍ
 * (لمن لم يفعّل إشعارات الهاتف أو في Expo Go) — والرقم يمنع ظهور الإشعار مرتين.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Easing, PanResponder, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api';
import { useAuth } from '../auth';
import { useNav } from '../nav';
import { onForegroundNotification, pathFromData } from '../push';
import { row, T, useTheme } from '../theme';
import { Mark } from './icons';
import { setDropVisible } from './sponsor-bubble';

const POLL_MS = 5000;
const SHOW_MS = 6000;

interface Note { id: number; titleAr: string; bodyAr: string; data: Record<string, unknown> | null; readAt: string | null; createdAt: string }
interface Drop { key: string; id: number | null; title: string; body: string; data: Record<string, unknown> | null }

export function DropNotes() {
  const { me, reloadUnread } = useAuth();
  const { openPath } = useNav();
  const [queue, setQueue] = useState<Drop[]>([]);
  const last = useRef<number | null>(null);
  const seen = useRef(new Set<number>());
  const busy = useRef(false);

  const add = useCallback((d: Drop) => {
    if (d.id !== null) {
      if (seen.current.has(d.id)) return;
      seen.current.add(d.id);
      if (last.current !== null && d.id > last.current) last.current = d.id;
    }
    setQueue((q) => [...q.filter((x) => x.key !== d.key), d].slice(-3));
    void reloadUnread();
  }, [reloadUnread]);

  const poll = useCallback(async () => {
    if (!me || busy.current || AppState.currentState !== 'active') return;
    busy.current = true;
    try {
      if (last.current === null) {
        const r = await api<{ items: Note[] }>('/me/notifications?after=0&limit=1');
        last.current = r.items[0]?.id ?? 0;
        return;
      }
      const r = await api<{ items: Note[] }>(`/me/notifications?after=${last.current}&limit=5`);
      for (const n of [...r.items].sort((a, b) => a.id - b.id)) {
        add({ key: `n${n.id}`, id: n.id, title: n.titleAr, body: n.bodyAr, data: n.data });
        last.current = Math.max(last.current ?? 0, n.id);
      }
    } catch { /* نحاول في الدورة التالية */ } finally { busy.current = false; }
  }, [me, add]);

  // فقاعة الراعي لا تظهر فوق إشعار منسدل (الجلسة 24)
  useEffect(() => { setDropVisible(queue.length > 0); }, [queue.length]);

  // حساب جديد (دخول/خروج) ← نقطة بداية جديدة
  useEffect(() => { last.current = null; seen.current.clear(); setQueue([]); }, [me?.id]);

  useEffect(() => {
    if (!me) return;
    void poll();
    const t = setInterval(() => void poll(), POLL_MS);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void poll(); });
    return () => { clearInterval(t); sub.remove(); };
  }, [me, poll]);

  // إشعار الهاتف لحظة وصوله والتطبيق مفتوح: يظهر فوراً دون انتظار الدورة
  useEffect(() => onForegroundNotification((n) => {
    const id = typeof n.data?.notificationId === 'number' ? (n.data.notificationId as number) : null;
    add({ key: id ? `n${id}` : `p${Date.now()}`, id, title: n.title, body: n.body, data: n.data });
  }), [add]);

  const open = (d: Drop) => {
    setQueue((q) => q.filter((x) => x.key !== d.key));
    if (d.id) void api(`/me/notifications/${d.id}/read`, { method: 'POST' }).then(() => reloadUnread()).catch(() => undefined);
    openPath(pathFromData(d.data) ?? '/notifications');
  };

  if (!queue.length) return null;
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 100, elevation: 100 }} pointerEvents="box-none">
      {queue.map((d, i) => (
        <DropCard key={d.key} d={d} index={queue.length - 1 - i} onOpen={() => open(d)} onGone={() => setQueue((q) => q.filter((x) => x.key !== d.key))} />
      ))}
    </View>
  );
}

function DropCard({ d, index, onOpen, onGone }: { d: Drop; index: number; onOpen: () => void; onGone: () => void }) {
  const { c } = useTheme();
  const inset = useSafeAreaInsets();
  const y = useRef(new Animated.Value(-180)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const timer = useRef(new Animated.Value(1)).current;
  const goneRef = useRef(onGone);
  goneRef.current = onGone;

  const hide = useCallback(() => {
    Animated.timing(y, { toValue: -200, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => goneRef.current());
  }, [y]);

  useEffect(() => {
    Animated.spring(y, { toValue: 0, friction: 7, tension: 70, useNativeDriver: true }).start();
    Animated.timing(timer, { toValue: 0, duration: SHOW_MS, easing: Easing.linear, useNativeDriver: true }).start();
    const t = setTimeout(hide, SHOW_MS);
    return () => clearTimeout(t);
  }, [y, timer, hide]);

  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6,
    onPanResponderMove: (_, g) => drag.setValue(Math.min(0, g.dy)),
    onPanResponderRelease: (_, g) => {
      if (g.dy < -30 || g.vy < -0.5) hide();
      else Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start();
    },
  }), [drag, hide]);

  // البطاقات الأقدم تصغر قليلاً وتنزل تحت الأحدث (مثل كومة إشعارات الآيفون)
  const top = inset.top + 8 + index * 10;
  const scale = 1 - index * 0.04;
  return (
    <Animated.View {...pan.panHandlers}
      style={{ position: 'absolute', top, left: 10, right: 10, transform: [{ translateY: Animated.add(y, drag) }, { scale }], zIndex: 10 - index,
        borderRadius: 24, backgroundColor: c.dark ? 'rgba(22,36,46,0.97)' : 'rgba(250,248,243,0.98)', borderWidth: 1, borderColor: c.dark ? 'rgba(255,255,255,0.08)' : 'rgba(14,26,36,0.06)',
        shadowColor: '#0E1A24', shadowOpacity: 0.28, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 12, overflow: 'hidden' }}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`إشعار: ${d.title}. ${d.body}`} accessibilityLiveRegion="polite"
        style={{ flexDirection: row, alignItems: 'center', gap: 11, paddingVertical: 12, paddingHorizontal: 14 }}>
        <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: '#0B6E4F', alignItems: 'center', justifyContent: 'center' }}>
          <Mark size={28} color="#FFFFFF" />
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <View style={{ flexDirection: row, justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <T v="bodyB" size={14} numberOfLines={1} style={{ flex: 1 }}>{d.title}</T>
            <T v="tiny" muted>الآن</T>
          </View>
          <T v="small" size={13} numberOfLines={2} color={c.ink}>{d.body}</T>
        </View>
      </Pressable>
      <Animated.View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 3, backgroundColor: '#F2B705', transform: [{ scaleX: timer }] }} />
    </Animated.View>
  );
}
