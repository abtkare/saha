'use client';
import { useEffect, useRef, useState } from 'react';
import {
  BUBBLE_SETTLE_MS, BUBBLE_SHOW_MS, BUBBLE_VIEWABLE_MS, bubbleDecide, bubbleReacted, bubbleShown, bubbleTouch, parseBubbleState,
  type BubbleAudience, type BubbleScreen, type BubbleState,
} from '@saha/shared';
import type { Banner } from '@/lib/api';
import { api, deviceId, getTokens } from '@/lib/client';

/**
 * فقاعة الراعي الدائم (الجلسة 24) — القواعد كاملة في docs/PLAN.md ← الجلسة 24 ومنطقها في @saha/shared.
 * • في منتصف الشاشة، بشكلها الكامل 5 ثوانٍ بعد اكتمال الانبثاق، ثم تنكمش.
 * • النقر عليها (أو زر «زيارة الراعي») يفتح موقع/حساب الراعي، و✕ (أو النقر خارجها أو Esc) يخفيها.
 * • لا تظهر فوق شاشة البداية ولا فوق إشعار منسدل، ولا والصفحة مخفية؛ تنتظر استقرار الشاشة ثانيتين.
 * • الحدود لكل جهاز (يوم بغداد): مرة في الجلسة، وفاصل وحد يومي حسب فئة المشاهد (مشجع/لاعب/مدير فريق/…).
 * • ودائماً شريحة ثابتة في الهيرو سلايدر — انظر withBannerSlides في hero-slider.tsx.
 */
const POP_MS = 600;
const OUT_MS = 450;
const KEY = 'saha_bubble_state';

const load = (): BubbleState => { try { return parseBubbleState(localStorage.getItem(KEY)); } catch { return parseBubbleState(null); } };
const save = (s: BubbleState) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* لا شيء */ } };

/** فئة المشاهد: من /me إن كان مسجلاً (تُحفظ للجلسة)، وإلا مشجع */
async function audience(): Promise<BubbleAudience> {
  if (!getTokens()) return 'fan';
  try { const c = sessionStorage.getItem('saha_aud'); if (c) return c as BubbleAudience; } catch { /* لا شيء */ }
  try {
    const me = await api<{ bubbleAudience?: BubbleAudience }>('/me');
    const a = me.bubbleAudience ?? 'fan';
    try { sessionStorage.setItem('saha_aud', a); } catch { /* لا شيء */ }
    return a;
  } catch { return 'fan'; }
}

export function bannerEvent(id: number, placement: 'bubble' | 'slide', type: 'impression' | 'click' | 'dismiss', screen?: BubbleScreen) {
  try {
    const t = getTokens()?.accessToken;
    void fetch(`/api/v1/home/banners/${id}/events`, {
      method: 'POST', keepalive: true,
      headers: { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}) },
      body: JSON.stringify({ placement, type, deviceId: deviceId(), ...(screen ? { screen } : {}) }),
    }).catch(() => undefined);
  } catch { /* القياس لا يعطّل الصفحة */ }
}

/** هل الشاشة جاهزة: شاشة البداية انتهت، لا إشعار منسدل ظاهر، والصفحة ظاهرة */
function screenFree(): boolean {
  if (document.hidden) return false;
  const sp = document.getElementById('splash');
  if (sp && !sp.classList.contains('out') && sp.style.display !== 'none') return false;
  if (document.querySelector('.nd-toast')) return false;
  if (document.body.classList.contains('locked')) return false;
  return true;
}

export function SponsorBubble({ banners, screen = 'home' }: { banners: Banner[] | null | undefined; screen?: BubbleScreen }) {
  const list = banners ?? [];
  const [b, setB] = useState<Banner | null>(null);
  const [phase, setPhase] = useState<'in' | 'out' | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const done = useRef(false);

  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  const close = () => {
    clear();
    setPhase('out');
    timers.current.push(setTimeout(() => { setPhase(null); setB(null); }, OUT_MS));
  };

  useEffect(() => {
    if (!list.length || done.current) return;
    let cancelled = false;
    let freeSince = 0;
    const started = Date.now();
    const tick = async () => {
      if (cancelled) return;
      if (Date.now() - started > 90_000) return; // لم تتح فرصة مناسبة — لا إصرار
      if (!screenFree()) { freeSince = 0; timers.current.push(setTimeout(tick, 400)); return; }
      if (!freeSince) freeSince = Date.now();
      if (Date.now() - freeSince < BUBBLE_SETTLE_MS) { timers.current.push(setTimeout(tick, 400)); return; }
      const aud = await audience();
      if (cancelled) return;
      const now = Date.now();
      const s = bubbleTouch(load(), now);
      const d = bubbleDecide(s, now, aud, screen, list.map((x) => x.id));
      if (!d.show) { save(s); done.current = true; return; }
      const pick = list.find((x) => x.id === d.bannerId)!;
      save(bubbleShown(s, now, pick.id));
      done.current = true;
      setB(pick); setPhase('in');
      timers.current.push(setTimeout(() => { if (!document.hidden) bannerEvent(pick.id, 'bubble', 'impression', screen); }, POP_MS + BUBBLE_VIEWABLE_MS));
      timers.current.push(setTimeout(() => {
        setPhase('out');
        timers.current.push(setTimeout(() => { setPhase(null); setB(null); }, OUT_MS));
      }, POP_MS + BUBBLE_SHOW_MS));
    };
    timers.current.push(setTimeout(tick, 400));
    return () => { cancelled = true; clear(); };
  }, [list.map((x) => x.id).join(','), screen]);

  useEffect(() => {
    if (!b) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') dismiss(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!b || !phase) return null;
  function dismiss() {
    if (!b || phase === 'out') return;
    bannerEvent(b.id, 'bubble', 'dismiss', screen);
    save(bubbleReacted(load(), Date.now(), 'dismiss'));
    close();
  }
  function visit() {
    if (!b?.linkUrl) return;
    bannerEvent(b.id, 'bubble', 'click', screen);
    save(bubbleReacted(load(), Date.now(), 'click'));
    close();
  }

  return <BubbleView b={b} phase={phase} onDismiss={dismiss} onVisit={visit} />;
}

/** شكل الفقاعة — مشترك بين الفقاعة الحقيقية ومعاينة اللوحة */
export function BubbleView({ b, phase, onDismiss, onVisit }: { b: Banner; phase: 'in' | 'out'; onDismiss: () => void; onVisit: () => void }) {
  const name = b.sponsor?.nameAr ?? b.labelAr;
  const tier = b.labelAr.includes('—') ? b.labelAr.split('—')[0].trim() : 'راعٍ دائم';
  const external = !!b.linkUrl && /^https:/.test(b.linkUrl);
  const body = (
    <>
      <span className="sb-ring" aria-hidden><span className="sb-img"><img src={b.imageUrl} alt="" /></span></span>
      <span className="sb-tier">◆ {tier}</span>
      <span className="sb-txt"><small>برعاية</small><b>{name}</b></span>
      {b.linkUrl && <span className="sb-cta">زيارة الراعي <span aria-hidden>←</span></span>}
      <span className="sb-shine" aria-hidden />
      <span className="sb-timer" aria-hidden style={{ animationDelay: `${POP_MS}ms`, animationDuration: `${BUBBLE_SHOW_MS}ms` }} />
    </>
  );
  return (
    <div className={`sb-overlay ${phase}`} onClick={onDismiss} role="dialog" aria-modal="false" aria-label={`برعاية ${name}`}>
      <div className={`sb-bubble ${phase}`} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="sb-x" aria-label="إخفاء" onClick={onDismiss}>✕</button>
        {b.linkUrl
          ? <a href={b.linkUrl} className="sb-body" onClick={onVisit} {...(external ? { target: '_blank', rel: 'noopener sponsored' } : {})}>{body}</a>
          : <div className="sb-body">{body}</div>}
      </div>
    </div>
  );
}

/** معاينة من اللوحة: نفس الشكل والمدة، بلا قياس ولا حدود */
export function BubblePreview({ banner, onDone }: { banner: Banner; onDone: () => void }) {
  const [phase, setPhase] = useState<'in' | 'out'>('in');
  useEffect(() => {
    const t1 = setTimeout(() => setPhase('out'), POP_MS + BUBBLE_SHOW_MS);
    const t2 = setTimeout(onDone, POP_MS + BUBBLE_SHOW_MS + OUT_MS);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []);
  const stop = () => { setPhase('out'); setTimeout(onDone, OUT_MS); };
  return <BubbleView b={banner} phase={phase} onDismiss={stop} onVisit={stop} />;
}
