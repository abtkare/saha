'use client';
import { useState } from 'react';
import { DRAW_GOAL_METRICS, DRAW_GOAL_METRIC_LABELS, DRAW_MAX_PRIZES, PHONE_OPERATORS, PHONE_OPERATOR_LABELS, drawPrizeLabel, formatIqd, type DrawGoalMetric, type PhoneOperator } from '@saha/shared';
import { ConfirmButton, Field, Loading, Note, PageHead, isoToLocal, localToIso, useAction, useLoad, when } from '@/components/admin/kit';
import { api } from '@/lib/client';
import type { DrawView } from '@/lib/api';

type AdminDraw = DrawView & { openedAt: string | null; createdAt: string };
interface Detail extends AdminDraw { recentEntries: { id: number; name: string; phone: string | null; operator: string | null; createdAt: string }[]; byOperator: { operator: string | null; count: number }[] }
interface Sponsor { id: number; nameAr: string }
interface PrizeRow { titleAr: string; amountIqd: string; sponsorId: string }
interface GoalRow { metric: DrawGoalMetric; sponsorId: string; target: string }

const BADGE: Record<string, string> = { draft: 's-scheduled', open: 's-confirmed', waiting_goals: 's-provisional', paused: 's-provisional', drawn: 's-final', cancelled: 's-disputed' };
const emptyPrizes = (): PrizeRow[] => Array.from({ length: DRAW_MAX_PRIZES }, () => ({ titleAr: '', amountIqd: '', sponsorId: '' }));
const opName = (o: string | null) => (o ? PHONE_OPERATOR_LABELS[o as PhoneOperator] ?? o : 'غير معروفة');

/** قرعة المشجعين: إنشاء القرعة وجوائزها العشر ورعاتها، موعد السحب، أهداف الرعاة، التشغيل والإيقاف، الشبكات الحصرية */
export default function Draws() {
  const list = useLoad<AdminDraw[]>('/admin/draws');
  const sponsors = useLoad<Sponsor[]>('/admin/sponsors');
  const act = useAction();
  const [edit, setEdit] = useState<AdminDraw | 'new' | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const detail = useLoad<Detail>(open ? `/admin/draws/${open}` : null);
  const cur = edit === 'new' ? null : edit;

  const [prizes, setPrizes] = useState<PrizeRow[]>(emptyPrizes);
  const [goals, setGoals] = useState<GoalRow[]>([]);
  const [opOnly, setOpOnly] = useState(false);
  const [ops, setOps] = useState<string[]>([]);

  function startEdit(d: AdminDraw | 'new') {
    if (d === 'new') {
      setPrizes(emptyPrizes()); setGoals([{ metric: 'entries', sponsorId: '', target: '1000' }]); setOpOnly(false); setOps(['asiacell', 'zain']);
    } else {
      setPrizes(d.prizes.map((p) => ({ titleAr: p.titleAr, amountIqd: p.amountIqd ? String(p.amountIqd) : '', sponsorId: p.sponsor ? String(p.sponsor.id) : '' })));
      setGoals(d.goals.map((g) => ({ metric: g.metric, sponsorId: g.sponsor ? String(g.sponsor.id) : '', target: String(g.target) })));
      setOpOnly(d.operatorOnly); setOps(d.operators.length ? d.operators : ['asiacell', 'zain']);
    }
    setEdit(d);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const setPrize = (i: number, k: keyof PrizeRow, v: string) => setPrizes((xs) => xs.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const setGoal = (i: number, k: keyof GoalRow, v: string) => setGoals((xs) => xs.map((x, j) => (j === i ? { ...x, [k]: v } as GoalRow : x)));

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const ok = await act.run(async () => {
      const drawAt = localToIso(String(f.get('drawAt') ?? ''));
      if (!drawAt) throw new Error('حدّد موعد السحب.');
      const body = {
        titleAr: String(f.get('titleAr') ?? '').trim(),
        descriptionAr: String(f.get('descriptionAr') ?? '').trim(),
        ...(cur && isoToLocal(cur.drawAt) === f.get('drawAt') ? {} : { drawAt }),
        operatorOnly: opOnly,
        operators: ops,
        prizes: prizes.map((p) => ({ titleAr: p.titleAr.trim(), amountIqd: p.amountIqd ? Number(p.amountIqd) : 0, sponsorId: p.sponsorId ? Number(p.sponsorId) : null })),
        goals: goals.map((g) => ({ metric: g.metric, sponsorId: g.sponsorId ? Number(g.sponsorId) : null, target: Number(g.target) })),
      };
      if (cur) await api(`/admin/draws/${cur.id}`, { method: 'PATCH', body });
      else await api('/admin/draws', { body });
      await list.reload();
    }, cur ? 'حُفظت التعديلات.' : 'أُنشئت القرعة كمسودة. اضغط «تشغيل» لتظهر للجمهور.');
    if (ok) setEdit(null);
  }

  async function status(d: AdminDraw, s: 'open' | 'paused' | 'cancelled' | 'draft', msg: string) {
    await act.run(async () => { await api(`/admin/draws/${d.id}/status`, { body: { status: s } }); await list.reload(); if (open === d.id) await detail.reload(); }, msg);
  }
  async function runNow(d: AdminDraw) {
    await act.run(async () => { await api(`/admin/draws/${d.id}/run`, { method: 'POST' }); await list.reload(); setOpen(d.id); }, 'سُحبت القرعة! النتيجة ظاهرة للجمهور الآن.');
  }
  async function remove(d: AdminDraw) {
    await act.run(async () => { await api(`/admin/draws/${d.id}`, { method: 'DELETE' }); await list.reload(); }, 'حُذفت القرعة.');
  }
  async function deliver(prizeId: number, delivered: boolean) {
    await act.run(async () => { await api(`/admin/draws/prizes/${prizeId}/deliver`, { body: { delivered } }); await detail.reload(); }, delivered ? 'سُجّل التسليم.' : 'أُلغي تسجيل التسليم.');
  }

  const sponsorSelect = (value: string, onChange: (v: string) => void, label: string) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      <option value="">— بلا راعٍ —</option>
      {sponsors.data?.map((s) => <option key={s.id} value={s.id}>{s.nameAr}</option>)}
    </select>
  );

  return (
    <>
      <PageHead title="قرعة المشجعين" text="زر عائم بشكل كرة في الرئيسية (الموقع والتطبيق) يفتح شاشة القرعة. حتى 10 فائزين، والأولى هي الجائزة الكبرى. تُسحب تلقائياً في موعدها بشرط تحقيق أهداف الرعاة.">
        <button type="button" className="btn btn-primary" onClick={() => (edit ? setEdit(null) : startEdit('new'))}>{edit ? 'إغلاق' : 'قرعة جديدة'}</button>
      </PageHead>
      <Note note={act.note} />

      {edit && (
        <form key={cur?.id ?? 'new'} className="card form-card grid-form" onSubmit={save}>
          <Field label="اسم القرعة" wide><input name="titleAr" required minLength={3} maxLength={80} defaultValue={cur?.titleAr ?? 'قرعة مشجعي ساحة'} /></Field>
          <Field label="وصف قصير (اختياري)" wide><textarea name="descriptionAr" maxLength={500} rows={2} defaultValue={cur?.descriptionAr ?? ''} placeholder="مثلاً: اشترك برقم هاتفك وادخل السحب على جوائز رعاة الموسم" /></Field>
          <Field label="موعد السحب (بتوقيت بغداد)" hint="تُجرى القرعة تلقائياً في هذا الموعد إن تحققت كل الأهداف؛ وإلا فور تحققها."><input name="drawAt" type="datetime-local" required defaultValue={cur ? isoToLocal(cur.drawAt) : ''} /></Field>

          <fieldset className="wide draw-fs">
            <legend>الجوائز والرعاة ({prizes.length} من {DRAW_MAX_PRIZES})</legend>
            {prizes.map((p, i) => (
              <div key={i} className={`draw-row${i === 0 ? ' grand' : i < 3 ? ' podium' : ''}`}>
                <b className="draw-rank">{drawPrizeLabel(i + 1)}</b>
                <input value={p.titleAr} onChange={(e) => setPrize(i, 'titleAr', e.target.value)} required minLength={2} maxLength={80} placeholder={i === 0 ? 'مثلاً: سيارة' : 'اسم الجائزة'} aria-label={`اسم ${drawPrizeLabel(i + 1)}`} />
                <input value={p.amountIqd} onChange={(e) => setPrize(i, 'amountIqd', e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="القيمة بالدينار (اختياري)" aria-label={`قيمة ${drawPrizeLabel(i + 1)}`} />
                {sponsorSelect(p.sponsorId, (v) => setPrize(i, 'sponsorId', v), `راعي ${drawPrizeLabel(i + 1)}`)}
              </div>
            ))}
            <div className="row">
              <button type="button" className="btn btn-sm" disabled={prizes.length >= DRAW_MAX_PRIZES} onClick={() => setPrizes((x) => [...x, { titleAr: '', amountIqd: '', sponsorId: '' }])}>+ جائزة</button>
              <button type="button" className="btn btn-sm" disabled={prizes.length <= 1} onClick={() => setPrizes((x) => x.slice(0, -1))}>− آخر جائزة</button>
            </div>
          </fieldset>

          <fieldset className="wide draw-fs">
            <legend>أهداف الرعاة (شرط إجراء القرعة)</legend>
            <small className="muted">«عدد المشتركين» هدف عام. «ظهور/نقرات شرائح الراعي» تُحسب من شرائح ذلك الراعي في السلايدر منذ أول تشغيل للقرعة. بلا أهداف = تُسحب في موعدها.</small>
            {goals.map((g, i) => (
              <div key={i} className="draw-row goal">
                <select value={g.metric} onChange={(e) => setGoal(i, 'metric', e.target.value)} aria-label="نوع الهدف">
                  {DRAW_GOAL_METRICS.map((m) => <option key={m} value={m}>{DRAW_GOAL_METRIC_LABELS[m]}</option>)}
                </select>
                {sponsorSelect(g.sponsorId, (v) => setGoal(i, 'sponsorId', v), 'راعي الهدف')}
                <input value={g.target} onChange={(e) => setGoal(i, 'target', e.target.value.replace(/\D/g, ''))} required inputMode="numeric" placeholder="الرقم المطلوب" aria-label="الرقم المطلوب" />
                <button type="button" className="btn btn-sm" onClick={() => setGoals((x) => x.filter((_, j) => j !== i))} aria-label="حذف الهدف">حذف</button>
              </div>
            ))}
            <div className="row"><button type="button" className="btn btn-sm" disabled={goals.length >= 10} onClick={() => setGoals((x) => [...x, { metric: 'impressions', sponsorId: '', target: '5000' }])}>+ هدف</button></div>
          </fieldset>

          <fieldset className="wide draw-fs">
            <legend>شرط ثانوي: شبكة الهاتف</legend>
            <label className="check"><input type="checkbox" checked={opOnly} onChange={(e) => setOpOnly(e.target.checked)} /> القرعة حصرية لمشتركي شبكات محددة</label>
            {opOnly && (
              <div className="row">
                {PHONE_OPERATORS.map((o) => (
                  <label key={o} className="check"><input type="checkbox" checked={ops.includes(o)} onChange={(e) => setOps((x) => (e.target.checked ? [...x, o] : x.filter((y) => y !== o)))} /> {PHONE_OPERATOR_LABELS[o]}</label>
                ))}
              </div>
            )}
            <small className="muted">الشبكة تُعرف من مقدّمة رقم المشترك: 077 آسياسيل، 078 و079 زين العراق، 075 كورك.</small>
          </fieldset>

          <div className="row wide"><button className="btn btn-primary" disabled={act.busy}>{act.busy ? 'جارٍ الحفظ…' : 'حفظ'}</button></div>
        </form>
      )}

      <Loading error={list.error} loading={list.loading} />
      {list.data?.length === 0 && <div className="card empty-card">لا قرعات بعد. أنشئ «قرعة جديدة».</div>}
      <div className="draw-admin-list">
        {list.data?.map((d) => (
          <article key={d.id} className="card form-card">
            <div className="between wrapflex">
              <b className="draw-title">{d.titleAr}</b>
              <span className={`badge ${BADGE[d.state] ?? 's-scheduled'}`}>{d.stateLabel}</span>
            </div>
            <span className="muted">موعد السحب: {when(d.drawAt)}{d.drawnAt ? ` · سُحبت: ${when(d.drawnAt)}` : ''} · المشتركون <span className="num">{d.entriesCount}</span>{d.totalIqd ? ` · المجموع ${formatIqd(d.totalIqd)}` : ''}</span>
            {d.operatorsText && <span className="muted">📶 {d.operatorsText}</span>}
            {d.goals.length > 0 && (
              <ul className="draw-goals">
                {d.goals.map((g) => <li key={g.id} className={g.met ? 'met' : ''}>{g.met ? '✓' : '○'} {g.label}{g.sponsor ? ` — ${g.sponsor.nameAr}` : ''}: <span className="num">{g.progress} / {g.target}</span></li>)}
              </ul>
            )}
            <div className="row">
              {d.status === 'draft' && <button type="button" className="btn btn-sm btn-primary" disabled={act.busy} onClick={() => void status(d, 'open', 'تعمل القرعة الآن وتظهر للجمهور.')}>تشغيل</button>}
              {d.status === 'open' && <button type="button" className="btn btn-sm" disabled={act.busy} onClick={() => void status(d, 'paused', 'أُوقفت القرعة مؤقتاً.')}>إيقاف مؤقت</button>}
              {d.status === 'paused' && <button type="button" className="btn btn-sm btn-primary" disabled={act.busy} onClick={() => void status(d, 'open', 'استُؤنفت القرعة.')}>استئناف</button>}
              {d.status === 'open' && <ConfirmButton className="btn btn-sm btn-gold" disabled={act.busy || !d.goalsMet || !d.entriesCount} confirm={`سحب «${d.titleAr}» الآن بين ${d.entriesCount} مشترك؟ النتيجة نهائية.`} onClick={() => void runNow(d)}>اسحب الآن</ConfirmButton>}
              {['draft', 'open', 'paused'].includes(d.status) && <button type="button" className="btn btn-sm" onClick={() => startEdit(d)}>تعديل</button>}
              {['draft', 'open', 'paused'].includes(d.status) && <ConfirmButton disabled={act.busy} confirm="إلغاء القرعة؟ تختفي من الموقع والتطبيق." onClick={() => void status(d, 'cancelled', 'أُلغيت القرعة.')}>إلغاء</ConfirmButton>}
              {d.status === 'cancelled' && <button type="button" className="btn btn-sm" disabled={act.busy} onClick={() => void status(d, 'draft', 'أُعيدت مسودة.')}>إعادة لمسودة</button>}
              {['draft', 'cancelled'].includes(d.status) && <ConfirmButton disabled={act.busy} confirm="حذف القرعة نهائياً مع مشتركيها؟" onClick={() => void remove(d)}>حذف</ConfirmButton>}
              <button type="button" className="btn btn-sm" onClick={() => setOpen(open === d.id ? null : d.id)}>{open === d.id ? 'إخفاء التفاصيل' : d.status === 'drawn' ? 'الفائزون والتسليم' : 'الجوائز والمشتركون'}</button>
            </div>

            {open === d.id && (
              <div className="draw-detail">
                <Loading error={detail.error} loading={detail.loading} />
                {detail.data && (
                  <>
                    <table className="table">
                      <thead><tr><th>الجائزة</th><th>الراعي</th><th>الفائز</th><th>التسليم</th></tr></thead>
                      <tbody>
                        {detail.data.prizes.map((p) => (
                          <tr key={p.id}>
                            <td><b>{p.label}</b><br /><span className="muted">{p.titleAr}{p.amountIqd ? ` · ${formatIqd(p.amountIqd)}` : ''}</span></td>
                            <td>{p.sponsor?.nameAr ?? '—'}</td>
                            <td>{p.winner ? <>{p.winner.name}<br /><a href={`tel:${p.winner.fullPhone}`} dir="ltr" className="num">{p.winner.fullPhone}</a></> : '—'}</td>
                            <td>{p.winner ? (p.winner.deliveredAt
                              ? <><span className="badge s-confirmed">سُلّمت {when(p.winner.deliveredAt)}</span> <button type="button" className="btn btn-sm" disabled={act.busy} onClick={() => void deliver(p.id, false)}>تراجع</button></>
                              : <button type="button" className="btn btn-sm btn-primary" disabled={act.busy} onClick={() => void deliver(p.id, true)}>سُلّمت</button>) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {detail.data.byOperator.length > 0 && <p className="muted">المشتركون حسب الشبكة: {detail.data.byOperator.map((x) => `${opName(x.operator)} ${x.count}`).join(' · ')}</p>}
                    {detail.data.proof && <p className="muted" dir="ltr">seed {detail.data.proof.seed} · entries {detail.data.proof.entriesHash}</p>}
                    {detail.data.recentEntries.length > 0 && (
                      <details>
                        <summary>آخر {detail.data.recentEntries.length} مشتركاً</summary>
                        <ul className="draw-entries">{detail.data.recentEntries.map((e) => <li key={e.id}>{e.name} · <span dir="ltr" className="num">{e.phone}</span> · {opName(e.operator)} · {when(e.createdAt)}</li>)}</ul>
                      </details>
                    )}
                    <a className="btn btn-sm" href="/draw" target="_blank" rel="noopener noreferrer">عرض شاشة الجمهور</a>
                  </>
                )}
              </div>
            )}
          </article>
        ))}
      </div>
    </>
  );
}
