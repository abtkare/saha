'use client';
import { REPORT_GROUPS } from '@saha/shared';
import { Loading, PageHead, useLoad } from '@/components/admin/kit';
import { AIcon } from '@/components/admin/icons';
import type { Catalog } from '@/components/reports/report-view';

/** مركز التقارير: التقارير المتاحة لأدوار المستخدم مجمّعة، وكل بطاقة تفتح تقريرها */
export default function ReportsCenter() {
  const r = useLoad<Catalog>('/reports');
  const list = r.data?.reports ?? [];
  return (
    <>
      <PageHead title="مركز التقارير" text="تقارير رسمية جاهزة للطباعة وPDF وExcel — كل دور يرى تقاريره حسب صلاحياته ونطاقه." />
      <Loading error={r.error} loading={r.loading} />
      {r.data && !list.length && <p className="muted card panel">لا توجد تقارير متاحة لأدوارك الحالية.</p>}
      {REPORT_GROUPS.map((g) => {
        const items = list.filter((x) => x.group === g);
        if (!items.length) return null;
        return (
          <section key={g} className="admin-sec">
            <h2 className="admin-h2">{g}</h2>
            <div className="rp-catalog">
              {items.map((x) => (
                <a key={x.kind} href={`/admin/reports/${x.kind}`} className="card rp-tile">
                  <span className="kpi-ico"><AIcon name={x.icon} /></span>
                  <b>{x.title}</b>
                  <span className="muted">{x.description}</span>
                  <span className="rp-tile-foot">
                    <span className="chip">{x.audience}</span>
                    <span className="rp-open">افتح التقرير ←</span>
                  </span>
                </a>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}
