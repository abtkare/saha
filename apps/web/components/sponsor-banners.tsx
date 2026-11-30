'use client';
import { useEffect, useState } from 'react';
import type { Banner } from '@/lib/api';

/** مدة ظهور فقاعة الراعي (الجلسة 23): تظهر وتختفي خلال 3 ثوانٍ */
export const BUBBLE_MS = 3000;
const DELAY_MS = 1400;

/**
 * الراعي الدائم (الجلسة 23): لم يعد لوحة ثابتة تحت السلايدر.
 * • فقاعة منبثقة أسفل الشاشة: صورة الراعي داخل حلقة ذهبية دوّارة، «برعاية» واسمه، ولمعة تمر عليها،
 *   تنبثق بارتداد ثم تنكمش وتختفي — 3 ثوانٍ كاملة، مرة عند فتح الصفحة. النقر يفتح موقع الراعي.
 * • ودائماً شريحة ثابتة في الهيرو سلايدر (شرائح الرعاة) — انظر bannerSlides في hero-slider.tsx.
 * الصورة والاسم والرابط تُغيَّر من اللوحة ← «الراعي الدائم» كما كانت.
 */
export function SponsorBubble({ banners }: { banners: Banner[] | null | undefined }) {
  const list = banners ?? [];
  const [b, setB] = useState<Banner | null>(null);
  const [phase, setPhase] = useState<'in' | 'out' | null>(null);

  useEffect(() => {
    if (!list.length) return;
    // راعٍ واحد في كل زيارة، بالتناوب إن تعددوا
    let k = 0;
    try { k = (Number(sessionStorage.getItem('saha_bubble')) || 0) % list.length; sessionStorage.setItem('saha_bubble', String(k + 1)); } catch { /* لا شيء */ }
    const pick = list[k];
    const t1 = setTimeout(() => { setB(pick); setPhase('in'); }, DELAY_MS);
    const t2 = setTimeout(() => setPhase('out'), DELAY_MS + BUBBLE_MS - 450);
    const t3 = setTimeout(() => { setPhase(null); setB(null); }, DELAY_MS + BUBBLE_MS);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, [list.map((x) => x.id).join(',')]);

  if (!b || !phase) return null;
  const name = b.sponsor?.nameAr ?? b.labelAr;
  const inner = (
    <>
      <span className="sb-ring" aria-hidden><span className="sb-img"><img src={b.imageUrl} alt="" /></span></span>
      <span className="sb-txt"><small>برعاية</small><b>{name}</b></span>
      <span className="sb-shine" aria-hidden />
      <svg className="sb-timer" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden><rect width="100" height="4" /></svg>
    </>
  );
  const cls = `sb-bubble ${phase}`;
  const external = !!b.linkUrl && /^https:/.test(b.linkUrl);
  return (
    <div className="sb-dock" role="complementary" aria-label={`برعاية ${name}`}>
      {b.linkUrl
        ? <a href={b.linkUrl} className={cls} {...(external ? { target: '_blank', rel: 'noopener sponsored' } : {})}>{inner}</a>
        : <div className={cls}>{inner}</div>}
    </div>
  );
}
