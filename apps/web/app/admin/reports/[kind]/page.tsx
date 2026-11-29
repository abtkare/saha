'use client';
import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { Loading, useAction, Note, useLoad } from '@/components/admin/kit';
import { AIcon } from '@/components/admin/icons';
import { ReportView, type Catalog, type ReportDoc } from '@/components/reports/report-view';
import { download } from '@/lib/client';

const minus = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) - n * 86400_000).toISOString().slice(0, 10);
const SCOPE_KEY = { tournament: 'tournamentId', team: 'teamId', sponsor: 'sponsorId', none: '' } as const;
const SCOPE_LABEL = { tournament: 'البطولة', team: 'الفريق', sponsor: 'الراعي', none: '' } as const;

/** عرض تقرير واحد: الفترة والنطاق، ثم التقرير الرسمي، مع «طباعة / PDF» و«تنزيل Excel» */
export default function ReportPage() {
  const { kind } = useParams<{ kind: string }>();
  const cat = useLoad<Catalog>('/reports');
  const item = cat.data?.reports.find((r) => r.kind === kind);
  const today = cat.data?.today ?? '';
  const [f, setF] = useState<{ from: string; to: string; scope: string } | null>(null);
  const dl = useAction();

  // القيم الأولى: من رابط الصفحة إن وُجدت (للمشاركة)، وإلا آخر 30 يوماً وأول نطاق
  useEffect(() => {
    if (!item || f) return;
    const u = new URLSearchParams(window.location.search);
    const key = SCOPE_KEY[item.scope];
    const fromUrl = key ? u.get(key) ?? '' : '';
    const scope = fromUrl && item.options?.some((o) => String(o.id) === fromUrl) ? fromUrl : item.required && item.options?.[0] ? String(item.options[0].id) : '';
    setF({ to: u.get('to') || today, from: u.get('from') || minus(today, 29), scope });
  }, [item, f, today]);

  const qs = useMemo(() => {
    if (!item || !f) return null;
    const p = new URLSearchParams();
    if (item.usesPeriod) { p.set('from', f.from); p.set('to', f.to); }
    const key = SCOPE_KEY[item.scope];
    if (key && f.scope) p.set(key, f.scope);
    return p.toString();
  }, [item, f]);
  useEffect(() => { if (qs !== null) window.history.replaceState(null, '', `?${qs}`); }, [qs]);

  const r = useLoad<ReportDoc>(qs === null ? null : `/reports/${kind}?${qs}`);
  const doc = r.data;

  if (cat.loading || cat.error) return <Loading error={cat.error} loading={cat.loading} />;
  if (!item) return <p className="form-error" role="alert">هذا التقرير غير متاح لأدوارك. <a href="/admin/reports">مركز التقارير</a></p>;
  if (!f) return null;

  const set = (k: 'from' | 'to' | 'scope', v: string) => setF({ ...f, [k]: v });
  const preset = (from: string) => setF({ ...f, from, to: today });
  const presets: [string, string][] = [
    [minus(today, 6), '7 أيام'], [minus(today, 29), '30 يوماً'], [minus(today, 89), '90 يوماً'],
    [`${today.slice(0, 8)}01`, 'هذا الشهر'], [`${today.slice(0, 5)}01-01`, 'هذه السنة'],
  ];

  const printPdf = () => {
    const old = document.title;
    if (doc) document.title = `${doc.title} — ${doc.reference}`;
    window.print();
    setTimeout(() => { document.title = old; }, 500);
  };
  const excel = () => dl.run(() => download(`/reports/${kind}/csv?${qs}`, `saha-report-${kind}${f.scope ? `-${f.scope}` : ''}${item.usesPeriod ? `-${f.from}-${f.to}` : ''}.csv`));

  return (
    <>
      <div className="rp-toolbar card no-print">
        <a href="/admin/reports" className="btn-link">→ مركز التقارير</a>
        <div className="row">
          {item.usesPeriod && (
            <>
              <div className="seg" role="group" aria-label="الفترة">
                {presets.map(([from, l]) => <button key={l} type="button" aria-pressed={f.to === today && f.from === from} onClick={() => preset(from)}>{l}</button>)}
              </div>
              <label className="field"><span>من</span><input type="date" value={f.from} max={f.to} onChange={(e) => e.target.value && set('from', e.target.value)} /></label>
              <label className="field"><span>إلى</span><input type="date" value={f.to} min={f.from} max={today} onChange={(e) => e.target.value && set('to', e.target.value)} /></label>
            </>
          )}
          {item.options && item.scope !== 'none' && (
            <label className="field"><span>{SCOPE_LABEL[item.scope]}</span>
              <select value={f.scope} onChange={(e) => set('scope', e.target.value)}>
                {!item.required && <option value="">{item.scope === 'sponsor' ? 'كل الرعاة' : 'كل البطولات'}</option>}
                {item.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </label>
          )}
          <span className="rp-actions">
            <button type="button" className="btn btn-sm" onClick={printPdf} disabled={!doc}><AIcon name="print" size={18} /> طباعة / PDF</button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void excel()} disabled={!doc || dl.busy}><AIcon name="download" size={18} /> تنزيل Excel</button>
          </span>
        </div>
        <Note note={dl.note} />
        <p className="muted rp-hint">على الآيفون: «طباعة / PDF» ← زر المشاركة ← «حفظ في الملفات» لحفظه PDF، أو أرسله مباشرة.</p>
      </div>

      <Loading error={r.error} loading={r.loading && !doc} />
      {doc && <div aria-busy={r.loading} className={r.loading ? 'rp-dim' : undefined}><ReportView doc={doc} /></div>}
    </>
  );
}
