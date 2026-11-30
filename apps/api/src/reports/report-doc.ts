/**
 * مركز التقارير (الجلسة 22) — شكل التقرير الموحّد ومنطقه الخالص (بلا NestJS ولا قاعدة بيانات).
 * كل تقرير يُبنى بهذا الشكل فتعرضه اللوحة وبوابة الراعي بعارض واحد، ويُصدَّر CSV وPDF بالطريقة نفسها.
 * يُختبر في test/report-doc.test.ts.
 */
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400_000);

export type Cell = string | number | null;
export interface Column { key: string; label: string; num?: boolean; unit?: string }
export interface KpiItem { label: string; value: number | string; unit?: string; delta?: number | null; sub?: string; tone?: 'gold' | 'danger' | 'info'; icon?: string }

export type Section =
  | { type: 'table'; id: string; title: string; note?: string; columns: Column[]; rows: Record<string, Cell>[]; total?: Record<string, Cell>; empty?: string }
  | { type: 'series'; id: string; title: string; note?: string; label: string; unit?: string; color?: string; points: { x: string; y: number }[] }
  | { type: 'bars'; id: string; title: string; note?: string; unit?: string; rows: { label: string; value: number; note?: string }[] };

export interface ReportDoc {
  kind: string;
  title: string;
  subtitle: string;
  /** على ماذا يقتصر التقرير: «كل المنصة»، اسم البطولة، الفريق، الراعي… */
  scopeLabel: string;
  from: string;
  to: string;
  usesPeriod: boolean;
  previous: { from: string; to: string } | null;
  generatedAt: string;
  preparedFor: { name: string; roles: string[] };
  /** رقم مرجعي ثابت للتقرير نفسه (النوع + النطاق + الفترة + وقت الإنشاء) */
  reference: string;
  kpis: KpiItem[];
  insights: string[];
  sections: Section[];
}

/** نسبة مئوية بمنزلتين؛ 0 إن كان المقام صفراً */
export const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 10000) / 100 : 0);

/** متوسط بمنزلة واحدة */
export const avg1 = (sum: number, count: number) => (count > 0 ? Math.round((sum / count) * 10) / 10 : 0);

/** سلسلة يومية متصلة من صفوف (يوم، عدد) — الأيام بلا قيمة أصفار */
export function dailySeries(from: string, to: string, rows: { day: string; n: number }[]) {
  const map = new Map<string, number>();
  for (let i = 0; i <= daysBetween(from, to); i++) map.set(addDays(from, i), 0);
  for (const r of rows) if (map.has(r.day)) map.set(r.day, map.get(r.day)! + r.n);
  return [...map.entries()].map(([x, y]) => ({ x, y }));
}

/** مدة بالساعات بمنزلة واحدة بين وقتين */
export const hoursBetween = (a: Date, b: Date) => Math.round(((b.getTime() - a.getTime()) / 3600_000) * 10) / 10;

/** رقم مرجعي قصير قابل للقراءة: SAHA-EXE-20261129-4F2A */
export function reportReference(kind: string, scope: string, from: string, to: string, at: Date) {
  const src = `${kind}|${scope}|${from}|${to}|${at.toISOString()}`;
  let h = 2166136261;
  for (let i = 0; i < src.length; i++) { h ^= src.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return `SAHA-${kind.slice(0, 3).toUpperCase()}-${at.toISOString().slice(0, 10).replace(/-/g, '')}-${h.toString(16).toUpperCase().padStart(8, '0').slice(0, 4)}`;
}

const csvCell = (v: Cell | undefined) => {
  const s = v === null || v === undefined ? '' : String(v);
  // يمنع حقن الصيغ في Excel (= + - @ في أول الخلية) إلا للأرقام السالبة، ويهرّب الفواصل والاقتباس
  const safe = /^[=+@\t\r]/.test(s) || (/^-/.test(s) && !/^-\d+(\.\d+)?$/.test(s)) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/**
 * التقرير كاملاً بملف CSV واحد يفتح في Excel: ترويسة (العنوان، النطاق، الفترة، الرقم المرجعي)،
 * ثم المؤشرات، ثم كل جدول وسلسلة وقائمة أشرطة تحت عنوانه، مفصولة بسطر فارغ.
 */
export function docToCsv(doc: ReportDoc): string {
  const out: Cell[][] = [];
  out.push([doc.title]);
  out.push(['النطاق', doc.scopeLabel]);
  if (doc.usesPeriod) out.push(['الفترة', `${doc.from} → ${doc.to}`]);
  out.push(['أُنشئ', doc.generatedAt]);
  out.push(['أعدّ لـ', `${doc.preparedFor.name} (${doc.preparedFor.roles.join('، ')})`]);
  out.push(['الرقم المرجعي', doc.reference]);
  out.push([]);
  if (doc.kpis.length) {
    out.push(['المؤشرات الرئيسية']);
    out.push(['المؤشر', 'القيمة', 'التغيّر عن الفترة السابقة %']);
    for (const k of doc.kpis) out.push([k.label, `${k.value}${k.unit ?? ''}`, k.delta === undefined || k.delta === null ? '' : k.delta]);
    out.push([]);
  }
  for (const s of doc.sections) {
    out.push([s.title]);
    if (s.type === 'table') {
      out.push(s.columns.map((c) => (c.unit ? `${c.label} (${c.unit})` : c.label)));
      if (!s.rows.length) out.push([s.empty ?? 'لا بيانات']);
      for (const r of s.rows) out.push(s.columns.map((c) => r[c.key] ?? ''));
      if (s.total) out.push(s.columns.map((c) => s.total![c.key] ?? ''));
    } else if (s.type === 'series') {
      out.push(['اليوم', s.unit ? `${s.label} (${s.unit})` : s.label]);
      for (const p of s.points) out.push([p.x, p.y]);
    } else {
      out.push(['البند', s.unit ? `القيمة (${s.unit})` : 'القيمة', 'ملاحظة']);
      for (const r of s.rows) out.push([r.label, r.value, r.note ?? '']);
    }
    out.push([]);
  }
  return '﻿' + out.map((l) => l.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** اسم ملف آمن بحروف لاتينية: saha-report-executive-2026-11-01-2026-11-30.csv */
export function reportFilename(doc: Pick<ReportDoc, 'kind' | 'from' | 'to' | 'usesPeriod'>, scopeId?: number | null) {
  const scope = scopeId ? `-${scopeId}` : '';
  return `saha-report-${doc.kind}${scope}${doc.usesPeriod ? `-${doc.from}-${doc.to}` : ''}.csv`;
}
