'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RESULT_STATUS_LABELS } from '@saha/shared';
import type { Banner, Hero, HeroSlide, MatchItem } from '@/lib/api';
import { deviceId } from '@/lib/client';
import { bannerEvent } from './sponsor-banners';
import { kickoffTime, scoreText } from '@/lib/format';
import { Crest } from './cards';
import { AppPitch } from './app-ui';

const AUTO_MS = 6000;

/** تسجيل ظهور/نقرة — الخادم يحسب مرة واحدة لكل جهاز في اليوم، والنقرة بعد ظهور فقط */
function track(id: number, type: 'impression' | 'click') {
  // شريحة الراعي الدائم (معرّفها -1000 - رقم اللوحة) تُقاس في banner_events (الجلسة 24)
  if (id <= -1000) { bannerEvent(-1000 - id, 'slide', type); return; }
  if (id < 0) return; // «مباراة اليوم» البديلة ليست في جدول الشرائح
  try {
    void fetch(`/api/v1/hero/${id}/events`, {
      method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type, deviceId: deviceId() }),
    }).catch(() => undefined);
  } catch { /* القياس لا يعطّل الصفحة */ }
}

/** شريحة المباراة — نفس MatchSlide في التطبيق: أرضية خضراء بخطوط الملعب، شارتان، الشعاران والنتيجة البيضاء */
function MatchSlide({ m, label }: { m: NonNullable<HeroSlide['match']> | MatchItem; label: string }) {
  const live = m.resultStatus === 'scheduled' && !!m.liveText;
  const status = m.resultStatus === 'scheduled' ? (live ? 'جارية الآن' : RESULT_STATUS_LABELS.scheduled) : `نتيجة ${RESULT_STATUS_LABELS[m.resultStatus]}`;
  const pens = 'homePens' in m && m.homePens !== null && m.awayPens !== null ? `ركلات الترجيح ${m.homePens} – ${m.awayPens}` : null;
  const foot = live ? m.liveText : pens ?? [m.venue, kickoffTime(m.kickoffAt)].filter(Boolean).join(' · ');
  return (
    <>
      <AppPitch />
      <span className="hs-in">
        <span className="hs-row"><span className="chip glass">{label}</span><span className={`hs-status st-${m.resultStatus}`}>{status}</span></span>
        <span className="hs-vs">
          <span className="hs-team"><Crest team={m.homeTeam} size="lg" /><b>{m.homeTeam.nameAr}</b></span>
          <span className="num hs-score">{scoreText(m)}</span>
          <span className="hs-team"><Crest team={m.awayTeam} size="lg" /><b>{m.awayTeam.nameAr}</b></span>
        </span>
        <span className="hs-foot">{foot}</span>
      </span>
    </>
  );
}

function ImageSlide({ s }: { s: HeroSlide }) {
  // كما في التطبيق: أرضية الملعب ترسم دائماً، والصورة (إن وُجدت وحُمّلت) فوقها
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [s.imageUrl]);
  const chip = s.sponsored ? <span className="chip gold">برعاية{s.sponsor ? ` ${s.sponsor.nameAr}` : ''}</span>
    : s.type === 'tournament' ? <span className="chip gold">البطولات</span> : s.type === 'news' ? <span className="chip glass">خبر</span> : null;
  return (
    <>
      <AppPitch />
      {s.imageUrl && !failed && <img src={s.imageUrl} alt="" className="slide-bg" onError={() => setFailed(true)} />}
      <span className="hs-shade" aria-hidden="true" />
      <span className="hs-in end">
        {chip}
        <b className="hs-title">{s.titleAr}</b>
        {s.subtitleAr && <span className="hs-sub">{s.subtitleAr}</span>}
      </span>
    </>
  );
}

/** شريحة الراعي بلا صورة: خلفية ليلية وشارة «برعاية» ذهبية */
function SponsorSlide({ s }: { s: HeroSlide }) {
  return (
    <span className="hs-in end">
      <span className="chip gold hs-corner">برعاية</span>
      <b className="hs-title">{s.sponsor?.nameAr ?? s.titleAr}</b>
      <span className="hs-sub">{s.subtitleAr ?? s.titleAr}</span>
    </span>
  );
}

/** شريحة الراعي الدائم: الصورة كاملة (16:9) على خلفية ليلية وشارة «الراعي الماسي» */
function BannerSlide({ s }: { s: HeroSlide }) {
  return (
    <>
      {s.imageUrl && <img src={s.imageUrl} alt={s.titleAr} className="slide-bg" />}
      <span className="hs-banner-chip">{s.subtitleAr ?? 'راعٍ دائم'}</span>
    </>
  );
}

/**
 * الراعي الدائم (الجلسة 23) شريحةً ثابتة في السلايدر — دائماً موجودة مع شرائح الرعاة:
 * توضع قبل أول شريحة راعٍ، أو بعد الشريحة الأولى إن لم توجد شرائح رعاة. معرّفها سالب (لا تُقاس في جدول الشرائح).
 */
export function withBannerSlides(slides: HeroSlide[], banners: Banner[] | null | undefined): HeroSlide[] {
  if (!banners?.length) return slides;
  const extra: HeroSlide[] = banners.map((b) => ({
    id: -1000 - b.id, type: 'sponsor', titleAr: b.labelAr, subtitleAr: diamondLabel(b.labelAr),
    imageUrl: b.imageUrl, linkUrl: b.linkUrl, sponsored: true,
    sponsor: b.sponsor ? { id: b.sponsor.id, nameAr: b.sponsor.nameAr, logoUrl: null, website: null } : null,
    tournament: null, match: null,
  }));
  const at = slides.findIndex((s) => s.sponsored || s.type === 'sponsor');
  const pos = at >= 0 ? at : Math.min(1, slides.length);
  return [...slides.slice(0, pos), ...extra, ...slides.slice(pos)];
}
/** «الراعي الماسي — جمعية…» ← «الراعي الماسي» */
const diamondLabel = (label: string) => (label.includes('—') ? label.split('—')[0].trim() : 'راعٍ دائم');
const isBanner = (s: HeroSlide) => s.id <= -1000;

function slideHref(s: HeroSlide): string | null {
  if (s.linkUrl) return s.linkUrl;
  if (s.type === 'match' && s.match) return `/matches/${s.match.id}`;
  if (s.tournament) return `/tournaments/${s.tournament.slug}`;
  if (s.type === 'sponsor' && s.sponsor?.website) return s.sponsor.website;
  return null;
}

/**
 * الهيرو سلايدر — يحل محل بطاقة «مباراة اليوم» في الهيرو بنفس مكانها وحجمها.
 * شريحة المباراة بتصميم .card.live نفسه، والشرائح الأخرى 16:9 بتدرّج داكن وشارة «برعاية» ذهبية.
 * يتحدث كل refreshSeconds، ويقيس الظهور والنقر. إن لم توجد شرائح تبقى بطاقة «مباراة اليوم» كما في التصميم.
 */
export function HeroSlider({ initialHero, fallback, banners }: { initialHero: Hero | null; fallback: { match: MatchItem; label: string } | null; banners?: Banner[] | null }) {
  const [heroSlides, setSlides] = useState<HeroSlide[]>(initialHero?.slides ?? []);
  // بلا شرائح من اللوحة: «مباراة اليوم» البديلة ثم الراعي الدائم
  const slides = useMemo(
    () => withBannerSlides(heroSlides.length || !fallback || !banners?.length ? heroSlides : [fallbackSlide(fallback.match)], banners),
    [heroSlides, fallback, banners],
  );
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const seen = useRef(new Set<number>());
  const touch = useRef<number | null>(null);
  const n = slides.length;
  const cur = n ? Math.min(i, n - 1) : 0;

  const go = useCallback((d: number) => setI((x) => (n ? (Math.min(x, n - 1) + d + n) % n : 0)), [n]);

  // تحديث الشرائح دورياً (النتيجة النصية لمباراة اليوم)
  useEffect(() => {
    const every = Math.max(10, initialHero?.refreshSeconds ?? 30) * 1000;
    const t = setInterval(async () => {
      if (document.hidden) return;
      try {
        const res = await fetch('/api/v1/home/hero', { cache: 'no-store' });
        if (res.ok) setSlides(((await res.json()) as Hero).slides);
      } catch { /* نحاول في الدورة التالية */ }
    }, every);
    return () => clearInterval(t);
  }, [initialHero?.refreshSeconds]);

  // التقليب التلقائي (يتوقف عند اللمس أو المرور بالفأرة أو تقليل الحركة)
  useEffect(() => {
    if (n < 2 || paused) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => { if (!document.hidden) go(1); }, AUTO_MS);
    return () => clearInterval(t);
  }, [n, paused, go]);

  // ظهور الشريحة الحالية — مرة في الصفحة، والخادم يمنع التكرار في اليوم
  useEffect(() => {
    const s = slides[cur];
    if (!s || document.hidden || seen.current.has(s.id)) return;
    seen.current.add(s.id);
    track(s.id, 'impression');
  }, [cur, slides]);

  if (!n) {
    if (!fallback) return null;
    return (
      <div className="slider">
        <div className="slides"><a href={`/matches/${fallback.match.id}`} className="hs-card t-match on" aria-label={`${fallback.match.homeTeam.nameAr} ${scoreText(fallback.match)} ${fallback.match.awayTeam.nameAr}`}>
          <MatchSlide m={fallback.match} label={fallback.label} />
        </a></div>
      </div>
    );
  }

  return (
    <div
      className="slider" aria-roledescription="carousel" aria-label="شرائح ساحة"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)} onBlurCapture={() => setPaused(false)}
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; setPaused(true); }}
      onTouchEnd={(e) => {
        const start = touch.current; touch.current = null;
        if (start === null) return;
        const dx = e.changedTouches[0].clientX - start;
        if (Math.abs(dx) > 40) go(dx > 0 ? 1 : -1); // الاتجاه من اليمين لليسار
      }}
    >
      <div className="slides">
        {slides.map((s, k) => {
          const href = slideHref(s);
          const external = !!href && /^https:/.test(href);
          const kind = isBanner(s) ? 'banner' : s.type === 'match' && s.match ? 'match' : s.type === 'sponsor' && !s.imageUrl ? 'sponsor' : 'image';
          const cls = `hs-card t-${kind}${k === cur ? ' on' : ''}`;
          const round = (s.match as { round?: number | null } | null)?.round;
          const roundLabel = round ? `مباراة اليوم · الجولة ${round}` : 'مباراة اليوم';
          const body = kind === 'banner' ? <BannerSlide s={s} /> : kind === 'match' ? <MatchSlide m={s.match!} label={s.id === -1 && fallback ? fallback.label : roundLabel} /> : kind === 'sponsor' ? <SponsorSlide s={s} /> : <ImageSlide s={s} />;
          const label = `${k + 1} من ${n}`;
          return href ? (
            <a key={s.id} href={href} className={cls} aria-hidden={k !== cur} tabIndex={k === cur ? 0 : -1} aria-label={`${s.titleAr} — ${label}`}
              {...(external ? { target: '_blank', rel: 'noopener sponsored' } : {})} onClick={() => track(s.id, 'click')}>{body}</a>
          ) : (
            <article key={s.id} className={cls} aria-hidden={k !== cur} aria-label={label}>{body}</article>
          );
        })}
      </div>
      {n > 1 && (
        <div className="dots" role="tablist" aria-label="اختر الشريحة">
          {slides.map((s, k) => (
            <button key={s.id} type="button" role="tab" aria-selected={k === cur} aria-label={`الشريحة ${k + 1}`} onClick={() => setI(k)} />
          ))}
        </div>
      )}
    </div>
  );
}

/** «مباراة اليوم» البديلة كشريحة (حين لا توجد شرائح من اللوحة ويوجد راعٍ دائم) */
function fallbackSlide(m: MatchItem): HeroSlide {
  return {
    id: -1, type: 'match', titleAr: `${m.homeTeam.nameAr} × ${m.awayTeam.nameAr}`, subtitleAr: null, imageUrl: null, linkUrl: `/matches/${m.id}`,
    sponsored: false, sponsor: null, tournament: null,
    match: { ...m, homePens: m.homePens ?? null, awayPens: m.awayPens ?? null, liveTextAt: null, tournament: { id: m.tournament?.id ?? 0, nameAr: m.tournament?.nameAr ?? '', slug: m.tournament?.slug ?? '' } },
  };
}
