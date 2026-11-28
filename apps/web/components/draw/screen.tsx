'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TIMEZONE, formatIqd } from '@saha/shared';
import { PhoneLogin, useSessionState } from '@/components/auth';
import { api } from '@/lib/client';
import type { DrawPrize, DrawView, MyDrawStatus } from '@/lib/api';
import { Football } from './football';

const fullDate = new Intl.DateTimeFormat('ar-IQ-u-nu-latn', { timeZone: TIMEZONE, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const pad = (n: number) => String(n).padStart(2, '0');

/** ترتيب الكشف أثناء عرض السحب: من الجائزة العاشرة صعوداً، والكبرى أخيراً */
const STEP_MS: Record<DrawPrize['tier'], number> = { regular: 750, bronze: 1500, silver: 1600, grand: 2800 };
const SHUFFLE_MS = 1800;

function seenKey(id: number) { return `saha_draw_seen_${id}`; }
function wasSeen(id: number) { try { return localStorage.getItem(seenKey(id)) === '1'; } catch { return true; } }
function markSeen(id: number) { try { localStorage.setItem(seenKey(id), '1'); } catch { /* التخزين غير متاح */ } }

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

function Countdown({ at }: { at: string }) {
  const now = useNow();
  const left = Math.max(0, new Date(at).getTime() - now);
  const s = Math.floor(left / 1000);
  const parts = [[Math.floor(s / 86400), 'يوم'], [Math.floor((s % 86400) / 3600), 'ساعة'], [Math.floor((s % 3600) / 60), 'دقيقة'], [s % 60, 'ثانية']] as const;
  return (
    <div className="dr-count" role="timer" aria-label="الوقت المتبقي للسحب">
      {parts.map(([v, l]) => <span key={l}><b className="num">{pad(v)}</b><small>{l}</small></span>)}
    </div>
  );
}

/** 40 قصاصة ذهبية وخضراء وبيضاء بمواضع ثابتة */
const CONFETTI = Array.from({ length: 40 }, (_, i) => ({ x: (i * 37) % 100, d: (i * 53) % 900, r: (i * 71) % 360, c: ['#F2B705', '#FFFFFF', '#2FA37A', '#FFD75E'][i % 4] }));
function Confetti() {
  return <div className="dr-confetti" aria-hidden="true">{CONFETTI.map((p, i) => <i key={i} style={{ left: `${p.x}%`, animationDelay: `${p.d}ms`, background: p.c, transform: `rotate(${p.r}deg)` }} />)}</div>;
}

function Sponsor({ p }: { p: DrawPrize }) {
  if (!p.sponsor) return null;
  return (
    <span className="dr-sponsor">
      {p.sponsor.logoUrl && <img src={p.sponsor.logoUrl} alt="" />}
      <span>مقدّمة من <b>{p.sponsor.nameAr}</b></span>
    </span>
  );
}

function Winner({ p, hidden, mine }: { p: DrawPrize; hidden: boolean; mine: boolean }) {
  if (hidden) return <span className="dr-winner pending" aria-label="يُكشف الآن"><i /><i /><i /></span>;
  if (!p.winner) return <span className="dr-winner empty">{'الفائز يُعلن عند السحب'}</span>;
  return (
    <span className={`dr-winner${mine ? ' mine' : ''}`}>
      <b>{p.winner.name}</b>
      {p.winner.phone && <small className="num" dir="ltr">{p.winner.phone}</small>}
      {mine && <em>أنت الفائز! 🎉</em>}
    </span>
  );
}

/** شاشة قرعة المشجعين: الجوائز العشر بثلاث فئات تصميم، الأهداف، الاشتراك، وعرض السحب المتحرك */
export function DrawScreen({ initial, onClose }: { initial: DrawView[]; onClose?: () => void }) {
  const s = useSessionState();
  const [draws, setDraws] = useState(initial);
  const [sel, setSel] = useState(initial[0]?.id ?? 0);
  const [my, setMy] = useState<MyDrawStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [login, setLogin] = useState(false);
  const [reveal, setReveal] = useState<{ id: number; shown: number; phase: 'shuffle' | 'show' | 'done' } | null>(null);
  const prev = useRef(new Map(initial.map((d) => [d.id, d.status])));
  const d = draws.find((x) => x.id === sel) ?? draws[0];

  const load = useCallback(async () => {
    try {
      const r = await api<{ draws: DrawView[] }>('/draws', { auth: false });
      setDraws(r.draws);
      for (const x of r.draws) {
        if (prev.current.get(x.id) && prev.current.get(x.id) !== 'drawn' && x.status === 'drawn') { setSel(x.id); setReveal({ id: x.id, shown: 0, phase: 'shuffle' }); }
        prev.current.set(x.id, x.status);
      }
    } catch { /* نبقي آخر بيانات */ }
  }, []);

  // التحديث: كل 15 ثانية، وكل 4 ثوانٍ قرب موعد السحب أو عند انتظار الأهداف
  const near = d && d.status === 'open' && (d.state === 'waiting_goals' || new Date(d.drawAt).getTime() - Date.now() < 3 * 60_000);
  useEffect(() => { const t = setInterval(() => void load(), near ? 4000 : 15000); return () => clearInterval(t); }, [load, near]);

  const loadMy = useCallback(async () => {
    if (!s.me || !d) { setMy(null); return; }
    try { setMy(await api<MyDrawStatus>(`/me/draws/${d.id}`)); } catch { setMy(null); }
  }, [s.me, d?.id, d?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void loadMy(); }, [loadMy]);

  // أول مشاهدة لقرعة مسحوبة في هذا المتصفح: يُعرض السحب متحركاً مرة واحدة
  useEffect(() => {
    if (d?.status === 'drawn' && !reveal && !wasSeen(d.id) && d.prizes.some((p) => p.winner)) setReveal({ id: d.id, shown: 0, phase: 'shuffle' });
  }, [d?.id, d?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const order = useMemo(() => (d ? [...d.prizes].filter((p) => p.winner).sort((a, b) => b.rank - a.rank) : []), [d]);
  useEffect(() => {
    if (!reveal || !d || reveal.id !== d.id) return;
    if (reveal.phase === 'shuffle') { const t = setTimeout(() => setReveal({ ...reveal, phase: 'show' }), SHUFFLE_MS); return () => clearTimeout(t); }
    if (reveal.phase === 'show') {
      if (reveal.shown >= order.length) { markSeen(d.id); const t = setTimeout(() => setReveal({ ...reveal, phase: 'done' }), 400); return () => clearTimeout(t); }
      const next = order[reveal.shown];
      const t = setTimeout(() => setReveal({ ...reveal, shown: reveal.shown + 1 }), STEP_MS[next.tier]);
      return () => clearTimeout(t);
    }
  }, [reveal, d, order]);

  useEffect(() => {
    if (!onClose) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  if (!d) {
    return (
      <div className="dr">
        {onClose && <button type="button" className="dr-close" onClick={onClose} aria-label="إغلاق">✕</button>}
        <div className="dr-empty"><Football size={88} spin /><h1>قرعة المشجعين</h1><p>لا قرعة جارية الآن. تابعنا — القرعة القادمة تُعلن هنا.</p></div>
      </div>
    );
  }

  const animating = !!reveal && reveal.id === d.id && reveal.phase !== 'done';
  const revealedRanks = new Set(animating ? (reveal!.phase === 'show' ? order.slice(0, reveal!.shown).map((p) => p.rank) : []) : order.map((p) => p.rank));
  const current = animating && reveal!.phase === 'show' && reveal!.shown < order.length ? order[reveal!.shown] : null;
  const justShown = animating && reveal!.phase === 'show' && reveal!.shown > 0 ? order[reveal!.shown - 1].rank : null;
  const hidden = (p: DrawPrize) => animating && !!p.winner && !revealedRanks.has(p.rank);
  const mine = (p: DrawPrize) => !!my?.won && my.won.rank === p.rank;
  const grandShown = !!d.prizes[0]?.winner && revealedRanks.has(1) && (!animating || justShown === 1);

  async function enter() {
    if (!s.me) { setLogin(true); return; }
    setBusy(true); setNote(null);
    try {
      const r = await api<{ already: boolean }>(`/me/draws/${d.id}/enter`, { method: 'POST' });
      setNote({ ok: true, text: r.already ? 'أنت مشترك في هذه القرعة من قبل.' : 'تم اشتراكك في القرعة. بالتوفيق! 🍀' });
      await Promise.all([loadMy(), load()]);
    } catch (e) { setNote({ ok: false, text: (e as Error).message }); } finally { setBusy(false); }
  }

  const grand = d.prizes.find((p) => p.rank === 1);
  const podium = d.prizes.filter((p) => p.rank === 2 || p.rank === 3);
  const rest = d.prizes.filter((p) => p.rank > 3);
  const cls = (p: DrawPrize) => `${justShown === p.rank ? ' just' : ''}${current?.rank === p.rank ? ' next' : ''}${mine(p) ? ' is-mine' : ''}`;

  return (
    <div className={`dr${animating ? ' drawing' : ''}`}>
      <svg className="dr-pitch" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <circle cx="195" cy="300" r="110" /><path d="M-10 300 H400 M95 -10 V80 H295 V-10" />
      </svg>
      {onClose && <button type="button" className="dr-close" onClick={onClose} aria-label="إغلاق">✕</button>}

      <header className="dr-head">
        <span className="dr-kicker"><Football size={22} /> قرعة المشجعين</span>
        {draws.length > 1 && (
          <div className="dr-tabs" role="tablist" aria-label="القرعات">
            {draws.map((x) => <button key={x.id} type="button" role="tab" aria-selected={x.id === d.id} onClick={() => { setSel(x.id); setNote(null); setLogin(false); }}>{x.titleAr}</button>)}
          </div>
        )}
        <h1>{d.titleAr}</h1>
        {d.descriptionAr && <p>{d.descriptionAr}</p>}
        <div className="dr-chips">
          <span className={`dr-state st-${d.state}`}>{d.stateLabel}</span>
          <span><b className="num">{d.entriesCount}</b> مشترك</span>
          {d.totalIqd > 0 && <span>مجموع الجوائز <b className="num">{formatIqd(d.totalIqd)}</b></span>}
          {d.operatorsText && <span className="dr-op">📶 {d.operatorsText}</span>}
        </div>
      </header>

      {d.status === 'open' && d.state === 'open' && (
        <section className="dr-when">
          <span>السحب {fullDate.format(new Date(d.drawAt))} بتوقيت بغداد</span>
          <Countdown at={d.drawAt} />
        </section>
      )}
      {d.state === 'waiting_goals' && <p className="dr-wait" role="status"><Football size={20} spin /> حلّ موعد السحب. تُجرى القرعة تلقائياً فور تحقيق أهداف الرعاة أدناه.</p>}
      {d.state === 'paused' && <p className="dr-wait" role="status">القرعة متوقفة مؤقتاً من الإدارة. الموعد المحدد: {fullDate.format(new Date(d.drawAt))}.</p>}
      {d.status === 'drawn' && !animating && <p className="dr-wait done" role="status">سُحبت القرعة {d.drawnAt ? fullDate.format(new Date(d.drawnAt)) : ''} بين <b className="num">{d.entriesCount}</b> مشترك. مبروك للفائزين!</p>}

      {animating && reveal!.phase === 'shuffle' && (
        <div className="dr-shuffle" role="status"><Football size={96} spin /><b>جارٍ خلط أسماء المشتركين…</b></div>
      )}
      {animating && current?.rank === 1 && <p className="dr-drum" role="status">والجائزة الكبرى تذهب إلى…</p>}

      {grand && (
        <section className={`dr-grand${cls(grand)}`} aria-label={grand.label}>
          {grandShown && <Confetti />}
          <span className="dr-ribbon">🏆 {grand.label}</span>
          <div className="dr-grand-in">
            <div className="dr-trophy" aria-hidden="true"><Football size={64} spin={animating && current?.rank === 1} /></div>
            <h2>{grand.titleAr}</h2>
            {grand.amountIqd > 0 && <b className="dr-amount num">{formatIqd(grand.amountIqd)}</b>}
            <Sponsor p={grand} />
            <Winner p={grand} hidden={hidden(grand)} mine={mine(grand)} />
          </div>
        </section>
      )}

      {podium.length > 0 && (
        <div className="dr-podium">
          {podium.map((p) => (
            <section key={p.id} className={`dr-card ${p.tier}${cls(p)}`} aria-label={p.label}>
              <span className="dr-medal num">{p.rank}</span>
              <span className="dr-label">{p.label}</span>
              <h3>{p.titleAr}</h3>
              {p.amountIqd > 0 && <b className="num">{formatIqd(p.amountIqd)}</b>}
              <Sponsor p={p} />
              <Winner p={p} hidden={hidden(p)} mine={mine(p)} />
            </section>
          ))}
        </div>
      )}

      {rest.length > 0 && (
        <ol className="dr-list">
          {rest.map((p) => (
            <li key={p.id} className={cls(p)}>
              <span className="dr-n num">{p.rank}</span>
              <span className="dr-li-main"><b>{p.titleAr}</b>{p.sponsor && <small>من {p.sponsor.nameAr}</small>}</span>
              {p.amountIqd > 0 && <span className="num dr-li-amt">{formatIqd(p.amountIqd)}</span>}
              <Winner p={p} hidden={hidden(p)} mine={mine(p)} />
            </li>
          ))}
        </ol>
      )}

      {d.goals.length > 0 && d.status !== 'drawn' && (
        <section className="dr-goals">
          <h3>أهداف الرعاة {d.goalsMet ? <span className="dr-ok">✓ تحققت</span> : null}</h3>
          <p>تُجرى القرعة في موعدها بشرط تحقيق أهداف الرعاة الذين قدّموا الجوائز.</p>
          {d.goals.map((g) => (
            <div key={g.id} className={`dr-goal${g.met ? ' met' : ''}`}>
              <div className="between"><span>{g.label}{g.sponsor ? ` — ${g.sponsor.nameAr}` : ''}</span><span className="num">{g.progress.toLocaleString('en-US')} / {g.target.toLocaleString('en-US')}</span></div>
              <div className="dr-bar" role="progressbar" aria-valuenow={g.pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${g.pct}%` }} /></div>
            </div>
          ))}
        </section>
      )}

      {(d.status === 'open' || d.status === 'paused') && (
        <section className="dr-cta">
          {my?.entered ? (
            <p className="dr-in">✓ أنت مشترك في هذه القرعة. سنرسل لك إشعاراً إن فزت.</p>
          ) : my && !my.eligible ? (
            <p className="dr-no">{my.reason}</p>
          ) : (
            <button type="button" className="btn btn-gold dr-enter" disabled={busy || d.status !== 'open'} onClick={() => void enter()}>
              {busy ? 'جارٍ الاشتراك…' : s.me ? 'اشترك في القرعة' : 'سجّل برقمك واشترك'}
            </button>
          )}
          {note && <p className={note.ok ? 'dr-in' : 'dr-no'} role={note.ok ? 'status' : 'alert'}>{note.text}</p>}
          {login && !s.me && (
            <div className="dr-login">
              <PhoneLogin onDone={() => { setLogin(false); void s.reload(); }} />
            </div>
          )}
          <small>الاشتراك مجاني ومرة واحدة لكل رقم هاتف{d.operatorsText ? ` · ${d.operatorsText}` : ''}.</small>
        </section>
      )}

      {d.status === 'drawn' && (
        <section className="dr-after">
          {my?.won && <p className="dr-in big">🎉 مبروك! فزت بـ{my.won.label}: {my.won.titleAr}. سنتواصل معك على رقمك.</p>}
          {!animating && order.length > 0 && <button type="button" className="btn btn-ghost" onClick={() => setReveal({ id: d.id, shown: 0, phase: 'shuffle' })}>▶ شاهد السحب مرة أخرى</button>}
          {d.proof && (
            <details className="dr-proof">
              <summary>كيف نضمن نزاهة السحب؟</summary>
              <p>البذرة العشوائية وُلّدت لحظة السحب، ومعها بصمة قائمة المشتركين ({d.proof.entriesCount}). الترتيب: {d.proof.method}.</p>
              <code dir="ltr">seed: {d.proof.seed}</code>
              <code dir="ltr">entries: {d.proof.entriesHash}</code>
            </details>
          )}
        </section>
      )}
    </div>
  );
}
