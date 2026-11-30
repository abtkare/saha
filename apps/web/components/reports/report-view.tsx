'use client';
import { useState } from 'react';
import type { ReportDef } from '@saha/shared';
import { Mark } from '@/components/mark';
import { AreaChart, BarList, Kpi, n0, shortDay } from '@/components/admin/charts';
import { AIcon } from '@/components/admin/icons';

// ───────────── شكل التقرير (نفس apps/api/src/reports/report-doc.ts) ─────────────

export type Cell = string | number | null;
export interface Column { key: string; label: string; num?: boolean; unit?: string }
export interface KpiItem { label: string; value: number | string; unit?: string; delta?: number | null; sub?: string; tone?: 'gold' | 'danger' | 'info'; icon?: string }
export type Section =
  | { type: 'table'; id: string; title: string; note?: string; columns: Column[]; rows: Record<string, Cell>[]; total?: Record<string, Cell>; empty?: string }
  | { type: 'series'; id: string; title: string; note?: string; label: string; unit?: string; color?: string; points: { x: string; y: number }[] }
  | { type: 'bars'; id: string; title: string; note?: string; unit?: string; rows: { label: string; value: number; note?: string }[] };
export interface ReportDoc {
  kind: string; title: string; subtitle: string; scopeLabel: string;
  from: string; to: string; usesPeriod: boolean; previous: { from: string; to: string } | null;
  generatedAt: string; preparedFor: { name: string; roles: string[] }; reference: string;
  kpis: KpiItem[]; insights: string[]; sections: Section[];
}

export interface CatalogItem extends ReportDef { options: { id: number; label: string }[] | null; required: boolean }
export interface Catalog { reports: CatalogItem[]; today: string }

const fmtDay = new Intl.DateTimeFormat('ar-IQ-u-nu-latn', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
export const prettyDay = (d: string) => fmtDay.format(new Date(`${d}T00:00:00Z`));
const cellText = (v: Cell | undefined, c: Column) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'number' && c.num ? n0(v) : String(v));
const ROWS_ON_SCREEN = 50;

/**
 * عارض التقرير الموحّد: ترويسة رسمية بالشعار والرقم المرجعي، ملخص تنفيذي، مؤشرات، رسوم وجداول،
 * وتذييل اعتماد يظهر في الطباعة. التصميم نفسه على الشاشة وفي PDF (A4).
 */
export function ReportView({ doc }: { doc: ReportDoc }) {
  const period = doc.usesPeriod ? `${prettyDay(doc.from)} — ${prettyDay(doc.to)}` : 'كامل المدة (لا يتأثر بالفترة)';
  // الرسوم والأشرطة متجاورة، والجداول بعرض كامل
  const charts = doc.sections.filter((s) => s.type !== 'table');
  const tables = doc.sections.filter((s): s is Extract<Section, { type: 'table' }> => s.type === 'table');
  return (
    <article className="rp-doc" aria-label={doc.title}>
      <header className="rp-cover">
        <div className="rp-brand">
          <Mark size={46} />
          <span><b>ساحة</b><small>منصة البطولات الكروية · كل جمهور يستحق بطولته</small></span>
        </div>
        <dl className="rp-ref">
          <div><dt>الرقم المرجعي</dt><dd className="num" dir="ltr">{doc.reference}</dd></div>
          <div><dt>تاريخ الإصدار</dt><dd className="num" dir="ltr">{doc.generatedAt}</dd></div>
        </dl>
      </header>

      <div className="rp-title">
        <span className="rp-kicker">تقرير رسمي</span>
        <h1>{doc.title}</h1>
        <p>{doc.subtitle}</p>
      </div>

      <dl className="rp-meta">
        <div><dt>النطاق</dt><dd>{doc.scopeLabel}</dd></div>
        <div><dt>الفترة</dt><dd>{period}</dd></div>
        {doc.previous && <div><dt>المقارنة مع</dt><dd>{prettyDay(doc.previous.from)} — {prettyDay(doc.previous.to)}</dd></div>}
        <div><dt>أُعدّ لـ</dt><dd>{doc.preparedFor.name}<small> · {doc.preparedFor.roles.join('، ') || '—'}</small></dd></div>
      </dl>

      {doc.insights.length > 0 && (
        <section className="rp-summary" aria-labelledby={`${doc.kind}-sum`}>
          <h2 id={`${doc.kind}-sum`}><AIcon name="star" size={18} /> الملخص التنفيذي</h2>
          <ul>{doc.insights.map((t, i) => <li key={i}>{t}</li>)}</ul>
        </section>
      )}

      <div className="kpis rp-kpis">
        {doc.kpis.map((k) => (
          <Kpi key={k.label} icon={k.icon ?? 'chart'} label={k.label} value={`${typeof k.value === 'number' ? n0(k.value) : k.value}${k.unit ?? ''}`} sub={k.sub} tone={k.tone} delta={k.delta} />
        ))}
      </div>

      {charts.length > 0 && (
        <div className="rp-charts">
          {charts.map((s) => (
            <section key={s.id} className="card rp-card">
              <h2>{s.title}</h2>
              {s.note && <p className="muted rp-note">{s.note}</p>}
              {s.type === 'series'
                ? (s.points.some((p) => p.y > 0)
                  ? <><AreaChart points={s.points} label={s.label} unit={s.unit ?? ''} color={s.color} /><SeriesFacts points={s.points} unit={s.unit} /></>
                  : <p className="muted">لا بيانات في هذه الفترة.</p>)
                : (s.rows.some((r) => r.value > 0) ? <BarList rows={s.rows.map((r, i) => ({ key: i, label: r.label, value: r.value, note: r.note }))} unit={s.unit} /> : <p className="muted">لا بيانات.</p>)}
            </section>
          ))}
        </div>
      )}

      {tables.map((s) => <ReportTable key={s.id} s={s} />)}

      <footer className="rp-foot">
        <div className="rp-sign" aria-hidden="true">
          <span>أعدّه: <b>{doc.preparedFor.name}</b></span>
          <span>الاعتماد: ____________________</span>
          <span>التوقيع: ____________________</span>
        </div>
        <p>
          أُنشئ هذا التقرير آلياً من بيانات منصة ساحة الحية بتوقيت بغداد، ويُطابَق برقمه المرجعي <span className="num" dir="ltr">{doc.reference}</span>.
          كل عرض وتصدير للتقارير مسجّل في سجل التدقيق. سري — للاستخدام الداخلي ولمن صُرّح له.
        </p>
      </footer>
    </article>
  );
}

/** أعلى يوم والمتوسط والمجموع تحت المنحنى */
function SeriesFacts({ points, unit = '' }: { points: { x: string; y: number }[]; unit?: string }) {
  const total = points.reduce((s, p) => s + p.y, 0);
  const best = points.reduce((b, p) => (p.y > b.y ? p : b), points[0]);
  return (
    <p className="rp-facts">
      <span>المجموع <b className="num">{n0(total)}{unit}</b></span>
      <span>المتوسط اليومي <b className="num">{n0(Math.round((total / points.length) * 10) / 10)}{unit}</b></span>
      <span>أعلى يوم <b>{shortDay(best.x)}</b> (<b className="num">{n0(best.y)}</b>)</span>
    </p>
  );
}

function ReportTable({ s }: { s: Extract<Section, { type: 'table' }> }) {
  const [all, setAll] = useState(false);
  const rows = all ? s.rows : s.rows.slice(0, ROWS_ON_SCREEN);
  return (
    <section className="card rp-card rp-table">
      <div className="between">
        <h2>{s.title}</h2>
        <span className="muted num">{s.rows.length ? `${n0(s.rows.length)} صفاً` : ''}</span>
      </div>
      {s.note && <p className="muted rp-note">{s.note}</p>}
      {s.rows.length === 0 ? <p className="muted">{s.empty ?? 'لا بيانات.'}</p> : (
        <div className="scroll-x">
          <table className="table admin-table">
            <thead><tr>{s.columns.map((c) => <th key={c.key} className={c.num ? 'num' : undefined}>{c.label}{c.unit ? <small> ({c.unit})</small> : null}</th>)}</tr></thead>
            <tbody>
              {rows.map((r, i) => <tr key={i}>{s.columns.map((c) => <td key={c.key} className={c.num ? 'num' : undefined}>{cellText(r[c.key], c)}</td>)}</tr>)}
              {s.total && <tr className="total">{s.columns.map((c) => <td key={c.key} className={c.num ? 'num' : undefined}>{s.total![c.key] === undefined ? '' : cellText(s.total![c.key], c)}</td>)}</tr>}
            </tbody>
          </table>
        </div>
      )}
      {s.rows.length > ROWS_ON_SCREEN && (
        <p className="rp-more">
          {all ? null : <span className="muted">يظهر {ROWS_ON_SCREEN} من {n0(s.rows.length)} — ملف Excel فيه كل الصفوف. </span>}
          <button type="button" className="btn-link no-print" onClick={() => setAll(!all)}>{all ? 'عرض أقل' : 'عرض الكل'}</button>
        </p>
      )}
    </section>
  );
}
